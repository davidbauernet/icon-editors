import {
  component$,
  noSerialize,
  useSignal,
  useVisibleTask$,
  type NoSerialize,
  type QRL,
} from '@qwik.dev/core';
import {
  startSnapBypassDrag,
  type SnapBypassDrag,
  type SnapBypassSignal,
} from '~/components/shell/snapBypass';
import { roundNumber } from '~/lib/svg';
import {
  bearingLimits,
  currentPetalBearings,
  firstBearingMinimum,
  isAxialDistribution,
  isAxialEven,
  maxBaseBearing,
  minPetalGap,
  petalPath,
  petalSlots,
  sampleSpacingCurve,
  spacingCurve,
  svgPoint,
  unplacedPetals,
  type AngleDistribution,
  type FlowerIconParams,
} from '../geometry';
import { domSvgNode } from './domSvg';

export interface AngleDialProps {
  snapBypass: SnapBypassSignal;
  values: FlowerIconParams;
  highlightedPair: number | null;
  onChange$: QRL<(next: AngleDistribution, tag?: string) => void>;
  onHighlightPair$: QRL<(pairIndex: number | null) => void>;
}

const dialPinHitRadius = 13;
const dialPinOuterRadius = 5.75;
const dialSpokeSnapDegrees = 2.5;

function spokeBearings(count: number, axial = false): number[] {
  const step = 360 / count;
  const first = count % 2 || axial ? step : step / 2;
  const length =
    axial && count % 2 === 0 ? count / 2 - 1 : Math.floor(count / 2);
  return Array.from({ length }, (_, index) => roundNumber(first + index * step));
}

function spacingOffsetSamples(
  curve: ReturnType<typeof spacingCurve>,
  base: number,
  radius: number
) {
  const radialScale = 0.7;
  const arcLength = (radius * base * Math.PI) / 180;
  const barSpacing = 3.6;
  const sampleCount = Math.max(6, Math.round(arcLength / barSpacing));
  return Array.from({ length: sampleCount + 1 }, (_, index) => {
    const slot = index / sampleCount;
    const angle = slot * base;
    const radians = (angle * Math.PI) / 180;
    return {
      x: -Math.sin(radians),
      y: -Math.cos(radians),
      offset: (sampleSpacingCurve(curve, slot) - angle) * radialScale,
    };
  });
}

function drawSpacingOffsets(
  marks: SVGGElement,
  samples: ReturnType<typeof spacingOffsetSamples>,
  radius: number
) {
  marks.replaceChildren(
    ...samples
      .filter(({ offset }) => Math.abs(offset) > 1e-7)
      .map(({ x, y, offset }) =>
        domSvgNode('line', {
          x1: roundNumber(radius * x),
          y1: roundNumber(radius * y),
          x2: roundNumber((radius + offset) * x),
          y2: roundNumber((radius + offset) * y),
        })
      )
  );
}

function fitAngleDial(dial: SVGSVGElement): number {
  const rect = dial.getBoundingClientRect();
  if (!rect.width || !rect.height) return 154;
  const contentWidth = dial.parentElement?.getBoundingClientRect().width || rect.width;
  const unitsPerPixel = 298 / 260;
  const halfWidth = (rect.width * unitsPerPixel) / 2;
  const halfHeight = (rect.height * unitsPerPixel) / 2;
  const contentHalfWidth = (contentWidth * unitsPerPixel) / 2;
  const radius = Math.max(
    0,
    Math.min(contentHalfWidth, halfHeight - 1) - dialPinOuterRadius
  );
  dial.setAttribute(
    'viewBox',
    `${-halfWidth} ${-halfHeight} ${2 * halfWidth} ${2 * halfHeight}`
  );
  return radius;
}

interface AngleDialController {
  update: (nextValues: FlowerIconParams, nextHighlight: number | null) => void;
  destroy: () => void;
}

