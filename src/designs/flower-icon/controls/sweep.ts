import {
  cubicPoint, petalCurves, profileAtProgress, uprightAngle, type FlowerIconParams,
} from '../geometry';

export function pointOnSweep(bearing: number, radius: number): [number, number, number] {
  const radians = (bearing * Math.PI) / 180;
  return [0, radius * Math.cos(radians), radius * Math.sin(radians)];
}

export function samplePetalRing(
  p: FlowerIconParams,
  bearing: number,
  baseBearing: number,
  sweepRadius: number,
  halfSamples: number
): Array<[number, number, number]> {
  const curves = petalCurves(
    uprightAngle,
    profileAtProgress(p, bearing / baseBearing)
  );
  const [, radialY, radialZ] = pointOnSweep(bearing, 1);
  return curves.flatMap((curve) =>
    Array.from({ length: halfSamples }, (_, i) => {
      const [x, svgY] = cubicPoint(curve, i / halfSamples);
      const radius = sweepRadius - svgY;
      return [x, radius * radialY, radius * radialZ] as [
        number,
        number,
        number,
      ];
    })
  );
}

export function orbit(yaw: number, pitch: number, dx: number, dy: number) {
  return {
    yaw: yaw + dx * 0.012,
    pitch: Math.max(-1.45, Math.min(1.45, pitch + dy * 0.012)),
  };
}
