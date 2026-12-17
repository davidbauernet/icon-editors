import {
  $,
  component$,
  noSerialize,
  useSignal,
  useVisibleTask$,
  type NoSerialize,
  type QRL,
} from '@qwik.dev/core';
import {
  startSnapBypassDrag,
  type SnapBypassDrag,
  type SnapBypassSignal,
} from '~/components/shell/snapBypass';
import { roundNumber } from '~/lib/svg';
import {
  applyKeyframeChannel,
  currentPetalBearings,
  keyframeLengthLimits,
  lockedChannelRange,
  maxProfileKeyframes,
  minKeyframeGap,
  petalCurves,
  petalPaint,
  petalPath,
  profileAtProgress,
  profileChannels,
  snapToStep,
  strokeMiterLimit,
  svgPoint,
  uprightAngle,
  type ProfileChannelDef,
  type ProfileKeyframe,
  type FlowerIconParams,
} from '../geometry';
import { domSvgNode } from './domSvg';

export interface ProfileEditorProps {
  snapBypass: SnapBypassSignal;
  values: FlowerIconParams;
  lockedRatios: Record<string, number[]>;
  onChangeKeyframes$: QRL<(next: ProfileKeyframe[], tag?: string) => void>;
  onChangeLocks$: QRL<(nextLocks: Record<string, number[]>) => void>;
}

interface ProfileVisualController {
  update: (
    nextValues: FlowerIconParams,
    nextLocked: Record<string, number[]>,
    nextActiveIndex: number
  ) => void;
  destroy: () => void;
}

