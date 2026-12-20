import { roundNumber, svgNode } from '~/lib/svg';
import type { SvgNodeBuilder } from '~/lib/types';

export type Point2D = [number, number];
export type CubicCurve = [Point2D, Point2D, Point2D, Point2D];
export type PetalCurves = [CubicCurve, CubicCurve];

export interface ProfileKeyframe {
  t: number;
  length: number;
  tipAngle: number;
  tipHandleLength: number;
  baseAngle: number;
  baseHandleLength: number;
}

export interface AngleDistribution {
  count: number;
  bearings: number[];
}

export interface ProfileTransition {
  points: Point2D[];
}

export type FlowerIconParams = {
  appearance: 'filled' | 'outlined' | 'outerEdge';
  color: string;
  lineWeight: number;
  cornerJoin: 'round' | 'miter' | 'bevel';
  numPetals: number;
  evenAlignment: 'split' | 'axial';
  angleDistribution: AngleDistribution;
  profileKeyframes: ProfileKeyframe[];
  profileTransition: ProfileTransition;
};

export interface ProfileChannelDef {
  key: keyof Omit<ProfileKeyframe, 't'>;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  constraint: string;
}

export const petalBase: Point2D = [0, 0];
export const canvasHalf = 60;
export const uprightAngle = Math.PI / 2;
export const petalLengthRange = { min: 1, max: 118, step: 0.1 };
export const handleAngleRange = { min: 0, max: 90, step: 1 };
export const handleLengthRange = { min: 0, max: 100, step: 1 };
export const maxProfileKeyframes = 6;
export const minKeyframeGap = 0.02;

export const profileChannels: ProfileChannelDef[] = [
  {
    key: 'length',
    label: 'Petal length',
    unit: 'px',
    ...petalLengthRange,
    constraint:
      'Measures from the shared base to the tip. The fan can move up or down to fit before the canvas limits the length.',
  },
  {
    key: 'tipAngle',
    label: 'Tip angle',
    unit: '°',
    ...handleAngleRange,
    constraint:
      'Angle of the tip Bézier handle from the petal axis. 0° gives a sharp point; 90° meets smoothly across the tip.',
  },
  {
    key: 'tipHandleLength',
    label: 'Tip handle',
    unit: '%',
    ...handleLengthRange,
    constraint:
      "Length of the tip Bézier handle as a percentage of the petal's length.",
  },
  {
    key: 'baseAngle',
    label: 'Base angle',
    unit: '°',
    ...handleAngleRange,
    constraint:
      'Angle of the base Bézier handle from the petal axis. 0° gives a sharp base; 90° meets smoothly across the base.',
  },
  {
    key: 'baseHandleLength',
    label: 'Base handle',
    unit: '%',
    ...handleLengthRange,
    constraint:
      "Length of the base Bézier handle as a percentage of the petal's length.",
  },
];

export const defaultKeyframes: ProfileKeyframe[] = [
  {
    t: 0,
    length: 69.4,
    tipAngle: 51,
    tipHandleLength: 57,
    baseAngle: 59,
    baseHandleLength: 35,
  },
  {
    t: 1,
    length: 46.9,
    tipAngle: 51,
    tipHandleLength: 57,
    baseAngle: 59,
    baseHandleLength: 35,
  },
];

export const minPetalGap = 0.1;
export const maxBaseBearing = 180 - minPetalGap / 2;
export const geometryRanges = {
  numPetals: { min: 3, max: 10 },
};
export const lineWeightRange = { min: 2, max: 6, step: 0.25 };
export const strokeMiterLimit = 4;

export function snapToStep(
  { min, step }: { min: number; step: number },
  value: number
): number {
  return roundNumber(min + Math.round((value - min) / step) * step);
}

export function petalCurves(
  angle: number,
  {
    length,
    tipAngle,
    tipHandleLength,
    baseAngle,
    baseHandleLength,
  }: Omit<ProfileKeyframe, 't'>
): PetalCurves {
  const ux = Math.abs(Math.cos(angle)) < 1e-12 ? 0 : Math.cos(angle);
  const uy = -Math.sin(angle);
  const nx = -uy;
  const ny = ux;
  const point = (along: number, across: number): Point2D => [
    length * (along * ux + across * nx),
    length * (along * uy + across * ny),
  ];
  const end = point(1, 0);
  const baseRad = (baseAngle * Math.PI) / 180;
  const baseLen = baseHandleLength / 100;
  const tipRad = (tipAngle * Math.PI) / 180;
  const tipLen = tipHandleLength / 100;
  const baseAlong = baseLen * Math.cos(baseRad);
  const baseAcross = baseLen * Math.sin(baseRad);
  const tipAlong = 1 - tipLen * Math.cos(tipRad);
  const tipAcross = tipLen * Math.sin(tipRad);
  return [
    [petalBase, point(baseAlong, baseAcross), point(tipAlong, tipAcross), end],
    [end, point(tipAlong, -tipAcross), point(baseAlong, -baseAcross), petalBase],
  ];
}

