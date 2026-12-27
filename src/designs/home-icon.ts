import { artworkPaint, roundNumber, svgNode } from '~/lib/svg';
import type { IconDesign, LimitsMap, NumberParameter } from '~/lib/types';
import { cornerJoinOptions, defaultIconColor, defaultLineWeight, styleOptions } from './appearance';

export type HomeIconParams = {
  appearance: 'filled' | 'outlined';
  color: string;
  lineWeight: number;
  joinType: 'round' | 'miter' | 'bevel';
  roofRise: number;
  apexCurveOffset: number;
  eaveJoinRadius: number;
  eaveTipRadius: number;
  wallHeight: number;
  floorWidth: number;
  curveOffset: number;
  doorWidth: number;
  doorHeight: number;
  doorCurveOffset: number;
};

const halfCanvas = 60;
const tolerance = 1e-8;
const ranges: Record<string, [number, number]> = {
  lineWeight: [1, 12],
  // Even at full rounding, the peak is at least half the rise above the eave centers.
  roofRise: [8, 4 * halfCanvas],
  // The full arch rises halfway from W and X toward A, so the vertical
  // distance from either tangent point to A is at most twice the canvas height.
  apexCurveOffset: [0, Math.ceil(Math.hypot(halfCanvas, 4 * halfCanvas))],
  eaveJoinRadius: [0, halfCanvas],
  eaveTipRadius: [1, 12],
  wallHeight: [24, 106],
  floorWidth: [10, 2 * halfCanvas],
  curveOffset: [0, 60],
  doorWidth: [8, 104],
  doorHeight: [12, 96],
  doorCurveOffset: [0, halfCanvas],
};

function distance(
  key: keyof HomeIconParams,
  label: string,
  initial: number,
  hint: string,
  constraint: string
): NumberParameter {
  const [min, max] = ranges[key];
  return {
    key,
    label,
    type: 'number',
    unit: 'px',
    min,
    max,
    step: 0.1,
    initial,
    hint,
    constraint,
  };
}

interface RoofFrame {
  inset: number;
  radius: number;
  eaveX: number;
  wallX: number;
  slope: number;
  inverseCosine: number;
  sine: number;
  baseY: number;
  wallTop: number;
  apexCornerY: number;
  eaveY: number;
  rightTipEntry: Point;
}

function roofFrame(p: HomeIconParams): RoofFrame {
  const inset = p.lineWeight / 2;
  const radius = p.eaveTipRadius;
  const eaveX = halfCanvas - radius - inset;
  const wallX = p.floorWidth / 2 - inset;
  const slope = p.roofRise / eaveX;
  const inverseCosine = Math.hypot(1, slope);
  const sine = slope / inverseCosine;
  const baseY = halfCanvas - inset;
  const wallTop = baseY - p.wallHeight;
  const apexY = wallTop - slope * wallX - radius * inverseCosine;
  const eaveY = apexY + p.roofRise;
  return {
    inset,
    radius,
    eaveX,
    wallX,
    slope,
    inverseCosine,
    sine,
    baseY,
    wallTop,
    apexCornerY: apexY - radius * inverseCosine,
    eaveY,
    rightTipEntry: [eaveX + radius * sine, eaveY - radius / inverseCosine],
  };
}

function minimumDoorWidth(weight: number): number {
  return Math.max(ranges.doorWidth[0], 2 * weight);
}

function minimumWallX(weight: number): number {
  return minimumDoorWidth(weight) / 2 + 2 * weight;
}

function minimumWallHeight(weight: number): number {
  return Math.max(ranges.wallHeight[0], ranges.doorHeight[0] + 2 * weight);
}

function maximumBottomCurve(p: HomeIconParams, roof: RoofFrame): number {
  return Math.min(p.wallHeight, roof.wallX - p.doorWidth / 2);
}

function maximumDoorCurve(p: HomeIconParams, roof: RoofFrame): number {
  const doorRadius = p.doorWidth / 2;
  return Math.min(p.doorHeight - doorRadius, roof.wallX - doorRadius - p.curveOffset);
}

function apexTangentLength({ rightTipEntry, inverseCosine }: RoofFrame): number {
  return rightTipEntry[0] * inverseCosine;
}

function maximumApexOffset(roof: RoofFrame): number {
  // Include the step that reaches the tangent even when its length is between steps.
  return Math.ceil(apexTangentLength(roof) * 10 - tolerance) / 10;
}