export const ProfileEditor = component$<ProfileEditorProps>(
  ({ snapBypass, values, lockedRatios, onChangeKeyframes$, onChangeLocks$ }) => {
    const hostRef = useSignal<HTMLDivElement>();
    const ctrlRef = useSignal<NoSerialize<ProfileVisualController>>();
    const activeIndex = useSignal(0);

    const kfs = values.profileKeyframes;
    const safeIdx = Math.max(0, Math.min(kfs.length - 1, activeIndex.value));
    const activeKf = kfs[safeIdx];
    const bearings = currentPetalBearings(values);
    const baseBearing = bearings.at(-1) ?? 110;
    const activeDeg = Number((activeKf.t * baseBearing).toFixed(1));
    const kfName =
      safeIdx === 0
        ? 'Top petal'
        : safeIdx === kfs.length - 1
          ? 'Base petals'
          : `Keyframe ${safeIdx + 1}`;

    const syncLocks = $((nextKfs: ProfileKeyframe[]) => {
      const nextLocks: Record<string, number[]> = {};
      for (const ch of profileChannels) {
        if (Object.hasOwn(lockedRatios, ch.key)) {
          nextLocks[ch.key] = nextKfs.map((kf) => kf[ch.key]);
        }
      }
      onChangeLocks$(nextLocks);
    });

    const insertKeyframeAt = $((targetT?: number) => {
      const currentKfs = values.profileKeyframes;
      if (currentKfs.length >= maxProfileKeyframes) return;
      let t = targetT;
      if (t === undefined) {
        let bestGap = -1;
        let bestMid = 0.5;
        for (let i = 1; i < currentKfs.length; i++) {
          const gap = currentKfs[i].t - currentKfs[i - 1].t;
          if (gap > bestGap) {
            bestGap = gap;
            bestMid = (currentKfs[i - 1].t + currentKfs[i].t) / 2;
          }
        }
        t = bestMid;
      }
      t = roundNumber(Math.max(minKeyframeGap, Math.min(1 - minKeyframeGap, t)));
      if (currentKfs.some((kf) => Math.abs(kf.t - t!) < minKeyframeGap)) return;
      const sampled = profileAtProgress(values, t);
      const newKf: Record<string, number> = { t };
      for (const ch of profileChannels) {
        newKf[ch.key] = Math.max(
          ch.min,
          Math.min(ch.max, snapToStep(ch, sampled[ch.key]))
        );
      }
      const nextKfs = [
        ...currentKfs.map((kf) => ({ ...kf })),
        newKf as unknown as ProfileKeyframe,
      ].sort((a, b) => a.t - b.t);
      const insertedIndex = nextKfs.findIndex((kf) => kf.t === t);
      activeIndex.value = Math.max(0, insertedIndex);
      syncLocks(nextKfs);
      onChangeKeyframes$(nextKfs);
    });

    const removeActiveKeyframe = $(() => {
      const currentKfs = values.profileKeyframes;
      const idx = Math.max(0, Math.min(currentKfs.length - 1, activeIndex.value));
      if (idx === 0 || idx === currentKfs.length - 1) return;
      const nextKfs = currentKfs
        .filter((_, i) => i !== idx)
        .map((kf) => ({ ...kf }));
      activeIndex.value = Math.max(0, idx - 1);
      syncLocks(nextKfs);
      onChangeKeyframes$(nextKfs);
    });

    const toggleLock = $((channelKey: ProfileChannelDef['key']) => {
      const currentKfs = values.profileKeyframes;
      const idx = Math.max(0, Math.min(currentKfs.length - 1, activeIndex.value));
      const nextLocks = { ...lockedRatios };
      if (Object.hasOwn(nextLocks, channelKey)) {
        delete nextLocks[channelKey];
        onChangeLocks$(nextLocks);
      } else if (currentKfs.every((kf) => kf[channelKey] > 0)) {
        nextLocks[channelKey] = currentKfs.map((kf) => kf[channelKey]);
        onChangeLocks$(nextLocks);
      } else {
        const activeVal = currentKfs[idx][channelKey];
        const nextKfs = currentKfs.map((kf) => ({ ...kf, [channelKey]: activeVal }));
        nextLocks[channelKey] = nextKfs.map((kf) => kf[channelKey]);
        onChangeLocks$(nextLocks);
        onChangeKeyframes$(nextKfs);
      }
    });

    const editChannelByKey = $(
      (channelKey: ProfileChannelDef['key'], nextValue: number) => {
        const channel = profileChannels.find((c) => c.key === channelKey);
        if (!channel) return;
        const currentKfs = values.profileKeyframes;
        const idx = Math.max(0, Math.min(currentKfs.length - 1, activeIndex.value));
        const ref = lockedRatios[channelKey];
        const validRef =
          Array.isArray(ref) && ref.length === currentKfs.length ? ref : undefined;
        const nextKfs = applyKeyframeChannel(
          currentKfs,
          idx,
          channel,
          nextValue,
          validRef
        );
        onChangeKeyframes$(nextKfs, `profile-${channelKey}`);
      }
    );

    useVisibleTask$(({ cleanup }) => {
      const host = hostRef.value;
      if (!host) return;

      const timeline = host.querySelector('.profile-timeline') as SVGSVGElement;
      const petalTicksLayer = timeline.querySelector('.kf-petal-ticks') as SVGGElement;
      const markersLayer = timeline.querySelector('.kf-markers') as SVGGElement;
      const svg = host.querySelector('.profile-editor') as SVGSVGElement;
      const gridLayer = svg.querySelector('.profile-grid') as SVGGElement;
      const limitLine = svg.querySelector('.profile-limit-line') as SVGPathElement;
      const ghostsLayer = svg.querySelector('.profile-ghosts') as SVGGElement;
      const artworkLayer = svg.querySelector('.profile-artwork') as SVGGElement;
      const angleArc = svg.querySelector('.profile-angle-arc') as SVGPathElement;
      const handleArms = svg.querySelector('.profile-handle-arms') as SVGPathElement;
      const gripsLayer = svg.querySelector('.profile-grips') as SVGGElement;

      const trackStart = 16;
      const trackEnd = 262;
      const trackSpan = trackEnd - trackStart;
      const snapAngles = [0, 45, 90];
      const snapThreshold = 2.5;

      let latestValues: FlowerIconParams = values;
      let latestLocked: Record<string, number[]> = lockedRatios;
      let latestIdx = safeIdx;

      interface ViewBoxRect {
        x: number;
        y: number;
        width: number;
        height: number;
        unitScale: number;
      }

      let drag:
        | {
            snap: SnapBypassDrag;
            pointerId: number;
            grip: string;
            side: number;
            idx: number;
            startSettings: FlowerIconParams;
            clientX: number;
            clientY: number;
            viewBox: ViewBoxRect;
            nextKfs?: ProfileKeyframe[];
            frame?: number;
          }
        | undefined;
      let timelineDrag:
        | {
            snap: SnapBypassDrag;
            pointerId: number;
            index: number;
            clientX: number;
          }
        | undefined;

      function channelBounds(
        p: FlowerIconParams,
        kfIndex: number,
        channel: ProfileChannelDef
      ): [number, number] {
        const ref = latestLocked[channel.key];
        const validRef =
          Array.isArray(ref) && ref.length === p.profileKeyframes.length
            ? ref
            : undefined;
        if (channel.key === 'length') {
          return keyframeLengthLimits(p, kfIndex, validRef);
        }
        return lockedChannelRange(channel, kfIndex, validRef);
      }

      function drawTimeline(p: FlowerIconParams, idx: number) {
        const curKfs = p.profileKeyframes;
        const curBearings = currentPetalBearings(p);
        const curBase = curBearings.at(-1)!;
        const intermediate = curBearings.slice(0, -1).map((b) => b / curBase);
        petalTicksLayer.replaceChildren(
          ...intermediate.map((pos) => {
            const x = roundNumber(trackStart + pos * trackSpan);
            return domSvgNode('line', {
              class: 'kf-petal-tick',
              x1: x,
              y1: 6,
              x2: x,
              y2: 20,
            });
          })
        );
        markersLayer.replaceChildren(
          ...curKfs.map((kf, i) => {
            const x = roundNumber(trackStart + kf.t * trackSpan);
            const isInterior = i > 0 && i < curKfs.length - 1;
            const g = domSvgNode('g', {
              class: i === idx ? 'kf-marker is-active' : 'kf-marker',
              'data-kf-index': i,
              'data-draggable': String(isInterior),
              transform: `translate(${x} 13)`,
            });
            g.append(
              domSvgNode('circle', { r: 12, fill: 'transparent' }),
              isInterior
                ? domSvgNode('polygon', {
                    class: 'kf-shape',
                    points: '0,-6 6,0 0,6 -6,0',
                  })
                : domSvgNode('circle', { class: 'kf-shape', r: 5 })
            );
            return g;
          })
        );
      }

      function computeViewBox(
        p: FlowerIconParams,
        idx: number,
        activeCurves: ReturnType<typeof petalCurves>,
        neighborCurvesList: Array<ReturnType<typeof petalCurves>>
      ): ViewBoxRect {
        const rect = svg.getBoundingClientRect();
        const widthPx = rect.width || 329;
        const heightPx = rect.height || 240;
        const aspect = widthPx / heightPx;
        const maxActive = channelBounds(p, idx, profileChannels[0])[1];
        const maxExisting = Math.max(...p.profileKeyframes.map((kf) => kf.length));
        const tallest = Math.max(maxActive, maxExisting, 72);
        const strokeReach =
          (p.lineWeight / 2) * (p.cornerJoin === 'miter' ? strokeMiterLimit : 1);
        const marginY = Math.max(strokeReach, 6) + 10;
        let viewHeight = tallest + 2 * marginY;
        let viewWidth = viewHeight * aspect;
        const allCurves = [activeCurves, ...neighborCurvesList];
        const handleReach = Math.max(
          ...allCurves.flat(2).map(([x]) => Math.abs(x))
        );
        const minWidth = 2 * (handleReach + marginY);
        if (minWidth > viewWidth) {
          viewWidth = minWidth;
          viewHeight = viewWidth / aspect;
        }
        const extraY = viewHeight - tallest;
        return {
          x: -viewWidth / 2,
          y: -tallest - extraY / 2,
          width: viewWidth,
          height: viewHeight,
          unitScale: viewHeight / heightPx,
        };
      }

      function drawVisual(p: FlowerIconParams, idx: number) {
        const curKfs = p.profileKeyframes;
        const clampedIdx = Math.max(0, Math.min(curKfs.length - 1, idx));
        const activeData = curKfs[clampedIdx];
        const activeCurves = petalCurves(uprightAngle, activeData);
        const neighborIndices = [clampedIdx - 1, clampedIdx + 1].filter(
          (i) => i >= 0 && i < curKfs.length
        );
        const neighborCurvesList = neighborIndices.map((i) =>
          petalCurves(uprightAngle, curKfs[i])
        );
        const box =
          drag?.viewBox ??
          computeViewBox(p, clampedIdx, activeCurves, neighborCurvesList);
        const { x, y, width, height, unitScale } = box;
        svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);

        const gridLines: string[] = [];
        for (let col = Math.ceil(x / 20) * 20; col < x + width; col += 20) {
          if (Math.abs(col) > 1e-6) gridLines.push(`M ${col} ${y} v ${height}`);
        }
        for (let row = Math.ceil(y / 20) * 20; row < y + height; row += 20) {
          if (Math.abs(row) > 1e-6) gridLines.push(`M ${x} ${row} h ${width}`);
        }
        gridLayer.replaceChildren(
          domSvgNode('path', {
            class: 'profile-grid-major',
            d: gridLines.join(' '),
          }),
          domSvgNode('path', {
            class: 'profile-axis',
            d: `M 0 ${y} v ${height} M ${x} 0 h ${width}`,
          })
        );

        const activeMaxLength = channelBounds(p, clampedIdx, profileChannels[0])[1];
        limitLine.setAttribute('d', `M ${x} ${-activeMaxLength} h ${width}`);
        ghostsLayer.replaceChildren(
          ...neighborIndices.map((nIdx, i) =>
            domSvgNode('path', {
              class: 'profile-ghost',
              'data-ghost-index': nIdx,
              d: petalPath(neighborCurvesList[i], p.cornerJoin),
            })
          )
        );
        artworkLayer.replaceChildren(
          domSvgNode('path', {
            class: 'profile-petal',
            d: petalPath(activeCurves, p.cornerJoin),
            ...petalPaint(p),
          })
        );

        const [base, rightBase, rightTip, tip] = activeCurves[0];
        const [, leftTip, leftBase] = activeCurves[1];
        handleArms.setAttribute(
          'd',
          [
            `M ${svgPoint(base)} L ${svgPoint(rightBase)}`,
            `M ${svgPoint(base)} L ${svgPoint(leftBase)}`,
            `M ${svgPoint(tip)} L ${svgPoint(rightTip)}`,
            `M ${svgPoint(tip)} L ${svgPoint(leftTip)}`,
          ].join(' ')
        );

        if (
          drag &&
          (drag.grip === 'tipHandle' || drag.grip === 'baseHandle')
        ) {
          const isTip = drag.grip === 'tipHandle';
          const origin = isTip ? tip : base;
          const handlePoint = isTip
            ? drag.side > 0
              ? rightTip
              : leftTip
            : drag.side > 0
              ? rightBase
              : leftBase;
          const dist = Math.hypot(
            handlePoint[0] - origin[0],
            handlePoint[1] - origin[1]
          );
          const arcR = Math.min(dist, 24 * unitScale);
          if (arcR > 2 * unitScale) {
            const angleDeg = isTip ? activeData.tipAngle : activeData.baseAngle;
            const rad = (angleDeg * Math.PI) / 180;
            const startY = origin[1] + (isTip ? arcR : -arcR);
            const endX = origin[0] + drag.side * arcR * Math.sin(rad);
            const endY = origin[1] + (isTip ? arcR : -arcR) * Math.cos(rad);
            const sweep = (isTip ? drag.side < 0 : drag.side > 0) ? 1 : 0;
            angleArc.setAttribute(
              'd',
              angleDeg > 0.5
                ? `M ${svgPoint([origin[0], startY])} A ${roundNumber(arcR)} ${roundNumber(arcR)} 0 0 ${sweep} ${svgPoint([endX, endY])}`
                : ''
            );
          } else {
            angleArc.setAttribute('d', '');
          }
        } else {
          angleArc.setAttribute('d', '');
        }

        const hitR = roundNumber(13 * unitScale);
        const gripR = roundNumber(4.5 * unitScale);
        const makeGrip = (
          point: [number, number],
          grip: string,
          side = 1
        ) => {
          const isActive =
            drag?.grip === grip && (grip === 'tip' || drag.side === side);
          const node = domSvgNode('g', {
            class: isActive ? 'profile-grip is-active' : 'profile-grip',
            'data-grip': grip,
            'data-side': side,
            transform: `translate(${svgPoint(point)})`,
          });
          node.append(
            domSvgNode('circle', { r: hitR, fill: 'transparent' }),
            domSvgNode('circle', { r: gripR, class: 'grip' })
          );
          return node;
        };

        gripsLayer.replaceChildren(
          domSvgNode('circle', {
            class: 'profile-base-dot',
            cx: 0,
            cy: 0,
            r: roundNumber(3 * unitScale),
          }),
          makeGrip(leftBase, 'baseHandle', -1),
          makeGrip(rightBase, 'baseHandle', 1),
          makeGrip(leftTip, 'tipHandle', -1),
          makeGrip(rightTip, 'tipHandle', 1),
          makeGrip(tip, 'tip', 1)
        );
      }

      function timelineTFromClientX(clientX: number): number {
        const ctm = timeline.getScreenCTM();
        if (!ctm) return 0.5;
        const pt = new DOMPoint(clientX, 0).matrixTransform(ctm.inverse());
        return (pt.x - trackStart) / trackSpan;
      }

      function applyTimelineDrag(clientX: number, disableSnap: boolean) {
        if (!timelineDrag) return;
        const curKfs = latestValues.profileKeyframes;
        const idx = timelineDrag.index;
        if (idx <= 0 || idx >= curKfs.length - 1) return;
        const minT = curKfs[idx - 1].t + minKeyframeGap;
        const maxT = curKfs[idx + 1].t - minKeyframeGap;
        let t = Math.max(minT, Math.min(maxT, timelineTFromClientX(clientX)));
        if (!disableSnap) {
          const curBearings = currentPetalBearings(latestValues);
          const curBase = curBearings.at(-1)!;
          const snapTargets = curBearings.slice(0, -1).map((b) => b / curBase);
          let best: number | undefined;
          let bestDist = 0.028;
          for (const target of snapTargets) {
            if (target < minT || target > maxT) continue;
            const dist = Math.abs(t - target);
            if (dist <= bestDist) {
              bestDist = dist;
              best = target;
            }
          }
          if (best !== undefined) t = best;
        }
        const nextT = roundNumber(t);
        if (nextT !== curKfs[idx].t) {
          const nextKfs = curKfs.map((kf, i) =>
            i === idx ? { ...kf, t: nextT } : kf
          );
          onChangeKeyframes$(nextKfs, `timeline-${idx}`);
        }
      }

      timeline.addEventListener('pointerdown', (event) => {
        const marker = (event.target as Element | null)?.closest(
          '[data-kf-index]'
        ) as HTMLElement | null;
        if (!marker || event.button !== 0) return;
        const idx = Number(marker.dataset.kfIndex);
        activeIndex.value = idx;
        latestIdx = idx;
        if (marker.dataset.draggable === 'true') {
          timelineDrag?.snap.end();
          timelineDrag = {
            snap: startSnapBypassDrag(snapBypass.value, event, (bypass) => {
              if (timelineDrag) applyTimelineDrag(timelineDrag.clientX, bypass);
            }),
            pointerId: event.pointerId,
            index: idx,
            clientX: event.clientX,
          };
          timeline.setPointerCapture(event.pointerId);
        }
        drawTimeline(latestValues, idx);
        drawVisual(latestValues, idx);
        event.preventDefault();
      });

      timeline.addEventListener('pointermove', (event) => {
        if (!timelineDrag || timelineDrag.pointerId !== event.pointerId) return;
        timelineDrag.clientX = event.clientX;
        applyTimelineDrag(event.clientX, timelineDrag.snap.readPointer(event));
      });

      const finishTimeline = (event: PointerEvent) => {
        if (timelineDrag?.pointerId === event.pointerId) {
          timelineDrag.snap.end();
          timelineDrag = undefined;
        }
      };
      timeline.addEventListener('pointerup', finishTimeline);
      timeline.addEventListener('pointercancel', finishTimeline);
      timeline.addEventListener('lostpointercapture', finishTimeline);

      timeline.addEventListener('dblclick', (event) => {
        if ((event.target as Element | null)?.closest('[data-kf-index]')) return;
        insertKeyframeAt(timelineTFromClientX(event.clientX));
      });

      function applyDrag(clientX: number, clientY: number, disableSnap: boolean) {
        if (!drag) return;
        const ctm = svg.getScreenCTM();
        if (!ctm) return;
        const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
        const baseSettings = drag.startSettings;
        const curKfs = baseSettings.profileKeyframes;
        const idx = drag.idx;
        let nextKfs: ProfileKeyframe[];
        if (drag.grip === 'tip') {
          const channel = profileChannels[0];
          const [min, max] = channelBounds(baseSettings, idx, channel);
          const next = Math.max(min, Math.min(max, snapToStep(channel, -pt.y)));
          const ref = latestLocked[channel.key];
          nextKfs = applyKeyframeChannel(
            curKfs,
            idx,
            channel,
            next,
            Array.isArray(ref) && ref.length === curKfs.length ? ref : undefined
          );
        } else {
          const isTip = drag.grip === 'tipHandle';
          const length = curKfs[idx].length;
          const angleChannel = profileChannels[isTip ? 1 : 3];
          const lenChannel = profileChannels[isTip ? 2 : 4];
          const across = Math.max(0, drag.side * pt.x);
          const along = Math.max(0, isTip ? pt.y + length : -pt.y);
          let rawAngle =
            across < 1e-6 && along < 1e-6
              ? curKfs[idx][angleChannel.key]
              : (Math.atan2(across, along) * 180) / Math.PI;
          if (!disableSnap) {
            const snapped = snapAngles.find(
              (target) => Math.abs(rawAngle - target) <= snapThreshold
            );
            if (snapped !== undefined) rawAngle = snapped;
          }
          const [minAngle, maxAngle] = channelBounds(
            baseSettings,
            idx,
            angleChannel
          );
          const [minLen, maxLen] = channelBounds(baseSettings, idx, lenChannel);
          const nextAngle = Math.max(
            minAngle,
            Math.min(maxAngle, snapToStep(angleChannel, rawAngle))
          );
          const nextLen = Math.max(
            minLen,
            Math.min(
              maxLen,
              snapToStep(lenChannel, (Math.hypot(across, along) / length) * 100)
            )
          );
          const refA = latestLocked[angleChannel.key];
          const refL = latestLocked[lenChannel.key];
          nextKfs = applyKeyframeChannel(
            curKfs,
            idx,
            angleChannel,
            nextAngle,
            Array.isArray(refA) && refA.length === curKfs.length ? refA : undefined
          );
          nextKfs = applyKeyframeChannel(
            nextKfs,
            idx,
            lenChannel,
            nextLen,
            Array.isArray(refL) && refL.length === curKfs.length ? refL : undefined
          );
        }
        drag.nextKfs = nextKfs;
        if (drag.frame !== undefined) return;
        drag.frame = requestAnimationFrame(() => {
          if (!drag) return;
          drag.frame = undefined;
          if (drag.nextKfs) {
            onChangeKeyframes$(drag.nextKfs, `profile-drag-${drag.grip}`);
          }
        });
      }

      svg.addEventListener('pointerdown', (event) => {
        const target = (event.target as Element | null)?.closest(
          '[data-grip]'
        ) as HTMLElement | null;
        if (!target || drag || event.button !== 0) return;
        const curKfs = latestValues.profileKeyframes;
        const idx = Math.max(0, Math.min(curKfs.length - 1, latestIdx));
        const activeCurves = petalCurves(uprightAngle, curKfs[idx]);
        const neighborIndices = [idx - 1, idx + 1].filter(
          (i) => i >= 0 && i < curKfs.length
        );
        const neighborCurvesList = neighborIndices.map((i) =>
          petalCurves(uprightAngle, curKfs[i])
        );
        drag = {
          snap: startSnapBypassDrag(snapBypass.value, event, (bypass) => {
            if (drag) applyDrag(drag.clientX, drag.clientY, bypass);
          }),
          pointerId: event.pointerId,
          grip: target.dataset.grip ?? 'tip',
          side: Number(target.dataset.side ?? 1),
          idx,
          startSettings: latestValues,
          clientX: event.clientX,
          clientY: event.clientY,
          viewBox: computeViewBox(
            latestValues,
            idx,
            activeCurves,
            neighborCurvesList
          ),
        };
        svg.setPointerCapture(event.pointerId);
        drawVisual(latestValues, idx);
        event.preventDefault();
      });

      svg.addEventListener('pointermove', (event) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag.clientX = event.clientX;
        drag.clientY = event.clientY;
        applyDrag(event.clientX, event.clientY, drag.snap.readPointer(event));
      });

      const finishDrag = (event: PointerEvent) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag.snap.end();
        const { frame, nextKfs } = drag;
        drag = undefined;
        if (frame !== undefined) cancelAnimationFrame(frame);
        if (event.type === 'pointerup' && nextKfs) {
          onChangeKeyframes$(nextKfs, 'profile-drag-end');
        }
        drawVisual(latestValues, latestIdx);
      };
      svg.addEventListener('pointerup', finishDrag);
      svg.addEventListener('pointercancel', finishDrag);
      svg.addEventListener('lostpointercapture', finishDrag);

      ghostsLayer.addEventListener('click', (event) => {
        if (drag) return;
        const ghost = (event.target as Element | null)?.closest(
          '[data-ghost-index]'
        ) as HTMLElement | null;
        if (!ghost) return;
        const nextIdx = Number(ghost.dataset.ghostIndex);
        activeIndex.value = nextIdx;
        latestIdx = nextIdx;
        drawTimeline(latestValues, nextIdx);
        drawVisual(latestValues, nextIdx);
      });

      const ro = new ResizeObserver(() => {
        if (!drag) drawVisual(latestValues, latestIdx);
      });
      ro.observe(svg);

      drawTimeline(latestValues, latestIdx);
      drawVisual(latestValues, latestIdx);

      const controller: ProfileVisualController = {
        update(nextValues, nextLocked, nextActiveIndex) {
          latestValues = nextValues;
          latestLocked = nextLocked;
          latestIdx = nextActiveIndex;
          drawTimeline(nextValues, nextActiveIndex);
          drawVisual(nextValues, nextActiveIndex);
        },
        destroy() {
          timelineDrag?.snap.end();
          drag?.snap.end();
          if (drag?.frame !== undefined) cancelAnimationFrame(drag.frame);
          ro.disconnect();
        },
      };
      ctrlRef.value = noSerialize(controller);
      cleanup(() => controller.destroy());
    }, { strategy: 'document-ready' });

    useVisibleTask$(({ track }) => {
      const nextValues = track(() => values);
      const nextLocked = track(() => lockedRatios);
      const nextIdx = track(() => activeIndex.value);
      const clamped = Math.max(
        0,
        Math.min(nextValues.profileKeyframes.length - 1, nextIdx)
      );
      ctrlRef.value?.update(nextValues, nextLocked, clamped);
    });

    return (
      <div ref={hostRef}>
        <div class="profile-kf-bar">
          <div class="profile-kf-header">
            <span class="profile-kf-title">{`${kfName} · ${activeDeg}°`}</span>
            <div class="profile-kf-actions">
              <button
                class="text-button"
                id="add-keyframe"
                type="button"
                disabled={kfs.length >= maxProfileKeyframes}
                onClick$={() => insertKeyframeAt()}
              >
                + Add
              </button>
              <button
                class="text-button"
                id="remove-keyframe"
                type="button"
                disabled={safeIdx === 0 || safeIdx === kfs.length - 1}
                onClick$={removeActiveKeyframe}
              >
                Remove
              </button>
            </div>
          </div>
          <svg
            class="profile-timeline"
            viewBox="0 0 278 34"
            role="img"
            aria-label="Profile keyframe timeline"
          >
            <line class="kf-rail" x1="16" y1="13" x2="262" y2="13" />
            <g class="kf-petal-ticks" aria-hidden="true" />
            <text
              class="kf-end-label kf-start-label"
              x="16"
              y="30"
              text-anchor="start"
            >
              0°
            </text>
            <text
              class="kf-end-label kf-end-deg"
              x="262"
              y="30"
              text-anchor="end"
            >
              {`${Number(baseBearing.toFixed(1))}°`}
            </text>
            <g class="kf-markers" />
          </svg>
        </div>

        <svg
          class="profile-editor"
          role="img"
          aria-label="Interactive petal profile editor"
        >
          <g class="profile-grid" aria-hidden="true" />
          <path class="profile-limit-line" aria-hidden="true" />
          <g class="profile-ghosts" />
          <g class="profile-artwork" aria-hidden="true" />
          <path class="profile-angle-arc" aria-hidden="true" />
          <path class="profile-handle-arms" aria-hidden="true" />
          <g class="profile-grips" aria-hidden="true" />
        </svg>

        <div class="profile-controls">
          {profileChannels.map((channel) => {
            const chKey = channel.key;
            const lockedRef = lockedRatios[chKey];
            const validRef =
              Array.isArray(lockedRef) && lockedRef.length === kfs.length
                ? lockedRef
                : undefined;
            const isLocked = Object.hasOwn(lockedRatios, chKey);
            const [min, max] =
              chKey === 'length'
                ? keyframeLengthLimits(values, safeIdx, validRef)
                : lockedChannelRange(channel, safeIdx, validRef);
            const val = activeKf[chKey];
            const disabled = min === max;

            return (
              <div key={chKey} class="control">
                <div class="control-top">
                  <label for={`profile-value-${chKey}`}>{channel.label}</label>
                  <div class="control-actions">
                    <label
                      class="profile-lock"
                      title={`Lock ${channel.label.toLowerCase()} ratio across keyframes`}
                    >
                      <input
                        type="checkbox"
                        checked={isLocked}
                        aria-label={`Lock ${channel.label.toLowerCase()} ratio across keyframes`}
                        onChange$={() => toggleLock(chKey)}
                      />
                      <svg
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.5"
                        stroke-linecap="round"
                        aria-hidden="true"
                      >
                        <rect x="4" y="9" width="12" height="8" rx="2" />
                        <path
                          class="shackle-open"
                          d="M6.5 9V6a3.5 3.5 0 0 1 6.7-1.4"
                        />
                        <path
                          class="shackle-closed"
                          d="M6.5 9V6a3.5 3.5 0 0 1 7 0v3"
                        />
                      </svg>
                    </label>
                    <div class="number">
                      <input
                        id={`profile-value-${chKey}`}
                        type="number"
                        min={min}
                        max={max}
                        step={channel.step}
                        disabled={disabled}
                        value={val}
                        onInput$={(_, el) => {
                          const n = el.valueAsNumber;
                          if (Number.isFinite(n) && el.validity.valid) {
                            editChannelByKey(chKey, n);
                          }
                        }}
                      />
                      <span aria-hidden="true">{channel.unit}</span>
                    </div>
                  </div>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={channel.step}
                  disabled={disabled}
                  aria-label={`${channel.label} slider`}
                  value={val}
                  onInput$={(_, el) => {
                    const n = el.valueAsNumber;
                    if (Number.isFinite(n)) editChannelByKey(chKey, n);
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