export function isAxialEven({
  numPetals,
  evenAlignment,
}: Pick<FlowerIconParams, 'numPetals' | 'evenAlignment'>): boolean {
  return numPetals % 2 === 0 && evenAlignment === 'axial';
}

export function isAxialDistribution({
  count,
  bearings,
}: AngleDistribution): boolean {
  return count % 2 === 0 && bearings.at(-1) === 180;
}

export function petalSlots(count: number, axial = false): number[] {
  if (axial && count % 2 === 0) {
    const half = count / 2;
    return Array.from({ length: half }, (_, index) => (index + 1) / half);
  }
  const first = count % 2 ? 2 : 1;
  return Array.from(
    { length: Math.floor(count / 2) },
    (_, index) => (first + 2 * index) / (count - 1)
  );
}

export function firstBearingMinimum(count: number, axial = false): number {
  return count % 2 || axial ? minPetalGap : minPetalGap / 2;
}

export function bearingLimits(
  count: number,
  bearings: number[],
  index: number,
  axial = false
): [number, number] {
  if (axial && index === bearings.length - 1) return [180, 180];
  const upper =
    index === bearings.length - 1
      ? maxBaseBearing
      : roundNumber(bearings[index + 1] - minPetalGap);
  return [
    index === 0
      ? firstBearingMinimum(count, axial)
      : roundNumber(bearings[index - 1] + minPetalGap),
    upper,
  ];
}

export function cubicCoordinate(
  t: number,
  a: number,
  b: number,
  c: number,
  d: number
): number {
  const u = 1 - t;
  return u ** 3 * a + 3 * u * t * (u * b + t * c) + t ** 3 * d;
}

export function spacingCurve(distribution: AngleDistribution): CubicCurve[] {
  const { count, bearings: authoredBearings } = distribution;
  const slots = [0, ...petalSlots(count, isAxialDistribution(distribution))];
  const bearings = [0, ...authoredBearings];
  const widths = slots.slice(1).map((slot, index) => slot - slots[index]);
  const slopes = widths.map(
    (width, index) => (bearings[index + 1] - bearings[index]) / width
  );
  const endpoint = (
    width: number,
    nextWidth: number,
    slope: number,
    nextSlope: number
  ) =>
    Math.max(
      0,
      Math.min(
        3 * slope,
        ((2 * width + nextWidth) * slope - width * nextSlope) /
          (width + nextWidth)
      )
    );
  const tangents = slots.map((_, index) => {
    if (slopes.length === 1) return slopes[0];
    if (index === 0)
      return endpoint(widths[0], widths[1], slopes[0], slopes[1]);
    if (index === slots.length - 1)
      return endpoint(
        widths.at(-1)!,
        widths.at(-2)!,
        slopes.at(-1)!,
        slopes.at(-2)!
      );
    const before = widths[index - 1];
    const after = widths[index];
    const firstWeight = 2 * after + before;
    const secondWeight = after + 2 * before;
    return (
      (firstWeight + secondWeight) /
      (firstWeight / slopes[index - 1] + secondWeight / slopes[index])
    );
  });
  return widths.map((width, index) => [
    [slots[index], bearings[index]],
    [
      slots[index] + width / 3,
      bearings[index] + (width * tangents[index]) / 3,
    ],
    [
      slots[index + 1] - width / 3,
      bearings[index + 1] - (width * tangents[index + 1]) / 3,
    ],
    [slots[index + 1], bearings[index + 1]],
  ]);
}

export function sampleSpacingCurve(curve: CubicCurve[], slot: number): number {
  if (slot === 1) return curve.at(-1)![3][1];
  const span = curve.find((s) => s[3][0] > slot) ?? curve.at(-1)!;
  const start = span[0][0];
  const t = (slot - start) / (span[3][0] - start);
  return cubicCoordinate(t, span[0][1], span[1][1], span[2][1], span[3][1]);
}

export function fitBearingsToSpread(
  count: number,
  bearings: number[],
  base: number,
  axial = false
): number[] {
  let minimum = firstBearingMinimum(count, axial);
  return bearings.map((bearing, index) => {
    const maximum = roundNumber(
      base - (bearings.length - 1 - index) * minPetalGap
    );
    const resolved = Math.max(minimum, Math.min(maximum, roundNumber(bearing)));
    minimum = roundNumber(resolved + minPetalGap);
    return resolved;
  });
}

