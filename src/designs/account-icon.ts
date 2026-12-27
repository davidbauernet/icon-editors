import { artworkPaint, ICON_HALF, ICON_SIZE, roundNumber, svgNode } from '~/lib/svg';
import type { IconDesign, LimitsMap } from '~/lib/types';
import { defaultIconColor, defaultLineWeight, styleOptions } from './appearance';

export type AccountIconParams = {
  appearance: 'filled' | 'outlined';
  color: string;
  lineWeight: number;
  height: number;
  headTorsoRatio: number;
  neckHeight: number;
  curveOffset: number;
  showBottomLine: boolean;
};

type Point2D = [number, number];

function shoulderTail(
  [start, firstControl, secondControl, end]: [Point2D, Point2D, Point2D, Point2D],
  position: number
): [Point2D, Point2D, Point2D, Point2D] {
  const mix = (a: Point2D, b: Point2D): Point2D => [
    a[0] + (b[0] - a[0]) * position,
    a[1] + (b[1] - a[1]) * position,
  ];
  const first = mix(start, firstControl);
  const middle = mix(firstControl, secondControl);
  const last = mix(secondControl, end);
  const tailControl = mix(middle, last);
  return [mix(mix(first, middle), tailControl), tailControl, last, end];
}

function dimensions({ height, headTorsoRatio, neckHeight }: AccountIconParams) {
  const availableHeight = height - neckHeight;
  const headShare = headTorsoRatio / (100 + headTorsoRatio);
  const torsoShare = 1 - headShare;
  return {
    availableHeight,
    headShare,
    torsoShare,
    headDiameter: availableHeight * headShare,
    torsoHeight: availableHeight * torsoShare,
  };
}