export const AngleDial = component$<AngleDialProps>(
  ({ snapBypass, values, highlightedPair, onChange$, onHighlightPair$ }) => {
    const hostRef = useSignal<HTMLDivElement>();
    const ctrlRef = useSignal<NoSerialize<AngleDialController>>();

    useVisibleTask$(({ cleanup }) => {
      const host = hostRef.value;
      if (!host) return;

      const dial = host.querySelector('.angle-dial') as SVGSVGElement;
      const ring = dial.querySelector('.angle-dial-ring') as SVGCircleElement;
      const spokes = dial.querySelector('.angle-dial-spokes') as SVGPathElement;
      const rays = dial.querySelector('.angle-dial-rays') as SVGGElement;
      const previewLayer = dial.querySelector('.angle-dial-preview') as SVGGElement;
      const outlines = dial.querySelector('.angle-dial-petals') as SVGGElement;
      const offsetMarks = dial.querySelector('.angle-dial-offset-marks') as SVGGElement;
      const angleArc = dial.querySelector('.angle-dial-arc') as SVGPathElement;
      const handles = dial.querySelector('.angle-dial-handles') as SVGGElement;
      const pair = host.querySelector('#petal-angle-pair') as HTMLSelectElement;
      const input = host.querySelector('#petal-angle-value') as HTMLInputElement;
      const spaceSelectedButton = host.querySelector('#space-selected-petals') as HTMLButtonElement;
      const spaceFanButton = host.querySelector('#space-fan-petals') as HTMLButtonElement;
      const spaceAllButton = host.querySelector('#space-all-petals') as HTMLButtonElement;

      let latestValues: FlowerIconParams = values;
      let latestHighlight: number | null = highlightedPair;
      let displayedCount: number | undefined;
      let displayedMode: boolean | undefined;
      let displayedBearings: number[] = [];
      let displayedSettings: FlowerIconParams | undefined;
      let displayedRadius = 154;
      let selectedPairs = new Set<number>([0]);
      let primaryPair = 0;

      interface DragState {
        snap: SnapBypassDrag;
        id: number;
        settings: FlowerIconParams;
        index: number;
        side: number;
        bearings: number[];
        angle: number;
        startAngle: number;
        pointer: number;
        selection: Set<number>;
        ctrlToggle: boolean;
        collapseOnClick: boolean;
        moved: boolean;
        distribution?: AngleDistribution;
        frame?: number;
      }
      let drag: DragState | undefined;

      function evenSpaceAllBearings(count: number, axial: boolean): number[] {
        const step = 360 / count;
        const half = Math.floor(count / 2);
        if (count % 2 === 1 || axial) {
          return Array.from({ length: half }, (_, index) =>
            roundNumber((index + 1) * step)
          );
        }
        return Array.from({ length: half }, (_, index) =>
          roundNumber((index + 0.5) * step)
        );
      }

      function evenSpaceFanBearings(
        count: number,
        axial: boolean,
        bearings: number[]
      ): number[] {
        const base = axial ? 180 : bearings.at(-1)!;
        return petalSlots(count, axial).map((slot) => roundNumber(base * slot));
      }

      function evenSpaceSelectedBearings(
        count: number,
        axial: boolean,
        bearings: number[],
        selectedSet: Set<number>
      ): number[] {
        const movableCount = axial ? bearings.length - 1 : bearings.length;
        const next = bearings.slice();
        let i = 0;
        while (i < movableCount) {
          if (!selectedSet.has(i)) {
            i++;
            continue;
          }
          let end = i;
          while (end + 1 < movableCount && selectedSet.has(end + 1)) end++;
          const runLength = end - i + 1;
          const topHalf = i === 0 && count % 2 === 0 && !axial;
          const botHalf = end === movableCount - 1 && !axial;
          const topWeight = topHalf ? 0.5 : 1;
          const botWeight = botHalf ? 0.5 : 1;
          const topBound = i > 0 ? bearings[i - 1] : 0;
          const botBound = end < movableCount - 1 ? bearings[end + 1] : 180;
          const totalUnits = topWeight + (runLength - 1) + botWeight;
          const step = (botBound - topBound) / totalUnits;
          for (let k = 0; k < runLength; k++) {
            const target = topBound + (topWeight + k) * step;
            next[i + k] = roundNumber(
              Math.min(
                maxBaseBearing,
                Math.max(firstBearingMinimum(count, axial), target)
              )
            );
          }
          i = end + 1;
        }
        return next;
      }

      function showSpacingPreview(targetBearings: number[] | null) {
        if (!targetBearings || !displayedBearings.length) {
          previewLayer.replaceChildren();
          return;
        }
        const axial = Boolean(displayedMode);
        const movableCount = axial
          ? targetBearings.length - 1
          : targetBearings.length;
        const nodes: SVGElement[] = [];
        for (let index = 0; index < movableCount; index++) {
          if (Math.abs(targetBearings[index] - displayedBearings[index]) < 0.05) {
            continue;
          }
          const rad = (targetBearings[index] * Math.PI) / 180;
          const y = displayedRadius * -Math.cos(rad);
          for (const side of [-1, 1]) {
            const x = side * displayedRadius * Math.sin(rad);
            nodes.push(domSvgNode('path', { d: `M 0 0 L ${x} ${y}` }));
            nodes.push(domSvgNode('circle', { cx: x, cy: y, r: 3.5 }));
          }
        }
        previewLayer.replaceChildren(...nodes);
      }

      function syncPairOptions(
        count: number,
        axial: boolean,
        movableCount: number
      ) {
        const options = Array.from({ length: movableCount }, (_, index) => {
          const label =
            !axial && index === movableCount - 1
              ? 'Base pair'
              : !axial && index === 0 && count % 2 === 0
                ? 'Top pair'
                : `Pair ${index + 1}`;
          return new Option(label, String(index));
        });
        if (selectedPairs.size > 1) {
          const summary = new Option(`${selectedPairs.size} pairs`, 'multi');
          summary.hidden = true;
          summary.disabled = true;
          options.unshift(summary);
        }
        pair.replaceChildren(...options);
        if (selectedPairs.size > 1) pair.value = 'multi';
        else if (movableCount > 0) pair.value = String(primaryPair);
      }

      function showBearings(settings: FlowerIconParams) {
        const count = settings.numPetals;
        const axial = isAxialEven(settings);
        const bearings = currentPetalBearings(settings);
        const movableBearings = axial ? bearings.slice(0, -1) : bearings;
        const movableCount = movableBearings.length;
        const graphCurve = spacingCurve(
          settings.angleDistribution.count === count &&
            isAxialDistribution(settings.angleDistribution) === axial
            ? settings.angleDistribution
            : { count, bearings }
        );
        const radius = fitAngleDial(dial);
        displayedRadius = radius;
        const samples = spacingOffsetSamples(graphCurve, bearings.at(-1)!, radius);
        const pins = movableBearings.map((bearing) => {
          const radians = (bearing * Math.PI) / 180;
          return [Math.sin(radians), -Math.cos(radians)] as [number, number];
        });
        ring.setAttribute('r', String(radius));
        const step = (2 * Math.PI) / count;
        const offset = count % 2 || axial ? 0 : step / 2;
        spokes.setAttribute(
          'd',
          Array.from({ length: count }, (_, index) => {
            const angle = offset + index * step;
            return `M 0 0 L ${svgPoint([radius * Math.sin(angle), -radius * Math.cos(angle)])}`;
          }).join(' ')
        );

        if (displayedCount !== count || displayedMode !== axial) {
          const prevMovableCount = displayedBearings.length
            ? displayedMode
              ? displayedBearings.length - 1
              : displayedBearings.length
            : 0;
          const wasSingleBase =
            !displayedMode &&
            selectedPairs.size === 1 &&
            primaryPair === prevMovableCount - 1 &&
            prevMovableCount > 0;
          const clamped = new Set(
            [...selectedPairs].filter((idx) => idx >= 0 && idx < movableCount)
          );
          if (wasSingleBase && !axial && movableCount > 0) {
            primaryPair = movableCount - 1;
            selectedPairs = new Set([primaryPair]);
          } else if (clamped.size > 0) {
            selectedPairs = clamped;
            if (!selectedPairs.has(primaryPair)) {
              primaryPair = [...selectedPairs].at(-1)!;
            }
          } else if (movableCount > 0) {
            primaryPair = Math.min(Math.max(0, primaryPair), movableCount - 1);
            selectedPairs = new Set([primaryPair]);
          } else {
            selectedPairs = new Set();
            primaryPair = 0;
          }
        }

        syncPairOptions(count, axial, movableCount);
        displayedCount = count;
        displayedMode = axial;
        displayedBearings = bearings;
        displayedSettings = settings;
        const multiSelected = selectedPairs.size > 1;
        pair.disabled = movableCount === 0;
        spaceSelectedButton.disabled =
          movableCount === 0 || selectedPairs.size === 0;
        spaceFanButton.disabled = axial ? movableCount === 0 : movableCount <= 1;
        spaceAllButton.disabled = movableCount === 0;

        if (movableCount === 0 || multiSelected) {
          input.disabled = true;
          input.value = '';
          input.placeholder = '—';
        } else {
          input.disabled = false;
          input.placeholder = '';
          const [min, max] = bearingLimits(count, bearings, primaryPair, axial);
          input.min = String(min);
          input.max = String(max);
          if (document.activeElement !== input) {
            input.value = String(bearings[primaryPair]);
          }
        }

        const petals = unplacedPetals(settings);
        const longest = Math.max(
          ...petals.map(([curve]) => Math.hypot(curve[3][0], curve[3][1]))
        );
        const scale = (radius - 8) / longest;
        const hasTop = count % 2 === 1 || axial;
        const petalNodes: SVGElement[] = [];
        const selectedPetals: SVGElement[] = [];
        for (const [index, curves] of petals.entries()) {
          const pairIdx = index - (hasTop ? 1 : 0);
          const isSelected = selectedPairs.has(pairIdx);
          const isHighlighted = pairIdx === latestHighlight;
          const d = petalPath(curves, settings.cornerJoin);
          const isSingle =
            (hasTop && index === 0) || (axial && index === petals.length - 1);
          const sides = isSingle ? [1] : [-1, 1];
          const nodes = isSelected ? selectedPetals : petalNodes;
          for (const side of sides) {
            nodes.push(
              domSvgNode('path', {
                class: `angle-dial-petal${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}`,
                'data-pair-index': pairIdx,
                d,
                transform: `scale(${side * scale} ${scale})`,
                'stroke-linejoin': settings.cornerJoin,
              })
            );
          }
        }
        outlines.replaceChildren(...petalNodes, ...selectedPetals);

        const rayNodes: SVGElement[] = [];
        const gripNodes: SVGElement[] = [];
        const selectedGrips: SVGElement[] = [];
        angleArc.setAttribute('d', '');
        for (const [index, [dx, dy]] of pins.entries()) {
          const y = radius * dy;
          const isSelected = selectedPairs.has(index);
          const highlight = `${isSelected ? ' is-selected' : ''}${index === latestHighlight ? ' is-highlighted' : ''}`;
          for (const side of [-1, 1]) {
            const x = side * radius * dx;
            if (!multiSelected && index === primaryPair && side === 1) {
              angleArc.setAttribute(
                'd',
                `M 0 ${-radius} A ${radius} ${radius} 0 0 1 ${x} ${y}`
              );
            }
            rayNodes.push(
              domSvgNode('path', {
                class: `angle-dial-ray${highlight}`,
                'data-pair-index': index,
                d: `M 0 0 L ${x} ${y}`,
              })
            );
            const grip = domSvgNode('g', {
              class: `angle-dial-handle${highlight}`,
              'data-angle-pair': index,
              'data-side': side,
              transform: `translate(${x} ${y})`,
            });
            grip.append(
              domSvgNode('circle', { r: dialPinHitRadius, fill: 'transparent' }),
              domSvgNode('circle', { r: 5, class: 'grip' })
            );
            (isSelected ? selectedGrips : gripNodes).push(grip);
          }
        }
        gripNodes.push(
          domSvgNode('circle', {
            cy: -radius,
            r: 3,
            class: hasTop ? 'angle-dial-fixed' : 'angle-dial-reference',
          })
        );
        if (axial) {
          gripNodes.push(
            domSvgNode('circle', { cy: radius, r: 3, class: 'angle-dial-fixed' })
          );
        }
        rays.replaceChildren(...rayNodes);
        handles.replaceChildren(...gripNodes, ...selectedGrips);
        drawSpacingOffsets(offsetMarks, samples, radius);
      }

      function selectedRunBounds(
        bearings: number[],
        selectedSet: Set<number>,
        index: number,
        movableCount: number
      ) {
        let start = index;
        while (start > 0 && selectedSet.has(start - 1)) start--;
        let end = index;
        while (end + 1 < movableCount && selectedSet.has(end + 1)) end++;
        const topBound = start > 0 ? bearings[start - 1] : 0;
        const botBound = end < movableCount - 1 ? bearings[end + 1] : 180;
        return { start, end, topBound, botBound };
      }

      function selectedDragLimits(
        count: number,
        reference: number[],
        index: number,
        selectedSet: Set<number>,
        axial: boolean
      ): [number, number] {
        const movableCount = axial ? reference.length - 1 : reference.length;
        const upperLimit = axial
          ? roundNumber(180 - minPetalGap)
          : maxBaseBearing;
        const { start, end, topBound, botBound } = selectedRunBounds(
          reference,
          selectedSet,
          index,
          movableCount
        );
        const bDrag = reference[index];
        const upSpan = bDrag - topBound;
        const downSpan = botBound - bDrag;

        const lowerLimitStart =
          start === 0
            ? firstBearingMinimum(count, axial)
            : roundNumber(reference[start - 1] + minPetalGap);
        let minAngle =
          topBound +
          ((lowerLimitStart - topBound) * upSpan) / (reference[start] - topBound);
        for (let i = start + 1; i <= index; i++) {
          minAngle = Math.max(
            minAngle,
            topBound + (minPetalGap * upSpan) / (reference[i] - reference[i - 1])
          );
        }

        const upperLimitEnd =
          end === movableCount - 1
            ? upperLimit
            : roundNumber(reference[end + 1] - minPetalGap);
        let maxAngle =
          botBound -
          ((botBound - upperLimitEnd) * downSpan) / (botBound - reference[end]);
        for (let i = index; i < end; i++) {
          maxAngle = Math.min(
            maxAngle,
            botBound -
              (minPetalGap * downSpan) / (reference[i + 1] - reference[i])
          );
        }

        return [
          Math.min(bDrag, roundNumber(minAngle)),
          Math.max(bDrag, roundNumber(maxAngle)),
        ];
      }

      function editedDistribution(
        count: number,
        bearings: number[],
        index: number,
        angle: number,
        activeSelection?: Set<number>
      ): AngleDistribution {
        const axial = count % 2 === 0 && bearings.at(-1) === 180;
        if (
          activeSelection &&
          activeSelection.size > 1 &&
          activeSelection.has(index)
        ) {
          const movableCount = axial ? bearings.length - 1 : bearings.length;
          const upperLimit = axial
            ? roundNumber(180 - minPetalGap)
            : maxBaseBearing;
          const [minAngle, maxAngle] = selectedDragLimits(
            count,
            bearings,
            index,
            activeSelection,
            axial
          );
          const target = Math.max(minAngle, Math.min(maxAngle, roundNumber(angle)));
          const { start, end, topBound, botBound } = selectedRunBounds(
            bearings,
            activeSelection,
            index,
            movableCount
          );
          const sUp = (target - topBound) / (bearings[index] - topBound);
          const sDown = (botBound - target) / (botBound - bearings[index]);
          const next = bearings.slice();
          for (let i = start; i <= end; i++) {
            if (i < index)
              next[i] = roundNumber(topBound + (bearings[i] - topBound) * sUp);
            else if (i === index) next[i] = target;
            else
              next[i] = roundNumber(botBound - (botBound - bearings[i]) * sDown);
          }
          if (target !== bearings[index]) {
            let cursor = 0;
            while (cursor < movableCount) {
              if (
                !activeSelection.has(cursor) ||
                (cursor >= start && cursor <= end)
              ) {
                cursor++;
                continue;
              }
              const run = selectedRunBounds(
                bearings,
                activeSelection,
                cursor,
                movableCount
              );
              const movingUp = target < bearings[index];
              const rawScale = movingUp ? sUp : sDown;
              const lowerLim =
                run.start === 0
                  ? firstBearingMinimum(count, axial)
                  : roundNumber(bearings[run.start - 1] + minPetalGap);
              const upperLim =
                run.end === movableCount - 1
                  ? upperLimit
                  : roundNumber(bearings[run.end + 1] - minPetalGap);
              let minScale = movingUp
                ? (lowerLim - run.topBound) /
                  (bearings[run.start] - run.topBound)
                : (run.botBound - upperLim) / (run.botBound - bearings[run.end]);
              for (let j = run.start + 1; j <= run.end; j++) {
                minScale = Math.max(
                  minScale,
                  minPetalGap / (bearings[j] - bearings[j - 1])
                );
              }
              const scale = Math.max(minScale, rawScale);
              for (let j = run.start; j <= run.end; j++) {
                next[j] = movingUp
                  ? roundNumber(
                      run.topBound + (bearings[j] - run.topBound) * scale
                    )
                  : roundNumber(
                      run.botBound - (run.botBound - bearings[j]) * scale
                    );
              }
              cursor = run.end + 1;
            }
          }
          return { count, bearings: next };
        }
        const [min, max] = bearingLimits(count, bearings, index, axial);
        const next = bearings.slice();
        next[index] = Math.max(min, Math.min(max, roundNumber(angle)));
        return { count, bearings: next };
      }

      function snapDragBearing(
        count: number,
        bearings: number[],
        index: number,
        rawAngle: number,
        activeSelection?: Set<number>
      ): number {
        const axial = count % 2 === 0 && bearings.at(-1) === 180;
        const [min, max] =
          activeSelection &&
          activeSelection.size > 1 &&
          activeSelection.has(index)
            ? selectedDragLimits(count, bearings, index, activeSelection, axial)
            : bearingLimits(count, bearings, index, axial);
        let best: number | undefined;
        let bestDistance = dialSpokeSnapDegrees;
        for (const spoke of spokeBearings(count, axial)) {
          if (spoke < min || spoke > max) continue;
          const distance = Math.abs(rawAngle - spoke);
          if (distance <= bestDistance) {
            bestDistance = distance;
            best = spoke;
          }
        }
        return best ?? Math.round(rawAngle / minPetalGap) * minPetalGap;
      }

      function commitAngle(angle: number) {
        if (selectedPairs.size !== 1 || !displayedCount) return;
        const index = primaryPair;
        const distribution = editedDistribution(
          displayedCount,
          displayedBearings,
          index,
          angle
        );
        if (distribution.bearings[index] === displayedBearings[index]) {
          showBearings(latestValues);
        } else {
          onChange$(distribution, `angle-${index}`);
        }
      }

      function bindSpacingAction(
        button: HTMLButtonElement,
        computeBearings: (
          count: number,
          axial: boolean,
          bearings: number[]
        ) => number[]
      ) {
        button.addEventListener('click', () => {
          showSpacingPreview(null);
          const count = latestValues.numPetals;
          const axial = isAxialEven(latestValues);
          const bearings = computeBearings(
            count,
            axial,
            currentPetalBearings(latestValues)
          );
          onChange$({ count, bearings });
        });
        const onPreview = () => {
          if (button.disabled) return;
          const count = latestValues.numPetals;
          const axial = isAxialEven(latestValues);
          showSpacingPreview(
            computeBearings(count, axial, currentPetalBearings(latestValues))
          );
        };
        const onClear = () => showSpacingPreview(null);
        button.addEventListener('pointerenter', onPreview);
        button.addEventListener('focus', onPreview);
        button.addEventListener('pointerleave', onClear);
        button.addEventListener('blur', onClear);
      }

      bindSpacingAction(spaceSelectedButton, (count, axial, bearings) =>
        evenSpaceSelectedBearings(count, axial, bearings, selectedPairs)
      );
      bindSpacingAction(spaceFanButton, evenSpaceFanBearings);
      bindSpacingAction(spaceAllButton, (count, axial) =>
        evenSpaceAllBearings(count, axial)
      );

      pair.addEventListener('change', () => {
        const next = Number(pair.value);
        if (Number.isInteger(next)) {
          primaryPair = next;
          selectedPairs = new Set([next]);
        }
        showBearings(latestValues);
      });

      input.addEventListener('change', () => {
        if (Number.isFinite(input.valueAsNumber)) commitAngle(input.valueAsNumber);
        else showBearings(latestValues);
      });

      input.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const step = event.key === 'ArrowUp' ? minPetalGap : -minPetalGap;
        const angle = Number.isFinite(input.valueAsNumber)
          ? input.valueAsNumber
          : displayedBearings[primaryPair];
        commitAngle(angle + step);
      });

      function pointerBearing(event: PointerEvent, side: number): number {
        const ctm = dial.getScreenCTM();
        if (!ctm) return 0;
        const { x, y } = new DOMPoint(
          event.clientX,
          event.clientY
        ).matrixTransform(ctm.inverse());
        return (Math.atan2(side * x, -y) * 180) / Math.PI;
      }

      dial.addEventListener('pointerover', (event) => {
        if (drag) return;
        const handle = (event.target as Element | null)?.closest(
          '[data-angle-pair]'
        ) as HTMLElement | null;
        onHighlightPair$(handle ? Number(handle.dataset.anglePair) : null);
      });

      dial.addEventListener('pointerleave', () => {
        if (!drag) onHighlightPair$(null);
      });

      dial.addEventListener('pointerdown', (event) => {
        const handle = (event.target as Element | null)?.closest(
          '[data-angle-pair]'
        ) as HTMLElement | null;
        if (!handle || drag || event.button !== 0) return;
        const index = Number(handle.dataset.anglePair);
        const side = Number(handle.dataset.side);
        const bearings = currentPetalBearings(latestValues);
        const angle = bearings[index];
        showSpacingPreview(null);
        if (event.shiftKey) {
          const start = Math.min(primaryPair, index);
          const end = Math.max(primaryPair, index);
          for (let i = start; i <= end; i++) selectedPairs.add(i);
          primaryPair = index;
          showBearings(latestValues);
          event.preventDefault();
          return;
        }
        const ctrlToggle = event.ctrlKey || event.metaKey;
        const collapseOnClick =
          !ctrlToggle && selectedPairs.size > 1 && selectedPairs.has(index);
        if (!ctrlToggle && !collapseOnClick) {
          selectedPairs = new Set([index]);
          primaryPair = index;
        }
        onHighlightPair$(index);
        drag = {
          snap: startSnapBypassDrag(snapBypass.value, event, (bypass) => {
            if (drag?.moved) updateDragPreview(bypass);
          }),
          id: event.pointerId,
          settings: latestValues,
          index,
          side,
          bearings,
          angle,
          startAngle: angle,
          pointer: pointerBearing(event, side),
          selection: new Set(selectedPairs),
          ctrlToggle,
          collapseOnClick,
          moved: false,
        };
        dial.setPointerCapture(event.pointerId);
        showBearings(latestValues);
        event.preventDefault();
      });

      function updateDragPreview(disableSnap: boolean) {
        if (!drag) return;
        const wrapped = ((drag.angle % 360) + 360) % 360;
        const reflected = wrapped > 180 ? 360 - wrapped : wrapped;
        const angle = disableSnap
          ? Math.round(reflected / minPetalGap) * minPetalGap
          : snapDragBearing(
              latestValues.numPetals,
              drag.bearings,
              drag.index,
              reflected,
              drag.selection
            );
        drag.distribution = editedDistribution(
          latestValues.numPetals,
          drag.bearings,
          drag.index,
          angle,
          drag.selection
        );
        if (drag.frame !== undefined) return;
        drag.frame = requestAnimationFrame(() => {
          if (!drag) return;
          drag.frame = undefined;
          if (!drag.distribution) return;
          if (latestValues.appearance === 'outerEdge') {
            showBearings({ ...latestValues, angleDistribution: drag.distribution });
          } else {
            onChange$(drag.distribution, 'angleDistribution-drag');
          }
        });
      }

      dial.addEventListener('pointermove', (event) => {
        if (!drag || drag.id !== event.pointerId) return;
        const pointer = pointerBearing(event, drag.side);
        drag.angle += ((pointer - drag.pointer + 540) % 360) - 180;
        drag.pointer = pointer;
        if (!drag.moved && Math.abs(drag.angle - drag.startAngle) < 0.35) return;
        drag.moved = true;
        updateDragPreview(drag.snap.readPointer(event));
      });

      const finishDrag = (event: PointerEvent) => {
        if (!drag || drag.id !== event.pointerId) return;
        drag.snap.end();
        const {
          index,
          distribution,
          bearings,
          frame,
          ctrlToggle,
          collapseOnClick,
          moved,
        } = drag;
        drag = undefined;
        onHighlightPair$(null);
        if (frame !== undefined) cancelAnimationFrame(frame);
        if (event.type === 'pointerup' && !moved) {
          if (ctrlToggle) {
            if (selectedPairs.has(index)) {
              if (selectedPairs.size > 1) {
                selectedPairs.delete(index);
                if (primaryPair === index) primaryPair = [...selectedPairs].at(-1)!;
              }
            } else {
              selectedPairs.add(index);
              primaryPair = index;
            }
          } else if (collapseOnClick) {
            selectedPairs = new Set([index]);
            primaryPair = index;
          }
          showBearings(latestValues);
          return;
        }
        if (
          event.type === 'pointerup' &&
          distribution &&
          distribution.bearings[index] !== bearings[index]
        ) {
          onChange$(distribution, 'angleDistribution-drag');
        } else {
          showBearings(latestValues);
        }
      };
      dial.addEventListener('pointerup', finishDrag);
      dial.addEventListener('pointercancel', finishDrag);
      dial.addEventListener('lostpointercapture', finishDrag);

      const ro = new ResizeObserver(() => {
        if (displayedSettings) showBearings(displayedSettings);
      });
      ro.observe(dial);

      showBearings(latestValues);

      const controller: AngleDialController = {
        update(nextValues, nextHighlight) {
          latestValues = nextValues;
          latestHighlight = nextHighlight;
          showBearings(nextValues);
        },
        destroy() {
          drag?.snap.end();
          if (drag?.frame !== undefined) cancelAnimationFrame(drag.frame);
          ro.disconnect();
        },
      };
      ctrlRef.value = noSerialize(controller);
      cleanup(() => controller.destroy());
    });

    useVisibleTask$(({ track }) => {
      const nextValues = track(() => values);
      const nextHighlight = track(() => highlightedPair);
      ctrlRef.value?.update(nextValues, nextHighlight);
    });

    return (
      <div ref={hostRef} class="control">
        <div class="control-top">
          <span>Distribution</span>
        </div>
        <svg class="angle-dial" viewBox="-189 -188 378 376" aria-hidden="true">
          <circle class="angle-dial-ring" r="154" />
          <path class="angle-dial-spokes" />
          <g class="angle-dial-rays" />
          <g class="angle-dial-preview" aria-hidden="true" />
          <g class="angle-dial-petals" />
          <g class="angle-dial-offset-marks" />
          <path class="angle-dial-arc" />
          <g class="angle-dial-handles" />
        </svg>
        <div class="angle-dial-fields">
          <label class="select-control">
            <span>Selected</span>
            <select id="petal-angle-pair" />
          </label>
          <label class="number">
            <input
              id="petal-angle-value"
              type="number"
              step="any"
              inputMode="decimal"
              aria-label="Selected petal pair angle from upright"
            />
            <span aria-hidden="true">°</span>
          </label>
        </div>
        <div class="angle-dial-footer">
          <div class="angle-dial-actions">
            <button
              class="text-button"
              id="space-selected-petals"
              type="button"
            >
              Space selected
            </button>
            <button class="text-button" id="space-fan-petals" type="button">
              Space fan
            </button>
            <button class="text-button" id="space-all-petals" type="button">
              Space 360°
            </button>
          </div>
        </div>
      </div>
    );
  }
);
