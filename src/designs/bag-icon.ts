import { artworkPaint, svgNode } from '~/lib/svg';
import type { IconDesign, LimitsMap, SectionExtraInfo } from '~/lib/types';
import { cornerJoinOptions, defaultIconColor, defaultLineWeight, styleOptions } from './appearance';

export type BagIconParams = {
  appearance: 'filled' | 'outlined';
  color: string;
  lineWeight: number;
  sideAngle: number;
  topCurveOffset: number;
  curveOffset: number;
  bagHeight: number;
  bodyCorners: 'round' | 'square' | 'bevel';
  handleRadius: number;
  handleHeight: number;
  handleExtensionPercent: number;
  lineCap: 'round' | 'square';
};

const size = 120;
const half = size / 2;
const radiansPerDegree = Math.PI / 180;
const minBaseHalf = 0.05;

const pathNumber = (num: number) => Number(num.toFixed(6));
const roundToTenth = (num: number) => Number(num.toFixed(1));
const svgPoint = ([x, y]: [number, number]) =>
  `${pathNumber(x)} ${pathNumber(-y)}`;

function side(angle: number) {
  const tilt = (90 - angle) * radiansPerDegree;
  const rise = Math.cos(tilt);
  const slope = Math.tan(tilt);
  return { slope, rise, run: slope * rise };
}

function edgeHalfWidth(
  inset: number,
  cornerAngle: number,
  miter: boolean
): number {
  return (
    half -
    (miter ? inset / Math.tan((cornerAngle * radiansPerDegree) / 2) : inset)
  );
}

function bodyDimensions({
  curveOffset,
  topCurveOffset,
  bagHeight,
  sideAngle,
  lineWeight,
  bodyCorners,
}: BagIconParams) {
  const wall = side(sideAngle);
  const inset = lineWeight / 2;
  const bodyRise = roundToTenth(bagHeight - lineWeight);
  const square = bodyCorners === 'square';
  const taper = bodyRise * wall.slope;
  if (sideAngle > 90) {
    const topHalf = edgeHalfWidth(
      inset,
      180 - sideAngle,
      square && topCurveOffset === 0
    );
    return { wall, inset, bodyRise, baseHalf: topHalf + taper, topHalf };
  }
  const baseHalf = edgeHalfWidth(inset, sideAngle, square && curveOffset === 0);
  return { wall, inset, bodyRise, baseHalf, topHalf: baseHalf - taper };
}

function handleHalfWidth(radius: number, lineWeight: number): number {
  return Math.min(lineWeight / 2, radius / 3);
}

function bodyMiterLimit(lineWeight: number): number {
  return Math.ceil(Math.hypot(size / lineWeight, 1));
}

