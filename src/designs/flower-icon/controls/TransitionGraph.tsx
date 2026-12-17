import {
  component$,
  noSerialize,
  useSignal,
  useVisibleTask$,
  type NoSerialize,
  type QRL,
} from '@qwik.dev/core';
import { roundNumber } from '~/lib/svg';
import {
  currentPetalBearings,
  isAxialEven,
  sampleTransitionCurve,
  transitionPchipCurve,
  type Point2D,
  type ProfileTransition,
  type StickerIconParams,
} from '../geometry';
import { domSvgNode } from './domSvg';

export interface TransitionGraphProps {
  values: StickerIconParams;
  highlightedPair: number | null;
  onChange$: QRL<(next: ProfileTransition, tag?: string) => void>;
  onHighlightPair$: QRL<(pairIndex: number | null) => void>;
}

function drawTransitionTicks(
  ticks: SVGGElement,
  plotWidth: number,
  plotHeight: number,
  baseBearing: number
) {
  const formatDeg = (deg: number) =>
    `${Number(deg.toFixed(baseBearing < 1 ? 2 : 1))}°`;
  const yLabels: Record<number, string> = { 100: 'Top', 50: '50%', 0: 'Base' };
  const nodes: SVGElement[] = [];
  for (let step = 0; step <= 4; step++) {
    const percent = step * 25;
    const major = step % 2 === 0;
    const len = major ? 5 : 3;
    const x = (step / 4) * plotWidth;
    const y = ((100 - percent) * plotHeight) / 100;
    nodes.push(
      domSvgNode('path', {
        class: major ? 'major' : 'minor',
        d: `M ${x} ${plotHeight} v ${len} M 0 ${y} h ${-len}`,
      })
    );
    if (major) {
      const angleLabel = domSvgNode('text', {
        x,
        y: plotHeight + 16,
        'text-anchor': 'middle',
      });
      angleLabel.textContent = formatDeg((step / 4) * baseBearing);
      const profileLabel = domSvgNode('text', {
        x: -9,
        y: y + 3,
        'text-anchor': 'end',
      });
      profileLabel.textContent = yLabels[percent];
      nodes.push(angleLabel, profileLabel);
    }
  }
  ticks.replaceChildren(...nodes);
}

interface TransitionController {
  update: (nextValues: StickerIconParams, nextHighlight: number | null) => void;
  destroy: () => void;
}