export function currentPetalBearings({
  numPetals,
  evenAlignment,
  angleDistribution,
}: Pick<
  FlowerIconParams,
  'numPetals' | 'evenAlignment' | 'angleDistribution'
>): number[] {
  const axial = numPetals % 2 === 0 && evenAlignment === 'axial';
  const { count, bearings } = angleDistribution;
  if (count === numPetals && isAxialDistribution(angleDistribution) === axial) {
    return bearings;
  }
  const curve = spacingCurve(angleDistribution);
  const sampled = petalSlots(numPetals, axial).map((slot) =>
    sampleSpacingCurve(curve, slot)
  );
  if (axial) {
    const scale = 180 / (bearings.at(-1) || 180);
    const scaled = sampled.slice(0, -1).map((bearing) => bearing * scale);
    return [
      ...fitBearingsToSpread(
        numPetals,
        scaled,
        roundNumber(180 - minPetalGap),
        true
      ),
      180,
    ];
  }
  const base = Math.min(
    maxBaseBearing,
    Math.max(
      bearings.at(-1) ?? 110,
      roundNumber(
        firstBearingMinimum(numPetals) + (sampled.length - 1) * minPetalGap
      )
    )
  );
  return fitBearingsToSpread(numPetals, sampled, base, false);
}

export function petalTransitionLayout(
  p: Pick<FlowerIconParams, 'numPetals' | 'evenAlignment' | 'angleDistribution'>
) {
  const pairs = currentPetalBearings(p);
  // The angle dial numbers the upright petal -1 and the first pair 0.
  const topPairIndex = p.numPetals % 2 || isAxialEven(p) ? -1 : 0;
  const bearings = topPairIndex === -1 ? [0, ...pairs] : pairs;
  const topBearing = bearings[0];
  const baseBearing = bearings.at(-1)!;
  const positions = bearings.map((b) => (b - topBearing) / (baseBearing - topBearing));
  return { bearings, positions, topBearing, baseBearing, topPairIndex };
}

export function bearingAtProgress(
  { topBearing, baseBearing }: ReturnType<typeof petalTransitionLayout>,
  progress: number
): number {
  return topBearing + progress * (baseBearing - topBearing);
}

export function pchipSegments(knots: Point2D[]): CubicCurve[] {
  const widths = knots.slice(1).map(([x], index) => x - knots[index][0]);
  const slopes = widths.map(
    (width, index) => (knots[index + 1][1] - knots[index][1]) / width
  );
  const endpoint = (h0: number, h1: number, s0: number, s1: number) => {
    const d = ((2 * h0 + h1) * s0 - h0 * s1) / (h0 + h1);
    if (Math.sign(d) !== Math.sign(s0)) return 0;
    if (Math.abs(d) > 3 * Math.abs(s0)) return 3 * s0;
    return d;
  };
  const tangents = knots.map((_, index) => {
    if (slopes.length === 1) return slopes[0];
    if (index === 0)
      return endpoint(widths[0], widths[1], slopes[0], slopes[1]);
    if (index === knots.length - 1)
      return endpoint(
        widths.at(-1)!,
        widths.at(-2)!,
        slopes.at(-1)!,
        slopes.at(-2)!
      );
    const s0 = slopes[index - 1];
    const s1 = slopes[index];
    if (s0 * s1 <= 0) return 0;
    const w0 = 2 * widths[index] + widths[index - 1];
    const w1 = widths[index] + 2 * widths[index - 1];
    return (w0 + w1) / (w0 / s0 + w1 / s1);
  });
  return widths.map((width, index) => [
    knots[index],
    [
      knots[index][0] + width / 3,
      knots[index][1] + (width * tangents[index]) / 3,
    ],
    [
      knots[index + 1][0] - width / 3,
      knots[index + 1][1] - (width * tangents[index + 1]) / 3,
    ],
    knots[index + 1],
  ]);
}

export function samplePchipSegments(segments: CubicCurve[], x: number): number {
  if (x <= segments[0][0][0]) return segments[0][0][1];
  if (x >= segments.at(-1)![3][0]) return segments.at(-1)![3][1];
  const span = segments.find((segment) => segment[3][0] >= x) ?? segments.at(-1)!;
  const start = span[0][0];
  const t = (x - start) / (span[3][0] - start);
  return cubicCoordinate(t, span[0][1], span[1][1], span[2][1], span[3][1]);
}

export function transitionPchipCurve({
  points,
}: ProfileTransition): CubicCurve[] {
  return pchipSegments([[0, 100], ...points, [1, 0]]);
}