function geometry(settings: BagIconParams) {
  const {
    curveOffset,
    topCurveOffset,
    bagHeight,
    handleRadius: r,
    handleHeight,
    handleExtensionPercent,
    lineWeight,
    lineCap,
  } = settings;
  const top = -half + bagHeight;
  const { wall, inset, bodyRise, baseHalf, topHalf } = bodyDimensions(settings);
  const bottom = -half + inset;
  const bodyTop = bottom + bodyRise;
  const A: [number, number] = [-baseHalf, bottom];
  const B: [number, number] = [baseHalf, bottom];
  const C: [number, number] = [topHalf, bodyTop];
  const D: [number, number] = [-C[0], bodyTop];
  const E: [number, number] = [baseHalf - curveOffset, bottom];
  const F: [number, number] = [
    baseHalf - curveOffset * wall.run,
    bottom + curveOffset * wall.rise,
  ];
  const G: [number, number] = [-baseHalf + curveOffset, bottom];
  const H: [number, number] = [-F[0], F[1]];
  const N: [number, number] = [
    topHalf + topCurveOffset * wall.run,
    bodyTop - topCurveOffset * wall.rise,
  ];
  const O: [number, number] = [topHalf - topCurveOffset, bodyTop];
  const P: [number, number] = [-O[0], O[1]];
  const Q: [number, number] = [-N[0], N[1]];

  const arcBase = top + handleHeight - r;
  const clearance = arcBase - bodyTop;
  const arcY = pathNumber(-arcBase);
  const capRadius = handleHalfWidth(r, lineWeight);
  const inner = r - 2 * capRadius;
  const handleExtension = (half + bodyTop) * (handleExtensionPercent / 100);
  const capDepth = Math.min(capRadius, handleExtension);
  const capCenter = bodyTop - handleExtension + capDepth;
  const joinY = Math.min(
    half - capDepth,
    Math.max(-capCenter, -top + Math.min(lineWeight, 1))
  );
  const capY = pathNumber(joinY + (lineCap === 'square' ? capDepth : 0));
  const capTo = (x: number) =>
    lineCap === 'round'
      ? `A ${pathNumber(capRadius)} ${pathNumber(capDepth)} 0 0 0 ${pathNumber(x)} ${capY}`
      : `H ${pathNumber(x)}`;
  const centerRadius = r - capRadius;
  const J: [number, number] = [centerRadius, arcBase];
  const K: [number, number] = [-centerRadius, arcBase];
  const L: [number, number] = [centerRadius, capCenter];
  const M: [number, number] = [-centerRadius, capCenter];
  const handle =
    r === 0
      ? ''
      : [
          `M ${r} ${capY} L ${r} ${arcY}`,
          `A ${r} ${r} 0 0 0 ${-r} ${arcY} L ${-r} ${capY}`,
          `${capTo(-inner)} V ${arcY}`,
          `A ${pathNumber(inner)} ${pathNumber(inner)} 0 0 1 ${svgPoint([inner, arcBase])}`,
          `V ${capY} ${capTo(r)} Z`,
        ].join(' ');
  const handleEnds = (y: number) => [
    `M ${-r} ${y} V ${capY} ${capTo(-inner)} V ${y} Z`,
    `M ${pathNumber(inner)} ${y} V ${capY} ${capTo(r)} V ${y} Z`,
  ].join(' ');
  const bottomRight = `Q ${svgPoint(B)} ${svgPoint(F)}`;
  const bottomLeft = `Q ${svgPoint(A)} ${svgPoint(G)}`;
  const topRight = `Q ${svgPoint(C)} ${svgPoint(O)}`;
  const topLeft = `Q ${svgPoint(D)} ${svgPoint(Q)}`;
  const rightWall = `L ${svgPoint(topCurveOffset ? N : C)}`;
  const leftWall = `L ${svgPoint(curveOffset ? H : A)}`;
  const topEdge = topCurveOffset
    ? `${topRight} L ${svgPoint(P)} ${topLeft}`
    : `L ${svgPoint(D)}`;
  const body = [
    curveOffset
      ? `M ${svgPoint(G)} L ${svgPoint(E)} ${bottomRight}`
      : `M ${svgPoint(A)} L ${svgPoint(B)}`,
    rightWall,
    topEdge,
    curveOffset ? `${leftWall} ${bottomLeft} Z` : 'Z',
  ].join(' ');
  const rightWallStart = `M ${svgPoint(curveOffset ? F : B)}`;
  const sidePaths = [
    `${rightWallStart} ${rightWall}`,
    `M ${svgPoint(topCurveOffset ? Q : D)} ${leftWall}`,
  ].join(' ');
  // At zero offset, highlight the short runs a curve would replace.
  const squareCorners = (isTop: boolean) => {
    const [x, y] = isTop ? C : B;
    const flatRun = Math.min(4, Math.max(0, x));
    const remainingSide = bodyRise / wall.rise - (isTop ? curveOffset : topCurveOffset);
    const sideRun = (isTop ? -1 : 1) * Math.max(0, Math.min(4, remainingSide));
    return [-1, 1].map((sign) => [
      `M ${svgPoint([sign * (x - sideRun * wall.run), y + sideRun * wall.rise])}`,
      `L ${svgPoint([sign * x, y])} L ${svgPoint([sign * (x - flatRun), y])}`,
    ].join(' ')).join(' ');
  };
  const centerArc = pathNumber(centerRadius);
  const handleGuide = handle
    ? `M ${svgPoint(L)} L ${svgPoint(J)} A ${centerArc} ${centerArc} 0 0 0 ${svgPoint(K)} L ${svgPoint(M)}`
    : '';

  return {
    body,
    handle,
    handleGuide,
    sidePaths,
    upperBody: `${rightWallStart} ${rightWall} ${topEdge} ${leftWall}`,
    topCorners: topCurveOffset
      ? `M ${svgPoint(N)} ${topRight} M ${svgPoint(P)} ${topLeft}`
      : squareCorners(true),
    bottomCorners: curveOffset
      ? `M ${svgPoint(E)} ${bottomRight} M ${svgPoint(H)} ${bottomLeft}`
      : squareCorners(false),
    handleLegs: handle ? handleEnds(arcY) : '',
    handleTips: handle ? handleEnds(pathNumber(Math.max(arcY, capY - Math.max(4, capDepth)))) : '',
    clearance,
    legLength: arcBase - capCenter,
    points: { A, B, C, D, E, F, G, H, J, K, L, M, N, O, P, Q },
  };
}

