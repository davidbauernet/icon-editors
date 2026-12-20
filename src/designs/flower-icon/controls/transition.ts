import { roundNumber } from '~/lib/svg';
import type { ProfileTransition } from '../geometry';

export function dragPercent(raw: number, position: number, bypass: boolean): number {
  const percent = Math.max(0, Math.min(100, raw));
  if (bypass) return Math.round(percent);
  let closest = percent;
  let distance = 2.5;
  for (const target of [0, 50, 100, 100 * (1 - position)]) {
    const delta = Math.abs(percent - target);
    if (delta <= distance) {
      distance = delta;
      closest = target;
    }
  }
  return Math.round(closest);
}

export function editTransition(
  positions: number[], percentages: number[], index: number, percent: number
): ProfileTransition {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return {
    points: positions.map((pos, i) => [
      Number(pos.toFixed(6)),
      i === index ? clamped : roundNumber(percentages[i]),
    ]),
  };
}