export function sampleTransitionCurve(curve: CubicCurve[], x: number): number {
  if (x <= 0) return 100;
  if (x >= 1) return 0;
  return Math.max(0, Math.min(100, samplePchipSegments(curve, x)));
}

export function transitionBlend(
  angleProgress: number,
  { profileTransition }: Pick<FlowerIconParams, 'profileTransition'>
): number {
  if (angleProgress <= 0) return 0;
  if (angleProgress >= 1) return 1;
  if (profileTransition.points.length === 0) return angleProgress;
  return (
    (100 -
      sampleTransitionCurve(
        transitionPchipCurve(profileTransition),
        angleProgress
      )) /
    100
  );
}

export function profileAtProgress(
  p: FlowerIconParams,
  progress: number
): Omit<ProfileKeyframe, 't'> {
  const u = transitionBlend(progress, p);
  const kfs = p.profileKeyframes;
  if (u <= 0) return kfs[0];
  if (u >= 1) return kfs.at(-1)!;
  if (kfs.length === 2) {
    const [top, base] = kfs;
    const mix = (a: number, b: number) => a + (b - a) * u;
    return {
      length: mix(top.length, base.length),
      tipAngle: mix(top.tipAngle, base.tipAngle),
      tipHandleLength: mix(top.tipHandleLength, base.tipHandleLength),
      baseAngle: mix(top.baseAngle, base.baseAngle),
      baseHandleLength: mix(top.baseHandleLength, base.baseHandleLength),
    };
  }
  const result = {} as Omit<ProfileKeyframe, 't'>;
  for (const { key, min, max } of profileChannels) {
    const segments = pchipSegments(kfs.map((kf) => [kf.t, kf[key]]));
    result[key] = Math.max(
      min,
      Math.min(max, samplePchipSegments(segments, u))
    );
  }
  return result;
}

export function unplacedPetals(p: FlowerIconParams): PetalCurves[] {
  const { bearings, positions } = petalTransitionLayout(p);
  return bearings.map((bearing, index) =>
    petalCurves(uprightAngle - (bearing * Math.PI) / 180, profileAtProgress(p, positions[index]))
  );
}

export function canvasPaintLimit(
  p: Pick<FlowerIconParams, 'cornerJoin'>
): number {
  return canvasHalf - (p.cornerJoin === 'miter' ? 0.125 : 1e-6);
}

export function cubicExtrema([start, first, second, end]: [
  number,
  number,
  number,
  number,
]): number[] {
  const a = end - 3 * second + 3 * first - start;
  const b = second - 2 * first + start;
  const c = first - start;
  const root = Math.sqrt(b * b - a * c);
  const turningPoints =
    Math.abs(a) < 1e-12
      ? [-c / (2 * b)]
      : [(-b - root) / a, (-b + root) / a];
  return [
    start,
    end,
    ...turningPoints
      .filter((t) => t > 0 && t < 1)
      .map((t) => start + t * (3 * c + t * (3 * b + t * a))),
  ];
}

export function paintedFanBounds(
  petals: PetalCurves[],
  {
    lineWeight,
    cornerJoin,
  }: Pick<FlowerIconParams, 'lineWeight' | 'cornerJoin'>
) {
  const curves = petals.flat();
  const xValues = curves.flatMap((curve) =>
    cubicExtrema([curve[0][0], curve[1][0], curve[2][0], curve[3][0]])
  );
  const yValues = curves.flatMap((curve) =>
    cubicExtrema([curve[0][1], curve[1][1], curve[2][1], curve[3][1]])
  );
  const radius = lineWeight / 2;
  let right = Math.max(...xValues.map(Math.abs)) + radius;
  let top = Math.min(...yValues) - radius;
  let bottom = Math.max(...yValues) + radius;
  if (cornerJoin === 'miter') {
    for (const [[start, baseHandle, tipHandle, tip]] of petals) {
      const dx = tip[0] - start[0];
      const dy = tip[1] - start[1];
      const length = Math.hypot(dx, dy);
      const ux = dx / length;
      const uy = dy / length;
      for (const [[x, y], [hx, hy], direction] of [
        [start, baseHandle, -1] as const,
        [tip, tipHandle, 1] as const,
      ]) {
        const across = Math.abs((hx - x) * uy - (hy - y) * ux);
        if (across < 1e-9) continue;
        const ratio = Math.hypot(hx - x, hy - y) / across;
        if (ratio > strokeMiterLimit + 1e-6) continue;
        const reach = direction * radius * ratio;
        right = Math.max(right, Math.abs(x + reach * ux));
        top = Math.min(top, y + reach * uy);
        bottom = Math.max(bottom, y + reach * uy);
      }
    }
  }
  return { width: 2 * right, height: bottom - top, bottom };
}

