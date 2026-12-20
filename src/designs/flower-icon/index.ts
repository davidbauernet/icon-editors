import { roundNumber, svgNode } from '~/lib/svg';
import type { IconDesign } from '~/lib/types';
import { cornerJoinOptions, defaultIconColor, defaultLineWeight, styleOptions } from '../appearance';
import {
  defaultKeyframes,
  drawBezierHandles,
  fitBearingsToSpread,
  fitLockedPetalLengths,
  fitPetalLengths,
  geometryRanges,
  isAxialEven,
  lineWeightRange,
  minPetalGap,
  outlinePetalPaths,
  petalPaint,
  petalPath,
  petalSlots,
  placedPetals,
  profileChannels,
  type AngleDistribution,
  type Point2D,
  type ProfileKeyframe,
  type ProfileTransition,
  type FlowerIconParams,
} from './geometry';

export interface FlowerExtraState {
  lockedProfileRatios: Record<string, number[]>;
}

function hslToHex(h: number, s: number, l: number): string {
  const sl = s / 100;
  const ll = l / 100;
  const a = sl * Math.min(ll, 1 - ll);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = ll - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function artworkPaths(p: FlowerIconParams, petals = placedPetals(p)): string[] {
  return p.appearance === 'outerEdge'
    ? outlinePetalPaths(petals)
    : petals.map((petal) => petalPath(petal, p.cornerJoin));
}

function validateAngleDistribution(raw: unknown): AngleDistribution {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('angleDistribution must be an object.');
  }
  const obj = raw as { count?: unknown; bearings?: unknown };
  if (
    typeof obj.count !== 'number' ||
    !Number.isInteger(obj.count) ||
    obj.count < geometryRanges.numPetals.min ||
    obj.count > geometryRanges.numPetals.max
  ) {
    throw new Error('angleDistribution.count is out of range.');
  }
  if (!Array.isArray(obj.bearings) || obj.bearings.length === 0) {
    throw new Error('angleDistribution.bearings must be a non-empty array.');
  }
  const bearings = obj.bearings.map((b) => {
    if (typeof b !== 'number' || !Number.isFinite(b) || b <= 0 || b > 180) {
      throw new Error('Invalid bearing in angleDistribution.');
    }
    return roundNumber(b);
  });
  return { count: obj.count, bearings };
}

function validateProfileKeyframes(raw: unknown): ProfileKeyframe[] {
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new Error('profileKeyframes must contain at least 2 keyframes.');
  }
  return raw.map((kf) => {
    if (!kf || typeof kf !== 'object' || Array.isArray(kf)) {
      throw new Error('Invalid profile keyframe.');
    }
    const rec = kf as Record<string, unknown>;
    if (typeof rec.t !== 'number' || rec.t < 0 || rec.t > 1) {
      throw new Error('Keyframe t must be between 0 and 1.');
    }
    const next: Record<string, number> = { t: roundNumber(rec.t) };
    for (const ch of profileChannels) {
      const val = rec[ch.key];
      if (
        typeof val !== 'number' ||
        !Number.isFinite(val) ||
        val < ch.min - 1e-8 ||
        val > ch.max + 1e-8
      ) {
        throw new Error(`Keyframe ${ch.label} is out of range.`);
      }
      next[ch.key] = roundNumber(val);
    }
    return next as unknown as ProfileKeyframe;
  });
}

function validateProfileTransition(raw: unknown): ProfileTransition {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('profileTransition must be an object.');
  }
  const obj = raw as { points?: unknown };
  if (!Array.isArray(obj.points)) {
    throw new Error('profileTransition.points must be an array.');
  }
  const points = obj.points.map((pt) => {
    if (
      !Array.isArray(pt) ||
      pt.length !== 2 ||
      typeof pt[0] !== 'number' ||
      typeof pt[1] !== 'number'
    ) {
      throw new Error('Invalid transition point.');
    }
    return [roundNumber(pt[0]), roundNumber(pt[1])] as Point2D;
  });
  return { points };
}

