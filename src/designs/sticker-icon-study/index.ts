import { roundNumber, svgNode } from '~/lib/svg';
import type { IconDesign } from '~/lib/types';
import {
  defaultKeyframes,
  drawBezierHandles,
  fitLockedPetalLengths,
  fitPetalLengths,
  geometryRanges,
  lineWeightRange,
  outlinePetalPaths,
  petalPaint,
  petalPath,
  placedPetals,
  profileChannels,
  type AngleDistribution,
  type ProfileKeyframe,
  type ProfileTransition,
  type StickerIconParams,
} from './geometry';

export interface StickerExtraState {
  lockedProfileRatios: Record<string, number[]>;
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
    return [roundNumber(pt[0]), roundNumber(pt[1])] as [number, number];
  });
  return { points };
}

export const stickerIconStudyDesign: IconDesign<
  StickerIconParams,
  StickerExtraState
> = {
  id: 'sticker-icon-study',
  title: 'Sticker icon study',
  shortTitle: 'Sticker',
  description: 'Adjust the petals and export the sticker as an SVG.',
  initialExtraState: () => ({ lockedProfileRatios: {} }),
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
            filled: 'Filled',
            outlined: 'Outlined',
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
          initial: '#42413d',
          constraint: 'Sets the color of the outline and fill.',
        },
        {
          key: 'lineWeight',
          type: 'number',
          label: 'Line weight',
          unit: 'px',
          ...lineWeightRange,
          initial: 4.5,
          hint: 'Sets how thick the edges are.',
          constraint:
            'The fan fits inside the canvas at the selected line weight. A thicker line can limit petal length.',
        },
        {
          key: 'cornerJoin',
          type: 'choice',
          label: 'Corner join',
          initial: 'round',
          options: { round: 'Round', miter: 'Sharp', bevel: 'Beveled' },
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
            'For even petal counts: Split pairs petals across the vertical axis; Axial places single petals at 0° and 180°.',
        },
        {
          key: 'angleDistribution',
          type: 'custom',
          widget: 'sticker-angle-dial',
          label: 'Distribution',
          initial: { count: 5, bearings: [55, 110] },
          validate: validateAngleDistribution,
          constraint:
            'Angles start at upright. Drag pins on the dial or adjust individual pair angles. Neighbors stay at least 0.1° apart.',
        },
      ],
    },
    {
      label: 'Petal profiles',
      parameters: [
        {
          key: 'profileKeyframes',
          type: 'custom',
          widget: 'sticker-profile-editor',
          label: 'Petal profiles',
          initial: defaultKeyframes,
          validate: validateProfileKeyframes,
          constraint:
            'Edit Top and Base (or intermediate) petal profiles. Lock a channel to scale all keyframes proportionally.',
        },
      ],
    },
    {
      label: 'Petal transition',
      parameters: [
        {
          key: 'profileTransition',
          type: 'custom',
          widget: 'sticker-transition-graph',
          label: 'Petal transition',
          initial: { points: [] },
          validate: validateProfileTransition,
          constraint:
            'Drag transition points up or down to blend between the Top and Base profiles.',
        },
      ],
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
    const petals = placedPetals(p);
    const paths =
      p.appearance === 'outerEdge'
        ? outlinePetalPaths(petals)
        : petals.map((petal) => petalPath(petal, p.cornerJoin));
    for (const d of paths) {
      fan.append(svgNode('path', { d }));
    }
    svg.append(fan);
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