export function placedPetals(p: FlowerIconParams): PetalCurves[] {
  const petals = unplacedPetals(p);
  const baseY = canvasPaintLimit(p) - paintedFanBounds(petals, p).bottom;
  const axial = isAxialEven(p);
  const hasTop = p.numPetals % 2 === 1 || axial;
  return petals.flatMap((petal, index) => {
    const place = (side: number): PetalCurves =>
      petal.map(
        (curve) => curve.map(([x, y]) => [side * x, y + baseY]) as CubicCurve
      ) as PetalCurves;
    const isSingle =
      (hasTop && index === 0) || (axial && index === petals.length - 1);
    return isSingle ? [place(1)] : [place(-1), place(1)];
  });
}

export function fanFits(p: FlowerIconParams): boolean {
  const { width, height } = paintedFanBounds(unplacedPetals(p), p);
  const available = 2 * canvasPaintLimit(p);
  return width <= available && height <= available;
}

export function applyKeyframeChannel(
  kfs: ProfileKeyframe[],
  kfIndex: number,
  channel: ProfileChannelDef,
  nextValue: number,
  lockedRef?: number[]
): ProfileKeyframe[] {
  const { key, min, max } = channel;
  const snap = (value: number) =>
    Math.max(min, Math.min(max, snapToStep(channel, value)));
  const clamped = snap(nextValue);
  if (!lockedRef || lockedRef.length !== kfs.length) {
    return kfs.map((kf, i) => (i === kfIndex ? { ...kf, [key]: clamped } : kf));
  }
  const baseRef = lockedRef[kfIndex];
  if (baseRef <= 0) {
    return kfs.map((kf) => ({ ...kf, [key]: clamped }));
  }
  const scale = clamped / baseRef;
  return kfs.map((kf, i) => ({
    ...kf,
    [key]: i === kfIndex ? clamped : snap(lockedRef[i] * scale),
  }));
}

export function lockedChannelRange(
  channel: ProfileChannelDef,
  kfIndex: number,
  lockedRef?: number[]
): [number, number] {
  const { min, max } = channel;
  if (!lockedRef) return [min, max];
  const baseRef = lockedRef[kfIndex];
  if (baseRef <= 0) return [min, max];
  let lower = min;
  let upper = max;
  for (const ref of lockedRef) {
    if (ref <= 0) continue;
    const ratio = ref / baseRef;
    lower = Math.max(lower, min / ratio);
    upper = Math.min(upper, max / ratio);
  }
  return [
    roundNumber(
      min + Math.ceil((Math.max(min, lower) - min) / channel.step - 1e-8) * channel.step
    ),
    roundNumber(
      min + Math.floor((Math.min(max, upper) - min) / channel.step + 1e-8) * channel.step
    ),
  ];
}

export function keyframeLengthLimits(
  p: FlowerIconParams,
  kfIndex: number,
  lockedRef?: number[]
): [number, number] {
  const channel = profileChannels[0];
  const { min, step } = channel;
  const [rangeMin, rangeMax] = lockedChannelRange(channel, kfIndex, lockedRef);
  const pixels = (index: number) => roundNumber(min + index * step);
  const indexOf = (value: number) => Math.round((value - min) / step);
  const first = indexOf(rangeMin);
  const last = indexOf(rangeMax);
  const current = indexOf(p.profileKeyframes[kfIndex].length);
  const edge = (inside: number, outside: number) => {
    while (Math.abs(outside - inside) > 1) {
      const middle = Math.floor((inside + outside) / 2);
      const nextKfs = applyKeyframeChannel(
        p.profileKeyframes,
        kfIndex,
        channel,
        pixels(middle),
        lockedRef
      );
      if (fanFits({ ...p, profileKeyframes: nextKfs })) inside = middle;
      else outside = middle;
    }
    return pixels(inside);
  };
  return [edge(current, first - 1), edge(current, last + 1)];
}

export function fitLockedPetalLengths(
  p: FlowerIconParams,
  lockedRef: number[]
): boolean {
  if (fanFits(p)) return true;
  const channel = profileChannels[0];
  const kfs = p.profileKeyframes;
  let driverIndex = 0;
  for (let i = 1; i < kfs.length; i++) {
    if (kfs[i].length > kfs[driverIndex].length) driverIndex = i;
  }
  const [min] = lockedChannelRange(channel, driverIndex, lockedRef);
  const smallestKfs = applyKeyframeChannel(
    kfs,
    driverIndex,
    channel,
    min,
    lockedRef
  );
  const smallest = { ...p, profileKeyframes: smallestKfs };
  if (!fanFits(smallest)) return false;
  const [, max] = keyframeLengthLimits(smallest, driverIndex, lockedRef);
  p.profileKeyframes = applyKeyframeChannel(
    kfs,
    driverIndex,
    channel,
    Math.min(max, kfs[driverIndex].length),
    lockedRef
  );
  return true;
}

