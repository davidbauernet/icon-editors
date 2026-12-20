import { roundNumber } from '~/lib/svg';
import {
  bearingLimits, firstBearingMinimum, maxBaseBearing, minPetalGap, petalSlots,
  type AngleDistribution,
} from '../geometry';

const dialSpokeSnapDegrees = 2.5;

function spokeBearings(count: number, axial = false): number[] {
  const step = 360 / count;
  const first = count % 2 || axial ? step : step / 2;
  const length =
    axial && count % 2 === 0 ? count / 2 - 1 : Math.floor(count / 2);
  return Array.from({ length }, (_, index) => roundNumber(first + index * step));
}

export function evenSpaceAllBearings(count: number, axial: boolean): number[] {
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

export function evenSpaceFanBearings(
  count: number,
  axial: boolean,
  bearings: number[]
): number[] {
  const base = axial ? 180 : bearings.at(-1)!;
  return petalSlots(count, axial).map((slot) => roundNumber(base * slot));
}

export function evenSpaceSelectedBearings(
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

export function editedDistribution(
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

export function snapDragBearing(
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