function minimumApexCurve(roof: RoofFrame): number {
  const { apexCornerY, inset, inverseCosine, sine } = roof;
  if (apexCornerY - inset * inverseCosine >= -halfCanvas - tolerance) return 0;
  return Math.max(0.1, (2 * (inset - halfCanvas - apexCornerY)) / sine);
}

function floorToTenth(value: number): number {
  return Math.floor(value * 10 + tolerance) / 10;
}

function apexClearance(p: HomeIconParams, roof: RoofFrame): number {
  const { apexCornerY, inset, inverseCosine, sine } = roof;
  const offset = Math.min(p.apexCurveOffset, apexTangentLength(roof));
  // The symmetric quadratic reaches its top at t = 0.5, halfway between
  // the control point height and the shared height of its two endpoints.
  // At zero offset, leave room for a miter even if another join is selected.
  const strokeInset = offset > 0 ? inset : inset * inverseCosine;
  return halfCanvas + apexCornerY + (offset * sine) / 2 - strokeInset;
}

function eaveClearance(p: HomeIconParams, roof: RoofFrame = roofFrame(p)): number {
  return halfCanvas - roof.eaveY - roof.radius - roof.inset - p.lineWeight;
}

function wallHeightRange(p: HomeIconParams, roof: RoofFrame): [number, number] {
  return [
    Math.max(
      minimumWallHeight(p.lineWeight),
      p.wallHeight - eaveClearance(p, roof)
    ),
    p.wallHeight + apexClearance(p, roof),
  ];
}

function roofOutlineFits(
  p: HomeIconParams,
  roof: RoofFrame = roofFrame(p)
): boolean {
  const { radius, eaveX, sine, wallX } = roof;
  return (
    radius + tolerance >= p.lineWeight &&
    apexClearance(p, roof) >= -tolerance &&
    wallX <= eaveX - radius * sine + tolerance &&
    wallX + tolerance >= minimumWallX(p.lineWeight) &&
    p.wallHeight + tolerance >= minimumWallHeight(p.lineWeight)
  );
}

function roofFits(p: HomeIconParams): boolean {
  const frame = roofFrame(p);
  return roofOutlineFits(p, frame) && eaveClearance(p, frame) >= -tolerance;
}

function rangeEdge(
  [min, max]: [number, number],
  matches: (value: number) => boolean,
  edge: 'min' | 'max' = 'max'
): number {
  let low = Math.ceil(min * 10 - tolerance);
  let high = Math.floor(max * 10 + tolerance);
  const findMaximum = edge === 'max';
  let result = findMaximum ? low - 1 : high + 1;
  while (low <= high) {
    const step = Math.floor((low + high) / 2);
    const valid = matches(step / 10);
    if (valid) result = step;
    if (valid === findMaximum) low = step + 1;
    else high = step - 1;
  }
  return result / 10;
}

function svgCoordinates(x: number, y: number): string {
  return `${roundNumber(x)} ${roundNumber(y)}`;
}

type Point = [x: number, y: number];

interface CurvePoints {
  start: Point;
  corner: Point;
  end: Point;
}

function quadraticCurve({ corner, end }: CurvePoints): string {
  return `Q ${svgCoordinates(...corner)} ${svgCoordinates(...end)}`;
}

function apexCurve(offset: number, roof: RoofFrame): CurvePoints {
  const { apexCornerY, inverseCosine, sine, rightTipEntry } = roof;
  const [x, y] = offset >= apexTangentLength(roof)
    ? rightTipEntry
    : [offset / inverseCosine, apexCornerY + offset * sine];
  return { start: [-x, y], corner: [0, apexCornerY], end: [x, y] };
}

interface EaveJoin {
  radius: number;
  wallY: number;
  eaveX: number;
  eaveY: number;
  onTip: boolean;
}

function joinRadiusAtTip({ radius, eaveX, wallX, sine }: RoofFrame): number {
  return Math.max(0, (eaveX - wallX - radius * sine) / (1 + sine));
}

