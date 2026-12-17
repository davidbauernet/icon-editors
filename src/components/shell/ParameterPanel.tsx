import { component$, type QRL } from '@qwik.dev/core';
import { getDesign } from '~/designs';
import { AngleDial } from '~/designs/flower-icon/controls/AngleDial';
import { ProfileEditor } from '~/designs/flower-icon/controls/ProfileEditor';
import { SuperPetalViewer } from '~/designs/flower-icon/controls/SuperPetalViewer';
import { TransitionGraph } from '~/designs/flower-icon/controls/TransitionGraph';
import type { FlowerIconParams } from '~/designs/flower-icon/geometry';
import '~/designs/flower-icon/styles.css';
import { computeBounds } from '~/lib/io';
import type {
  LimitsMap,
  NumberParameter,
  ParamRecord,
  ParameterDef,
  SectionDef,
} from '~/lib/types';
import type { SnapBypassSignal } from './snapBypass';

export interface ParameterPanelProps {
  designId: string;
  snapBypass: SnapBypassSignal;
  values: ParamRecord;
  extraState: ParamRecord;
  limits: LimitsMap;
  highlightedPair: number | null;
  onChangeParam$: QRL<(key: string, value: unknown, historyTag?: string) => void>;
  onBatchChange$: QRL<(changes: ParamRecord, historyTag?: string) => void>;
  onUpdateExtra$: QRL<(nextExtra: ParamRecord) => void>;
  onHighlightPair$: QRL<(pairIndex: number | null) => void>;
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
    highlightedPair,
    onChangeParam$,
    onUpdateExtra$,
    onHighlightPair$,
    onHoverHelp$,
  }) => {
    const design = getDesign(designId);
    if (!design) return null;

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
                  onInput$={(_, el) => {
                    const num = el.valueAsNumber;
                    if (el.validity.valid && Number.isFinite(num)) {
                      onChangeParam$(paramKey, num, paramKey);
                    }
                  }}
                  onChange$={(_, el) => {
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
                    onChangeParam$(paramKey, Number(el.value), paramKey);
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
            onInput$={(_, el) => {
              const num = Number(el.value);
              if (Number.isFinite(num)) {
                onChangeParam$(paramKey, num, paramKey);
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
                    onChange$={() => {
                      if (!disabled) onChangeParam$(paramKey, val);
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
          <label
            key={paramKey}
            class="color-control option-group"
            onMouseEnter$={() => onHoverHelp$(paramKey)}
            onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            onFocusIn$={() => onHoverHelp$(paramKey)}
            onFocusOut$={() => onHoverHelp$(paramKey, false)}
          >
            <span>{param.label}</span>
            <input
              type="color"
              value={String(values[paramKey])}
              onInput$={(_, el) => onChangeParam$(paramKey, el.value, paramKey)}
            />
          </label>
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

      if (param.type === 'custom') {
        if (param.widget === 'flower-angle-dial') {
          return (
            <div
              key={paramKey}
              onMouseEnter$={() => onHoverHelp$(paramKey)}
              onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            >
              <AngleDial
                snapBypass={snapBypass}
                values={values as FlowerIconParams}
                highlightedPair={highlightedPair}
                onChange$={(next, tag) => onChangeParam$(paramKey, next, tag)}
                onHighlightPair$={onHighlightPair$}
              />
            </div>
          );
        }
        if (param.widget === 'flower-profile-editor') {
          return (
            <div
              key={paramKey}
              onMouseEnter$={() => onHoverHelp$(paramKey)}
              onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            >
              <ProfileEditor
                snapBypass={snapBypass}
                values={values as FlowerIconParams}
                lockedRatios={(extraState.lockedProfileRatios ?? {}) as Record<string, number[]>}
                onChangeKeyframes$={(next, tag) =>
                  onChangeParam$(paramKey, next, tag)
                }
                onChangeLocks$={(nextLocks) =>
                  onUpdateExtra$({ ...extraState, lockedProfileRatios: nextLocks })
                }
              />
            </div>
          );
        }
        if (param.widget === 'flower-transition-graph') {
          return (
            <div
              key={paramKey}
              onMouseEnter$={() => onHoverHelp$(paramKey)}
              onMouseLeave$={() => onHoverHelp$(paramKey, false)}
            >
              <TransitionGraph
                snapBypass={snapBypass}
                values={values as FlowerIconParams}
                highlightedPair={highlightedPair}
                onChange$={(next, tag) => onChangeParam$(paramKey, next, tag)}
                onHighlightPair$={onHighlightPair$}
              />
            </div>
          );
        }
      }

      return null;
    };

    const renderSection = (section: SectionDef) => {
      const extra =
        section.extraId && design.getSectionExtra
          ? design.getSectionExtra(section.extraId, values)
          : null;

      return (
        <section key={section.label} class="parameter-section">
          <h3>{section.label}</h3>
          {section.widget === 'flower-super-petal' ? (
            <div
              onMouseEnter$={() => onHoverHelp$('superPetal')}
              onMouseLeave$={() => onHoverHelp$('superPetal', false)}
            >
              <SuperPetalViewer
                values={values as FlowerIconParams}
                highlightedPair={highlightedPair}
                onHighlightPair$={onHighlightPair$}
              />
            </div>
          ) : (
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