function randomizeFlower(): FlowerIconParams {
  const pick = <T,>(items: T[]): T =>
    items[Math.floor(Math.random() * items.length)];
  const randBetween = (min: number, max: number) =>
    min + Math.random() * (max - min);
  const randStep = (min: number, max: number, step: number) => {
    const steps = Math.floor((max - min) / step);
    return roundNumber(min + Math.floor(Math.random() * (steps + 1)) * step);
  };
  const randAngle = () => {
    const roll = Math.random();
    if (roll < 0.14) return 0;
    if (roll < 0.28) return 90;
    return randStep(5, 88, 1);
  };

  const numPetals = randStep(
    geometryRanges.numPetals.min,
    geometryRanges.numPetals.max,
    1
  );
  const evenAlignment: 'split' | 'axial' =
    numPetals % 2 === 0 ? pick(['split', 'axial']) : 'split';
  const axial = numPetals % 2 === 0 && evenAlignment === 'axial';
  const pairCount = Math.floor(numPetals / 2);
  const baseBearing = axial ? 180 : randStep(78, 166, 0.1);
  const slots = petalSlots(numPetals, axial);
  const rawBearings = slots.map((slot, index) => {
    if (index === pairCount - 1) return baseBearing;
    const even = slot * baseBearing;
    const jitter = randBetween(-0.28, 0.28) * (baseBearing / pairCount);
    return roundNumber(even + jitter);
  });
  const bearings = axial
    ? [
        ...fitBearingsToSpread(
          numPetals,
          rawBearings.slice(0, -1),
          roundNumber(180 - minPetalGap),
          true
        ),
        180,
      ]
    : fitBearingsToSpread(numPetals, rawBearings, baseBearing, false);
  const transitionPoints: Point2D[] = bearings
    .slice(0, -1)
    .map((bearing) => [roundNumber(bearing / baseBearing), randStep(5, 95, 1)]);

  const keyframeCount = Math.random() < 0.45 ? 3 : 2;
  const makeRandomKf = (t: number): ProfileKeyframe => ({
    t,
    length: randStep(t === 0 ? 42 : 30, t === 0 ? 94 : 84, 0.1),
    tipAngle: randAngle(),
    tipHandleLength: randStep(20, 88, 1),
    baseAngle: randAngle(),
    baseHandleLength: randStep(15, 78, 1),
  });
  const profileKeyframes =
    keyframeCount === 3
      ? [makeRandomKf(0), makeRandomKf(randStep(0.25, 0.75, 0.05)), makeRandomKf(1)]
      : [makeRandomKf(0), makeRandomKf(1)];

  const next: FlowerIconParams = {
    appearance: pick(['filled', 'outlined', 'outerEdge']),
    color: hslToHex(
      Math.random() * 360,
      randBetween(18, 52),
      randBetween(32, 56)
    ),
    lineWeight: randStep(2, 5.5, 0.25),
    cornerJoin: pick(['round', 'miter', 'bevel']),
    numPetals,
    evenAlignment,
    angleDistribution: { count: numPetals, bearings },
    profileKeyframes,
    profileTransition: { points: transitionPoints },
  };
  fitPetalLengths(next);
  return next;
}

