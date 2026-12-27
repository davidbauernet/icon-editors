import {
  $,
  component$,
  noSerialize,
  useComputed$,
  useContext,
  useSignal,
  useStore,
  useVisibleTask$,
} from '@qwik.dev/core';
import { getDesign } from '~/designs';
import { cloneState, type HistoryTag } from '~/lib/history';
import { applyAction, createSession, type EditorSession, type EditorAction } from '~/lib/session';
import {
  computeBounds,
  getAllParameters,
  getDefaults,
  importSettingsFromText,
  restoreSavedSettings,
} from '~/lib/io';
import {
  loadDesignValues,
  loadRawSnapshots,
  MAX_SNAPSHOTS,
  saveSnapshots,
} from '~/lib/storage';
import {
  buildArtworkInnerMarkup,
  buildPreview,
  buildThumbnailSvg,
  serializeChildren,
  svgNode,
} from '~/lib/svg';
import type { ParamRecord, SnapshotEntry } from '~/lib/types';
import { ImportExportDialog } from './ImportExportDialog';
import type { ColorPreview } from './ColorPicker';
import { ParameterPanel } from './ParameterPanel';
import { PreviewStage } from './PreviewStage';
import { SnapshotStrip, type RenderedSnapshot } from './SnapshotStrip';
import { createSnapBypass, type SnapBypassSignal } from './snapBypass';
import { pendingSvgImport } from './svgDrop';
import './shell.css';

export interface IconEditorShellProps {
  designId: string;
}

const STATIC_HELP: Record<string, string> = {
  guides: 'Guides · Press Ctrl/Cmd + G to toggle the preview grid, axes, and construction lines.',
  zoom: 'Zoom · Choose a preset or Ctrl/Cmd + scroll on the stage. Ctrl/Cmd + 0 returns to 100%. Drag or use arrow keys when zoomed in.',
};

