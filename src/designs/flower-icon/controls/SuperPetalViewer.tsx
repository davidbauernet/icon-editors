import {
  component$,
  noSerialize,
  useSignal,
  useVisibleTask$,
  type NoSerialize,
  type QRL,
} from '@qwik.dev/core';
import {
  cubicPoint,
  currentPetalBearings,
  isAxialEven,
  petalCurves,
  profileAtProgress,
  uprightAngle,
  type StickerIconParams,
} from '../geometry';

export interface SuperPetalViewerProps {
  values: StickerIconParams;
  highlightedPair: number | null;
  onHighlightPair$: QRL<(pairIndex: number | null) => void>;
}

interface SuperPetalController {
  update: (nextValues: StickerIconParams, nextHighlight: number | null) => void;
  destroy: () => void;
}

export const SuperPetalViewer = component$<SuperPetalViewerProps>(
  ({ values, highlightedPair, onHighlightPair$ }) => {
    const hostRef = useSignal<HTMLDivElement>();
    const ctrlRef = useSignal<NoSerialize<SuperPetalController>>();

    useVisibleTask$(({ cleanup }) => {
      const host = hostRef.value;
      if (!host) return;

      const canvas = host.querySelector('.super-petal-canvas') as HTMLCanvasElement;
      const zoomOutButton = host.querySelector('#super-petal-zoom-out') as HTMLButtonElement;
      const zoomInButton = host.querySelector('#super-petal-zoom-in') as HTMLButtonElement;
      const resetButton = host.querySelector('#reset-super-petal-view') as HTMLButtonElement;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const defaultYaw = 0.85;
      const defaultPitch = 0.36;
      const minZoom = 0.5;
      const maxZoom = 3;
      let yaw = defaultYaw;
      let pitch = defaultPitch;
      let zoom = 1;
      let drag: { pointerId: number; x: number; y: number } | undefined;
      let isHovering = false;
      let isVisible = true;
      let lastSettings: StickerIconParams = values;
      let lastHighlight: number | null = highlightedPair;
      let lastSlices: Array<{
        pts: Array<[number, number, number]>;
        avgZ: number;
        isEndpoint: boolean;
        isGhostTop: boolean;
        pairIndex: number;
      }> = [];
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      let destroyed = false;
      let rafId = 0;

      function syncZoomButtons() {
        zoomOutButton.disabled = zoom <= minZoom + 1e-6;
        zoomInButton.disabled = zoom >= maxZoom - 1e-6;
      }

      function setZoom(next: number) {
        const clamped = Math.max(minZoom, Math.min(maxZoom, next));
        if (Math.abs(clamped - zoom) < 1e-6) return;
        zoom = clamped;
        syncZoomButtons();
        draw();
      }

      function pointOnSweep(bearing: number, radius: number): [number, number, number] {
        const radians = (bearing * Math.PI) / 180;
        return [0, radius * Math.cos(radians), radius * Math.sin(radians)];
      }

      function samplePetalRing(
        p: StickerIconParams,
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

      function draw(p = lastSettings) {
        if (!p || !ctx) return;
        lastSettings = p;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(1, Math.round(rect.width || 329));
        const height = Math.max(1, Math.round(rect.height || 240));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (
          canvas.width !== Math.round(width * dpr) ||
          canvas.height !== Math.round(height * dpr)
        ) {
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const style = getComputedStyle(document.documentElement);
        const isDark = document.documentElement.dataset.theme === 'dark';
        const accent = style.getPropertyValue('--accent').trim() || '#9fbd7f';
        const ink = style.getPropertyValue('--ink').trim() || '#d6d6d6';
        const caption = style.getPropertyValue('--caption').trim() || '#999';
        const axisColor =
          style.getPropertyValue('--guide-axis').trim() || '#828282';

        const bearings = currentPetalBearings(p);
        const baseBearing = bearings.at(-1)!;
        const sweepRadius =
          Math.max(...p.profileKeyframes.map((kf) => kf.length)) / 4;
        const angleSteps = 28;
        const halfSamples = 14;
        const uCount = halfSamples * 2;
        const sweepBearings = Array.from(
          { length: angleSteps + 1 },
          (_, i) => (i / angleSteps) * baseBearing
        );
        const rings = sweepBearings.map((bearing) =>
          samplePetalRing(p, bearing, baseBearing, sweepRadius, halfSamples)
        );

        let maxRadius = sweepRadius;
        for (const ring of rings) {
          for (const point of ring) {
            maxRadius = Math.max(
              maxRadius,
              Math.hypot(point[0], point[1], point[2])
            );
          }
        }
        const cameraDist = maxRadius * 5;
        const focal =
          (Math.min(width, height) * 0.4 * zoom * cameraDist) / maxRadius;

        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const cosP = Math.cos(pitch);
        const sinP = Math.sin(pitch);

        const toCam = ([x, y, z]: [number, number, number]): [
          number,
          number,
          number,
        ] => {
          const x1 = x * cosY + z * sinY;
          const z1 = -x * sinY + z * cosY;
          const y2 = y * cosP - z1 * sinP;
          const z2 = y * sinP + z1 * cosP;
          return [x1, y2, z2];
        };
        const project = (
          pt: [number, number, number]
        ): [number, number, number] => {
          const [x, y, z] = toCam(pt);
          const s = focal / (cameraDist - z);
          return [width / 2 + x * s, height / 2 - y * s, z];
        };

        const light: [number, number, number] = [0.42, 0.72, 0.55];
        const lightLen = Math.hypot(light[0], light[1], light[2]);
        const lx = light[0] / lightLen;
        const ly = light[1] / lightLen;
        const lz = light[2] / lightLen;

        function strokeSweep(
          angles: number[],
          color: string,
          lineWidth: number,
          opacity: number
        ) {
          if (!ctx) return;
          ctx.beginPath();
          angles.forEach((bearing, index) => {
            const [x, y] = project(pointOnSweep(bearing, sweepRadius));
            if (index === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.strokeStyle = color;
          ctx.lineWidth = lineWidth;
          ctx.globalAlpha = opacity;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        strokeSweep(
          Array.from({ length: 61 }, (_, i) => i * 6),
          axisColor,
          1,
          0.4
        );

        const camRings = rings.map((ring) =>
          ring.map((pt) => {
            const c = toCam(pt);
            const s = focal / (cameraDist - c[2]);
            return {
              cx: c[0],
              cy: c[1],
              cz: c[2],
              sx: width / 2 + c[0] * s,
              sy: height / 2 - c[1] * s,
            };
          })
        );

        const isFilled = p.appearance === 'filled';
        const hex = p.color.replace('#', '');
        const baseR = parseInt(hex.slice(0, 2), 16) || 66;
        const baseG = parseInt(hex.slice(2, 4), 16) || 65;
        const baseB = parseInt(hex.slice(4, 6), 16) || 61;

        interface Face {
          pts: Array<{ sx: number; sy: number }>;
          depth: number;
          shade: number;
        }
        const faces: Face[] = [];
        for (let step = 0; step < angleSteps; step++) {
          const r0 = camRings[step];
          const r1 = camRings[step + 1];
          for (let ui = 0; ui < uCount; ui++) {
            const nextU = (ui + 1) % uCount;
            const a = r0[ui];
            const b = r0[nextU];
            const c = r1[nextU];
            const d = r1[ui];
            const ux = c.cx - a.cx,
              uy = c.cy - a.cy,
              uz = c.cz - a.cz;
            const vx = d.cx - b.cx,
              vy = d.cy - b.cy,
              vz = d.cz - b.cz;
            const nx = uy * vz - uz * vy;
            const ny = uz * vx - ux * vz;
            const nz = ux * vy - uy * vx;
            const nLen = Math.hypot(nx, ny, nz) || 1;
            const shade =
              0.28 + 0.72 * Math.abs((nx * lx + ny * ly + nz * lz) / nLen);
            faces.push({
              pts: [a, b, c, d],
              depth: (a.cz + b.cz + c.cz + d.cz) * 0.25,
              shade,
            });
          }
        }
        if (isFilled) {
          for (const index of [0, angleSteps]) {
            const ring = camRings[index];
            const [nx, ny, nz] = toCam(
              pointOnSweep(sweepBearings[index] + 90, 1)
            );
            const shade = 0.28 + 0.72 * Math.abs(nx * lx + ny * ly + nz * lz);
            const depth =
              ring.reduce((sum, pt) => sum + pt.cz, 0) / ring.length;
            faces.push({ pts: ring, depth, shade });
          }
        }
        faces.sort((p1, p2) => p1.depth - p2.depth);

        for (const { pts, shade } of faces) {
          if (isFilled) {
            const factor = 0.48 + shade * 0.82;
            const r = Math.min(255, Math.round(baseR * factor));
            const g = Math.min(255, Math.round(baseG * factor));
            const b = Math.min(255, Math.round(baseB * factor));
            ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
            ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
            ctx.lineWidth = 0.75;
          } else {
            const l = isDark
              ? Math.round(24 + shade * 38)
              : Math.round(82 - shade * 34);
            const s = isDark ? 24 : 22;
            ctx.fillStyle = `hsla(96, ${s}%, ${l}%, ${isDark ? 0.42 : 0.36})`;
            ctx.strokeStyle = `hsla(96, ${s}%, ${l}%, ${isDark ? 0.28 : 0.22})`;
            ctx.lineWidth = 0.6;
          }
          ctx.beginPath();
          pts.forEach((pt, i) => {
            if (i === 0) ctx.moveTo(pt.sx, pt.sy);
            else ctx.lineTo(pt.sx, pt.sy);
          });
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        strokeSweep(sweepBearings, accent, 1.1, 0.7);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.1;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        camRings.forEach((ring, i) => {
          const tip = ring[halfSamples];
          if (i === 0) ctx.moveTo(tip.sx, tip.sy);
          else ctx.lineTo(tip.sx, tip.sy);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;

        for (const kf of p.profileKeyframes.slice(1, -1)) {
          const pts = samplePetalRing(
            p,
            kf.t * baseBearing,
            baseBearing,
            sweepRadius,
            18
          ).map(project);
          ctx.save();
          ctx.beginPath();
          pts.forEach(([sx, sy], i) => {
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          ctx.setLineDash([4, 2]);
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.4;
          ctx.globalAlpha = 0.75;
          ctx.stroke();
          ctx.restore();
        }

        const sliceAngles = [0, ...bearings];
        const slices = sliceAngles
          .map((bearing, idx) => {
            const pts = samplePetalRing(
              p,
              bearing,
              baseBearing,
              sweepRadius,
              18
            ).map(project);
            const avgZ =
              pts.reduce((sum, pt) => sum + pt[2], 0) / pts.length;
            const isEndpoint = idx === 0 || idx === sliceAngles.length - 1;
            const isGhostTop =
              p.numPetals % 2 === 0 && !isAxialEven(p) && idx === 0;
            return { pts, avgZ, isEndpoint, isGhostTop, pairIndex: idx - 1 };
          })
          .sort((s1, s2) => s1.avgZ - s2.avgZ);
        lastSlices = slices;

        for (const { pts, isEndpoint, isGhostTop, pairIndex } of slices) {
          const isHighlighted = !isGhostTop && pairIndex === lastHighlight;
          ctx.save();
          ctx.beginPath();
          pts.forEach(([sx, sy], i) => {
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          if (isHighlighted) {
            ctx.fillStyle = isDark
              ? 'rgba(159, 189, 127, 0.28)'
              : 'rgba(73, 104, 75, 0.22)';
            ctx.fill();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 3;
          } else if (isGhostTop) {
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = caption;
            ctx.lineWidth = 1.15;
          } else if (isEndpoint) {
            ctx.strokeStyle = ink;
            ctx.lineWidth = 1.75;
          } else {
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.8;
          }
          ctx.stroke();
          ctx.restore();
        }

        const [startX, startY] = project(pointOnSweep(0, sweepRadius));
        const [endX, endY] = project(pointOnSweep(baseBearing, sweepRadius));
        const labelSide = startX <= endX ? 1 : -1;
        ctx.font = '10px ui-monospace, Consolas, monospace';
        ctx.fillStyle = caption;
        ctx.textBaseline = 'middle';
        ctx.textAlign = labelSide > 0 ? 'right' : 'left';
        ctx.fillText('0°', startX - labelSide * 6, startY - 6);
        ctx.textAlign = labelSide > 0 ? 'left' : 'right';
        ctx.fillText(
          `${Number(baseBearing.toFixed(2))}°`,
          endX + labelSide * 6,
          endY - 6
        );
      }

      canvas.addEventListener('pointerdown', (event) => {
        if (drag || event.button !== 0) return;
        drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
      });

      canvas.addEventListener('pointermove', (event) => {
        if (drag && drag.pointerId === event.pointerId) {
          const dx = event.clientX - drag.x;
          const dy = event.clientY - drag.y;
          drag.x = event.clientX;
          drag.y = event.clientY;
          yaw += dx * 0.012;
          pitch = Math.max(-1.45, Math.min(1.45, pitch + dy * 0.012));
          draw();
          return;
        }
        if (drag) return;
        const rect = canvas.getBoundingClientRect();
        const mx = event.clientX - rect.left;
        const my = event.clientY - rect.top;
        let hit: number | null = null;
        let bestDist = 9;
        for (let i = lastSlices.length - 1; i >= 0; i--) {
          const slice = lastSlices[i];
          if (slice.isGhostTop) continue;
          for (const [sx, sy] of slice.pts) {
            const d = Math.hypot(mx - sx, my - sy);
            if (d < bestDist) {
              bestDist = d;
              hit = slice.pairIndex;
            }
          }
        }
        onHighlightPair$(hit);
      });

      canvas.addEventListener('pointerenter', () => {
        isHovering = true;
      });
      canvas.addEventListener('pointerleave', () => {
        isHovering = false;
        if (!drag) onHighlightPair$(null);
      });

      const endDrag = (event: PointerEvent) => {
        if (drag?.pointerId === event.pointerId) drag = undefined;
      };
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
      canvas.addEventListener('lostpointercapture', endDrag);

      canvas.addEventListener(
        'wheel',
        (event) => {
          if (!event.ctrlKey || !event.cancelable) return;
          event.preventDefault();
          const deltaUnit =
            event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1;
          setZoom(zoom * Math.exp(-event.deltaY * deltaUnit * 0.002));
        },
        { passive: false }
      );

      zoomOutButton.addEventListener('click', () => setZoom(zoom / 1.25));
      zoomInButton.addEventListener('click', () => setZoom(zoom * 1.25));

      const resetView = () => {
        yaw = defaultYaw;
        pitch = defaultPitch;
        zoom = 1;
        syncZoomButtons();
        draw();
      };
      resetButton.addEventListener('click', resetView);
      canvas.addEventListener('dblclick', resetView);
      syncZoomButtons();

      const ro = new ResizeObserver(() => draw());
      ro.observe(canvas);
      const io = new IntersectionObserver(([entry]) => {
        isVisible = Boolean(entry?.isIntersecting);
      });
      io.observe(canvas);

      const mo = new MutationObserver(() => draw());
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });

      let lastSpinTime = performance.now();
      function spinTick(now: number) {
        if (destroyed) return;
        const dt = Math.min(0.05, Math.max(0, (now - lastSpinTime) / 1000));
        lastSpinTime = now;
        if (
          !drag &&
          !isHovering &&
          isVisible &&
          !document.hidden &&
          !reducedMotion.matches &&
          lastSettings
        ) {
          yaw += dt * 0.28;
          draw();
        }
        rafId = requestAnimationFrame(spinTick);
      }
      draw();
      rafId = requestAnimationFrame(spinTick);

      const controller: SuperPetalController = {
        update(nextValues, nextHighlight) {
          lastSettings = nextValues;
          lastHighlight = nextHighlight;
          draw(nextValues);
        },
        destroy() {
          destroyed = true;
          cancelAnimationFrame(rafId);
          ro.disconnect();
          io.disconnect();
          mo.disconnect();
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
      <div ref={hostRef}>
        <canvas
          class="super-petal-canvas"
          role="img"
          aria-label="Rotatable 3D super petal on a circle whose radius is one quarter of the longest petal length"
        />
        <div class="super-petal-footer">
          <span class="super-petal-legend">Z: angle from upright</span>
          <div class="super-petal-actions">
            <button
              class="super-petal-zoom"
              id="super-petal-zoom-out"
              type="button"
              title="Zoom out (Ctrl+scroll)"
              aria-label="Zoom out 3D super petal"
            >
              −
            </button>
            <button
              class="super-petal-zoom"
              id="super-petal-zoom-in"
              type="button"
              title="Zoom in (Ctrl+scroll)"
              aria-label="Zoom in 3D super petal"
            >
              +
            </button>
            <button
              class="text-button"
              id="reset-super-petal-view"
              type="button"
            >
              Reset view
            </button>
          </div>
        </div>
      </div>
    );
  }
);