export function fitPetalLengths(p: FlowerIconParams): void {
  if (fanFits(p)) return;
  const { min, step } = petalLengthRange;
  const along = (length: number, fraction: number) =>
    roundNumber(min + Math.floor(((length - min) * fraction) / step + 1e-8) * step);
  let lower = 0;
  let upper = 1;
  for (let i = 0; i < 12; i++) {
    const middle = (lower + upper) / 2;
    const scaled = p.profileKeyframes.map((kf) => ({
      ...kf,
      length: along(kf.length, middle),
    }));
    if (fanFits({ ...p, profileKeyframes: scaled })) lower = middle;
    else upper = middle;
  }
  p.profileKeyframes = p.profileKeyframes.map((kf) => ({
    ...kf,
    length: along(kf.length, lower),
  }));
}

function svgNumber(value: number): number {
  return Number(value.toFixed(2)) || 0;
}

export function svgPoint(point: Point2D): string {
  return point.map(svgNumber).join(' ');
}

function difference([x, y]: Point2D, [a, b]: Point2D): Point2D {
  return [x - a, y - b];
}

function cross([x, y]: Point2D, [a, b]: Point2D): number {
  return x * b - y * a;
}

export function cubicPoint([a, b, c, d]: CubicCurve, t: number): Point2D {
  return [
    cubicCoordinate(t, a[0], b[0], c[0], d[0]),
    cubicCoordinate(t, a[1], b[1], c[1], d[1]),
  ];
}

function cubicTangent([a, b, c, d]: CubicCurve, t: number): Point2D {
  const u = 1 - t;
  return [
    3 * (u ** 2 * (b[0] - a[0]) + 2 * u * t * (c[0] - b[0]) + t ** 2 * (d[0] - c[0])),
    3 * (u ** 2 * (b[1] - a[1]) + 2 * u * t * (c[1] - b[1]) + t ** 2 * (d[1] - c[1])),
  ];
}

export function splitCubic(
  [a, b, c, d]: CubicCurve,
  t: number
): [CubicCurve, CubicCurve] {
  const mix = (first: Point2D, second: Point2D): Point2D => [
    first[0] + t * (second[0] - first[0]),
    first[1] + t * (second[1] - first[1]),
  ];
  const ab = mix(a, b);
  const bc = mix(b, c);
  const cd = mix(c, d);
  const left = mix(ab, bc);
  const right = mix(bc, cd);
  const middle = mix(left, right);
  return [
    [a, ab, left, middle],
    [middle, right, cd, d],
  ];
}

export function petalPath(
  curves: PetalCurves,
  cornerJoin: FlowerIconParams['cornerJoin']
): string {
  const spans =
    cornerJoin === 'round'
      ? curves
      : curves.flatMap((curve) => {
          const endSpan = 0.025;
          const [start, rest] = splitCubic(curve, endSpan);
          const [middle, end] = splitCubic(
            rest,
            (1 - 2 * endSpan) / (1 - endSpan)
          );
          return [start, middle, end];
        });
  return `M ${svgPoint(spans[0][0])} ${spans
    .map((span) => `C ${span.slice(1).map(svgPoint).join(' ')}`)
    .join(' ')} Z`;
}

export function petalPaint({
  appearance,
  color,
  lineWeight,
  cornerJoin,
}: Pick<
  FlowerIconParams,
  'appearance' | 'color' | 'lineWeight' | 'cornerJoin'
>): Record<string, string | number> {
  return {
    fill: appearance === 'filled' ? color : 'none',
    stroke: color,
    'stroke-width': lineWeight,
    'stroke-linejoin': cornerJoin,
    ...(cornerJoin === 'miter' && { 'stroke-miterlimit': strokeMiterLimit }),
  };
}

interface SpanBox {
  curve: CubicCurve;
  start: number;
  end: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  size: number;
  halves?: [SpanBox, SpanBox];
}

interface GraphNode {
  point: Point2D;
  outgoing: GraphEdge[];
}

interface GraphEdge {
  curve: CubicCurve;
  end: GraphNode;
}

interface CutEntry {
  t: number;
  node: GraphNode;
}

