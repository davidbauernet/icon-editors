import {
  $,
  component$,
  useSignal,
  useVisibleTask$,
  type QRL,
} from '@qwik.dev/core';

export interface PreviewStageProps {
  designTitle: string;
  artworkMarkup: string;
  highlightMarkup?: string;
  highlightOpacity?: number;
  guidesMarkup: string;
  shortcutsDisabled: boolean;
  onHoverHelp$: QRL<(key: string, active?: boolean) => void>;
}

const MIN_ZOOM = 25;
const ZOOM_PRESETS = [MIN_ZOOM, 100, 125, 150, 200, 300, 400];
const BASE_HALF = 72;

export const PreviewStage = component$<PreviewStageProps>(
  (props) => {
    const {
      designTitle,
      artworkMarkup,
      highlightMarkup,
      highlightOpacity,
      guidesMarkup,
      onHoverHelp$,
    } = props;
    const showGuides = useSignal(true);
    const zoom = useSignal(100);
    const panX = useSignal(0);
    const panY = useSignal(0);
    const svgRef = useSignal<SVGSVGElement>();
    const dragging = useSignal(false);
    const lastPointer = useSignal<{ x: number; y: number } | null>(null);

    const clampPan = $((nx: number, ny: number, z: number) => {
      const half = BASE_HALF / (z / 100);
      const maxPan = Math.max(0, BASE_HALF - half);
      panX.value = Math.max(-maxPan, Math.min(maxPan, nx));
      panY.value = Math.max(-maxPan, Math.min(maxPan, ny));
    });

    const setZoom = $((nextZoom: number) => {
      const clamped = Math.max(MIN_ZOOM, Math.min(400, Math.round(nextZoom)));
      zoom.value = clamped;
      clampPan(panX.value, panY.value, clamped);
    });

    useVisibleTask$(({ cleanup }) => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (
          props.shortcutsDisabled ||
          event.defaultPrevented ||
          event.isComposing ||
          !(event.ctrlKey || event.metaKey) ||
          event.altKey ||
          event.shiftKey
        ) return;

        if (event.key.toLowerCase() === 'g') {
          event.preventDefault();
          if (!event.repeat) showGuides.value = !showGuides.value;
        } else if (event.key === '0') {
          event.preventDefault();
          setZoom(100);
        }
      };

      window.addEventListener('keydown', onKeyDown);
      cleanup(() => window.removeEventListener('keydown', onKeyDown));
    }, { strategy: 'document-ready' });

    useVisibleTask$(({ track, cleanup }) => {
      const el = track(() => svgRef.value);
      if (!el) return;

      const onWheel = (event: WheelEvent) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        setZoom(zoom.value * factor);
      };

      el.addEventListener('wheel', onWheel, { passive: false });
      cleanup(() => el.removeEventListener('wheel', onWheel));
    });

    const viewHalf = BASE_HALF / (zoom.value / 100);
    const viewBox = `${panX.value - viewHalf} ${panY.value - viewHalf} ${viewHalf * 2} ${viewHalf * 2}`;
    const isPannable = zoom.value > 100;
    const isPreset = ZOOM_PRESETS.includes(zoom.value);

    return (
      <section class="preview" aria-label={`${designTitle} preview`}>
        <div class="preview-bar">
          <label
            class="select-control"
            onMouseEnter$={() => onHoverHelp$('zoom')}
            onMouseLeave$={() => onHoverHelp$('zoom', false)}
          >
            <span>Zoom</span>
            <select
              aria-label="Preview zoom"
              aria-keyshortcuts="Control+0 Meta+0"
              value={String(zoom.value)}
              onChange$={(_, el) => setZoom(Number(el.value))}
            >
              {!isPreset && (
                <option value={String(zoom.value)}>{`${zoom.value}%`}</option>
              )}
              {ZOOM_PRESETS.map((preset) => (
                <option key={preset} value={String(preset)}>
                  {`${preset}%`}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div class="stage">
          <svg
            ref={svgRef}
            class="diagram"
            viewBox={viewBox}
            role="img"
            aria-label={`${designTitle} on a 120 by 120 canvas centered at the origin`}
            data-pannable={isPannable ? 'true' : undefined}
            tabindex={isPannable ? 0 : undefined}
            onPointerDown$={(event, el) => {
              if (!isPannable) return;
              dragging.value = true;
              lastPointer.value = { x: event.clientX, y: event.clientY };
              el.setPointerCapture(event.pointerId);
            }}
            onPointerMove$={(event, el) => {
              if (!dragging.value || !lastPointer.value) return;
              const rect = el.getBoundingClientRect();
              const scale = (viewHalf * 2) / Math.max(1, Math.min(rect.width, rect.height));
              const dx = (event.clientX - lastPointer.value.x) * scale;
              const dy = (event.clientY - lastPointer.value.y) * scale;
              lastPointer.value = { x: event.clientX, y: event.clientY };
              clampPan(panX.value - dx, panY.value - dy, zoom.value);
            }}
            onPointerUp$={() => {
              dragging.value = false;
              lastPointer.value = null;
            }}
            onKeyDown$={(event) => {
              if (!isPannable) return;
              const step = 6 / (zoom.value / 100);
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                clampPan(panX.value - step, panY.value, zoom.value);
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                clampPan(panX.value + step, panY.value, zoom.value);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                clampPan(panX.value, panY.value - step, zoom.value);
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                clampPan(panX.value, panY.value + step, zoom.value);
              }
            }}
          >
            <defs>
              <pattern
                id="editor-grid"
                width="10"
                height="10"
                patternUnits="userSpaceOnUse"
              >
                <path
                  class="grid-line"
                  d="M 0 10 V 0 H 10"
                  fill="none"
                  stroke-width=".55"
                />
              </pattern>
            </defs>
            {showGuides.value && (
              <g aria-hidden="true">
                <rect
                  x="-60"
                  y="-60"
                  width="120"
                  height="120"
                  fill="url(#editor-grid)"
                />
                <rect class="canvas" x="-60" y="-60" width="120" height="120" />
                <path class="axis" d="M -66 0 H 66 M 0 -66 V 66" />
                <text class="axis-label" x="70" y="-1.8" text-anchor="end">
                  x
                </text>
                <text class="axis-label" x="2" y="-65">
                  y
                </text>
              </g>
            )}
            <g aria-hidden="true" dangerouslySetInnerHTML={artworkMarkup} />
            {highlightMarkup && (
              <g
                aria-hidden="true"
                pointer-events="none"
                opacity={highlightOpacity ?? 0.22}
                dangerouslySetInnerHTML={highlightMarkup}
              />
            )}
            {showGuides.value && guidesMarkup && (
              <g aria-hidden="true" dangerouslySetInnerHTML={guidesMarkup} />
            )}
          </svg>
        </div>

        <label
          class="guide-toggle"
          onMouseEnter$={() => onHoverHelp$('guides')}
          onMouseLeave$={() => onHoverHelp$('guides', false)}
        >
          <input
            type="checkbox"
            aria-keyshortcuts="Control+G Meta+G"
            checked={showGuides.value}
            onChange$={(_, el) => {
              showGuides.value = el.checked;
            }}
          />
          Guides
        </label>
      </section>
    );
  }
);
