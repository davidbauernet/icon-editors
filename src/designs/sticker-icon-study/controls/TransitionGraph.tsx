import { $, component$, useSignal, type QRL } from '@qwik.dev/core';
import { roundNumber } from '~/lib/svg';
import {
  currentPetalAngles,
  petalProgress,
  sampleTransitionCurve,
  transitionPchipCurve,
  type Point2D,
  type StickerIconParams,
} from '../geometry';

export interface TransitionGraphProps {
  values: StickerIconParams;
  onChange$: QRL<(next: StickerIconParams['profileTransition'], tag?: string) => void>;
}

const W = 260;
const H = 120;
const PAD_X = 18;
const PAD_Y = 14;
const PLOT_W = W - PAD_X * 2;
const PLOT_H = H - PAD_Y * 2;

export const TransitionGraph = component$<TransitionGraphProps>(
  ({ values, onChange$ }) => {
    const draggingIdx = useSignal<number | null>(null);
    const angles = currentPetalAngles(values);
    const progresses = petalProgress(angles);
    const interiorProgresses = progresses.slice(1, -1);
    const curve = transitionPchipCurve(values.profileTransition);

    const toSvgX = (x: number) => PAD_X + x * PLOT_W;
    const toSvgY = (y: number) => PAD_Y + ((100 - y) / 100) * PLOT_H;

    // Sample smooth curve path
    const samples: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = i / 40;
      const y = sampleTransitionCurve(curve, x);
      samples.push(`${i === 0 ? 'M' : 'L'} ${toSvgX(x).toFixed(1)} ${toSvgY(y).toFixed(1)}`);
    }
    const curvePath = samples.join(' ');

    const updatePoint = $((progIdx: number, rawY: number) => {
      const x = roundNumber(interiorProgresses[progIdx]);
      const clampedY = Math.max(0, Math.min(100, Math.round(rawY)));
      const existing = values.profileTransition.points.filter(
        ([px]) => Math.abs(px - x) > 0.005
      );
      const nextPoints: Point2D[] = [...existing, [x, clampedY] as Point2D].sort(
        (a, b) => a[0] - b[0]
      );
      onChange$({ points: nextPoints }, `transition-${progIdx}`);
    });

    return (
      <div class="sticker-widget">
        <div class="sticker-widget-header">
          <span>Top → Base blend</span>
          <button
            type="button"
            class="text-button"
            disabled={values.profileTransition.points.length === 0}
            onClick$={() => onChange$({ points: [] })}
          >
            Linear
          </button>
        </div>

        <svg
          class="sticker-graph-svg"
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove$={(event, el) => {
            if (draggingIdx.value === null) return;
            const rect = el.getBoundingClientRect();
            const svgY = ((event.clientY - rect.top) / rect.height) * H;
            const pct = 100 - ((svgY - PAD_Y) / PLOT_H) * 100;
            updatePoint(draggingIdx.value, pct);
          }}
          onPointerUp$={() => {
            draggingIdx.value = null;
          }}
        >
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={PLOT_W}
            height={PLOT_H}
            class="sticker-graph-box"
          />
          <line
            x1={toSvgX(0)}
            y1={toSvgY(100)}
            x2={toSvgX(1)}
            y2={toSvgY(0)}
            class="sticker-graph-linear"
          />
          <path d={curvePath} class="sticker-graph-curve" />

          {/* Fixed endpoints */}
          <circle cx={toSvgX(0)} cy={toSvgY(100)} r={3.5} class="sticker-dial-pin is-fixed" />
          <circle cx={toSvgX(1)} cy={toSvgY(0)} r={3.5} class="sticker-dial-pin is-fixed" />

          {/* Draggable interior petal points */}
          {interiorProgresses.map((prog, idx) => {
            const y = sampleTransitionCurve(curve, prog);
            return (
              <circle
                key={idx}
                cx={toSvgX(prog)}
                cy={toSvgY(y)}
                r={5.5}
                class="sticker-dial-pin is-active"
                onPointerDown$={(event, el) => {
                  draggingIdx.value = idx;
                  el.closest('svg')?.setPointerCapture(event.pointerId);
                }}
              />
            );
          })}
        </svg>
      </div>
    );
  }
);