function geometry(p: AccountIconParams) {
  const { height, lineWeight, neckHeight, curveOffset } = p;
  const { headDiameter } = dimensions(p);
  const inset = lineWeight / 2;
  const side = roundNumber(ICON_HALF - inset);
  const bottom = side;
  const headRadius = roundNumber(headDiameter / 2 - inset);
  const headY = roundNumber(ICON_HALF - height + headRadius + inset);
  const headBottom = roundNumber(headY + headRadius + inset);
  const torsoTop = roundNumber(headBottom + neckHeight);
  const shoulderTop = roundNumber(torsoTop + inset);
  const joinDrop = shoulderTop - headY;
  const restingDrop = headRadius - inset;
  const shoulderStart = roundNumber(Math.sqrt(headRadius ** 2 - restingDrop ** 2));
  const flatJoin =
    neckHeight >= -lineWeight
      ? 0
      : roundNumber(Math.sqrt(Math.max(0, headRadius ** 2 - joinDrop ** 2)));

  const cornerSide = roundNumber(bottom - curveOffset);
  const cornerBase = roundNumber(side - curveOffset);
  const shoulderBottom = roundNumber(
    cornerSide - Math.min(3, (bottom - shoulderTop) / 8)
  );
  const topControlX = roundNumber(
    shoulderStart + 0.58 * (side - shoulderStart)
  );
  const sideControlY = roundNumber(
    shoulderTop + 0.47 * (shoulderBottom - shoulderTop)
  );
  const fullShoulder: [Point2D, Point2D, Point2D, Point2D] = [
    [shoulderStart, shoulderTop],
    [topControlX, shoulderTop],
    [side, sideControlY],
    [side, shoulderBottom],
  ];
  let shoulder = fullShoulder;
  let join = { x: flatJoin, y: shoulderTop };
  if (flatJoin > shoulderStart) {
    let inside = 0;
    let outside = 1;
    for (let step = 0; step < 30; step++) {
      const position = (inside + outside) / 2;
      const [[x, y]] = shoulderTail(fullShoulder, position);
      if (x ** 2 + (y - headY) ** 2 < headRadius ** 2) inside = position;
      else outside = position;
    }
    shoulder = shoulderTail(fullShoulder, outside).map((point) => [
      roundNumber(point[0]),
      roundNumber(point[1]),
    ]) as [Point2D, Point2D, Point2D, Point2D];
    join = { x: shoulder[0][0], y: shoulder[0][1] };
  }
  const [[startX], [firstX, firstY], [secondX, secondY]] = shoulder;
  const connectsAcrossTop = join.x < startX;
  const showBottomLine = p.appearance === 'filled' || p.showBottomLine;
  const sideEnd = !showBottomLine && curveOffset === 0 ? ICON_HALF : cornerSide;
  const base = showBottomLine
    ? `H ${-cornerBase}`
    : `M ${-cornerBase} ${curveOffset > 0 ? bottom : sideEnd}`;
  const rightShoulder = `C ${firstX} ${firstY} ${secondX} ${secondY} ${side} ${shoulderBottom}`;
  const leftShoulder = `C ${-secondX} ${secondY} ${-firstX} ${firstY} ${-startX} ${join.y}`;
  const rightTop = `M ${join.x} ${join.y}${connectsAcrossTop ? ` H ${startX}` : ''}`;
  const leftTop = connectsAcrossTop ? `H ${-join.x}` : '';
  const rightCorner = curveOffset > 0 ? `Q ${side} ${bottom} ${cornerBase} ${bottom}` : '';
  const leftCorner = curveOffset > 0 ? `Q ${-side} ${bottom} ${-side} ${cornerSide}` : '';
  const torso = [
    rightTop,
    rightShoulder,
    `V ${sideEnd}`,
    rightCorner,
    base,
    leftCorner,
    `V ${shoulderBottom}`,
    leftShoulder,
    leftTop,
    showBottomLine && join.x === 0 ? 'Z' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    head: { cx: 0, cy: headY, r: headRadius },
    torso,
    shoulder,
    headBottom,
    torsoTop,
    corner: { x: side, y: bottom, sideY: cornerSide, baseX: cornerBase },
    shoulders: `${rightTop} ${rightShoulder} M ${-side} ${shoulderBottom} ${leftShoulder} ${leftTop}`.trimEnd(),
    bottomCorners: curveOffset > 0
      ? `M ${side} ${cornerSide} ${rightCorner} M ${-cornerBase} ${bottom} ${leftCorner}`
      : [-1, 1].map((sign) =>
          `M ${sign * side} ${Math.max(shoulderBottom, sideEnd - 4)} V ${sideEnd}` +
          (showBottomLine ? ` H ${sign * (side - 4)}` : '')
        ).join(' '),
    bottomLine: `M ${cornerBase} ${bottom} H ${-cornerBase}`,
  };
}

function curveEndpoint(cx: number, cy: number, label: string) {
  return svgNode('circle', { cx, cy, r: 1, class: 'curve-endpoint' }, svgNode('title', {}, label));
}

function curveControlPoint(x: number, y: number, label: string) {
  return svgNode('rect', {
    x: -0.9,
    y: -0.9,
    width: 1.8,
    height: 1.8,
    transform: `translate(${x} ${y}) rotate(45)`,
    class: 'curve-control-point',
  }, svgNode('title', {}, label));
}

