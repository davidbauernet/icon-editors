import { roundNumber, svgNode } from '~/lib/svg';
import type { IconDesign, LimitsMap, NumberParameter } from '~/lib/types';

export interface HomeIconParams {
  color: string;
  lineWeight: number;
  roofStyle: 'single' | 'double';
  roofRise: number;
  roofBand: number;
  eaveOverhang: number;
  wallHeight: number;
  curveOffset: number;
  bottomCorners: 'round' | 'square';
  doorWidth: number;
  doorHeight: number;
}

const halfCanvas = 60;
const tolerance = 1e-8;
const ranges: Record<string, [number, number]> = {
  lineWeight: [1, 12],
  roofRise: [8, 72],
  roofBand: [2, 24],
  eaveOverhang: [0, 55],
  wallHeight: [24, 106],
  curveOffset: [0, 60],
  doorWidth: [8, 104],
  doorHeight: [12, 96],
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
  apexY: number;
  eaveY: number;
}

function roofFrame(p: HomeIconParams): RoofFrame {
  const inset = p.lineWeight / 2;
  const radius = p.roofStyle === 'single' ? 0 : p.roofBand / 2;
  const eaveX = halfCanvas - radius - inset;
  const wallX = halfCanvas - p.eaveOverhang - inset;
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
    apexY,
    eaveY,
  };
}

function minimumDoorWidth(weight: number): number {
  return Math.max(ranges.doorWidth[0], 2 * weight);
}

function minimumWallHeight(weight: number): number {
  return Math.max(ranges.wallHeight[0], ranges.doorHeight[0] + 2 * weight);
}

function maximumBottomCurve(p: HomeIconParams, roof: RoofFrame): number {
  return Math.min(p.wallHeight, roof.wallX - p.doorWidth / 2);
}

function floorToTenth(value: number): number {
  return Math.floor(value * 10 + tolerance) / 10;
}

function availableWallSpace(p: HomeIconParams, roof: RoofFrame): number {
  return (
    2 * halfCanvas - p.lineWeight - roof.radius * (1 + roof.inverseCosine)
  );
}

function maximumOverhangForDoor(p: HomeIconParams, roof: RoofFrame): number {
  return (
    halfCanvas -
    roof.inset -
    minimumDoorWidth(p.lineWeight) / 2 -
    2 * p.lineWeight
  );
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
    availableWallSpace(p, roof) - roof.slope * roof.wallX,
  ];
}

