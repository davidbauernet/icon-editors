import {
  $,
  component$,
  noSerialize,
  useSignal,
  useStore,
  useVisibleTask$,
} from '@qwik.dev/core';
import { getDesign } from '~/designs';
import {
  cloneState,
  createHistoryState,
  entriesEqual,
  popRedo,
  popUndo,
  pushHistoryEntry,
  type HistoryState,
} from '~/lib/history';
import {
  computeBounds,
  getAllParameters,
  getDefaults,
  importSettingsFromText,
  validateSettings,
} from '~/lib/io';
import {
  loadDesignValues,
  loadRawSnapshots,
  MAX_SNAPSHOTS,
  saveDesignValues,
  saveSnapshots,
} from '~/lib/storage';
import {
  buildArtworkInnerMarkup,
  buildExportSvg,
  buildGuidesMarkup,
  buildThumbnailSvg,
  roundNumber,
  serializeChildren,
  svgNode,
} from '~/lib/svg';
import type { ParamRecord, SnapshotEntry } from '~/lib/types';
import { ImportExportDialog } from './ImportExportDialog';
import { ParameterPanel } from './ParameterPanel';
import { PreviewStage } from './PreviewStage';
import { SnapshotStrip, type RenderedSnapshot } from './SnapshotStrip';
import { createSnapBypass, type SnapBypassSignal } from './snapBypass';
import './shell.css';

export interface IconEditorShellProps {
  designId: string;
}