function maximumEaveJoinRadius(p: HomeIconParams, roof: RoofFrame): number {
  const { radius, eaveX, eaveY, wallX, wallTop, inverseCosine, slope } = roof;
  const wallLength = Math.max(0, p.wallHeight - p.curveOffset);
  const straightRadius = wallLength / (inverseCosine + slope);
  if (straightRadius <= joinRadiusAtTip(roof)) return straightRadius;

  // At the limit, the join touches the tip and ends where the bottom curve starts.
  const run = eaveX - wallX;
  const verticalSpace = wallTop + wallLength - eaveY;
  return (verticalSpace ** 2 / (radius + run) - radius + run) / 2;
}

function eaveJoin(p: HomeIconParams, roof: RoofFrame): EaveJoin {
  const { radius, eaveX, eaveY, wallX, wallTop, inverseCosine, slope } = roof;
  const joinRadius = p.eaveJoinRadius;
  if (joinRadius === 0) {
    return { radius: 0, wallY: wallTop, eaveX: wallX, eaveY: wallTop, onTip: false };
  }

  if (joinRadius <= joinRadiusAtTip(roof)) {
    // A circular join trims the same distance along the two straight strokes.
    const trim = joinRadius * (inverseCosine + slope);
    const runTrim = trim / inverseCosine;
    return {
      radius: joinRadius,
      wallY: wallTop + trim,
      eaveX: wallX + runTrim,
      eaveY: wallTop + runTrim * slope,
      onTip: false,
    };
  }

  // With a short underside, meet the rounded tip. The circles touch where
  // the distance between their centers equals the sum of their radii.
  const run = eaveX - wallX;
  const centerOffsetY = Math.sqrt((radius + run) * (radius - run + 2 * joinRadius));
  const tangentRatio = radius / (radius + joinRadius);
  return {
    radius: joinRadius,
    wallY: eaveY + centerOffsetY,
    eaveX: eaveX + (joinRadius - run) * tangentRatio,
    eaveY: eaveY + centerOffsetY * tangentRatio,
    onTip: true,
  };
}

function roofPaths(frame: RoofFrame, apex: CurvePoints, join: EaveJoin, apexOffset: number) {
  const {
    radius, eaveX, eaveY, sine, inverseCosine, wallX, rightTipEntry,
  } = frame;
  const point = svgCoordinates;
  const offsetX = radius * sine;
  const offsetY = radius / inverseCosine;
  const arc = `A ${radius} ${radius} 0 0 1`;
  const joinRadius = roundNumber(join.radius);
  const joinArc = `A ${joinRadius} ${joinRadius} 0 0 0`;
  const tipX = join.onTip ? join.eaveX : eaveX - offsetX;
  const tipY = join.onTip ? join.eaveY : eaveY + offsetY;
  const leftTipEntry: Point = [-tipX, tipY];
  const leftTipExit: Point = [-rightTipEntry[0], rightTipEntry[1]];
  const rightTipExit: Point = [tipX, tipY];
  const leftJoin = joinRadius && `${joinArc} ${point(-join.eaveX, join.eaveY)}`;
  const rightJoin = joinRadius && `${joinArc} ${point(wallX, join.wallY)}`;
  const leftTipBottom = `${arc} ${point(-eaveX - radius, eaveY)}`;
  const rightTipBottom = `${arc} ${point(...rightTipExit)}`;
  const leftUnderEave = `L ${point(...leftTipEntry)}`;
  const rightUnderEave = `L ${point(join.eaveX, join.eaveY)}`;
  const peak = apexOffset > 0 && quadraticCurve(apex);
  const fullArch = point(...apex.end) === point(...rightTipEntry);
  const leftEave = [
    `M ${point(-wallX, join.wallY)}`,
    leftJoin,
    !join.onTip && leftUnderEave,
    leftTipBottom,
    `${arc} ${point(...leftTipExit)}`,
  ].filter(Boolean).join(' ');
  const rightEave = [
    `${arc} ${point(eaveX + radius, eaveY)}`,
    rightTipBottom,
    !join.onTip && rightUnderEave,
    rightJoin,
  ].filter(Boolean).join(' ');
  const roof = [
    leftEave,
    !fullArch && `L ${point(...apex.start)}`,
    peak,
    !fullArch && `L ${point(...rightTipEntry)}`,
    rightEave,
  ].filter(Boolean).join(' ');
  const eaves = [leftEave, `M ${point(...rightTipEntry)} ${rightEave}`];
  // When a wall join meets a tip directly, width changes their arc spans
  // instead of changing a straight run under the eave.
  const eaveUndersides = join.onTip
    ? [
        `M ${point(-wallX, join.wallY)} ${leftJoin} ${leftTipBottom}`,
        `M ${point(eaveX + radius, eaveY)} ${rightTipBottom} ${rightJoin}`,
      ]
    : [
        `M ${point(-join.eaveX, join.eaveY)} ${leftUnderEave}`,
        `M ${point(...rightTipExit)} ${rightUnderEave}`,
      ];
  return {
    roof, peak, fullArch, leftJoin, rightJoin, eaves, eaveUndersides,
    leftTipEntry, leftTipExit, rightTipExit,
  };
}

