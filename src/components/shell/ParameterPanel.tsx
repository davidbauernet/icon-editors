import { component$, type QRL } from '@qwik.dev/core';
import { AngleDial } from '~/designs/sticker-icon-study/controls/AngleDial';
import { ProfileEditor } from '~/designs/sticker-icon-study/controls/ProfileEditor';
import { TransitionGraph } from '~/designs/sticker-icon-study/controls/TransitionGraph';
import type { StickerIconParams } from '~/designs/sticker-icon-study/geometry';
import '~/designs/sticker-icon-study/styles.css';
import { computeBounds } from '~/lib/io';
import type {
  IconDesign,
  LimitsMap,
  NumberParameter,
  ParamRecord,
  ParameterDef,
  SectionDef,
} from '~/lib/types';

export interface ParameterPanelProps {
  design: IconDesign;
  values: ParamRecord;
  extraState: ParamRecord;
  limits: LimitsMap;
  onChangeParam$: QRL<(key: string, value: unknown, historyTag?: string) => void>;
  onBatchChange$: QRL<(changes: ParamRecord, historyTag?: string) => void>;
  onUpdateExtra$: QRL<(nextExtra: ParamRecord) => void>;
  onHoverHelp$: QRL<(key: string | null) => void>;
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
    design,
    values,
    extraState,
    limits,
    onChangeParam$,
    onUpdateExtra$,
    onHoverHelp$,
  }) => {
    const renderNumber = (param: NumberParameter) => {
      const { min, max } = computeBounds(param, limits);
      const current = Number(values[param.key]);
      const disabled = min >= max;

      return (
        <div
          key={param.key}
          class="control"
          onMouseEnter$={() => onHoverHelp$(param.key)}
          onMouseLeave$={() => onHoverHelp$(null)}
          onFocusIn$={() => onHoverHelp$(param.key)}
          onFocusOut$={() => onHoverHelp$(null)}
        >
          <div class="control-top">
            <label for={`param-${param.key}`}>{param.label}</label>
            {param.readoutOnly ? (
              <span class="control-readout">
                {param.formatReadout
                  ? param.formatReadout(current)
                  : `${current}${param.unit ? ` ${param.unit}` : ''}`}
              </span>
            ) : (
              <div class="number">
                <input
                  id={`param-${param.key}-num`}
                  type="number"
                  min={min}
                  max={max}
                  step={param.step}
                  disabled={disabled}
                  aria-label={param.label}
                  value={formatNumberInput(current, param.step)}
                  onInput$={(_, el) => {
                    const num = Number(el.value);
                    if (!Number.isFinite(num)) return;
                    if (num < min - 1e-8 || num > max + 1e-8) return;
                    onChangeParam$(param.key, num, param.key);
                  }}
                />
                {param.unit && <span aria-hidden="true">{param.unit}</span>}
              </div>
            )}
          </div>
          <input
            id={`param-${param.key}`}
            type="range"
            min={min}
            max={max}
            step={param.step}
            disabled={disabled}
            value={current}
            onInput$={(_, el) => {
              const num = Number(el.value);
              if (Number.isFinite(num)) {
                onChangeParam$(param.key, num, param.key);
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

      if (param.type === 'choice') {
        const disabled = param.isDisabled ? param.isDisabled(values) : false;
        const current = String(values[param.key]);
        return (
          <div
            key={param.key}
            class={param.hideLabel ? 'option-group' : 'option-group option-row'}
            role="radiogroup"
            aria-label={param.label}
            aria-disabled={disabled ? 'true' : undefined}
            onMouseEnter$={() => onHoverHelp$(param.key)}
            onMouseLeave$={() => onHoverHelp$(null)}
          >
            {!param.hideLabel && <span>{param.label}</span>}
            <div class="segmented-control">
              {Object.entries(param.options).map(([val, label]) => (
                <label key={val}>
                  <input
                    type="radio"
                    name={`choice-${design.id}-${param.key}`}
                    value={val}
                    checked={current === val}
                    disabled={disabled}
                    onChange$={() => {
                      if (!disabled) onChangeParam$(param.key, val);
                    }}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        );
      }

      if (param.type === 'color') {
        return (
          <label
            key={param.key}
            class="color-control option-group"
            onMouseEnter$={() => onHoverHelp$(param.key)}
            onMouseLeave$={() => onHoverHelp$(null)}
          >
            <span>{param.label}</span>
            <input
              type="color"
              value={String(values[param.key])}
              onInput$={(_, el) => onChangeParam$(param.key, el.value, param.key)}
            />
          </label>
        );
      }

      if (param.type === 'checkbox') {
        return (
          <label
            key={param.key}
            class="checkbox-control"
            onMouseEnter$={() => onHoverHelp$(param.key)}
            onMouseLeave$={() => onHoverHelp$(null)}
          >
            <span>{param.label}</span>
            <input
              type="checkbox"
              checked={Boolean(values[param.key])}
              onChange$={(_, el) => onChangeParam$(param.key, el.checked)}
            />
          </label>
        );
      }

      if (param.type === 'custom') {
        if (param.widget === 'sticker-angle-dial') {
          return (
            <div
              key={param.key}
              onMouseEnter$={() => onHoverHelp$(param.key)}
              onMouseLeave$={() => onHoverHelp$(null)}
            >
              <AngleDial
                values={values as StickerIconParams}
                onChange$={(next, tag) => onChangeParam$(param.key, next, tag)}
              />
            </div>
          );
        }
        if (param.widget === 'sticker-profile-editor') {
          return (
            <div
              key={param.key}
              onMouseEnter$={() => onHoverHelp$(param.key)}
              onMouseLeave$={() => onHoverHelp$(null)}
            >
              <ProfileEditor
                values={values as StickerIconParams}
                lockedRatios={(extraState.lockedProfileRatios ?? {}) as Record<string, number[]>}
                onChangeKeyframes$={(next, tag) =>
                  onChangeParam$(param.key, next, tag)
                }
                onChangeLocks$={(nextLocks) =>
                  onUpdateExtra$({ ...extraState, lockedProfileRatios: nextLocks })
                }
              />
            </div>
          );
        }
        if (param.widget === 'sticker-transition-graph') {
          return (
            <div
              key={param.key}
              onMouseEnter$={() => onHoverHelp$(param.key)}
              onMouseLeave$={() => onHoverHelp$(null)}
            >
              <TransitionGraph
                values={values as StickerIconParams}
                onChange$={(next, tag) => onChangeParam$(param.key, next, tag)}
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
          <div class={section.inline ? 'inline-controls' : undefined}>
            {section.parameters.map((param) => renderParameter(param))}
          </div>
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