export const TransitionGraph = component$<TransitionGraphProps>(
  ({ values, highlightedPair, onChange$, onHighlightPair$ }) => {
    const hostRef = useSignal<HTMLDivElement>();
    const ctrlRef = useSignal<NoSerialize<TransitionController>>();

    useVisibleTask$(({ cleanup }) => {
      const host = hostRef.value;
      if (!host) return;

      const graph = host.querySelector('svg') as SVGSVGElement;
      const plot = host.querySelector('.transition-plot') as SVGGElement;
      const area = host.querySelector('.transition-area') as SVGRectElement;
      const ticks = host.querySelector('.transition-ticks') as SVGGElement;
      const rails = host.querySelector('.transition-rails') as SVGPathElement;
      const curve = host.querySelector('.transition-curve') as SVGPathElement;
      const handlesLayer = host.querySelector('.transition-handles') as SVGGElement;
      const pairSelect = host.querySelector('#transition-pair') as HTMLSelectElement;
      const valueInput = host.querySelector('#transition-value') as HTMLInputElement;
      const resetButton = host.querySelector('#linear-transition') as HTMLButtonElement;
      const note = host.querySelector('.transition-note') as HTMLParagraphElement;

      const plotWidth = Number(area.getAttribute('width'));
      const plotHeight = Number(area.getAttribute('height'));
      const plotX = (x: number) => roundNumber(x * plotWidth);
      const plotY = (topPercent: number) =>
        roundNumber(((100 - topPercent) * plotHeight) / 100);
      const snapThreshold = 2.5;

      let latestValues: StickerIconParams = values;
      let latestHighlight: number | null = highlightedPair;
      let displayedCount: string | undefined;
      let displayedPositions: number[] = [];
      let displayedTopPercents: number[] = [];
      let drag:
        | {
            pointerId: number;
            index: number;
            clientY: number;
            positions: number[];
            topPercents: number[];
          }
        | undefined;

      function show(p: StickerIconParams) {
        const count = p.numPetals;
        const bearings = currentPetalBearings(p);
        const baseBearing = bearings.at(-1)!;
        const intermediate = bearings.slice(0, -1);
        const positions = intermediate.map((bearing) => bearing / baseBearing);
        const pchip = transitionPchipCurve(p.profileTransition);
        const topPercents = positions.map((pos) =>
          sampleTransitionCurve(pchip, pos)
        );
        displayedPositions = positions;
        displayedTopPercents = topPercents;

        drawTransitionTicks(ticks, plotWidth, plotHeight, baseBearing);
        const segments = pchip.map(
          (span) =>
            `C ${span
              .slice(1)
              .map(([x, y]) => `${plotX(x)} ${plotY(y)}`)
              .join(' ')}`
        );
        curve.setAttribute('d', `M 0 0 ${segments.join(' ')}`);

        const disabled = positions.length === 0;
        graph.setAttribute('aria-disabled', String(disabled));
        note.hidden = !disabled;
        pairSelect.disabled = disabled;
        valueInput.disabled = disabled;
        resetButton.disabled =
          disabled || p.profileTransition.points.length === 0;

        const axial = isAxialEven(p);
        const countKey = `${count}:${axial}`;
        if (displayedCount !== countKey) {
          const previousIndex = Math.max(0, pairSelect.selectedIndex);
          pairSelect.replaceChildren(
            ...(disabled
              ? [new Option('None', '0')]
              : intermediate.map((_, index) => {
                  const label =
                    index === 0 && count % 2 === 0 && !axial
                      ? 'Top pair'
                      : `Pair ${index + 1}`;
                  return new Option(label, String(index));
                }))
          );
          pairSelect.selectedIndex = disabled
            ? 0
            : Math.min(previousIndex, intermediate.length - 1);
          displayedCount = countKey;
        }

        const selected = disabled ? -1 : pairSelect.selectedIndex;
        if (disabled) {
          valueInput.value = '';
          rails.setAttribute('d', '');
          handlesLayer.replaceChildren();
          return;
        }

        if (document.activeElement !== valueInput) {
          valueInput.value = String(Math.round(topPercents[selected]));
        }
        rails.setAttribute(
          'd',
          positions.map((pos) => `M ${plotX(pos)} 0 V ${plotHeight}`).join(' ')
        );

        const gripNodes: SVGElement[] = [];
        const selectedNodes: SVGElement[] = [];
        for (const [index, pos] of positions.entries()) {
          const isSelected = index === selected;
          const isHighlighted = index === latestHighlight;
          const handle = domSvgNode('g', {
            class: `transition-handle${isSelected ? ' is-selected' : ''}${isHighlighted ? ' is-highlighted' : ''}`,
            'data-transition-index': index,
            transform: `translate(${plotX(pos)} ${plotY(topPercents[index])})`,
          });
          const label = domSvgNode('text', { y: 3 });
          label.textContent = String(index + 1);
          handle.append(
            domSvgNode('circle', { r: 14, fill: 'transparent' }),
            domSvgNode('circle', { class: 'grip', r: 7 }),
            label
          );
          (isSelected ? selectedNodes : gripNodes).push(handle);
        }
        handlesLayer.replaceChildren(...gripNodes, ...selectedNodes);
      }

      function commitBlend(index: number, nextTopPercent: number) {
        const clamped = Math.max(0, Math.min(100, Math.round(nextTopPercent)));
        const points: Point2D[] = displayedPositions.map((pos, i) => [
          roundNumber(pos),
          i === index ? clamped : roundNumber(displayedTopPercents[i]),
        ]);
        onChange$({ points }, `transition-${index}`);
      }

      function applyDrag(clientY: number, disableSnap: boolean) {
        if (!drag) return;
        const ctm = plot.getScreenCTM();
        if (!ctm) return;
        const pt = new DOMPoint(0, clientY).matrixTransform(ctm.inverse());
        let topPercent = Math.max(
          0,
          Math.min(100, 100 - (pt.y / plotHeight) * 100)
        );
        if (!disableSnap) {
          const linear = 100 * (1 - drag.positions[drag.index]);
          const targets = [0, 50, 100, linear];
          let best: number | undefined;
          let bestDist = snapThreshold;
          for (const target of targets) {
            const dist = Math.abs(topPercent - target);
            if (dist <= bestDist) {
              bestDist = dist;
              best = target;
            }
          }
          if (best !== undefined) topPercent = best;
        }
        const next = Math.max(0, Math.min(100, Math.round(topPercent)));
        const points: Point2D[] = drag.positions.map((pos, i) => [
          roundNumber(pos),
          i === drag!.index ? next : roundNumber(drag!.topPercents[i]),
        ]);
        if (next !== Math.round(displayedTopPercents[drag.index])) {
          onChange$({ points }, `transition-${drag.index}`);
        }
      }

      graph.addEventListener('pointerover', (event) => {
        if (drag) return;
        const target = (event.target as Element | null)?.closest(
          '[data-transition-index]'
        ) as HTMLElement | null;
        onHighlightPair$(target ? Number(target.dataset.transitionIndex) : null);
      });

      graph.addEventListener('pointerleave', () => {
        if (!drag) onHighlightPair$(null);
      });

      graph.addEventListener('pointerdown', (event) => {
        const target = (event.target as Element | null)?.closest(
          '[data-transition-index]'
        ) as HTMLElement | null;
        if (
          !target ||
          drag ||
          event.button !== 0 ||
          displayedPositions.length === 0
        ) {
          return;
        }
        const index = Number(target.dataset.transitionIndex);
        pairSelect.selectedIndex = index;
        onHighlightPair$(index);
        drag = {
          pointerId: event.pointerId,
          index,
          clientY: event.clientY,
          positions: [...displayedPositions],
          topPercents: [...displayedTopPercents],
        };
        graph.setPointerCapture(event.pointerId);
        show(latestValues);
        event.preventDefault();
      });

      graph.addEventListener('pointermove', (event) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag.clientY = event.clientY;
        applyDrag(event.clientY, event.ctrlKey || event.metaKey);
      });

      const onKeyMod = (event: KeyboardEvent) => {
        if (!drag || (event.key !== 'Control' && event.key !== 'Meta')) return;
        applyDrag(drag.clientY, event.ctrlKey || event.metaKey);
      };
      window.addEventListener('keydown', onKeyMod);
      window.addEventListener('keyup', onKeyMod);

      const finishDrag = (event: PointerEvent) => {
        if (drag?.pointerId === event.pointerId) {
          drag = undefined;
          onHighlightPair$(null);
        }
      };
      graph.addEventListener('pointerup', finishDrag);
      graph.addEventListener('pointercancel', finishDrag);
      graph.addEventListener('lostpointercapture', finishDrag);

      pairSelect.addEventListener('change', () => show(latestValues));

      valueInput.addEventListener('input', () => {
        if (
          Number.isFinite(valueInput.valueAsNumber) &&
          valueInput.validity.valid &&
          displayedPositions.length > 0
        ) {
          commitBlend(pairSelect.selectedIndex, valueInput.valueAsNumber);
        }
      });

      const commitInput = () => {
        if (displayedPositions.length === 0) return;
        if (!Number.isFinite(valueInput.valueAsNumber)) {
          show(latestValues);
          return;
        }
        commitBlend(pairSelect.selectedIndex, valueInput.valueAsNumber);
      };
      valueInput.addEventListener('change', commitInput);
      valueInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') commitInput();
      });

      resetButton.addEventListener('click', () => {
        onChange$({ points: [] });
      });

      show(latestValues);

      const controller: TransitionController = {
        update(nextValues, nextHighlight) {
          latestValues = nextValues;
          latestHighlight = nextHighlight;
          show(nextValues);
        },
        destroy() {
          window.removeEventListener('keydown', onKeyMod);
          window.removeEventListener('keyup', onKeyMod);
        },
      };
      ctrlRef.value = noSerialize(controller);
      cleanup(() => controller.destroy());
    });

    useVisibleTask$(({ track }) => {
      const nextValues = track(() => values);
      const nextHighlight = track(() => highlightedPair);
      ctrlRef.value?.update(nextValues, nextHighlight);
    });

    return (
      <div ref={hostRef} class="control">
        <svg
          class="transition-graph"
          viewBox="0 0 246 218"
          role="img"
          aria-labelledby="transition-plot-title"
        >
          <title id="transition-plot-title">Petal transition curve</title>
          <text class="transition-label" x="142" y="210" text-anchor="middle">
            Angle from upright
          </text>
          <text
            class="transition-label"
            transform="translate(12 94) rotate(-90)"
            text-anchor="middle"
          >
            Profile
          </text>
          <g class="transition-plot" transform="translate(58 14)">
            <rect class="transition-area" width="168" height="160" rx="2" />
            <path class="transition-grid" d="M 84 0 V 160 M 0 80 H 168" />
            <path class="transition-diagonal" d="M 0 0 L 168 160" />
            <g class="transition-ticks" />
            <path class="transition-rails" />
            <path class="transition-curve" />
            <circle class="transition-endpoint" cx="0" cy="0" r="3" />
            <circle class="transition-endpoint" cx="168" cy="160" r="3" />
            <g class="transition-handles" />
          </g>
        </svg>
        <div class="transition-fields">
          <label class="select-control">
            <span>Selected</span>
            <select id="transition-pair" />
          </label>
          <label class="number">
            <input
              id="transition-value"
              type="number"
              min="0"
              max="100"
              step="1"
              inputMode="numeric"
              aria-label="Selected petal pair share of top profile"
            />
            <span aria-hidden="true">% top</span>
          </label>
        </div>
        <div class="transition-footer">
          <button class="text-button" id="linear-transition" type="button">
            Reset to linear
          </button>
        </div>
        <p class="hint transition-note" hidden>
          At three petals, only the top and base profiles are used. Add a fourth
          petal to adjust the transition.
        </p>
      </div>
    );
  }
);
