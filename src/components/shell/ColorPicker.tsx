import { $, component$, sync$, useId, useSignal, useVisibleTask$, type QRL, type Signal } from '@qwik.dev/core';
import { beginGesture, type HistoryTag } from '~/lib/history';
import { clamp, decodeColor, opacityPercent, withHex, withOpacity } from '~/lib/color';
import { ColorField, readColorField } from './ColorField';
import {
  channelsBySpace, channelsToHex, colorSpaces, formatChannel, hsvToHex,
  readColorChannels, rgbToHsv, type ColorSpace, type Hsv,
} from './colorSpaces';
import './colorPicker.css';

export interface ColorPreview {
  key: string;
  value: string;
}

interface ColorPickerProps {
  paramKey: string;
  label: string;
  value: string;
  preview: Signal<ColorPreview | undefined>;
  onChange$: QRL<(value: string, tag?: HistoryTag) => Promise<boolean> | boolean>;
}

const colorFormats = ['HEX', ...colorSpaces] as const;
type ColorFormat = typeof colorFormats[number];

function editColorField(color: string, hsv: Hsv, name: string, text: string) {
  if (name === 'opacity') return { color: withOpacity(color, Number(text)), hsv };
  if (name === 'hue') {
    const next = { ...hsv, hue: Number(text) };
    return { color: withHex(color, hsvToHex(next)), hsv: next };
  }

  let hex = text;
  let hue = hsv.hue;
  if (name !== 'hex') {
    const [space, channel] = name.split('-') as [ColorSpace, string];
    const channels = readColorChannels(space, decodeColor(color).rgb, hue);
    channels[Number(channel)] = Number(text);
    hex = channelsToHex(space, channels);
    if (space === 'HSL') hue = channels[0];
  }
  const nextColor = withHex(color, hex);
  return { color: nextColor, hsv: rgbToHsv(decodeColor(nextColor).rgb, hue) };
}

function readPendingColor(panel: HTMLElement, color: string, hsv: Hsv) {
  // A native change event from the focused field may still be committing its value.
  for (const input of panel.querySelectorAll<HTMLInputElement>('input[name][data-color-value]')) {
    if (input.value === input.dataset.colorValue) continue;
    const text = readColorField(input);
    if (text === null) {
      input.focus();
      return { color, hue: hsv.hue, error: input.name === 'hex' ? 'Enter six hex digits.' : 'Enter a number.' };
    }
    ({ color, hsv } = editColorField(color, hsv, input.name, text));
  }
  return { color, hue: hsv.hue, error: '' };
}

function positionPopover(anchor: HTMLElement, panel: HTMLElement) {
  const gap = 6;
  const edge = 8;
  const bounds = anchor.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = (viewport?.offsetLeft ?? 0) + edge;
  const top = (viewport?.offsetTop ?? 0) + edge;
  const right = left + (viewport?.width ?? document.documentElement.clientWidth) - edge * 2;
  const bottom = top + (viewport?.height ?? document.documentElement.clientHeight) - edge * 2;
  panel.style.maxWidth = `${right - left}px`;
  const below = bottom - bounds.bottom - gap;
  const above = bounds.top - top - gap;
  const opensAbove = below < Math.max(panel.offsetHeight, panel.scrollHeight + 2) && above > below;
  panel.style.maxHeight = `${Math.max(0, opensAbove ? above : below)}px`;
  panel.style.left = `${clamp(bounds.left, left, right - panel.offsetWidth)}px`;
  panel.style.top = `${clamp(
    opensAbove ? bounds.top - gap - panel.offsetHeight : bounds.bottom + gap,
    top, bottom - panel.offsetHeight,
  )}px`;
  panel.style.visibility = 'visible';
}

function formatColor(color: string, format: ColorFormat, hue: number): string {
  if (format === 'HEX') return color.toUpperCase();
  const { rgb, alpha } = decodeColor(color);
  const values = readColorChannels(format, rgb, hue).map((channel, index) => {
    const { unit, decimals } = channelsBySpace[format][index];
    return formatChannel(channel, decimals) + (unit === '%' ? unit : '');
  });
  const opacity = alpha < 1 ? ` / ${formatChannel(alpha * 100, 2)}%` : '';
  return `${format.toLowerCase()}(${values.join(' ')}${opacity})`;
}