const STATIC_HELP: Record<string, string> = {
  guides: 'Guides · The 12 × 12 grid, axes, and construction lines appear only in the preview.',
  zoom: 'Zoom · Choose a zoom preset or Ctrl/Cmd + scroll on the stage. Drag or use arrow keys when zoomed in.',
  superPetal: '3D super petal · Drag to orbit, Ctrl+scroll (or − / +) to zoom, double-click to reset. Each petal turns by its angle from upright. The circle’s radius is one quarter of the longest petal length.',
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

  const state = useStore<{
    values: ParamRecord;
    extra: ParamRecord;
    history: HistoryState;
    snapshots: SnapshotEntry[];
    showGuides: boolean;
    activeHelp: string | null;
    highlightedPair: number | null;
    status: string;
    statusError: boolean;
    dialogOpen: boolean;
  }>({
    values: getDefaults(design),
    extra: design.initialExtraState ? design.initialExtraState() : {},
    history: createHistoryState(),
    snapshots: [],
    showGuides: true,
    activeHelp: null,
    highlightedPair: null,
    status: '',
    statusError: false,
    dialogOpen: false,
  });

  const hydrated = useSignal(false);
  const snapBypass: SnapBypassSignal = useSignal();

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

    const saved = loadDesignValues(id);
    if (saved) {
      try {
        state.values = validateSettings(activeDesign, saved);
      } catch {
        state.values = getDefaults(activeDesign);
      }
    } else {
      state.values = getDefaults(activeDesign);
    }

    const rawSnaps = loadRawSnapshots(id);
    const validSnaps: SnapshotEntry[] = [];
    for (const entry of rawSnaps) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as { id?: unknown; values?: unknown };
      try {
        validSnaps.push({
          id: String(obj.id ?? Math.random()),
          values: validateSettings(activeDesign, obj.values),
        });
      } catch {
        // Skip invalid snapshot entries
      }
    }
    state.snapshots = validSnaps;
    state.extra = activeDesign.initialExtraState
      ? activeDesign.initialExtraState()
      : {};
    state.history = createHistoryState();
    state.status = '';
    state.statusError = false;
    hydrated.value = true;
  });

  const applyChanges = $((changes: ParamRecord, historyTag?: string) => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return;

    const next = cloneState(state.values);
    const nextExtra = cloneState(state.extra);
    let lastChangedKey = '';

    for (const [key, value] of Object.entries(changes)) {
      next[key] = typeof value === 'number' ? roundNumber(value) : value;
      lastChangedKey = key;
    }

    if (activeDesign.fit && lastChangedKey) {
      activeDesign.fit(next, lastChangedKey, nextExtra);
    }

    if (entriesEqual(next, state.values) && entriesEqual(nextExtra, state.extra)) {
      return;
    }

    pushHistoryEntry(
      state.history,
      { values: state.values, extra: state.extra },
      historyTag
    );
    state.values = next;
    state.extra = nextExtra;
    saveDesignValues(designId, next);
  });

  const handleHoverHelp = $((key: string, active = true) => {
    if (active) {
      state.activeHelp = key;
    } else if (state.activeHelp === key) {
      state.activeHelp = null;
    }
  });

  const handleChangeParam = $((key: string, value: unknown, historyTag?: string) => {
    applyChanges({ [key]: value }, historyTag);
  });

  const handleUpdateExtra = $((nextExtra: ParamRecord) => {
    state.extra = cloneState(nextExtra);
  });

  const handleUndo = $(() => {
    const entry = popUndo(state.history, {
      values: state.values,
      extra: state.extra,
    });
    if (!entry) return;
    state.values = entry.values;
    state.extra = entry.extra;
    saveDesignValues(designId, entry.values);
    state.status = 'Undid change.';
    state.statusError = false;
  });

  const handleRedo = $(() => {
    const entry = popRedo(state.history, {
      values: state.values,
      extra: state.extra,
    });
    if (!entry) return;
    state.values = entry.values;
    state.extra = entry.extra;
    saveDesignValues(designId, entry.values);
    state.status = 'Redid change.';
    state.statusError = false;
  });

  const handleRandomize = $(() => {
    const activeDesign = getDesign(designId);
    if (!activeDesign?.randomize) return;
    const next = activeDesign.randomize();
    const defaultExtra = activeDesign.initialExtraState
      ? activeDesign.initialExtraState()
      : {};
    pushHistoryEntry(state.history, {
      values: state.values,
      extra: state.extra,
    });
    state.values = next;
    state.extra = defaultExtra;
    saveDesignValues(designId, next);
    state.status = 'Parameters randomized.';
    state.statusError = false;
  });

  const handleReset = $(() => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return;
    const defaults = getDefaults(activeDesign);
    const defaultExtra = activeDesign.initialExtraState
      ? activeDesign.initialExtraState()
      : {};
    if (entriesEqual(defaults, state.values)) return;
    pushHistoryEntry(state.history, {
      values: state.values,
      extra: state.extra,
    });
    state.values = defaults;
    state.extra = defaultExtra;
    saveDesignValues(designId, defaults);
    state.status = 'Reset to defaults.';
    state.statusError = false;
  });

  // Keyboard shortcuts for undo/redo
  useVisibleTask$(({ cleanup }) => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        return;
      }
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
    const snap = state.snapshots[index];
    if (entriesEqual(snap.values, state.values)) return;
    pushHistoryEntry(state.history, {
      values: state.values,
      extra: state.extra,
    });
    state.values = cloneState(snap.values);
    saveDesignValues(designId, state.values);
    state.status = `Loaded snapshot ${index + 1}.`;
    state.statusError = false;
  });

  const handleRemoveSnapshot = $((id: string) => {
    const next = state.snapshots.filter((s) => s.id !== id);
    state.snapshots = next;
    saveSnapshots(designId, next);
  });

  const handleCopySvg = $(async () => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return;
    const svg = buildExportSvg(activeDesign, state.values);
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
    const svg = buildExportSvg(activeDesign, state.values);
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

  const handleApplyImport = $((rawText: string): string | null => {
    const activeDesign = getDesign(designId);
    if (!activeDesign) return 'Design not found.';
    try {
      const next = importSettingsFromText(activeDesign, rawText);
      pushHistoryEntry(state.history, {
        values: state.values,
        extra: state.extra,
      });
      state.values = next;
      saveDesignValues(designId, next);
      state.status = 'Applied imported settings.';
      state.statusError = false;
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid settings.';
    }
  });

  const limits = design.limits ? design.limits(state.values, state.extra) : {};
  const artworkMarkup = buildArtworkInnerMarkup(design, state.values);
  const guidesMarkup = buildGuidesMarkup(design, state.values);
  const exportSvg = buildExportSvg(design, state.values);
  const activeParameter = state.activeHelp
    ? getAllParameters(design).find((param) => param.key === state.activeHelp)
    : undefined;

  let highlightMarkup = '';
  let highlightOpacity = 0.22;
  if (design.drawHighlight && state.highlightedPair !== null) {
    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.dataset.theme === 'dark';
    const layer = svgNode('g');
    const info = design.drawHighlight(
      layer,
      state.values,
      state.highlightedPair,
      isDark
    );
    if (info) {
      highlightMarkup = serializeChildren(layer);
      highlightOpacity = info.opacity;
    }
  }
  if (!highlightMarkup && design.drawParameterHighlight && activeParameter) {
    const layer = svgNode('g');
    design.drawParameterHighlight(layer, state.values, activeParameter.key);
    highlightMarkup = serializeChildren(layer);
    highlightOpacity = 1;
  }

  const currentKey = JSON.stringify(state.values);
  const renderedSnapshots: RenderedSnapshot[] = state.snapshots.map((snap) => ({
    id: snap.id,
    svgMarkup: buildThumbnailSvg(design, snap.values),
    isActive: JSON.stringify(snap.values) === currentKey,
  }));

  // Compute contextual footer text
  let footerText = '120 × 120 px · Origin at canvas center';
  const extraCaption = design.getFooterCaption?.(state.values);
  if (extraCaption) {
    footerText += ` · ${extraCaption}`;
  }
  if (state.activeHelp) {
    if (STATIC_HELP[state.activeHelp]) {
      footerText = STATIC_HELP[state.activeHelp];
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
          designTitle={design.title}
          artworkMarkup={artworkMarkup}
          highlightMarkup={highlightMarkup}
          highlightOpacity={highlightOpacity}
          guidesMarkup={guidesMarkup}
          showGuides={state.showGuides}
          onToggleGuides$={(checked) => {
            state.showGuides = checked;
          }}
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
            highlightedPair={state.highlightedPair}
            onChangeParam$={handleChangeParam}
            onBatchChange$={applyChanges}
            onUpdateExtra$={handleUpdateExtra}
            onHighlightPair$={(pairIndex) => {
              state.highlightedPair = pairIndex;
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
          <p class="preview-footer">{footerText}</p>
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