function homeGeometry(p: HomeIconParams) {
  const frame = roofFrame(p);
  const { wallX, baseY } = frame;
  const point = svgCoordinates;
  const join = eaveJoin(p, frame);
  const apex = apexCurve(p.apexCurveOffset, frame);
  const roofSegments = roofPaths(frame, apex, join, p.apexCurveOffset);
  const baseOffset = p.curveOffset;
  const leftBase: CurvePoints = {
    start: [-wallX + baseOffset, baseY],
    corner: [-wallX, baseY],
    end: [-wallX, baseY - baseOffset],
  };
  const rightBase: CurvePoints = {
    start: [wallX, baseY - baseOffset],
    corner: [wallX, baseY],
    end: [wallX - baseOffset, baseY],
  };
  const doorRadius = p.doorWidth / 2;
  const doorTop = baseY - p.doorHeight;
  const springY = doorTop + doorRadius;
  const doorOffset = p.doorCurveOffset;
  const rightDoor: CurvePoints = {
    start: [doorRadius + doorOffset, baseY],
    corner: [doorRadius, baseY],
    end: [doorRadius, baseY - doorOffset],
  };
  const leftDoor: CurvePoints = {
    start: [-doorRadius, baseY - doorOffset],
    corner: [-doorRadius, baseY],
    end: [-doorRadius - doorOffset, baseY],
  };
  const rightWall = `V ${roundNumber(rightBase.start[1])}`;
  const rightFloor = `H ${roundNumber(rightDoor.start[0])}`;
  const leftFloor = `H ${roundNumber(leftBase.start[0])}`;
  const rightJamb = `V ${roundNumber(springY)}`;
  const arch = `A ${doorRadius} ${doorRadius} 0 0 0 ${point(-doorRadius, springY)}`;
  const leftJamb = `V ${roundNumber(leftDoor.start[1])}`;
  const rightWallPath = [rightWall, baseOffset > 0 && quadraticCurve(rightBase), rightFloor]
    .filter(Boolean).join(' ');
  const doorPath = [
    doorOffset > 0 && quadraticCurve(rightDoor),
    rightJamb,
    arch,
    leftJamb,
    doorOffset > 0 && quadraticCurve(leftDoor),
  ].filter(Boolean).join(' ');
  const leftWallPath = [leftFloor, baseOffset > 0 && quadraticCurve(leftBase)]
    .filter(Boolean).join(' ');
  const wallRuns = [
    `M ${point(wallX, join.wallY)} ${rightWall}`,
    `M ${point(...leftBase.end)} V ${roundNumber(join.wallY)}`,
  ];
  const floorRuns = [
    `M ${point(...rightBase.end)} ${rightFloor}`,
    `M ${point(...leftDoor.end)} ${leftFloor}`,
  ];
  const doorJambs = [
    `M ${point(...rightDoor.end)} ${rightJamb}`,
    `M ${point(-doorRadius, springY)} ${leftJamb}`,
  ];
  const doorOpening = `${doorJambs[0]} ${arch} ${leftJamb}`;
  const outline = `${roofSegments.roof} ${rightWallPath} ${doorPath} ${leftWallPath} Z`;
  return {
    ...frame, ...roofSegments, outline, wallRuns, floorRuns, doorJambs, doorOpening, apex, join,
    leftBase, rightBase, leftDoor, rightDoor, doorRadius, doorTop, springY,
  };
}

