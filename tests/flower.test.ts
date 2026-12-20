import { describe, expect, it } from 'vitest';
import { flowerIconDesign as flower } from '~/designs/flower-icon';
import { currentPetalBearings } from '~/designs/flower-icon/geometry';
import { getDefaults, restoreSavedSettings, validateSettings } from '~/lib/io';
import { buildExportSvg } from '~/lib/svg';

const defaults = getDefaults(flower);
const [top, base] = defaults.profileKeyframes;

describe('Flower settings', () => {
  it.each([
    { count: 7, bearings: [55] },
    { count: 5, bearings: [55, 54] },
    { count: 5, bearings: [55, 55.09] },
    { count: 5, bearings: [0.05, 110] },
    { count: 5, bearings: [55, 180] },
    { count: 6, bearings: [0.05, 90, 180] },
    { count: 6, bearings: [45, 179.95, 180] },
  ])('rejects an invalid authored distribution $bearings', (angleDistribution) => {
    expect(() => restoreSavedSettings(flower, { ...defaults, angleDistribution })).toThrow(/bearing/i);
  });

  it('resamples a valid distribution authored at a different count', () => {
    const candidate = {
      ...defaults, angleDistribution: { count: 6, bearings: [55, 110, 180] },
    };
    flower.fit!(candidate, 'numPetals');
    const p = validateSettings(flower, candidate);
    expect(currentPetalBearings(p)).toHaveLength(2);
    expect(currentPetalBearings(p).every(Number.isFinite)).toBe(true);
    expect(buildExportSvg(flower, p)).not.toContain('NaN');
  });

  it('checks both endpoints, finite values, steps, spacing and keyframe count', () => {
    for (const profileKeyframes of [
      [{ ...top, t: 0.1 }, base],
      [top, { ...base, t: 0.9 }],
      [top, { ...top, t: NaN }, base],
      [top, { ...top, t: 0.019 }, base],
      [top, { ...top, t: 0.7 }, { ...top, t: 0.3 }, base],
      [{ ...top, length: 51.25 }, base],
      [top, ...[0.1, 0.2, 0.3, 0.4, 0.5].map(t => ({ ...top, t })), base],
    ]) {
      expect(() => validateSettings(flower, { ...defaults, profileKeyframes })).toThrow(/keyframe/i);
    }
  });

  it('checks ordered interior transition positions and percentage limits', () => {
    for (const points of [
      [[0, 50]], [[1, 50]], [[0.5, -1]], [[0.5, 101]], [[0.5, Infinity]],
      [[0.5, 10], [0.5, 70]], [[0.8, 45], [0.2, 7]],
    ]) {
      expect(() => validateSettings(flower, { ...defaults, profileTransition: { points } }))
        .toThrow(/transition/i);
    }
  });
});