function bodyJoins(p: BagIconParams): Record<string, string | number> {
  return p.bodyCorners === 'square'
    ? { 'stroke-linejoin': 'miter', 'stroke-miterlimit': bodyMiterLimit(p.lineWeight) }
    : { 'stroke-linejoin': p.bodyCorners };
}

function maxFlaredAngle({
  inset,
  squareTop,
  bodyRise,
  minimumBase,
  topCurveOffset,
  centerRadius,
  legDepth,
}: {
  inset: number;
  squareTop: boolean;
  bodyRise: number;
  minimumBase: number;
  topCurveOffset: number;
  centerRadius: number;
  legDepth: number;
}): number {
  let low = 900;
  let high = 1799;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const angle = mid / 10;
    const flare = -side(angle).slope;
    const topHalf = edgeHalfWidth(inset, 180 - angle, squareTop);
    const neededHalf = Math.max(
      minimumBase + bodyRise * flare,
      topCurveOffset,
      centerRadius + legDepth * flare
    );
    if (neededHalf <= topHalf + 1e-9) low = mid;
    else high = mid - 1;
  }
  return low / 10;
}

function minInwardAngle({
  inset,
  bodyRise,
  squareBase,
  minimumTop,
}: {
  inset: number;
  bodyRise: number;
  squareBase: boolean;
  minimumTop: number;
}): number {
  const outerRun = half - minimumTop;
  const bagHeight = bodyRise + 2 * inset;
  return squareBase
    ? (2 *
        Math.atan2(
          bagHeight,
          outerRun + Math.sqrt(outerRun ** 2 + bodyRise * bagHeight)
        )) /
        radiansPerDegree
    : Math.atan2(bodyRise, Math.max(0, outerRun - inset)) / radiansPerDegree;
}

function sliderBounds([min, max]: [number, number]): [number, number] {
  return [
    Math.ceil(min * 10 - 1e-8) / 10,
    Math.floor(max * 10 + 1e-8) / 10,
  ];
}

function parameterLimits(settings: BagIconParams): LimitsMap {
  const {
    curveOffset,
    topCurveOffset,
    bagHeight,
    handleRadius,
    handleHeight,
    handleExtensionPercent,
    sideAngle,
    lineWeight,
    bodyCorners,
  } = settings;
  const { wall, inset, bodyRise, baseHalf, topHalf } = bodyDimensions(settings);
  const square = bodyCorners === 'square';
  const flared = sideAngle > 90;
  const flare = Math.max(0, -wall.slope);
  const extension = handleExtensionPercent / 100;
  const legDepth = Math.min(bodyRise, extension * (bodyRise + inset));
  const centerRadius = handleRadius - handleHalfWidth(handleRadius, lineWeight);
  const minimumTop = Math.max(centerRadius, topCurveOffset);
  const combinedOffset = curveOffset + topCurveOffset;
  const sideLength = bodyRise / wall.rise;
  const curveAngle =
    combinedOffset <= bodyRise
      ? 90
      : Math.asin(bodyRise / combinedOffset) / radiansPerDegree;
  const minAngle =
    flared && curveAngle < 90
      ? 180 - curveAngle
      : minInwardAngle({
          inset,
          bodyRise,
          squareBase: square && curveOffset === 0,
          minimumTop,
        });
  const minimumBase = Math.max(minBaseHalf, curveOffset);
  const maxAngle =
    !flared && curveAngle < 90
      ? curveAngle
      : maxFlaredAngle({
          inset,
          squareTop: square && topCurveOffset === 0,
          bodyRise,
          minimumBase,
          topCurveOffset,
          centerRadius,
          legDepth,
        });
  const maxCenterRadius = topHalf - legDepth * flare;

  let maxBodyRise =
    wall.slope > 0 ? (baseHalf - minimumTop) / wall.slope : Infinity;
  let maxExtension = 100;
  if (flared) {
    const maxLegDepth = (topHalf - centerRadius) / flare;
    const maxRiseForLegs =
      extension === 0
        ? Infinity
        : Math.max(maxLegDepth, maxLegDepth / extension - inset);
    maxBodyRise = Math.min((topHalf - minimumBase) / flare, maxRiseForLegs);
    if (maxLegDepth < bodyRise - 1e-9) {
      maxExtension = (100 * maxLegDepth) / (bodyRise + inset);
    }
  }
  return {
    lineWeight: [0.5, 20],
    curveOffset: [
      0,
      Math.min(flared ? baseHalf : half - inset, sideLength - topCurveOffset),
    ],
    topCurveOffset: [
      0,
      Math.min(flared ? half - inset : topHalf, sideLength - curveOffset),
    ],
    bagHeight: [
      combinedOffset * wall.rise + lineWeight,
      Math.min(size, size - handleRadius + inset, lineWeight + maxBodyRise),
    ],
    handleRadius: [
      0,
      Math.min(
        handleHeight + inset,
        maxCenterRadius + inset,
        1.5 * maxCenterRadius
      ),
    ],
    handleHeight: [Math.max(0, handleRadius - inset), size - bagHeight],
    handleExtensionPercent: [0, maxExtension],
    sideAngle: [Math.max(0.1, minAngle), maxAngle],
  };
}

