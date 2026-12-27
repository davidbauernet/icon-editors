import { $, component$, sync$, useSignal, useTask$, type QRL } from '@qwik.dev/core';
import { clamp, readHexInput } from '~/lib/color';
import { readCssColorInput } from './cssColorInput';

interface ColorFieldProps {
  label: string;
  value: string;
  cssColor?: string;
  prefix?: string;
  name?: string;
  revision?: number;
  max?: number;
  integer?: boolean;
  step?: number;
  onCommit$: QRL<(value: string) => void | Promise<void>>;
}

export function readColorField(el: HTMLInputElement): string | null {
  const text = el.value.trim();
  if (el.dataset.cssColor) return readCssColorInput(text, el.dataset.cssColor);
  if (el.dataset.max === undefined) return readHexInput(text);
  const number = Number(text);
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) || !Number.isFinite(number)) return null;
  return String(clamp(el.dataset.integer !== undefined ? Math.round(number) : number, 0, Number(el.dataset.max)));
}

export const ColorField = component$<ColorFieldProps>((props) => {
  const input = useSignal<HTMLInputElement>();
  const error = useSignal(false);
  const errorMessage = props.cssColor ? 'Enter a valid CSS color.' :
    props.max === undefined ? 'Enter six hex digits.' : 'Enter a number.';
  useTask$(({ track }) => {
    track(() => props.revision);
    const value = track(() => props.value);
    error.value = false;
    if (input.value) {
      input.value.value = value;
      input.value.setCustomValidity('');
    }
  });

  const commit = $(async (el: HTMLInputElement) => {
    const typed = el.value;
    if (typed === props.value) return;
    const next = readColorField(el);
    if (next === null) {
      error.value = true;
      el.setCustomValidity(errorMessage);
      return;
    }
    error.value = false;
    el.setCustomValidity('');
    await props.onCommit$(next);
    if (el.value === typed) el.value = props.value;
  });

  return (
    <span class={props.prefix ? 'color-field color-field-channel' : 'color-field'}>
      {props.prefix && <span class="color-channel-prefix" aria-hidden="true">{props.prefix}</span>}
      <input
        ref={input}
        type="text"
        name={props.name}
        aria-label={props.label}
        aria-description={props.cssColor ? 'Enter a hex code, RGB, HSL, OKLCH or a CSS color name.' : undefined}
        title={props.cssColor ? 'Enter a hex code, RGB, HSL, OKLCH or a CSS color name.' : undefined}
        aria-invalid={error.value || undefined}
        value={props.value}
        inputMode={props.max === undefined ? 'text' : 'decimal'}
        spellcheck={false}
        autoComplete="off"
        data-color-value={props.value}
        data-css-color={props.cssColor}
        data-max={props.max}
        data-integer={props.integer ? 'true' : undefined}
        data-step={props.step}
        onInput$={(_, el) => {
          error.value = false;
          el.setCustomValidity('');
        }}
        onChange$={(_, el) => commit(el)}
        onKeyDown$={[sync$((event: KeyboardEvent, el: HTMLInputElement) => {
          if (!event.isComposing && (event.key === 'Enter' || (el.dataset.step &&
              (event.key === 'ArrowUp' || event.key === 'ArrowDown')))) event.preventDefault();
        }), $((event: KeyboardEvent, el: HTMLInputElement) => {
          if (event.isComposing) return;
          if (event.key === 'Enter') return commit(el);
          if (props.step === undefined || props.max === undefined) return;
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          const current = Number(el.value.trim() || props.value);
          const direction = event.key === 'ArrowUp' ? 1 : -1;
          el.value = String((Number.isFinite(current) ? current : Number(props.value)) + direction * props.step);
          return commit(el);
        })]}
      />
      {error.value && (
        <span class="color-field-error" role="alert">
          {errorMessage}
        </span>
      )}
    </span>
  );
});