export const IconEditorShell = component$<IconEditorShellProps>(({ designId }) => {
  const design = getDesign(designId);
  if (!design) {
    return (
      <main class="gallery-page">
        <h1>Editor not found</h1>
        <p>No icon editor is registered with id "{designId}".</p>
      </main>
    );
  }

  const state = useStore<EditorSession & {
    snapshots: SnapshotEntry[];
    activeHelp: string | null;
    highlightTarget: number | null;
    status: string;
    statusError: boolean;
    dialogOpen: boolean;
  }>({
    ...createSession(design),
    snapshots: [],
    activeHelp: null,
    highlightTarget: null,
    status: '',
    statusError: false,
    dialogOpen: false,
  });

  const snapBypass: SnapBypassSignal = useSignal();
  const colorPreview = useSignal<ColorPreview>();
  const pending = useContext(pendingSvgImport);

  useVisibleTask$(({ cleanup }) => {
    const controller = createSnapBypass(window);
    snapBypass.value = noSerialize(controller);
    cleanup(() => controller.destroy());
  }, { strategy: 'document-ready' });

  // Restore saved values and snapshots from localStorage on the client
  useVisibleTask$(({ track }) => {
    const id = track(() => designId);
    const activeDesign = getDesign(id);
    if (!activeDesign) return;

    Object.assign(state, createSession(activeDesign, loadDesignValues(id)));
    // Import after restoring the last edit so Undo can recover it.
    const imported = pending.value;
    pending.value = undefined;
    if (imported?.designId === id) {
      applyAction(state, activeDesign, { type: 'replace', values: imported.values });
    }
    const rawSnaps = loadRawSnapshots(id);
    const validSnaps: SnapshotEntry[] = [];
    for (const entry of rawSnaps) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as { id?: unknown; values?: unknown };
      try {
        validSnaps.push({
          id: String(obj.id ?? Math.random()),
          values: restoreSavedSettings(activeDesign, obj.values),
        });
      } catch {
        // Skip invalid snapshot entries
      }
    }
    state.snapshots = validSnaps;
    state.status = '';
    state.statusError = false;
  });

  const dispatch = $((action: EditorAction, message = '') => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return false;
    try {
      const changed = applyAction(state, activeDesign, action);
      if (changed || state.statusError) {
        state.status = changed ? message : '';
        state.statusError = false;
      }
      return true;
    } catch (err) {
      state.status = err instanceof Error ? err.message : 'Invalid settings.';
      state.statusError = true;
      // Refresh imperative widgets that may have drawn a speculative drag.
      state.values = cloneState(state.values);
      return false;
    }
  });

  const handleHoverHelp = $((key: string, active = true) => {
    if (active) {
      state.activeHelp = key;
    } else if (state.activeHelp === key) {
      state.activeHelp = null;
    }
  });

  const handleChangeParam = $((
    key: string, value: unknown, tag?: HistoryTag, extra?: ParamRecord
  ) => dispatch({ type: 'edit', key, value, tag, extra }));

  const handleUndo = $(() => dispatch({ type: 'undo' }, 'Undid change.'));
  const handleRedo = $(() => dispatch({ type: 'redo' }, 'Redid change.'));

  const handleRandomize = $(() => {
    const randomize = getDesign(designId)?.randomize;
    if (randomize) dispatch({ type: 'replace', values: randomize() }, 'Parameters randomized.');
  });

  const handleReset = $(() => {
    const activeDesign = getDesign(designId);
    if (activeDesign) {
      dispatch({ type: 'replace', values: getDefaults(activeDesign) }, 'Reset to defaults.');
    }
  });

  // Keyboard shortcuts for undo/redo
  useVisibleTask$(({ cleanup }) => {
    const onKeyDown = (event: KeyboardEvent) => {
      const colorInput = event.target instanceof HTMLInputElement && event.target.closest('[data-color-picker]');
      if (state.dialogOpen || colorPreview.value || colorInput || !(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if (
        (event.key.toLowerCase() === 'z' && event.shiftKey) ||
        event.key.toLowerCase() === 'y'
      ) {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    cleanup(() => window.removeEventListener('keydown', onKeyDown));
  });

  const handlePinSnapshot = $(() => {
    if (state.snapshots.length >= MAX_SNAPSHOTS) return;
    const currentKey = JSON.stringify(state.values);
    if (state.snapshots.some((s) => JSON.stringify(s.values) === currentKey)) {
      state.status = 'This design is already pinned.';
      state.statusError = false;
      return;
    }
    const next = [
      ...state.snapshots,
      { id: String(Date.now()), values: cloneState(state.values) },
    ];
    state.snapshots = next;
    saveSnapshots(designId, next);
    state.status = `Pinned snapshot ${next.length}.`;
    state.statusError = false;
  });

  const handleLoadSnapshot = $((id: string) => {
    const index = state.snapshots.findIndex((s) => s.id === id);
    if (index === -1) return;
    dispatch({ type: 'replace', values: state.snapshots[index].values }, `Loaded snapshot ${index + 1}.`);
  });

  const handleRemoveSnapshot = $((id: string) => {
    const next = state.snapshots.filter((s) => s.id !== id);
    state.snapshots = next;
    saveSnapshots(designId, next);
  });

  // Track artwork and pinned values separately. Hover, status and dialog
  // changes do not invalidate either calculation.
  const preview = useComputed$(() => buildPreview(getDesign(designId)!, state.values));
  const stageArtwork = useComputed$(() => {
    const draft = colorPreview.value;
    if (!draft || draft.value === state.values[draft.key]) return preview.value.artworkMarkup;
    return buildArtworkInnerMarkup(getDesign(designId)!, { ...state.values, [draft.key]: draft.value });
  });
  const thumbnails = useComputed$(() => {
    const activeDesign = getDesign(designId)!;
    return state.snapshots.map((snap) => ({
      id: snap.id,
      key: JSON.stringify(snap.values),
      svgMarkup: buildThumbnailSvg(activeDesign, snap.values),
    }));
  });

  const handleCopySvg = $(async () => {
    const svg = preview.value.exportSvg;
    try {
      await navigator.clipboard.writeText(svg);
      state.status = 'Copied SVG to clipboard.';
      state.statusError = false;
    } catch {
      state.status = 'Copy failed. Open SVG source to copy manually.';
      state.statusError = true;
    }
  });

  const handleDownloadSvg = $(() => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return;
    const svg = preview.value.exportSvg;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDesign.id}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    state.status = `Downloaded ${activeDesign.id}.svg.`;
    state.statusError = false;
  });

  const handleApplyImport = $(async (rawText: string): Promise<string | null> => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return 'Design not found.';
    try {
      const next = importSettingsFromText(activeDesign, rawText);
      const accepted = await dispatch({ type: 'replace', values: next }, 'Applied imported settings.');
      return accepted ? null : state.status;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid settings.';
    }
  });

  const limits = design.limits ? design.limits(state.values, state.extra) : {};
  const { guidesMarkup, exportSvg } = preview.value;
  const activeParameter = state.activeHelp
    ? getAllParameters(design).find((param) => param.key === state.activeHelp)
    : undefined;

  const highlight = useComputed$(() => {
    const activeDesign = getDesign(designId)!;
    const layer = svgNode('g');
    if (state.highlightTarget !== null) {
      activeDesign.drawHighlight?.(layer, state.values, state.highlightTarget);
    }
    const key = state.activeHelp;
    if (!layer.children.length && key && colorPreview.value?.key !== key &&
        getAllParameters(activeDesign).some(p => p.key === key)) {
      activeDesign.drawParameterHighlight?.(layer, state.values, key);
    }
    return serializeChildren(layer);
  });

  const currentKey = JSON.stringify(state.values);
  const renderedSnapshots: RenderedSnapshot[] = thumbnails.value.map(({ id, key, svgMarkup }) => ({
    id, svgMarkup, isActive: key === currentKey,
  }));

  // Compute contextual footer text
  let footerText = '120 × 120 px · Origin at canvas center';
  const extraCaption = design.getFooterCaption?.(state.values);
  if (extraCaption) {
    footerText += ` · ${extraCaption}`;
  }
  if (state.activeHelp) {
    const help = STATIC_HELP[state.activeHelp] ?? design.widgetHelp?.[state.activeHelp];
    if (help) {
      footerText = help;
    } else {
      const param = activeParameter;
      if (param) {
        if (param.type === 'number' && !param.isDisabled?.(state.values)) {
          const { min, max } = computeBounds(param, limits);
          const unit = param.unit ? ` ${param.unit}` : '';
          const rangeText =
            min === max ? `Fixed at ${min}${unit}` : `${min}–${max}${unit}`;
          footerText = `${param.label} · ${rangeText}.${param.constraint ? ` ${param.constraint}` : ''}`;
        } else if (param.constraint) {
          footerText = `${param.label} · ${param.constraint}`;
        }
      }
    }
  }

  return (
    <main class="workspace">
      <div class="preview-column">
        <PreviewStage
          designId={designId}
          designTitle={design.title}
          artworkMarkup={stageArtwork.value}
          highlightMarkup={highlight.value}
          guidesMarkup={guidesMarkup}
          shortcutsDisabled={state.dialogOpen || Boolean(colorPreview.value)}
          onHoverHelp$={handleHoverHelp}
        />
        <SnapshotStrip
          snapshots={renderedSnapshots}
          onPin$={handlePinSnapshot}
          onLoad$={handleLoadSnapshot}
          onRemove$={handleRemoveSnapshot}
        />
      </div>

      <section class="panel" aria-labelledby="parameters-title">
        <div class="panel-content">
          <div class="panel-heading">
            <h2 id="parameters-title">Parameters</h2>
            <div class="panel-heading-actions">
              <button
                type="button"
                class="text-button"
                disabled={state.history.undoStack.length === 0}
                onClick$={handleUndo}
              >
                Undo
              </button>
              <button
                type="button"
                class="text-button"
                disabled={state.history.redoStack.length === 0}
                onClick$={handleRedo}
              >
                Redo
              </button>
              {design.randomize && (
                <button
                  type="button"
                  class="text-button"
                  title="Randomize all parameters"
                  onClick$={handleRandomize}
                >
                  Randomize
                </button>
              )}
              <button type="button" class="text-button" onClick$={handleReset}>
                Reset
              </button>
            </div>
          </div>
          <p class="description">{design.description}</p>

          <ParameterPanel
            designId={designId}
            snapBypass={snapBypass}
            values={state.values}
            extraState={state.extra}
            limits={limits}
            colorPreview={colorPreview}
            highlightTarget={state.highlightTarget}
            onChangeParam$={handleChangeParam}
            onHighlight$={(target) => {
              state.highlightTarget = target;
            }}
            onHoverHelp$={handleHoverHelp}
          />

          <div class="actions">
            <button type="button" class="primary" onClick$={handleCopySvg}>
              Copy SVG
            </button>
            <button type="button" onClick$={handleDownloadSvg}>
              Download SVG
            </button>
            <button
              type="button"
              onClick$={() => {
                state.dialogOpen = true;
              }}
            >
              Import / Export
            </button>
          </div>

          <p
            class={state.statusError ? 'status is-error' : 'status'}
            role="status"
          >
            {state.status}
          </p>

          <details class="source-details">
            <summary>SVG source</summary>
            <textarea
              aria-label="SVG source"
              readOnly
              spellcheck={false}
              value={exportSvg}
            />
          </details>
        </div>

        <div class="panel-footer">
          <p class={{ 'preview-footer': true, 'is-error': state.statusError }}>
            {state.statusError ? state.status : footerText}
          </p>
        </div>
      </section>

      <ImportExportDialog
        open={state.dialogOpen}
        designId={design.id}
        designTitle={design.title}
        initialText={JSON.stringify(state.values, null, 2)}
        onClose$={() => {
          state.dialogOpen = false;
        }}
        onApply$={handleApplyImport}
      />
    </main>
  );
});
