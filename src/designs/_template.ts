import { artworkPaint, roundNumber, svgNode } from '~/lib/svg';
import type { IconDesign, LimitsMap } from '~/lib/types';

export type RoundedShapeParams = {
  appearance: 'filled' | 'outlined';
  color: string;
  lineWeight: number;
  width: number;
  height: number;
  cornerRadius: number;
};

/**
 * Starter template ported from docs/mockups/parameterized-icon-template.
 * Duplicate this file, give it a unique hyphenated `id`, and register it in `src/designs/index.ts`.
 */
export const roundedShapeTemplate: IconDesign<RoundedShapeParams> = {
  id: 'rounded-shape',
  title: 'Rounded shape',
  shortTitle: 'Template',
  description: 'Adjust the shape dimensions and corner radius, then export as SVG.',
  sections: [
    {
      label: 'Appearance',
      inline: true,
      parameters: [
        {
          key: 'appearance',
          type: 'choice',
          label: 'Appearance',
          hideLabel: true,
          options: { filled: 'Filled', outlined: 'Outlined' },
          initial: 'outlined',
          constraint: 'Filled paints the interior. Outlined leaves the center open.',
        },
        {
          key: 'color',
          type: 'color',
          label: 'Icon color',
          initial: '#47453f',
          constraint: 'One color is used for the stroke and fill.',
        },
        {
          key: 'lineWeight',
          type: 'number',
          label: 'Line weight',
          unit: 'px',
          min: 1,
          max: 16,
          step: 0.5,
          initial: 4,
          hint: 'Sets the thickness of the outline.',
          constraint: 'Insets the centerline by half the line weight to keep the visible size fixed.',
        },
      ],
    },
    {
      label: 'Shape',
      parameters: [
        {
          key: 'width',
          type: 'number',
          label: 'Width',
          unit: 'px',
          min: 24,
          max: 120,
          step: 1,
          initial: 88,
          hint: 'Visible outer width inside the 120 × 120 canvas.',
          constraint: 'Must leave room for the stroke.',
        },
        {
          key: 'height',
          type: 'number',
          label: 'Height',
          unit: 'px',
          min: 24,
          max: 120,
          step: 1,
          initial: 88,
          hint: 'Visible outer height inside the 120 × 120 canvas.',
          constraint: 'Must leave room for the stroke.',
        },
        {
          key: 'cornerRadius',
          type: 'number',
          label: 'Corner radius',
          unit: 'px',
          min: 0,
          max: 60,
          step: 1,
          initial: 16,
          hint: 'Rounds all four corners equally.',
          constraint: 'Limited to half the shorter inset side.',
        },
      ],
    },
  ],
  limits(p): LimitsMap {
    const maxRadius = Math.max(
      0,
      Math.floor((Math.min(p.width, p.height) - p.lineWeight) / 2)
    );
    return {
      cornerRadius: [0, maxRadius],
    };
  },
  fit(p) {
    const [, maxRadius] = roundedShapeTemplate.limits!(p).cornerRadius;
    p.cornerRadius = Math.min(p.cornerRadius, maxRadius);
  },
  draw(svg, p) {
    const w = roundNumber(p.width - p.lineWeight);
    const h = roundNumber(p.height - p.lineWeight);
    const { layer, color } = artworkPaint(svg, p.color);
    layer.append(
      svgNode('rect', {
        x: roundNumber(-w / 2),
        y: roundNumber(-h / 2),
        width: w,
        height: h,
        rx: p.cornerRadius,
        fill: p.appearance === 'filled' ? color : 'none',
        stroke: color,
        'stroke-width': p.lineWeight,
      })
    );
  },
  drawGuides(layer, p) {
    const w = roundNumber(p.width - p.lineWeight);
    const h = roundNumber(p.height - p.lineWeight);
    layer.append(
      svgNode('rect', {
        x: roundNumber(-w / 2),
        y: roundNumber(-h / 2),
        width: w,
        height: h,
        rx: p.cornerRadius,
        class: 'construction',
      })
    );
  },
};