interface TrackedCurve {
  curve: CubicCurve;
  index: number;
  span: SpanBox;
  cuts: CutEntry[];
}

function petalInterior([curve]: PetalCurves) {
  const base = curve[0];
  const axis = difference(curve[3], base);
  const lengthSquared = axis[0] ** 2 + axis[1] ** 2;
  const project = (point: Point2D): Point2D => {
    const offset = difference(point, base);
    return [
      (axis[0] * offset[0] + axis[1] * offset[1]) / lengthSquared,
      cross(axis, offset) / lengthSquared,
    ];
  };
  const local = curve.map(project);
  const lengthControls: [number, number, number, number] = [
    local[0][0],
    local[1][0],
    local[2][0],
    local[3][0],
  ];
  const widthControls: [number, number, number, number] = [
    local[0][1],
    local[1][1],
    local[2][1],
    local[3][1],
  ];
  return (point: Point2D) => {
    const [along, across] = project(point);
    if (along <= 0 || along >= 1) return false;
    let low = 0;
    let high = 1;
    for (let step = 0; step < 30; step++) {
      const mid = (low + high) / 2;
      if (cubicCoordinate(mid, ...lengthControls) < along) low = mid;
      else high = mid;
    }
    return (
      Math.abs(across) <
      Math.abs(cubicCoordinate((low + high) / 2, ...widthControls)) - 1e-9
    );
  };
}

