import { $, component$, useSignal, type QRL } from '@qwik.dev/core';
import { roundNumber } from '~/lib/svg';
import {
  bearingLimits,
  currentPetalBearings,
  isAxialEven,
  petalSlots,
  type StickerIconParams,
} from '../geometry';

export interface AngleDialProps {
  values: StickerIconParams;
  onChange$: QRL<(next: StickerIconParams['angleDistribution'], tag?: string) => void>;
}

export const AngleDial = component$<AngleDialProps>(({ values, onChange$ }) => {
  const bearings = currentPetalBearings(values);
  const axial = isAxialEven(values);
  const movableCount = axial ? bearings.length - 1 : bearings.length;
  const selectedIndex = useSignal(0);
  const draggingIndex = useSignal<number | null>(null);

  const safeIndex = Math.min(selectedIndex.value, Math.max(0, movableCount - 1));
  const [minAngle, maxAngle] =
    movableCount > 0
      ? bearingLimits(values.numPetals, bearings, safeIndex, axial)
      : [0, 180];

  const updateBearing = $((index: number, rawAngle: number, tag = 'angleDistribution') => {
    const current = currentPetalBearings(values);
    const isAx = isAxialEven(values);
    const [lo, hi] = bearingLimits(values.numPetals, current, index, isAx);
    const nextAngle = Math.max(lo, Math.min(hi, roundNumber(rawAngle)));
    const nextBearings = current.map((b, i) => (i === index ? nextAngle : b));
    onChange$({ count: values.numPetals, bearings: nextBearings }, tag);
  });

  const handleResetEven = $(() => {
    const isAx = isAxialEven(values);
    const base = isAx ? 180 : (bearings.at(-1) ?? 110);
    const slots = petalSlots(values.numPetals, isAx);
    const evenBearings = slots.map((slot) => roundNumber(slot * base));
    onChange$({ count: values.numPetals, bearings: evenBearings });
  });

  const cx = 130;
  const cy = 110;
  const radius = 78;

  const angleFromPointer = (clientX: number, clientY: number, el: SVGSVGElement) => {
    const rect = el.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 260 - cx;
    const y = ((clientY - rect.top) / rect.height) * 220 - cy;
    // 0° is upright (0, -1), increasing clockwise toward (0, +1) = 180°
    const rad = Math.atan2(Math.abs(x), -y);
    return (rad * 180) / Math.PI;
  };

  return (
    <div class="sticker-widget">
      <div class="sticker-widget-header">
        <span>Petal bearings</span>
        <button type="button" class="text-button" onClick$={handleResetEven}>
          Even spacing
        </button>
      </div>

      <svg
        class="sticker-dial-svg"
        viewBox="0 0 260 220"
        onPointerMove$={(event, el) => {
          if (draggingIndex.value === null) return;
          const deg = angleFromPointer(event.clientX, event.clientY, el);
          const snapped = event.ctrlKey || event.metaKey ? deg : Math.round(deg * 2) / 2;
          updateBearing(draggingIndex.value, snapped, `bearing-${draggingIndex.value}`);
        }}
        onPointerUp$={() => {
          draggingIndex.value = null;
        }}
      >
        <circle cx={cx} cy={cy} r={radius} class="sticker-dial-ring" />
        <line x1={cx} y1={cy - radius - 10} x2={cx} y2={cy + radius + 10} class="axis" />
        <line x1={cx - radius - 10} y1={cy} x2={cx + radius + 10} y2={cy} class="axis" />

        {/* Upright petal indicator if odd or axial */}
        {(values.numPetals % 2 === 1 || axial) && (
          <line x1={cx} y1={cy} x2={cx} y2={cy - radius} class="sticker-dial-spoke is-fixed" />
        )}

        {bearings.map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const px = cx + radius * Math.sin(rad);
          const py = cy - radius * Math.cos(rad);
          const mx = cx - radius * Math.sin(rad);
          const isFixed = axial && idx === bearings.length - 1;
          const isSelected = idx === safeIndex && !isFixed;
          return (
            <g key={idx}>
              <line x1={cx} y1={cy} x2={px} y2={py} class={isSelected ? 'sticker-dial-spoke is-active' : 'sticker-dial-spoke'} />
              {!isFixed && (
                <line x1={cx} y1={cy} x2={mx} y2={py} class="sticker-dial-spoke is-mirror" />
              )}
              <circle
                cx={px}
                cy={py}
                r={isSelected ? 7 : 5.5}
                class={
                  isFixed
                    ? 'sticker-dial-pin is-fixed'
                    : isSelected
                      ? 'sticker-dial-pin is-active'
                      : 'sticker-dial-pin'
                }
                onPointerDown$={(event, el) => {
                  if (isFixed) return;
                  selectedIndex.value = idx;
                  draggingIndex.value = idx;
                  el.closest('svg')?.setPointerCapture(event.pointerId);
                }}
              />
            </g>
          );
        })}
      </svg>

      {movableCount > 0 && (
        <div class="sticker-widget-row">
          <label class="select-control">
            <span>Pair</span>
            <select
              value={String(safeIndex)}
              onChange$={(_, el) => {
                selectedIndex.value = Number(el.value);
              }}
            >
              {Array.from({ length: movableCount }, (_, idx) => (
                <option key={idx} value={String(idx)}>
                  {idx === movableCount - 1 && !axial
                    ? `Base (${bearings[idx].toFixed(1)}°)`
                    : `Pair ${idx + 1} (${bearings[idx].toFixed(1)}°)`}
                </option>
              ))}
            </select>
          </label>
          <div class="number">
            <input
              type="number"
              min={minAngle}
              max={maxAngle}
              step={0.1}
              aria-label="Selected pair bearing"
              value={bearings[safeIndex]}
              onInput$={(_, el) => {
                const v = Number(el.value);
                if (Number.isFinite(v)) {
                  updateBearing(safeIndex, v, `bearing-${safeIndex}`);
                }
              }}
            />
            <span aria-hidden="true">°</span>
          </div>
        </div>
      )}
    </div>
  );
});