export const flowerIconDesign: IconDesign<FlowerIconParams, FlowerExtraState> = {
  id: 'flower-icon',
  title: 'Flower icon',
  shortTitle: 'Flower',
  description: 'Adjust the petals and export the flower as an SVG.',
  initialExtraState: () => ({ lockedProfileRatios: {} }),
  randomize: randomizeFlower,
  sections: [
    {
      label: 'Appearance',
      inline: true,
      parameters: [
        {
          key: 'appearance',
          type: 'choice',
          label: 'Style',
          options: {
            ...styleOptions,
            outerEdge: 'Outer edge',
          },
          initial: 'outlined',
          constraint:
            'Filled makes a solid silhouette. Outlined shows every petal. Outer edge traces the silhouette.',
        },
        {
          key: 'color',
          type: 'color',
          label: 'Icon color',
          initial: defaultIconColor,
          constraint: 'Sets the color of the outline and fill.',
        },
        {
          key: 'lineWeight',
          type: 'number',
          label: 'Line weight',
          unit: 'px',
          ...lineWeightRange,
          initial: defaultLineWeight,
          hint: 'Sets how thick the edges are.',
          constraint:
            'The fan fits inside the canvas at the selected line weight. A thicker line can limit petal length.',
        },
        {
          key: 'cornerJoin',
          type: 'choice',
          label: 'Corner join',
          initial: 'round',
          options: cornerJoinOptions,
          constraint:
            'Shapes pointed tips and bases. A 90° tip or base angle makes that point smooth in every join style. Outer edge also adds joins where petals cross.',
        },
      ],
    },
    {
      label: 'Petals',
      parameters: [
        {
          key: 'numPetals',
          type: 'number',
          label: 'Quantity',
          ...geometryRanges.numPetals,
          step: 1,
          initial: 5,
          hint: 'Sets how many petals are in the fan.',
          constraint:
            'Changing the count samples your last edited spacing. On even counts, choose Split or Axial alignment.',
        },
        {
          key: 'evenAlignment',
          type: 'choice',
          label: 'Alignment',
          options: { split: 'Split', axial: 'Axial' },
          initial: 'split',
          isDisabled: (values) => Number(values.numPetals) % 2 === 1,
          constraint:
            'For even petal counts: Split pairs petals across the vertical axis; Axial places single petals at 0° and 180° (e.g. cardinals and diagonals on 8 petals).',
        },
        {
          key: 'angleDistribution',
          type: 'custom',
          widget: 'flower-angle-dial',
          label: 'Distribution',
          initial: { count: 5, bearings: [55, 110] },
          validate: validateAngleDistribution,
          constraint:
            'Angles start at upright. Left marks show the shift from even spacing. Outward means farther from upright. Neighbors stay at least 0.1° apart. Ctrl/Cmd+click pins to multi-select, Shift+click to select a range, or hold Ctrl/Cmd while dragging to disable snapping.',
        },
      ],
    },
    {
      label: 'Petal profiles',
      parameters: [
        {
          key: 'profileKeyframes',
          type: 'custom',
          widget: 'flower-profile-editor',
          label: 'Petal profiles',
          initial: defaultKeyframes,
          validate: validateProfileKeyframes,
          constraint:
            'Drag the tip to resize length, drag any handle to adjust angle and pull (snaps to 0°, 45°, 90°; hold Ctrl/Cmd to disable), or click a dashed neighbor ghost to switch keyframes.',
        },
      ],
    },
    {
      label: 'Petal transition',
      parameters: [
        {
          key: 'profileTransition',
          type: 'custom',
          widget: 'flower-transition-graph',
          label: 'Petal transition',
          initial: { points: [] },
          validate: validateProfileTransition,
          constraint:
            'Drag any petal dot up or down to blend between the Top and Base profiles. Snaps to linear, 0%, 50%, and 100%; hold Ctrl/Cmd to disable snapping.',
        },
      ],
    },
    {
      label: '3D super petal',
      widget: 'flower-super-petal',
      parameters: [],
    },
  ],
  limits() {
    return {};
  },
  fit(p, changedKey, extra) {
    const geometryKeys = new Set([
      'lineWeight',
      'cornerJoin',
      'angleDistribution',
      'evenAlignment',
      'profileTransition',
      'profileKeyframes',
      'numPetals',
    ]);
    if (geometryKeys.has(changedKey)) {
      const lockedLength = extra?.lockedProfileRatios?.length;
      if (lockedLength && lockedLength.length === p.profileKeyframes.length) {
        fitLockedPetalLengths(p, lockedLength);
      } else {
        fitPetalLengths(p);
      }
    }
  },
  draw(svg, p) {
    const fan = svgNode('g', petalPaint(p));
    for (const d of artworkPaths(p)) {
      fan.append(svgNode('path', { d }));
    }
    svg.append(fan);
  },
  drawParameterHighlight(layer, p, key) {
    const petals = placedPetals(p);
    const axial = isAxialEven(p);
    const hasTop = p.numPetals % 2 === 1 || axial;
    let paths: string[];
    switch (key) {
      case 'appearance':
      case 'color':
      case 'lineWeight':
      case 'cornerJoin':
      case 'numPetals':
      case 'profileKeyframes':
        paths = artworkPaths(p, petals);
        break;
      case 'evenAlignment':
        if (p.numPetals % 2 === 1) return;
        paths = artworkPaths(p, petals);
        break;
      case 'angleDistribution':
        // Upright and axial bottom petals stay pinned while bearings change.
        paths = petals.slice(hasTop ? 1 : 0, axial ? -1 : undefined)
          .map((petal) => petalPath(petal, p.cornerJoin));
        break;
      case 'profileTransition':
        // The outermost petals are fixed at the Base profile, as the upright
        // petal is at the Top profile. Split alignment has no upright petal.
        paths = petals.slice(hasTop ? 1 : 0, axial ? -1 : -2)
          .map((petal) => petalPath(petal, p.cornerJoin));
        break;
      default:
        return;
    }
    const paint = petalPaint(p);
    for (const d of paths) {
      layer.append(svgNode('path', { ...paint, d, class: 'parameter-highlight', fill: 'none' }));
    }
  },
  drawHighlight(layer, p, highlightedPair) {
    const petals = placedPetals(p);
    const axial = isAxialEven(p);
    const hasTop = p.numPetals % 2 === 1 || axial;
    const bearingsCount = Math.floor(p.numPetals / 2);
    let targets: typeof petals = [];
    if (highlightedPair === -1 && hasTop) {
      targets = petals.slice(0, 1);
    } else if (axial && highlightedPair === bearingsCount - 1) {
      targets = petals.slice(-1);
    } else if (highlightedPair >= 0) {
      const start = (hasTop ? 1 : 0) + 2 * highlightedPair;
      targets = petals.slice(start, start + 2);
    }
    const paint = petalPaint(p);
    for (const curves of targets) {
      layer.append(
        svgNode('path', {
          ...paint,
          d: petalPath(curves, p.cornerJoin),
          class: 'parameter-highlight is-petal-pair',
          'fill-opacity': p.appearance === 'filled' ? undefined : 0.28,
        })
      );
    }
  },
  drawGuides(layer, p) {
    const petals = placedPetals(p);
    const [baseX, baseY] = petals[0][0][0];
    const guides = svgNode('g', { class: 'construction' });
    for (const petal of petals) {
      const petalGuides = svgNode('g', { class: 'construction-petal' });
      const [outgoing] = petal;
      const [x, y] = outgoing[3];
      petalGuides.append(
        svgNode('line', { x1: baseX, y1: baseY, x2: x, y2: y }),
        svgNode('circle', { cx: x, cy: y, r: 1, 'stroke-dasharray': 'none' })
      );
      drawBezierHandles(petalGuides, petal);
      guides.append(petalGuides);
    }
    guides.append(
      svgNode('circle', {
        cx: baseX,
        cy: baseY,
        r: 1.4,
        'stroke-dasharray': 'none',
      })
    );
    layer.append(guides);
  },
};