function fitBodyAndHandle(settings: BagIconParams): void {
  const square = settings.bodyCorners === 'square';
  while (true) {
    const squareBase = square && settings.curveOffset === 0;
    const squareTop = square && settings.topCurveOffset === 0;
    const inset = settings.lineWeight / 2;
    const bodyRise = roundToTenth(settings.bagHeight - settings.lineWeight);
    if (settings.sideAngle > 90) {
      const maxAngle = maxFlaredAngle({
        inset,
        squareTop,
        bodyRise,
        minimumBase: minBaseHalf,
        topCurveOffset: 0,
        centerRadius: 0,
        legDepth: 0,
      });
      settings.sideAngle = Math.min(settings.sideAngle, maxAngle);
    } else {
      const [minAngle] = sliderBounds([
        minInwardAngle({ inset, bodyRise, squareBase, minimumTop: 0 }),
        90,
      ]);
      settings.sideAngle = Math.max(settings.sideAngle, minAngle);
    }
    const { wall, baseHalf, topHalf } = bodyDimensions(settings);
    const sideLength = bodyRise / wall.rise;
    const [, maxBottom] = sliderBounds([0, Math.min(baseHalf, sideLength)]);
    settings.curveOffset = Math.min(settings.curveOffset, maxBottom);
    const [, maxTop] = sliderBounds([
      0,
      Math.min(topHalf, sideLength - settings.curveOffset),
    ]);
    settings.topCurveOffset = Math.min(settings.topCurveOffset, maxTop);

    const newMiter =
      square &&
      ((!squareBase && settings.curveOffset === 0) ||
        (!squareTop && settings.topCurveOffset === 0));
    if (!newMiter) break;
  }
  const [, maxRadius] = sliderBounds(parameterLimits(settings).handleRadius);
  settings.handleRadius = Math.min(settings.handleRadius, maxRadius);
}

const pointOffsets: Record<string, [number, number]> = {
  A: [-2, 6.2],
  B: [2, 6.2],
  C: [4, -2],
  D: [-4, -2],
  E: [-2, 6.2],
  F: [4, 0.8],
  G: [2, 6.2],
  H: [-4, 0.8],
  J: [4, -2],
  K: [-4, -2],
  L: [4, 2.2],
  M: [-4, 2.2],
  N: [4, 0.8],
  O: [0, -4],
  P: [0, -4],
  Q: [-4, 0.8],
};

const topCurvePointNames = new Set(['N', 'O', 'P', 'Q']);
const bottomCurvePointNames = new Set(['E', 'F', 'G', 'H']);
const handlePointNames = new Set(['J', 'K', 'L', 'M']);