function roofOutlineFits(
  p: HomeIconParams,
  roof: RoofFrame = roofFrame(p)
): boolean {
  const { inset, radius, eaveX, sine, wallX, apexY } = roof;
  return (
    (radius === 0 || p.roofBand + tolerance >= 2 * p.lineWeight) &&
    apexY - radius - inset >= -halfCanvas - tolerance &&
    wallX <= eaveX - radius * sine + tolerance &&
    wallX + tolerance >= minimumDoorWidth(p.lineWeight) / 2 + 2 * p.lineWeight &&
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

function fitToTenth(value: number, [min, max]: [number, number]): number {
  return Math.max(
    Math.ceil(min * 10 - tolerance) / 10,
    Math.min(value, floorToTenth(max))
  );
}

function fitRoofStyle(p: HomeIconParams): void {
  if (p.roofStyle === 'double') {
    p.roofBand = Math.max(p.roofBand, 2 * p.lineWeight);
  }
  if (roofFits(p)) return;

  const previousRise = p.roofRise;
  p.roofRise = ranges.roofRise[0];
  const roof = roofFrame(p);
  const minOverhang = roof.radius * (1 + roof.sine);
  p.eaveOverhang = fitToTenth(p.eaveOverhang, [
    minOverhang,
    maximumOverhangForDoor(p, roof),
  ]);
  p.wallHeight = fitToTenth(p.wallHeight, wallHeightRange(p, roofFrame(p)));
  p.roofRise = Math.min(
    previousRise,
    rangeEdge(ranges.roofRise, (roofRise) => roofFits({ ...p, roofRise }))
  );
}

function svgCoordinates(x: number, y: number): string {
  return `${roundNumber(x)} ${roundNumber(y)}`;
}

function roofCenterline({ eaveX, eaveY, apexY }: RoofFrame): string {
  const point = svgCoordinates;
  return `M ${point(-eaveX, eaveY)} L ${point(0, apexY)} L ${point(eaveX, eaveY)}`;
}

function doubleRoof({
  radius,
  eaveX,
  eaveY,
  apexY,
  sine,
  inverseCosine,
}: RoofFrame): string {
  const point = svgCoordinates;
  const offsetX = radius * sine;
  const offsetY = radius / inverseCosine;
  const arc = `A ${radius} ${radius} 0 0 1`;
  return [
    `M ${point(-eaveX - offsetX, eaveY - offsetY)}`,
    `L ${point(-offsetX, apexY - offsetY)}`,
    `${arc} ${point(0, apexY - radius)}`,
    `${arc} ${point(offsetX, apexY - offsetY)}`,
    `L ${point(eaveX + offsetX, eaveY - offsetY)}`,
    `${arc} ${point(eaveX + radius, eaveY)}`,
    `${arc} ${point(eaveX - offsetX, eaveY + offsetY)}`,
    `L ${point(0, apexY + radius * inverseCosine)}`,
    `L ${point(-eaveX + offsetX, eaveY + offsetY)}`,
    `${arc} ${point(-eaveX - radius, eaveY)}`,
    `${arc} ${point(-eaveX - offsetX, eaveY - offsetY)} Z`,
  ].join(' ');
}

function homeGeometry(p: HomeIconParams) {
  const frame = roofFrame(p);
  const { radius, wallX, wallTop, baseY } = frame;
  const point = svgCoordinates;
  const roof = radius ? doubleRoof(frame) : roofCenterline(frame);
  const corner = p.curveOffset;
  const doorRadius = p.doorWidth / 2;
  const leftCorner = corner
    ? `V ${roundNumber(baseY - corner)} Q ${point(-wallX, baseY)} ${point(-wallX + corner, baseY)}`
    : `V ${roundNumber(baseY)}`;
  const rightCorner = corner
    ? `H ${roundNumber(wallX - corner)} Q ${point(wallX, baseY)} ${point(wallX, baseY - corner)}`
    : `H ${roundNumber(wallX)}`;
  const walls = [
    `M ${point(-wallX, wallTop)} ${leftCorner} H ${roundNumber(-doorRadius)}`,
    `M ${point(doorRadius, baseY)} ${rightCorner} V ${roundNumber(wallTop)}`,
  ].join(' ');
  const doorTop = baseY - p.doorHeight;
  const springY = doorTop + doorRadius;
  const door =
    `M ${point(-doorRadius, halfCanvas)} V ${roundNumber(springY)} ` +
    `A ${doorRadius} ${doorRadius} 0 0 1 ${point(doorRadius, springY)} V ${halfCanvas}`;
  return { ...frame, roof, walls, door, doorTop, springY };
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
      parameters: [
        {
          key: 'color',
          type: 'color',
          label: 'Icon color',
          initial: '#47453f',
          constraint:
            'The roof, walls, and doorway share the same outline color.',
        },
        distance(
          'lineWeight',
          'Line weight',
          4,
          'Sets the thickness of the outline.',
          'Thicker lines need more room around the doorway and inside a double-line roof.'
        ),
      ],
    },
    {
      label: 'Roof',
      parameters: [
        {
          key: 'roofStyle',
          type: 'choice',
          label: 'Roof style',
          initial: 'double',
          options: { single: 'Single line', double: 'Double line' },
          constraint:
            'Both styles keep the rounded roof tips flush with the canvas.',
        },
        distance(
          'roofRise',
          'Roof rise',
          42,
          'Raises the peak above the eave centers.',
          'The peak must fit inside the canvas, and the eaves must stay above the base.'
        ),
        distance(
          'roofBand',
          'Roof band thickness',
          11,
          'Sets the distance between the two roof lines.',
          'The band leaves an opening at least one line weight wide along each slope.'
        ),
        distance(
          'eaveOverhang',
          'Eave overhang',
          15,
          'Moves the walls in or out beneath the fixed roof tips.',
          'The walls must meet the underside of the roof and leave room for the doorway. The eaves stay above the base.'
        ),
      ],
    },
    {
      label: 'Walls',
      parameters: [
        distance(
          'wallHeight',
          'Wall height',
          46,
          'Raises the walls and roof from the fixed base.',
          'The walls must leave room for the doorway, keep the eaves above the base, and fit the peak inside the canvas.'
        ),
        distance(
          'curveOffset',
          'Bottom curve offset',
          2,
          'Sets how rounded the bottom corners are.',
          'The curves must fit along the walls and stop at the door jambs.'
        ),
        {
          key: 'bottomCorners',
          type: 'choice',
          label: 'Bottom corners',
          initial: 'round',
          options: { round: 'Round', square: 'Square' },
          constraint:
            'Round or square sets the corner join when the bottom curve offset is zero.',
        },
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
      ],
    },
  ],
  limits(p): LimitsMap {
    const roof = roofFrame(p);
    const { inset, radius, eaveX, sine, slope, wallX, inverseCosine } = roof;
    const wallSpace = availableWallSpace(p, roof);
    const widestWallX = Math.min(
      eaveX - radius * sine,
      (wallSpace - p.wallHeight) / slope
    );
    const maxEaveRun =
      (p.wallHeight - p.lineWeight + radius * (inverseCosine - 1)) / slope;
    const minDoorWidth = minimumDoorWidth(p.lineWeight);
    const limits: LimitsMap = {
      lineWeight: [
        ranges.lineWeight[0],
        rangeEdge(ranges.lineWeight, (lineWeight) =>
          roofFits({ ...p, lineWeight })
        ),
      ],
      roofRise: [
        ranges.roofRise[0],
        rangeEdge(ranges.roofRise, (roofRise) => roofFits({ ...p, roofRise })),
      ],
      eaveOverhang: [
        halfCanvas - inset - widestWallX,
        Math.min(radius + maxEaveRun, maximumOverhangForDoor(p, roof)),
      ],
      wallHeight: wallHeightRange(p, roof),
      curveOffset: [0, maximumBottomCurve(p, roof)],
      doorWidth: [
        minDoorWidth,
        Math.min(2 * p.doorHeight, 2 * (wallX - 2 * p.lineWeight)),
      ],
      doorHeight: [
        Math.max(ranges.doorHeight[0], p.doorWidth / 2),
        p.wallHeight - 2 * p.lineWeight,
      ],
    };
    if (radius) {
      const bandRange: [number, number] = [2 * p.lineWeight, ranges.roofBand[1]];
      limits.roofBand = [
        rangeEdge(
          bandRange,
          (roofBand) => eaveClearance({ ...p, roofBand }) >= -tolerance,
          'min'
        ),
        rangeEdge(bandRange, (roofBand) => roofOutlineFits({ ...p, roofBand })),
      ];
    }
    return limits;
  },
  fit(p, changedKey) {
    if (changedKey === 'roofStyle') fitRoofStyle(p);
    const roof = roofFrame(p);
    if (
      ['roofStyle', 'lineWeight', 'eaveOverhang', 'wallHeight'].includes(
        changedKey
      )
    ) {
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
  },
  draw(svg, p) {
    const { roof, walls, door } = homeGeometry(p);
    const outline = {
      fill: 'none',
      stroke: p.color,
      'stroke-width': p.lineWeight,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'butt',
    };
    const squareBase = p.curveOffset === 0 && p.bottomCorners === 'square';
    svg.append(
      svgNode('path', {
        ...outline,
        d: roof,
        'stroke-linecap': p.roofStyle === 'single' ? 'round' : 'butt',
      }),
      svgNode('path', {
        ...outline,
        d: walls,
        'stroke-linejoin': squareBase ? 'miter' : 'round',
      }),
      svgNode('path', { ...outline, d: door })
    );
  },
  drawGuides(layer, p) {
    const shape = homeGeometry(p);
    const { eaveX, eaveY, apexY, wallX, baseY, wallTop, doorTop, springY } =
      shape;
    const point = svgCoordinates;
    const doorSpring = `M ${point(-p.doorWidth / 2, springY)} H ${roundNumber(p.doorWidth / 2)}`;
    layer.append(
      svgNode('path', {
        d: `${roofCenterline(shape)} ${doorSpring}`,
        class: 'construction',
      })
    );
    const points: Array<[number, number]> = [
      [-eaveX, eaveY],
      [0, apexY],
      [eaveX, eaveY],
      [-wallX, wallTop],
      [wallX, wallTop],
      [-wallX, baseY],
      [wallX, baseY],
      [0, doorTop],
    ];
    for (const [cx, cy] of points) {
      layer.append(
        svgNode('circle', { cx, cy, r: 0.85, class: 'construction-point' })
      );
    }
  },
};
