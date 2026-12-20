import { describe, expect, it } from 'vitest';
import { flowerIconDesign as flower } from '~/designs/flower-icon';
import { editedDistribution, snapDragBearing } from '~/designs/flower-icon/controls/angles';
import { dragProfile, syncLocks, timelinePosition } from '~/designs/flower-icon/controls/profile';
import { orbit, samplePetalRing } from '~/designs/flower-icon/controls/sweep';
import { dragPercent, editTransition } from '~/designs/flower-icon/controls/transition';
import {
  bearingAtProgress, currentPetalBearings, fanFits, petalTransitionLayout, placedPetals,
  svgPoint, unplacedPetals, type FlowerIconParams,
} from '~/designs/flower-icon/geometry';
import { getDefaults, importSettingsFromText, restoreSavedSettings, validateSettings } from '~/lib/io';
import { buildExportSvg, buildPreview } from '~/lib/svg';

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
      [{ ...top, length: 0.9 }, base],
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

describe('Flower profile transitions', () => {
  const split: FlowerIconParams = {
    ...defaults, numPetals: 6, evenAlignment: 'split',
    angleDistribution: { count: 6, bearings: [30, 60, 150] },
    profileKeyframes: [{ ...top, length: 48 }, { ...base, length: 32 }],
  };

  it.each(['split', 'axial'] as const)('anchors both profiles at every count with %s selected', (evenAlignment) => {
    for (let numPetals = 3; numPetals <= 10; numPetals++) {
      const p: FlowerIconParams = {
        ...split, numPetals, evenAlignment, profileTransition: { points: [[0.2, 0], [0.6, 100]] },
      };
      const { positions, topPairIndex } = petalTransitionLayout(p);
      const pairedTop = numPetals % 2 === 0 && evenAlignment === 'split';
      expect(topPairIndex).toBe(pairedTop ? 0 : -1);
      expect(positions.slice(1, -1)).toHaveLength(Math.floor(numPetals / 2) - (pairedTop ? 2 : 1));
      const petals = unplacedPetals(p);
      expect(Math.hypot(...petals[0][0][3])).toBeCloseTo(48);
      expect(Math.hypot(...petals.at(-1)![0][3])).toBeCloseTo(32);
    }
  });

  it('uses angular distance from the top pair for linear blends, edits and timeline snaps', () => {
    const layout = petalTransitionLayout(split);
    expect(layout.positions).toEqual([0, 0.25, 1]);
    expect(bearingAtProgress(layout, 0.5)).toBe(90);
    const original = unplacedPetals(split);
    expect(Math.hypot(...original[1][0][3])).toBeCloseTo(44);
    const p = { ...split, profileTransition: editTransition([0.25], [75], 0, 25) };
    const edited = unplacedPetals(p);
    expect(edited[0]).toEqual(original[0]);
    expect(edited[2]).toEqual(original[2]);
    expect(Math.hypot(...edited[1][0][3])).toBeCloseTo(36);
    expect(importSettingsFromText(flower, buildExportSvg(flower, p))).toEqual(p);
    const [first, last] = split.profileKeyframes;
    const frames = [first, { ...first, t: 0.5 }, last];
    expect(timelinePosition({ ...split, profileKeyframes: frames }, 1, 0.27, false)).toBe(0.25);
  });

  it('refits a saved Split flower that previously relied on a shorter blended top pair', () => {
    const saved = {
      ...defaults, numPetals: 4, angleDistribution: { count: 4, bearings: [40, 120] },
      profileKeyframes: [{ ...top, length: 100 }, { ...base, length: 25 }],
    };
    expect(() => validateSettings(flower, saved)).toThrow(/canvas/);
    const restored = validateSettings(flower, restoreSavedSettings(flower, saved));
    expect(fanFits(restored)).toBe(true);
    expect(restored.angleDistribution).toEqual(saved.angleDistribution);
    expect(restored.profileKeyframes[0].length).toBeLessThan(100);
    expect(saved.profileKeyframes[0].length).toBe(100);
  });
});