export const bagIconDesign: IconDesign<BagIconParams> = {
  id: 'bag-icon',
  title: 'Bag icon',
  shortTitle: 'Bag',
  description: 'Shape the bag and download it as an SVG.',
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
            'Filled paints the bag body. Outlined leaves the center transparent.',
        },
        {
          key: 'color',
          type: 'color',
          label: 'Icon color',
          initial: defaultIconColor,
          constraint:
            'One solid color is used for the body, outline, and handle.',
        },
        {
          key: 'lineWeight',
          type: 'number',
          label: 'Line weight',
          unit: 'px',
          min: 0.5,
          max: 20,
          step: 0.1,
          initial: defaultLineWeight,
          hint: 'Sets how thick the outline and handle are. Small handles may use thinner lines.',
          constraint:
            'The handle stroke is capped at half the distance between the leg centerlines.',
        },
      ],
    },
    {
      label: 'Body',
      parameters: [
        {
          key: 'sideAngle',
          type: 'number',
          label: 'Side angle',
          unit: '°',
          min: 0.1,
          max: 179.9,
          step: 0.1,
          initial: 84,
          readoutOnly: true,
          formatReadout: (val) => `${val.toFixed(1)}°`,
          constraint:
            'Above 90°, the base narrows. The walls must clear the handle legs and leave room for the curves.',
        },
        {
          key: 'topCurveOffset',
          type: 'number',
          label: 'Top curve offset',
          unit: 'px',
          min: 0,
          max: 60,
          step: 0.1,
          initial: 0,
          hint: 'Sets how rounded the top corners are.',
          constraint:
            'The curves must fit across the top and share the walls with the bottom curves.',
        },
        {
          key: 'curveOffset',
          type: 'number',
          label: 'Bottom curve offset',
          unit: 'px',
          min: 0,
          max: 60,
          step: 0.1,
          initial: 16,
          hint: 'Sets how rounded the bottom corners are.',
          constraint:
            'The curves must fit along the base and share the walls with the top curves.',
        },
        {
          key: 'bagHeight',
          type: 'number',
          label: 'Bag height',
          unit: 'px',
          min: 0.5,
          max: 120,
          step: 0.1,
          initial: 76,
          hint: 'Sets how tall the bag body is.',
          constraint:
            'The stroke and curves set the minimum. A taller bag can shorten the handle to fit the canvas.',
        },
        {
          key: 'bodyCorners',
          type: 'choice',
          label: 'Corner join',
          options: {
            round: cornerJoinOptions.round,
            square: cornerJoinOptions.miter,
            bevel: cornerJoinOptions.bevel,
          },
          initial: 'round',
          constraint:
            'Sets how the stroke meets at body corners where the curve offset is zero.',
        },
      ],
    },
    {
      label: 'Handle',
      extraId: 'handle-construction',
      parameters: [
        {
          key: 'handleRadius',
          type: 'number',
          label: 'Handle radius',
          unit: 'px',
          min: 0,
          max: 60,
          step: 0.1,
          initial: 23,
          hint: 'Sets the width of the handle’s curve.',
          constraint:
            'The handle height limits the curve, and the leg centerlines must fit between the walls.',
        },
        {
          key: 'handleHeight',
          type: 'number',
          label: 'Handle height',
          unit: 'px',
          min: 0,
          max: size,
          step: 0.1,
          initial: 44,
          hint: 'Sets the distance from the top of the bag to the top of the handle.',
          constraint:
            'The curve sets the minimum. The top of the canvas sets the maximum.',
        },
        {
          key: 'handleExtensionPercent',
          type: 'number',
          label: 'Handle extension',
          unit: '%',
          min: 0,
          max: 100,
          step: 0.1,
          initial: 28.8,
          hint: 'Sets how far the tips reach toward the bottom of the canvas.',
          constraint:
            '0% ends at the top edge. Outward-sloping walls can limit how far the tips reach.',
        },
        {
          key: 'lineCap',
          type: 'choice',
          label: 'Handle line cap',
          options: { round: 'Round', square: 'Square' },
          initial: 'round',
          constraint:
            'Round curves the tips. Square gives them flat ends at the same depth.',
        },
      ],
    },
  ],
  limits: parameterLimits,
  migrateSavedSettings(saved) {
    if (Object.hasOwn(saved, 'handleHeight') || typeof saved.bagHeight !== 'number' || !Number.isFinite(saved.bagHeight)) {
      return saved;
    }
    return { ...saved, handleHeight: roundToTenth(size - saved.bagHeight) };
  },
  fit(p, changedKey) {
    if (changedKey === 'lineWeight') {
      p.bagHeight = Math.max(p.bagHeight, p.lineWeight);
    }
    if (changedKey === 'bagHeight' || changedKey === 'lineWeight') {
      p.handleHeight = Math.min(p.handleHeight, roundToTenth(size - p.bagHeight));
    }
    // A sharp corner starts consuming miter space as its curve reaches zero.
    const newMiter = p.bodyCorners === 'square' &&
      ((changedKey === 'curveOffset' && p.curveOffset === 0) ||
       (changedKey === 'topCurveOffset' && p.topCurveOffset === 0));
    if (changedKey === 'lineWeight' || changedKey === 'bodyCorners' || newMiter) {
      fitBodyAndHandle(p);
    }
  },
  draw(svg, p) {
    const { handle, body } = geometry(p);
    const { layer, color } = artworkPaint(svg, p.color);
    const bodyFill = p.appearance === 'outlined' ? 'none' : color;
    if (handle) {
      layer.append(svgNode('path', { fill: color, d: handle }));
    }
    layer.append(
      svgNode('path', {
        d: body,
        fill: bodyFill,
        stroke: color,
        'stroke-width': p.lineWeight,
        ...bodyJoins(p),
      })
    );
  },
  drawParameterHighlight(layer, p, key) {
    const shape = geometry(p);
    const outline = (d: string) => {
      if (d) layer.append(svgNode('path', {
        d,
        class: 'parameter-highlight',
        fill: 'none',
        'stroke-width': p.lineWeight,
        ...bodyJoins(p),
      }));
    };
    const handle = (d: string) => {
      if (d) layer.append(svgNode('path', { d, class: 'parameter-highlight is-filled' }));
    };
    switch (key) {
      case 'color':
      case 'lineWeight':
        handle(shape.handle);
        outline(shape.body);
        break;
      case 'appearance':
        outline(shape.body);
        break;
      case 'sideAngle':
        outline(shape.sidePaths);
        break;
      case 'bagHeight':
        outline(shape.upperBody);
        break;
      case 'topCurveOffset':
        outline(shape.topCorners);
        break;
      case 'curveOffset':
        outline(shape.bottomCorners);
        break;
      case 'bodyCorners':
        if (p.topCurveOffset === 0) outline(shape.topCorners);
        if (p.curveOffset === 0) outline(shape.bottomCorners);
        break;
      case 'handleRadius':
      case 'handleHeight':
        handle(shape.handle);
        break;
      case 'handleExtensionPercent':
        handle(shape.handleLegs);
        break;
      case 'lineCap':
        handle(shape.handleTips);
        break;
    }
  },
  drawGuides(layer, p) {
    const { body, handleGuide, points } = geometry(p);
    layer.append(svgNode('path', { d: body, class: 'construction' }));
    if (handleGuide) {
      layer.append(
        svgNode('path', {
          d: handleGuide,
          class: 'construction handle-guide',
        })
      );
    }
    const markerGroup = svgNode('g');
    for (const [name, [dx, dy]] of Object.entries(pointOffsets)) {
      if (topCurvePointNames.has(name) && p.topCurveOffset === 0) continue;
      if (bottomCurvePointNames.has(name) && p.curveOffset === 0) continue;
      if (handlePointNames.has(name) && p.handleRadius === 0) continue;
      const [px, py] = points[name as keyof typeof points];
      const cx = pathNumber(px);
      const cy = pathNumber(-py);
      markerGroup.append(
        svgNode('circle', {
          cx,
          cy,
          r: 1,
          class: name === 'A' || name === 'B' ? 'curve-control-point' : 'construction-point',
        }),
        svgNode(
          'text',
          {
            x: pathNumber(cx + dx),
            y: pathNumber(cy + dy),
            class: 'axis-label',
            'text-anchor': dx < 0 ? 'end' : 'start',
          },
          name
        )
      );
    }
    layer.append(markerGroup);
  },
  getFooterCaption(p) {
    return `Side angle ${p.sideAngle.toFixed(1)}°`;
  },
  getSectionExtra(extraId, p): SectionExtraInfo | null {
    if (extraId !== 'handle-construction') return null;
    const { clearance, legLength } = geometry(p);
    return {
      summary: 'Handle construction',
      measurements: [
        {
          label: 'From arc to top guide',
          value: p.handleRadius === 0 ? 'No handle' : `${clearance.toFixed(1)} px`,
        },
        {
          label: 'Centerline length of JL and KM',
          value: p.handleRadius === 0 ? '0.0 px' : `${legLength.toFixed(1)} px`,
        },
      ],
    };
  },
};