function cubicSpan(curve: CubicCurve, start = 0, end = 1): SpanBox {
  const xs = curve.map(([x]) => x);
  const ys = curve.map(([, y]) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return {
    curve,
    start,
    end,
    left,
    right,
    top,
    bottom,
    size: Math.max(right - left, bottom - top),
  };
}

function spanHalves(span: SpanBox): [SpanBox, SpanBox] {
  if (!span.halves) {
    const [left, right] = splitCubic(span.curve, 0.5);
    const middle = (span.start + span.end) / 2;
    span.halves = [
      cubicSpan(left, span.start, middle),
      cubicSpan(right, middle, span.end),
    ];
  }
  return span.halves;
}

function findCurveCrossings(
  first: TrackedCurve,
  second: TrackedCurve,
  nodeAt: (point: Point2D) => GraphNode
) {
  const visit = (a: SpanBox, b: SpanBox) => {
    if (
      a.left > b.right ||
      a.right < b.left ||
      a.top > b.bottom ||
      a.bottom < b.top
    ) {
      return;
    }
    if (Math.max(a.size, b.size) > 0.001) {
      if (a.size >= b.size) {
        for (const half of spanHalves(a)) visit(half, b);
      } else {
        for (const half of spanHalves(b)) visit(a, half);
      }
      return;
    }
    let t = (a.start + a.end) / 2;
    let u = (b.start + b.end) / 2;
    for (let step = 0; step < 16; step++) {
      const error = difference(
        cubicPoint(first.curve, t),
        cubicPoint(second.curve, u)
      );
      if (Math.hypot(...error) < 1e-11) break;
      const slopeA = cubicTangent(first.curve, t);
      const slopeB = cubicTangent(second.curve, u);
      const divisor = cross(slopeA, slopeB);
      if (Math.abs(divisor) < 1e-10) break;
      t -= cross(error, slopeB) / divisor;
      u -= cross(error, slopeA) / divisor;
    }
    if (
      !(
        t >= a.start - 1e-6 &&
        t <= a.end + 1e-6 &&
        u >= b.start - 1e-6 &&
        u <= b.end + 1e-6
      )
    ) {
      return;
    }
    const point = cubicPoint(first.curve, t);
    if (Math.hypot(...difference(point, cubicPoint(second.curve, u))) > 1e-8) {
      return;
    }
    const node = nodeAt(point);
    first.cuts.push({ t: Math.max(0, Math.min(1, t)), node });
    second.cuts.push({ t: Math.max(0, Math.min(1, u)), node });
  };
  visit(first.span, second.span);
}

function exteriorContours(edges: GraphEdge[]): CubicCurve[][] {
  const visited = new Set<GraphEdge>();
  const turn = Math.PI * 2;
  const angle = ([x, y]: Point2D) => Math.atan2(y, x);
  const nextEdge = ({ curve, end }: GraphEdge): GraphEdge | undefined => {
    const back = angle(difference(cubicPoint(curve, 0.9999), curve[3]));
    let next: GraphEdge | undefined;
    let smallestTurn = Infinity;
    for (const candidate of end.outgoing) {
      const forward = angle(
        difference(cubicPoint(candidate.curve, 0.0001), candidate.curve[0])
      );
      const clockwise = (back - forward + turn) % turn;
      if (clockwise < smallestTurn) {
        smallestTurn = clockwise;
        next = candidate;
      }
    }
    return next;
  };
  const contours: CubicCurve[][] = [];
  for (const first of edges) {
    const chain: GraphEdge[] = [];
    let edge: GraphEdge | undefined = first;
    while (edge && !visited.has(edge)) {
      visited.add(edge);
      chain.push(edge);
      edge = nextEdge(edge);
    }
    const loopStart = edge ? chain.indexOf(edge) : -1;
    if (loopStart < 0) continue;
    const contour = chain.slice(loopStart).map((part) => part.curve);
    const area = contour.reduce(
      (sum, [a, b, c, d]) =>
        sum +
        6 * cross(a, b) +
        3 * cross(a, c) +
        cross(a, d) +
        3 * cross(b, c) +
        3 * cross(b, d) +
        6 * cross(c, d),
      0
    );
    if (area > 1e-7) contours.push(contour);
  }
  return contours;
}

export function outlinePetalPaths(petals: PetalCurves[]): string[] {
  const nodes: GraphNode[] = [];
  const nodeAt = (point: Point2D): GraphNode => {
    const existing = nodes.find(
      (node) => Math.hypot(...difference(node.point, point)) < 1e-4
    );
    if (existing) return existing;
    const node: GraphNode = { point, outgoing: [] };
    nodes.push(node);
    return node;
  };
  const interiors = petals.map(petalInterior);
  const curves: TrackedCurve[] = petals.flatMap(([first, second], index) => {
    const axis = difference(first[3], first[0]);
    // Both handles lie on the same side of the axis, but either can sit
    // directly on it. Use their combined signed offset to orient mirrored petals.
    const side = cross(axis, difference(first[1], first[0])) +
      cross(axis, difference(first[2], first[0]));
    const controls: CubicCurve[] =
      side > 0
        ? [
            [...second].reverse() as CubicCurve,
            [...first].reverse() as CubicCurve,
          ]
        : [first, second];
    return controls.map((curve) => ({
      curve,
      index,
      span: cubicSpan(curve),
      cuts: [
        { t: 0, node: nodeAt(curve[0]) },
        { t: 1, node: nodeAt(curve[3]) },
      ],
    }));
  });
  for (const [i, first] of curves.entries()) {
    for (const second of curves.slice(i + 1)) {
      if (first.index !== second.index) {
        findCurveCrossings(first, second, nodeAt);
      }
    }
  }

  const edges: GraphEdge[] = [];
  for (const { curve, cuts, index } of curves) {
    cuts.sort((a, b) => a.t - b.t);
    for (let i = 1; i < cuts.length; i++) {
      const start = cuts[i - 1];
      const end = cuts[i];
      if (start.node === end.node || end.t - start.t < 1e-8) continue;
      const middle = cubicPoint(curve, (start.t + end.t) / 2);
      if (interiors.some((inside, petal) => petal !== index && inside(middle))) {
        continue;
      }
      const [prefix] = splitCubic(curve, end.t);
      const [, section] = splitCubic(prefix, start.t / end.t);
      section[0] = start.node.point;
      section[3] = end.node.point;
      const edge: GraphEdge = { curve: section, end: end.node };
      start.node.outgoing.push(edge);
      edges.push(edge);
    }
  }
  return exteriorContours(edges).map(
    (contourCurves) =>
      `M ${svgPoint(contourCurves[0][0])} C ${contourCurves
        .flatMap((curve) => curve.slice(1).map(svgPoint))
        .join(' ')} Z`
  );
}

export function drawBezierHandles(
  layer: SvgNodeBuilder,
  petal: PetalCurves,
  pointHalf = 0.7
): void {
  const handles = svgNode('g', { class: 'bezier-handles' });
  const points = svgNode('g', { class: 'bezier-points' });
  for (const [start, c1, c2, end] of petal) {
    handles.append(
      svgNode('line', {
        x1: svgNumber(start[0]),
        y1: svgNumber(start[1]),
        x2: svgNumber(c1[0]),
        y2: svgNumber(c1[1]),
      }),
      svgNode('line', {
        x1: svgNumber(end[0]),
        y1: svgNumber(end[1]),
        x2: svgNumber(c2[0]),
        y2: svgNumber(c2[1]),
      })
    );
    for (const [hx, hy] of [c1, c2]) {
      points.append(
        svgNode('rect', {
          x: svgNumber(hx - pointHalf),
          y: svgNumber(hy - pointHalf),
          width: pointHalf * 2,
          height: pointHalf * 2,
        })
      );
    }
  }
  layer.append(handles, points);
}