describe('Flower outer edge', () => {
  function expectVisibleTips(settings: FlowerIconParams, contourCount: number) {
    const p = validateSettings(flower, settings);
    const { artworkMarkup, exportSvg } = buildPreview(flower, p);
    const paths = (markup: string) => markup.match(/<path [^>]+>/g) ?? [];
    expect(paths(artworkMarkup)).toHaveLength(contourCount);
    expect(paths(exportSvg)).toEqual(paths(artworkMarkup));
    for (const [[, , , tip]] of placedPetals(p)) {
      expect(artworkMarkup).toContain(` ${svgPoint(tip)} `);
    }
  }

  it('traces all seven exposed tips with zero base angles on the first and last profiles', () => {
    expectVisibleTips({
      ...defaults, appearance: 'outerEdge', lineWeight: 2.5, cornerJoin: 'bevel', numPetals: 7,
      angleDistribution: { count: 7, bearings: [33.46, 60.934, 84] },
      profileKeyframes: [
        { t: 0, length: 51.5, tipAngle: 83, tipHandleLength: 54, baseAngle: 0, baseHandleLength: 72 },
        { t: 0.55, length: 49.4, tipAngle: 58, tipHandleLength: 39, baseAngle: 23, baseHandleLength: 34 },
        { t: 1, length: 47, tipAngle: 54, tipHandleLength: 80, baseAngle: 0, baseHandleLength: 44 },
      ],
      profileTransition: { points: [[0.398, 10], [0.725, 80]] },
    }, 1);
  });

  it.each([
    { change: { baseAngle: 0 }, contours: 5 },
    { change: { baseHandleLength: 0 }, contours: 1 },
    { change: { tipAngle: 0 }, contours: 1 },
  ])('keeps both mirrored sides with $change', ({ change, contours }) => {
    expectVisibleTips({
      ...defaults, appearance: 'outerEdge',
      profileKeyframes: defaults.profileKeyframes.map(kf => ({ ...kf, ...change })),
    }, contours);
  });
});

describe('Flower controls', () => {
  it('respects selection, minimum separation and angle snap targets', () => {
    const bearings = [55, 110];
    expect(snapDragBearing(5, bearings, 0, 71)).toBe(72);
    expect(editedDistribution(5, bearings, 0, 150).bearings).toEqual([109.9, 110]);
    const grouped = editedDistribution(5, bearings, 1, 90, new Set([0, 1]));
    expect(grouped.bearings).toEqual([45, 90]);
    expect(bearings).toEqual([55, 110]);
  });

  it('snaps handle angles unless bypassed and preserves timeline limits', () => {
    const point = { x: 30, y: -32 };
    expect(dragProfile(defaults, {}, 0, 'baseHandle', 1, point, false)[0].baseAngle).toBe(45);
    expect(dragProfile(defaults, {}, 0, 'baseHandle', 1, point, true)[0].baseAngle).toBe(43);
    const profileKeyframes = [top, { ...top, t: 0.4 }, base];
    const p = { ...defaults, profileKeyframes };
    expect(timelinePosition(p, 1, 0.52, false)).toBe(0.5);
    expect(timelinePosition(p, 1, 0.52, true)).toBe(0.52);
    expect(timelinePosition(p, 1, 1, true)).toBe(0.98);
    expect(syncLocks({ length: [69.4, 46.9] }, profileKeyframes)).toEqual({ length: [69.4, 69.4, 46.9] });
  });

  it('keeps closely spaced transition points distinct and allows bypassing snaps', () => {
    expect(dragPercent(48, 0.3, false)).toBe(50);
    expect(dragPercent(48, 0.3, true)).toBe(48);
    const profileTransition = editTransition([0.05 / 179, 0.15 / 179, 0.25 / 179], [99, 96, 95], 1, 48);
    const p = validateSettings(flower, { ...defaults, profileTransition });
    expect(p.profileTransition.points).toEqual([[0.000279, 99], [0.000838, 48], [0.001397, 95]]);
  });

  it('limits orbit pitch and samples a finite 3D petal ring', () => {
    expect(orbit(0, 0, 10, 200)).toEqual({ yaw: 0.12, pitch: 1.45 });
    const ring = samplePetalRing(defaults, 55, 0.5, 10, 12);
    expect(ring).toHaveLength(24);
    expect(ring.flat().every(Number.isFinite)).toBe(true);
  });
});