export const ColorPicker = component$<ColorPickerProps>((props) => {
  const id = useId();
  const anchor = useSignal<HTMLDivElement>();
  const trigger = useSignal<HTMLButtonElement>();
  const panel = useSignal<HTMLDivElement>();
  const expanded = useSignal(false);
  const format = useSignal<ColorFormat>('HEX');
  const draft = useSignal(props.value);
  const hsv = useSignal<Hsv>(rgbToHsv(decodeColor(props.value).rgb));
  const planePointer = useSignal<number>();
  const applying = useSignal(false);
  const status = useSignal('');
  const copied = useSignal(false);
  const revision = useSignal(0);

  const setDraft = $((value: string) => {
    if (!panel.value?.matches(':popover-open')) return;
    draft.value = value;
    copied.value = false;
    status.value = '';
    props.preview.value = { key: props.paramKey, value };
  });

  const commitField = $((name: string, text: string) => {
    if (!panel.value?.matches(':popover-open')) return;
    const edit = editColorField(draft.value, hsv.value, name, text);
    hsv.value = edit.hsv;
    return setDraft(edit.color);
  });

  const setHsv = $((next: Hsv) => {
    hsv.value = next;
    return setDraft(withHex(draft.value, hsvToHex(next)));
  });

  const movePlane = $((event: PointerEvent, el: HTMLElement) => {
    const bounds = el.getBoundingClientRect();
    return setHsv({
      ...hsv.value,
      saturation: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      value: 1 - clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
    });
  });

  const endPlane = $((event: PointerEvent) => {
    if (planePointer.value === event.pointerId) planePointer.value = undefined;
  });

  // Position the top-layer popover against its field even when the panel scrolls.
  useVisibleTask$(({ track, cleanup }) => {
    if (!track(() => expanded.value)) return;
    const field = anchor.value;
    const popover = panel.value;
    if (!field || !popover) return;
    const update = () => {
      if (popover.matches(':popover-open')) positionPopover(field, popover);
    };
    update();
    popover.querySelector<HTMLElement>('.color-plane')?.focus({ preventScroll: true });
    const observer = new ResizeObserver(update);
    observer.observe(field);
    observer.observe(popover);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    cleanup(() => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    });
  });

  const { hex: draftHex, rgb } = decodeColor(draft.value);
  const hue = Math.round(hsv.value.hue);
  const opacity = opacityPercent(draft.value);
  const selectedFormat = format.value;

  return (
    <div class="color-picker" data-color-picker>
      <div class="color-picker-inline" ref={anchor}>
        <button
          ref={trigger}
          type="button"
          class="color-picker-trigger"
          aria-label={`Choose ${props.label.toLowerCase()}`}
          aria-haspopup="dialog"
          aria-expanded={expanded.value}
          aria-controls={`${id}-popover`}
          popovertarget={`${id}-popover`}
        >
          <span
            class="color-checker color-chip"
            aria-hidden="true"
            style={{ '--swatch': `linear-gradient(${props.value}, ${props.value})` }}
          />
        </button>
        <ColorField
          label={props.label}
          value={props.value.toUpperCase()}
          cssColor={props.value}
          onCommit$={async (color) => {
            await props.onChange$(color, `${props.paramKey}-color`);
          }}
        />
      </div>

      <div
        ref={panel}
        id={`${id}-popover`}
        class="color-picker-popover"
        popover="auto"
        role="dialog"
        aria-label={props.label}
        onToggle$={(_, el) => {
          if (!el.matches(':popover-open')) {
            expanded.value = false;
            el.style.visibility = '';
            if (props.preview.value?.key === props.paramKey) props.preview.value = undefined;
            planePointer.value = undefined;
            return;
          }
          draft.value = props.value;
          hsv.value = rgbToHsv(decodeColor(props.value).rgb, hsv.value.hue);
          status.value = '';
          copied.value = false;
          revision.value++;
          expanded.value = true;
          props.preview.value = { key: props.paramKey, value: props.value };
        }}
      >
        <div
          class="color-plane"
          role="slider"
          tabIndex={0}
          aria-label="Saturation and value"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(hsv.value.saturation * 100)}
          aria-valuetext={`Saturation ${Math.round(hsv.value.saturation * 100)}%, value ${Math.round(hsv.value.value * 100)}%`}
          title="Left and right adjust saturation. Up and down adjust value."
          style={{ '--hue-color': `hsl(${hsv.value.hue} 100% 50%)` }}
          onPointerDown$={(event, el) => {
            if (!event.isPrimary || event.button !== 0) return;
            try {
              el.setPointerCapture(event.pointerId);
              planePointer.value = event.pointerId;
            } catch {
              // A quick tap can finish before the first event handler loads.
            }
            return movePlane(event, el);
          }}
          onPointerMove$={(event, el) => {
            if (planePointer.value === event.pointerId) return movePlane(event, el);
          }}
          onPointerUp$={async (event, el) => {
            if (planePointer.value !== event.pointerId) return;
            planePointer.value = undefined;
            await movePlane(event, el);
          }}
          onPointerCancel$={endPlane}
          onLostPointerCapture$={endPlane}
          onKeyDown$={[sync$((event: KeyboardEvent) => {
            if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(event.key)) event.preventDefault();
          }), $((event: KeyboardEvent) => {
            const step = event.shiftKey ? 0.1 : 0.01;
            const next = { ...hsv.value };
            if (event.key === 'ArrowRight') next.saturation = clamp(next.saturation + step, 0, 1);
            else if (event.key === 'ArrowLeft') next.saturation = clamp(next.saturation - step, 0, 1);
            else if (event.key === 'ArrowUp') next.value = clamp(next.value + step, 0, 1);
            else if (event.key === 'ArrowDown') next.value = clamp(next.value - step, 0, 1);
            else return;
            return setHsv(next);
          })]}
        >
          <span class="color-plane-handle" aria-hidden="true" style={{
            left: `${hsv.value.saturation * 100}%`,
            top: `${(1 - hsv.value.value) * 100}%`,
            background: draftHex,
          }} />
        </div>
        <div class="color-picker-slider-row">
          <div class="color-rail color-hue-rail" style={{ '--thumb-color': `hsl(${hsv.value.hue} 100% 50%)` }}>
            <input
              class="color-rail-input"
              type="range"
              aria-label="Hue slider"
              aria-valuetext={`${hue}°`}
              min={0}
              max={360}
              step={1}
              value={hue}
              onInput$={(_, el) => setHsv({ ...hsv.value, hue: el.valueAsNumber })}
            />
          </div>
          <div class="color-picker-slider-field">
            <ColorField label="Hue (degrees)" name="hue" revision={revision.value} value={String(hue)}
              max={360} integer step={1} onCommit$={(value) => commitField('hue', value)} />
            <span class="color-slider-unit" aria-hidden="true">°</span>
          </div>
        </div>
        <div class="color-picker-slider-row">
          <div class="color-rail color-checker" style={{
            '--swatch': `linear-gradient(to right, transparent, ${draftHex})`,
            '--thumb-color': draft.value,
          }}>
            <input
              class="color-rail-input"
              type="range"
              aria-label="Opacity slider"
              aria-valuetext={`${opacity}%`}
              min={0}
              max={100}
              value={opacity}
              onInput$={(_, el) => setDraft(withOpacity(draft.value, el.valueAsNumber))}
            />
          </div>
          <div class="color-picker-slider-field">
            <ColorField label="Opacity (%)" name="opacity" revision={revision.value} value={String(opacity)}
              max={100} integer step={1} onCommit$={(value) => commitField('opacity', value)} />
            <span class="color-slider-unit" aria-hidden="true">%</span>
          </div>
        </div>

        <div class="color-picker-format-row">
          <div class="color-picker-format">
            <select
              aria-label="Color format"
              value={selectedFormat}
              onChange$={(_, el) => {
                format.value = el.value as ColorFormat;
                copied.value = false;
                status.value = '';
              }}
            >
              {colorFormats.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            {selectedFormat === 'HEX' ? (
              <ColorField key="hex" label="New hex" name="hex" revision={revision.value}
                value={draftHex.slice(1).toUpperCase()} onCommit$={(value) => commitField('hex', value)} />
            ) : (
              <div key={selectedFormat} class="color-channel-row">
                {channelsBySpace[selectedFormat].map(({ label, unit, max, decimals }, index) => (
                  <ColorField key={label} label={`${selectedFormat} ${label}${unit && ` (${unit})`}`}
                    prefix={label[0]}
                    name={`${selectedFormat}-${index}`} revision={revision.value}
                    value={formatChannel(readColorChannels(selectedFormat, rgb, hsv.value.hue)[index], decimals)}
                    max={max} integer={!decimals}
                    onCommit$={(text) => commitField(`${selectedFormat}-${index}`, text)} />
                ))}
              </div>
            )}
          </div>
          <button type="button" class="color-copy"
            aria-label={`Copy ${selectedFormat} color`}
            title={copied.value ? 'Copied' : `Copy ${selectedFormat} color`}
            onClick$={async () => {
              const popover = panel.value;
              if (!popover?.matches(':popover-open')) return;
              const { color, hue, error } = readPendingColor(popover, draft.value, hsv.value);
              if (error) {
                status.value = error;
                return;
              }
              try {
                await navigator.clipboard.writeText(formatColor(color, selectedFormat, hue));
                copied.value = true;
                status.value = `Copied ${selectedFormat} color.`;
              } catch {
                status.value = 'Couldn’t copy this color.';
              }
            }}
          >
            <span aria-hidden="true" class={copied.value ? 'color-copy-done' : 'color-copy-icon'} />
          </button>
        </div>

        <div class="dialog-actions color-picker-actions">
          <button type="button" disabled={applying.value} onClick$={() => {
            panel.value?.hidePopover();
            trigger.value?.focus({ preventScroll: true });
          }}>Cancel</button>
          <button type="button" class="primary" disabled={applying.value} onClick$={async () => {
            const popover = panel.value;
            if (applying.value || !popover?.matches(':popover-open')) return;
            const { color, error } = readPendingColor(popover, draft.value, hsv.value);
            if (error) {
              status.value = error;
              return;
            }
            applying.value = true;
            try {
              if (await props.onChange$(color, beginGesture())) {
                popover.hidePopover();
                trigger.value?.focus({ preventScroll: true });
              } else status.value = 'Couldn’t apply this color.';
            } finally {
              applying.value = false;
            }
          }}>Apply</button>
        </div>
        <span class={copied.value || !status.value ? 'visually-hidden' : 'color-picker-status'} role="status">
          {status.value}
        </span>
      </div>
    </div>
  );
});