function parameterPaths(p: HomeIconParams, shape: ReturnType<typeof homeGeometry>, key: string): string[] {
  const {
    roof, wallRuns, floorRuns, doorJambs, doorOpening, outline, apex, peak,
    join, leftJoin, rightJoin, eaves, eaveUndersides,
    wallX, baseY, leftBase, rightBase, leftDoor, rightDoor, doorRadius, springY,
  } = shape;
  const point = svgCoordinates;
  const localLength = 4;

  switch (key) {
    case 'appearance':
    case 'color':
    case 'lineWeight':
    case 'joinType':
      return [outline];
    case 'roofRise':
      return [roof];
    case 'eaveTipRadius':
      return eaves;
    case 'floorWidth':
      return [...floorRuns, ...eaveUndersides, ...(join.onTip ? wallRuns : [])];
    case 'wallHeight':
      return wallRuns;
    case 'apexCurveOffset': {
      if (peak) return [`M ${point(...apex.start)} ${peak}`];
      // At zero, show the short runs that the curve would replace.
      const { start, corner, end } = apexCurve(localLength, shape);
      return [`M ${point(...start)} L ${point(...corner)} L ${point(...end)}`];
    }
    case 'eaveJoinRadius': {
      if (leftJoin && rightJoin) {
        return [
          `M ${point(-wallX, join.wallY)} ${leftJoin}`,
          `M ${point(join.eaveX, join.eaveY)} ${rightJoin}`,
        ];
      }
      const run = Math.max(0, Math.min(localLength / shape.inverseCosine, shape.rightTipExit[0] - wallX));
      const endX = wallX + run;
      const endY = join.wallY + run * shape.slope;
      const wallY = Math.min(join.wallY + localLength, rightBase.start[1]);
      return [-1, 1].map((side) =>
        `M ${point(side * wallX, wallY)} V ${roundNumber(join.wallY)} L ${point(side * endX, endY)}`
      );
    }
    case 'curveOffset': {
      if (p.curveOffset > 0) {
        return [leftBase, rightBase].map((curve) =>
          `M ${point(...curve.start)} ${quadraticCurve(curve)}`
        );
      }
      const wallY = Math.max(join.wallY, baseY - localLength);
      const baseX = Math.max(rightDoor.start[0], wallX - localLength);
      return [-1, 1].map((side) =>
        `M ${point(side * wallX, wallY)} V ${roundNumber(baseY)} H ${roundNumber(side * baseX)}`
      );
    }
    case 'doorCurveOffset': {
      if (p.doorCurveOffset > 0) {
        return [leftDoor, rightDoor].map((curve) =>
          `M ${point(...curve.start)} ${quadraticCurve(curve)}`
        );
      }
      const jambY = Math.max(springY, baseY - localLength);
      const baseX = Math.min(rightBase.end[0], doorRadius + localLength);
      return [-1, 1].map((side) =>
        `M ${point(side * doorRadius, jambY)} V ${roundNumber(baseY)} H ${roundNumber(side * baseX)}`
      );
    }
    case 'doorWidth':
      return [doorOpening];
    case 'doorHeight':
      return doorJambs;
    default:
      return [];
  }
}

type GuideLabel = [letter: string, title: string, dx: number, dy: number];

function guideMarker([x, y]: Point, [letter, title, dx, dy]: GuideLabel, corner = false) {
  return svgNode(
    'g',
    { class: 'construction-marker' },
    svgNode('title', {}, title),
    corner
      ? svgNode('rect', {
          class: 'curve-control-point',
          x: -0.85,
          y: -0.85,
          width: 1.7,
          height: 1.7,
          transform: `translate(${svgCoordinates(x, y)}) rotate(45)`,
        })
      : svgNode('circle', {
          class: 'construction-point',
          cx: roundNumber(x),
          cy: roundNumber(y),
          r: 0.85,
        }),
    svgNode('text', {
      x: roundNumber(x + dx),
      y: roundNumber(y + dy),
      class: 'construction-label',
      'text-anchor': 'middle',
    }, letter)
  );
}

function curveGuides(
  { start, corner, end }: CurvePoints,
  [startLabel, cornerLabel, endLabel]: [GuideLabel, GuideLabel, GuideLabel],
  active: boolean,
  tangentIntersection = corner
) {
  const group = svgNode('g', { class: 'construction-curve' });
  if (active) {
    const point = svgCoordinates;
    group.append(
      svgNode('path', {
        d: `M ${point(...start)} L ${point(...tangentIntersection)} L ${point(...end)}`,
        class: 'construction',
      }),
      guideMarker(start, startLabel),
      guideMarker(end, endLabel)
    );
  }
  group.append(guideMarker(corner, cornerLabel, true));
  return group;
}