export const accountIconDesign: IconDesign<AccountIconParams> = {
  id: 'account-icon',
  title: 'Account icon',
  shortTitle: 'Account',
  description: 'Adjust the head and shoulders and download the icon as an SVG.',
  sections: [
    {
      label: 'Appearance',
      inline: true,
      parameters: [
        {
          key: 'appearance',
          type: 'choice',
          label: 'Style',
          options: styleOptions,
          initial: 'outlined',
          constraint:
            'Both styles share the same silhouette. Outlined leaves the head and torso open.',
        },
        {
          key: 'color',
          type: 'color',
          label: 'Icon color',
          initial: defaultIconColor,
          constraint: 'One color is used for the head and torso.',
        },
        {
          key: 'lineWeight',
          type: 'number',
          label: 'Line weight',
          unit: 'px',
          min: 1,
          max: 20,
          step: 0.1,
          initial: defaultLineWeight,
          hint: 'Sets how thick the outline is.',
          constraint:
            'The weight leaves space inside both outlines, even when the head overlaps the torso.',
        },
      ],
    },
    {
      label: 'Head',
      parameters: [
        {
          key: 'height',
          type: 'number',
          label: 'Height',
          unit: 'px',
          min: 1,
          max: ICON_SIZE,
          step: 0.1,
          initial: ICON_SIZE,
          defaultWhenMissing: true,
          hint: 'Sets how high the head reaches above the bottom of the frame.',
          constraint: 'The head and torso resize to keep their ratio and neck gap.',
        },
        {
          key: 'headTorsoRatio',
          type: 'number',
          label: 'Head-to-torso ratio',
          unit: '%',
          min: 1,
          max: 375,
          step: 0.1,
          initial: 122.2,
          hint: 'At 100%, the head is as wide as the torso is tall.',
          constraint:
            'A larger ratio gives the head more of the available height.',
        },
        {
          key: 'neckHeight',
          type: 'number',
          label: 'Neck height',
          unit: 'px',
          min: -55,
          max: 120,
          step: 0.05,
          initial: -5.25,
          hint: 'Sets the gap from the bottom of the head to the top of the torso.',
          constraint:
            'At 0 the shapes touch. Negative values overlap them. The head and torso resize together to keep their ratio.',
        },
      ],
    },
    {
      label: 'Torso',
      parameters: [
        {
          key: 'curveOffset',
          type: 'number',
          label: 'Curve offset',
          unit: 'px',
          min: 0,
          max: 30,
          step: 0.1,
          initial: 5,
          hint: 'Sets how far each bottom curve runs along the base and side. Set it to 0 for square corners.',
          constraint:
            'The curves can extend up to a quarter of the torso height, measured at the center of the outline.',
        },
        {
          key: 'showBottomLine',
          type: 'checkbox',
          label: 'Show bottom line',
          initial: true,
          constraint:
            'Shows the flat line between the bottom corners in Outlined mode.',
        },
      ],
    },
  ],
  limits(p): LimitsMap {
    const { height, lineWeight, neckHeight } = p;
    const { availableHeight, headShare, torsoShare, headDiameter, torsoHeight } =
      dimensions(p);
    const minimumOpening = 8;
    const minimumPartSize = Math.max(24, minimumOpening + 2 * lineWeight);
    const maximumHeadDiameter = 90;
    const minimumHeadHere = Math.max(
      minimumPartSize,
      -2 * neckHeight - lineWeight
    );
    const minimumTorsoHere = Math.max(
      minimumPartSize,
      minimumOpening + lineWeight - neckHeight
    );
    const maximumHeadHere = Math.min(
      maximumHeadDiameter,
      availableHeight - minimumTorsoHere
    );
    const ratio = (diameter: number) =>
      (100 * diameter) / (availableHeight - diameter);
    return {
      lineWeight: [
        -2 * neckHeight - headDiameter,
        Math.min(
          (headDiameter - minimumOpening) / 2,
          (torsoHeight - minimumOpening) / 2,
          torsoHeight + neckHeight - minimumOpening
        ),
      ],
      height: [
        neckHeight + Math.max(minimumHeadHere / headShare, minimumTorsoHere / torsoShare),
        neckHeight + maximumHeadDiameter / headShare,
      ],
      headTorsoRatio: [ratio(minimumHeadHere), ratio(maximumHeadHere)],
      neckHeight: [
        Math.max(
          height - maximumHeadDiameter / headShare,
          -(height * headShare + lineWeight) / (2 - headShare),
          (minimumOpening + lineWeight - height * torsoShare) / headShare
        ),
        height - minimumPartSize / Math.min(headShare, torsoShare),
      ],
      curveOffset: [
        0,
        Math.floor((torsoHeight - lineWeight) * 2.5 + 1e-8) / 10,
      ],
    };
  },
  fit(p) {
    const lim = accountIconDesign.limits!(p);
    p.curveOffset = Math.min(p.curveOffset, lim.curveOffset[1]);
  },
  draw(svg, p) {
    const { head, torso } = geometry(p);
    const { layer, color } = artworkPaint(svg, p.color);
    const paint = {
      fill: p.appearance === 'filled' ? color : 'none',
      stroke: color,
      'stroke-width': p.lineWeight,
    };
    layer.append(
      svgNode('path', { d: torso, 'stroke-linejoin': 'miter', ...paint }),
      svgNode('circle', { ...head, ...paint })
    );
  },
  drawParameterHighlight(layer, p, key) {
    const { head, torso, shoulders, bottomCorners, bottomLine } = geometry(p);
    const paint = {
      class: 'parameter-highlight',
      fill: 'none',
      'stroke-width': p.lineWeight,
      'stroke-linejoin': 'miter',
    };
    switch (key) {
      case 'appearance':
      case 'color':
      case 'lineWeight':
      case 'height':
      case 'headTorsoRatio':
        layer.append(svgNode('path', { d: torso, ...paint }), svgNode('circle', { ...head, ...paint }));
        break;
      case 'neckHeight': {
        const x = roundNumber(head.r / 2);
        const y = roundNumber(head.cy + Math.sqrt(head.r ** 2 - x ** 2));
        const lowerHead = `M ${x} ${y} A ${head.r} ${head.r} 0 0 1 ${-x} ${y}`;
        layer.append(svgNode('path', { d: `${shoulders} ${lowerHead}`, ...paint }));
        break;
      }
      case 'curveOffset':
        layer.append(svgNode('path', { d: bottomCorners, ...paint }));
        break;
      case 'showBottomLine':
        layer.append(svgNode('path', {
          d: bottomLine,
          ...paint,
          'stroke-dasharray': p.appearance === 'outlined' && !p.showBottomLine ? '3 2' : undefined,
        }));
        break;
    }
  },
  drawGuides(layer, p) {
    const { head, torso, shoulder, headBottom, torsoTop, corner } = geometry(p);
    const headEdge = roundNumber(head.r + p.lineWeight / 2);
    const headTickTop = roundNumber(head.cy - 2);
    const headTickBottom = roundNumber(head.cy + 2);
    const headTicks = [-headEdge, 0, headEdge]
      .map((x) => `M ${x} ${headTickTop} V ${headTickBottom}`)
      .join(' ');
    layer.append(
      svgNode('path', { d: torso, class: 'construction' }),
      svgNode('circle', { ...head, class: 'construction' }),
      svgNode('path', {
        d: `M ${-headEdge} ${head.cy} H ${headEdge} ${headTicks}`,
        class: 'construction construction-measurement',
      }, svgNode('title', {}, 'Head diameter')),
      svgNode('path', {
        d: `M -3 ${headBottom} H 3 M 0 ${headBottom} V ${torsoTop} M -3 ${torsoTop} H 3`,
        class: 'construction construction-measurement',
      }, svgNode('title', {}, 'Neck height'))
    );
    const curveGuides = svgNode('g', { class: 'curve-point-guides' });
    const [[startX, startY], [firstX, firstY], [secondX, secondY], [endX, endY]] = shoulder;
    for (const sign of [-1, 1]) {
      curveGuides.append(
        svgNode('path', {
          d: `M ${sign * startX} ${startY} L ${sign * firstX} ${firstY} ` +
            `M ${sign * endX} ${endY} L ${sign * secondX} ${secondY}`,
          class: 'construction bezier-handles',
        }),
        curveEndpoint(sign * startX, startY, 'Shoulder curve start'),
        curveEndpoint(sign * endX, endY, 'Shoulder curve end'),
        curveControlPoint(sign * firstX, firstY, 'Shoulder control point'),
        curveControlPoint(sign * secondX, secondY, 'Shoulder control point')
      );
      const { x, y, sideY, baseX } = corner;
      const controlX = sign * x;
      if (p.curveOffset > 0) {
        curveGuides.append(
          svgNode('path', {
            d: `M ${controlX} ${sideY} V ${y} H ${sign * baseX}`,
            class: 'construction',
          }),
          curveEndpoint(controlX, sideY, 'Side endpoint'),
          curveEndpoint(sign * baseX, y, 'Base endpoint')
        );
      }
      curveGuides.append(curveControlPoint(
        controlX, y, p.curveOffset > 0 ? 'Bézier control point' : 'Square corner'
      ));
    }
    layer.append(curveGuides);
  },
};
