import { component$, type QRL, type Signal } from '@qwik.dev/core';
import { getDesign } from '~/designs';
import { widgets, type WidgetProps } from '~/designs/widgets';
import { rangeGestureHandlers, rangeTag } from './rangeGesture';
import { ColorPicker, type ColorPreview } from './ColorPicker';
import { computeBounds } from '~/lib/io';
import type {
  LimitsMap,
  NumberParameter,
  ParameterDef,
  SectionDef,
} from '~/lib/types';

export interface ParameterPanelProps extends Omit<WidgetProps, 'paramKey'> {
  designId: string;
  limits: LimitsMap;
  colorPreview: Signal<ColorPreview | undefined>;
  onHoverHelp$: QRL<(key: string, active?: boolean) => void>;
}

function formatNumberInput(value: number, step: number): string {
  const decimals = String(step).includes('.')
    ? String(step).split('.')[1].length
    : 0;
  return Number.isFinite(value)
    ? String(Number(value.toFixed(Math.max(decimals, 2))))
    : '';
}

export const ParameterPanel = component$<ParameterPanelProps>(
  ({
    designId,
    snapBypass,
    values,
    extraState,
    limits,
    colorPreview,
    highlightTarget,
    onChangeParam$,
    onHighlight$,
    onHoverHelp$,
  }) => {
    const design = getDesign(designId);
    if (!design) return null;

    const renderWidget = (name: string, paramKey = name) => {
      const Widget = widgets[name];
      if (!Widget) throw new Error(`Unknown editor widget: ${name}`);
      return (
        <div
          key={paramKey}
          onMouseEnter$={() => onHoverHelp$(paramKey)}
          onMouseLeave$={() => onHoverHelp$(paramKey, false)}
        >
          <Widget
            paramKey={paramKey}
            snapBypass={snapBypass}
            values={values}
            extraState={extraState}
            highlightTarget={highlightTarget}
            onChangeParam$={onChangeParam$}
            onHighlight$={onHighlight$}
          />
        </div>
      );
    };

    const renderNumber = (param: NumberParameter) => {
      const paramKey = param.key;
      const { min, max } = computeBounds(param, limits);
      const current = Number(values[paramKey]);
      const disabled = min >= max || Boolean(param.isDisabled?.(values));

      return (
        <div
          key={paramKey}
          class={{ control: true, 'is-disabled': disabled }}
          onMouseEnter$={() => onHoverHelp$(paramKey)}
          onMouseLeave$={() => onHoverHelp$(paramKey, false)}
          onFocusIn$={() => onHoverHelp$(paramKey)}
          onFocusOut$={(event, el) => {
            if (!el.contains(event.relatedTarget as Node | null)) onHoverHelp$(paramKey, false);
          }}
        >
          <div class="control-top">
            <label for={`param-${paramKey}`}>{param.label}</label>
            {param.readoutOnly ? (
              <span class="control-readout">
                {param.formatReadout
                  ? param.formatReadout(current)
                  : `${current}${param.unit ? ` ${param.unit}` : ''}`}
              </span>
            ) : (
              <div class="number">
                <input
                  id={`param-${paramKey}-num`}
                  type="number"
                  min={min}
                  max={max}
                  step={param.step}
                  disabled={disabled}
                  aria-label={param.label}
                  value={formatNumberInput(current, param.step)}
                  onInput$={async (_, el) => {
                    const num = el.valueAsNumber;
                    if (el.validity.valid && Number.isFinite(num)) {
                      if (!await onChangeParam$(paramKey, num, paramKey)) el.value = String(current);
                    }
                  }}
                  onChange$={async (_, el) => {
                    const step = Number(el.step);
                    const num = el.valueAsNumber;
                    if (!Number.isFinite(num)) {
                      el.value = formatNumberInput(Number(values[paramKey]), step);
                      return;
                    }
                    if (el.validity.valid) return;

                    const nearestStep = Math.round((num - min) / step + 1e-8);
                    const next = Math.min(max, Math.max(min, min + nearestStep * step));
                    el.value = formatNumberInput(next, step);
                    if (!await onChangeParam$(paramKey, Number(el.value), paramKey)) el.value = String(current);
                  }}
                />
                {param.unit && <span aria-hidden="true">{param.unit}</span>}
              </div>
            )}
          </div>
          <input
            id={`param-${paramKey}`}
            type="range"
            min={min}
            max={max}
            step={param.step}
            disabled={disabled}
            value={current}
            {...rangeGestureHandlers}
            onInput$={async (_, el) => {
              const num = Number(el.value);
              if (Number.isFinite(num) && !await onChangeParam$(paramKey, num, rangeTag(el, paramKey))) {
                el.value = String(current);
              }
            }}
          />
          {param.hint && <p class="hint">{param.hint}</p>}
        </div>
      );
    };

    const renderParameter = (param: ParameterDef) => {
      if (param.type === 'number') {
        return renderNumber(param);
      }

      const paramKey = param.key;

      if (param.type === 'choice') {
        const disabled = param.isDisabled ? param.isDisabled(values) : false;
        const current = String(values[paramKey]);
        const hintId = `param-${paramKey}-hint`;
        return (
          <div
            key={paramKey}
            class={param.hideLabel ? 'option-group' : 'option-group option-row'}
            role="radiogroup"
            aria-label={param.label}
            aria-describedby={param.hint ? hintId : undefined}
            aria-disabled={disabled ? 'true' : undefined}
            onMouseEnter$={() => onHoverHelp$(paramKey)}
            onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            onFocusIn$={() => onHoverHelp$(paramKey)}
            onFocusOut$={(event, el) => {
              if (!el.contains(event.relatedTarget as Node | null)) onHoverHelp$(paramKey, false);
            }}
          >
            {!param.hideLabel && <span>{param.label}</span>}
            <div class="segmented-control">
              {Object.entries(param.options).map(([val, label]) => (
                <label key={val}>
                  <input
                    type="radio"
                    name={`choice-${designId}-${paramKey}`}
                    value={val}
                    checked={current === val}
                    disabled={disabled}
                    onChange$={async (_, el) => {
                      if (!disabled && !await onChangeParam$(paramKey, val)) {
                        const group = el.closest('[role="radiogroup"]');
                        group?.querySelectorAll<HTMLInputElement>('input').forEach((radio) => {
                          radio.checked = radio.value === current;
                        });
                      }
                    }}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {param.hint && <p class="hint" id={hintId}>{param.hint}</p>}
          </div>
        );
      }

      if (param.type === 'color') {
        return (
          <div
            key={paramKey}
            class="color-control option-group"
            onMouseEnter$={() => onHoverHelp$(paramKey)}
            onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            onFocusIn$={() => onHoverHelp$(paramKey)}
            onFocusOut$={(event, el) => {
              if (!el.contains(event.relatedTarget as Node | null)) onHoverHelp$(paramKey, false);
            }}
          >
            <span>{param.label}</span>
            <ColorPicker
              paramKey={paramKey}
              label={param.label}
              value={String(values[paramKey])}
              preview={colorPreview}
              onChange$={(value, tag) => onChangeParam$(paramKey, value, tag)}
            />
          </div>
        );
      }

      if (param.type === 'checkbox') {
        return (
          <label
            key={paramKey}
            class="checkbox-control"
            onMouseEnter$={() => onHoverHelp$(paramKey)}
            onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            onFocusIn$={() => onHoverHelp$(paramKey)}
            onFocusOut$={() => onHoverHelp$(paramKey, false)}
          >
            <span>{param.label}</span>
            <input
              type="checkbox"
              checked={Boolean(values[paramKey])}
              onChange$={(_, el) => onChangeParam$(paramKey, el.checked)}
            />
          </label>
        );
      }

      return renderWidget(param.widget, paramKey);
    };

    const renderSection = (section: SectionDef) => {
      const extra =
        section.extraId && design.getSectionExtra
          ? design.getSectionExtra(section.extraId, values)
          : null;

      return (
        <section key={section.label} class="parameter-section">
          <h3>{section.label}</h3>
          {section.widget ? renderWidget(section.widget) : (
            <div class={section.inline ? 'inline-controls' : undefined}>
              {section.parameters.map((param) => renderParameter(param))}
            </div>
          )}
          {extra && (
            <details class="section-details">
              <summary>{extra.summary}</summary>
              <dl class="measurements">
                {extra.measurements.map((item) => (
                  <>
                    <dt key={`${item.label}-dt`}>{item.label}</dt>
                    <dd key={`${item.label}-dd`}>{item.value}</dd>
                  </>
                ))}
              </dl>
            </details>
          )}
        </section>
      );
    };

    return <>{design.sections.map((section) => renderSection(section))}</>;
  }
);