export const homeIconDesign: IconDesign<HomeIconParams> = {
  id: 'home-icon',
  title: 'Home icon',
  shortTitle: 'Home',
  description:
    'Shape the roof, walls, and doorway. The roof tips and base stay flush with the canvas.',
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
          defaultWhenMissing: true,
          constraint: 'Filled paints the house and leaves the doorway open. Outlined traces the same shape.',
        },
        {
          key: 'color',
          type: 'color',
          label: 'Icon color',
          initial: defaultIconColor,
          constraint: 'Sets the color of the outline and fill.',
        },
        distance(
          'lineWeight',
          'Line weight',
          defaultLineWeight,
          'Sets the thickness of the outline.',
          'Thicker lines need more room around the doorway and inside the roof outline.'
        ),
        {
          key: 'joinType',
          type: 'choice',
          label: 'Corner join',
          initial: 'round',
          options: cornerJoinOptions,
          constraint: 'Sets how the stroke meets at corners throughout the icon.',
        },
      ],
    },
    {
      label: 'Roof',
      parameters: [
        distance(
          'roofRise',
          'Roof rise',
          42,
          'Sets the rise of the roof slopes from the eave centers.',
          'The roof stroke must fit inside the grid, and the eaves must stay above the base. A larger apex curve offset can allow more rise.'
        ),
        distance(
          'apexCurveOffset',
          'Apex curve offset',
          4.4,
          'Sets how far the curve extends along each slope from A. Set to 0 for a sharp peak.',
          'At the maximum offset the curve runs from W to X. Tall walls can require a minimum offset to keep the roof stroke inside the grid.'
        ),
        distance(
          'eaveJoinRadius',
          'Eave join radius',
          0,
          'Rounds the joins at D and E. Set to 0 for sharp corners.',
          'The join must fit above the bottom curve.'
        ),
        distance(
          'eaveTipRadius',
          'Eave tip radius',
          5.5,
          'Measured from B and C to each rounded tip’s stroke centerline.',
          'The radius must be at least the line weight and leave room for the eaves to meet the walls.'
        ),
      ],
    },
    {
      label: 'Base',
      parameters: [
        distance(
          'wallHeight',
          'Wall height',
          46,
          'Raises the walls and roof from the fixed base.',
          'The walls leave room for the doorway and keep the eaves above the base. Point A can extend past the grid when the roof stroke still fits.'
        ),
        distance(
          'floorWidth',
          'Floor width',
          90,
          'Sets the width from the outside of one wall to the outside of the other.',
          'The walls must meet the underside of the roof and leave room for the doorway. The eaves stay above the base.'
        ),
        distance(
          'curveOffset',
          'Bottom curve offset',
          2,
          'Sets how rounded the bottom corners are.',
          'The curves must fit along the walls and stop at the door jambs.'
        ),
      ],
    },
    {
      label: 'Door',
      parameters: [
        distance(
          'doorWidth',
          'Door width',
          22,
          'Widens the door and its semicircular arch.',
          'The arch must fit above the base, with clear space on both sides of the door.'
        ),
        distance(
          'doorHeight',
          'Door height',
          36,
          'Sets the height from the base to the top of the arch.',
          'The arch must fit within the door height and sit below the eaves.'
        ),
        distance(
          'doorCurveOffset',
          'Door curve offset',
          0,
          'Sets how far each bottom curve extends along the base and door jamb.',
          'The curves must fit below the arch and between the doorway and the outer bottom curves.'
        ),
      ],
    },
  ],
  limits(p): LimitsMap {
    const roof = roofFrame(p);
    const { inset, radius, eaveX, sine, slope, wallX, inverseCosine } = roof;
    const widestWallX = Math.min(
      eaveX - radius * sine,
      wallX + apexClearance(p, roof) / slope
    );
    const maxEaveRun =
      (p.wallHeight - p.lineWeight + radius * (inverseCosine - 1)) / slope;
    const minDoorWidth = minimumDoorWidth(p.lineWeight);
    const tipRadiusRange: [number, number] = [p.lineWeight, ranges.eaveTipRadius[1]];
    const [minRise, maxRise] = ranges.roofRise;
    const riseFits = (roofRise: number) => roofFits({ ...p, roofRise });
    return {
      lineWeight: [
        ranges.lineWeight[0],
        rangeEdge(ranges.lineWeight, (lineWeight) =>
          roofFits({ ...p, lineWeight })
        ),
      ],
      roofRise: [
        rangeEdge([minRise, p.roofRise], riseFits, 'min'),
        rangeEdge([p.roofRise, maxRise], riseFits),
      ],
      apexCurveOffset: [minimumApexCurve(roof), maximumApexOffset(roof)],
      eaveJoinRadius: [0, maximumEaveJoinRadius(p, roof)],
      eaveTipRadius: [
        rangeEdge(
          tipRadiusRange,
          (eaveTipRadius) => eaveClearance({ ...p, eaveTipRadius }) >= -tolerance,
          'min'
        ),
        rangeEdge(tipRadiusRange, (eaveTipRadius) => roofOutlineFits({ ...p, eaveTipRadius })),
      ],
      wallHeight: wallHeightRange(p, roof),
      floorWidth: [
        2 * (inset + Math.max(eaveX - maxEaveRun, minimumWallX(p.lineWeight))),
        2 * (inset + widestWallX),
      ],
      curveOffset: [0, maximumBottomCurve(p, roof)],
      doorWidth: [
        minDoorWidth,
        Math.min(2 * p.doorHeight, 2 * (wallX - 2 * p.lineWeight)),
      ],
      doorHeight: [
        Math.max(ranges.doorHeight[0], p.doorWidth / 2),
        p.wallHeight - 2 * p.lineWeight,
      ],
      doorCurveOffset: [0, maximumDoorCurve(p, roof)],
    };
  },
  fit(p, changedKey) {
    const roof = roofFrame(p);
    if (['lineWeight', 'floorWidth', 'wallHeight'].includes(changedKey)) {
      p.doorHeight = Math.min(
        p.doorHeight,
        floorToTenth(p.wallHeight - 2 * p.lineWeight)
      );
      const maxWidth = Math.min(
        2 * p.doorHeight,
        2 * (roof.wallX - 2 * p.lineWeight)
      );
      p.doorWidth = Math.max(
        minimumDoorWidth(p.lineWeight),
        Math.min(p.doorWidth, floorToTenth(maxWidth))
      );
    }
    p.curveOffset = Math.min(
      p.curveOffset,
      floorToTenth(maximumBottomCurve(p, roof))
    );
    p.doorCurveOffset = Math.min(p.doorCurveOffset, floorToTenth(maximumDoorCurve(p, roof)));
    p.apexCurveOffset = Math.min(p.apexCurveOffset, maximumApexOffset(roof));
    p.eaveJoinRadius = Math.min(p.eaveJoinRadius, floorToTenth(maximumEaveJoinRadius(p, roof)));
  },
  draw(svg, p) {
    const { outline } = homeGeometry(p);
    const { layer, color } = artworkPaint(svg, p.color);
    layer.append(svgNode('path', {
      d: outline,
      fill: p.appearance === 'filled' ? color : 'none',
      stroke: color,
      'stroke-width': p.lineWeight,
      'stroke-linejoin': p.joinType,
    }));
  },
  drawParameterHighlight(layer, p, key) {
    const shape = homeGeometry(p);
    for (const d of parameterPaths(p, shape, key)) {
      layer.append(svgNode('path', {
        class: 'parameter-highlight',
        d,
        fill: 'none',
        'stroke-width': p.lineWeight,
        'stroke-linejoin': p.joinType,
      }));
    }
  },
  drawGuides(layer, p) {
    const shape = homeGeometry(p);
    const {
      eaveX, eaveY, wallX, wallTop, baseY, doorRadius, doorTop, springY,
      apex, fullArch, join, leftBase, rightBase, leftDoor, rightDoor,
      leftTipEntry, leftTipExit, rightTipEntry, rightTipExit,
    } = shape;
    const leftJoin: CurvePoints = {
      start: [-wallX, join.wallY],
      corner: [-wallX, wallTop],
      end: [-join.eaveX, join.eaveY],
    };
    const rightJoin: CurvePoints = {
      start: [join.eaveX, join.eaveY],
      corner: [wallX, wallTop],
      end: [wallX, join.wallY],
    };
    const point = svgCoordinates;
    const tipMeetsJoin = point(...rightTipExit) === point(...rightJoin.start);
    const tipMeetsWall = tipMeetsJoin && join.radius === 0;
    // The common tangent at the tip is perpendicular to its radius. Extend
    // it to the vertical wall tangent, keeping D and E as reference points.
    const wallTangentY = join.onTip
      ? join.eaveY - (join.eaveX - eaveX) * (wallX - join.eaveX) / (join.eaveY - eaveY)
      : wallTop;
    layer.append(
      svgNode('path', {
        d: `M ${point(-doorRadius, springY)} H ${roundNumber(doorRadius)} M ${point(0, doorTop)} V ${roundNumber(baseY)}`,
        class: 'construction',
      }),
      curveGuides(apex, [
        fullArch
          ? ['W', 'Left eave tip exit and apex curve start', -3, -3]
          : ['I', 'Apex curve start on left slope', -4, 1.5],
        ['A', 'Apex curve control point', 0, -3],
        fullArch
          ? ['X', 'Apex curve end and right eave tip entry', 3, -3]
          : ['J', 'Apex curve end on right slope', 4, 1.5],
      ], p.apexCurveOffset > 0),
      curveGuides(leftJoin, [
        ['K', 'Left eave join start on wall', 4, 1.5],
        ['D', tipMeetsWall ? 'Left wall top and eave tip entry' : 'Left wall top before rounding', 0, -3],
        tipMeetsJoin
          ? ['L', 'Left eave join end and tip entry', -2, 5]
          : ['L', 'Left eave join end on underside', 3, 4],
      ], p.eaveJoinRadius > 0, [-wallX, wallTangentY]),
      curveGuides(rightJoin, [
        tipMeetsJoin
          ? ['M', 'Right eave tip exit and join start', 2, 5]
          : ['M', 'Right eave join start on underside', -3, 4],
        ['E', tipMeetsWall ? 'Right wall top and eave tip exit' : 'Right wall top before rounding', 0, -3],
        ['N', 'Right eave join end on wall', -4, 1.5],
      ], p.eaveJoinRadius > 0, [wallX, wallTangentY]),
      curveGuides(leftBase, [
        ['P', 'Left base curve start on base', 4, 5],
        ['F', 'Left base corner', -2, 5],
        ['O', 'Left base curve end on wall', -4, 0.5],
      ], p.curveOffset > 0),
      curveGuides(rightBase, [
        ['R', 'Right base curve start on wall', 4, 0.5],
        ['G', 'Right base corner', 2, 5],
        ['Q', 'Right base curve end on base', -4, 5],
      ], p.curveOffset > 0),
      curveGuides(leftDoor, [
        ['a', 'Left door curve start on jamb', -3, -1.5],
        ['b', 'Left door bottom corner', 0, 5],
        ['c', 'Left door curve end on base', -3, 5],
      ], p.doorCurveOffset > 0),
      curveGuides(rightDoor, [
        ['d', 'Right door curve start on base', 3, 5],
        ['e', 'Right door bottom corner', 0, 5],
        ['f', 'Right door curve end on jamb', 3, -1.5],
      ], p.doorCurveOffset > 0),
      guideMarker([-eaveX, eaveY], ['B', 'Left eave tip center', -4.5, 1]),
      guideMarker([eaveX, eaveY], ['C', 'Right eave tip center', 4.5, 1]),
      !tipMeetsJoin && guideMarker(leftTipEntry, ['V', 'Left eave tip entry from underside', -2, 5]),
      !fullArch && guideMarker(leftTipExit, ['W', 'Left eave tip exit onto upper roof slope', -3, -3]),
      !fullArch && guideMarker(rightTipEntry, ['X', 'Right eave tip entry from upper roof slope', 3, -3]),
      !tipMeetsJoin && guideMarker(rightTipExit, ['Y', 'Right eave tip exit to underside', 2, 5]),
      guideMarker([0, doorTop], ['H', 'Door height top at arch apex', 3, -2.5]),
      guideMarker([-doorRadius, springY], ['S', 'Door width at left jamb centerline', -3.5, 2]),
      guideMarker([doorRadius, springY], ['T', 'Door width at right jamb centerline', 3.5, 2]),
      guideMarker([0, baseY], ['U', 'Door height bottom at base centerline', 4, 5])
    );
  },
};
