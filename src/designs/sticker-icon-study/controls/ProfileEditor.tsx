import { $, component$, useSignal, type QRL } from '@qwik.dev/core';
import { roundNumber } from '~/lib/svg';
import {
  applyKeyframeChannel,
  keyframeLengthLimits,
  lockedChannelRange,
  maxProfileKeyframes,
  minKeyframeGap,
  profileAtProgress,
  profileChannels,
  type ProfileChannelDef,
  type ProfileKeyframe,
  type StickerIconParams,
} from '../geometry';

export interface ProfileEditorProps {
  values: StickerIconParams;
  lockedRatios: Record<string, number[]>;
  onChangeKeyframes$: QRL<(next: ProfileKeyframe[], tag?: string) => void>;
  onChangeLocks$: QRL<(nextLocks: Record<string, number[]>) => void>;
}

export const ProfileEditor = component$<ProfileEditorProps>(
  ({ values, lockedRatios, onChangeKeyframes$, onChangeLocks$ }) => {
    const activeIndex = useSignal(0);
    const kfs = values.profileKeyframes;
    const safeIdx = Math.min(activeIndex.value, kfs.length - 1);
    const activeKf = kfs[safeIdx];

    const labelFor = (idx: number) => {
      if (idx === 0) return 'Top (0%)';
      if (idx === kfs.length - 1) return 'Base (100%)';
      return `Key ${idx + 1} (${Math.round(kfs[idx].t * 100)}%)`;
    };

    const handleAddKeyframe = $(() => {
      if (kfs.length >= maxProfileKeyframes) return;
      // Find largest gap between adjacent keyframes
      let bestIdx = 0;
      let bestGap = 0;
      for (let i = 0; i < kfs.length - 1; i++) {
        const gap = kfs[i + 1].t - kfs[i].t;
        if (gap > bestGap) {
          bestGap = gap;
          bestIdx = i;
        }
      }
      if (bestGap < 2 * minKeyframeGap) return;
      const midT = roundNumber((kfs[bestIdx].t + kfs[bestIdx + 1].t) / 2);
      const sampled = profileAtProgress(values, midT);
      const inserted: ProfileKeyframe = {
        t: midT,
        length: roundNumber(sampled.length),
        tipAngle: Math.round(sampled.tipAngle),
        tipHandleLength: Math.round(sampled.tipHandleLength),
        baseAngle: Math.round(sampled.baseAngle),
        baseHandleLength: Math.round(sampled.baseHandleLength),
      };
      const next = [...kfs.slice(0, bestIdx + 1), inserted, ...kfs.slice(bestIdx + 1)];
      activeIndex.value = bestIdx + 1;
      onChangeLocks$({});
      onChangeKeyframes$(next);
    });

    const handleRemoveKeyframe = $(() => {
      if (safeIdx === 0 || safeIdx === kfs.length - 1) return;
      const next = kfs.filter((_, i) => i !== safeIdx);
      activeIndex.value = Math.max(0, safeIdx - 1);
      onChangeLocks$({});
      onChangeKeyframes$(next);
    });

    const toggleLock = $((channelKey: ProfileChannelDef['key']) => {
      const nextLocks = { ...lockedRatios };
      if (nextLocks[channelKey]) {
        delete nextLocks[channelKey];
      } else {
        nextLocks[channelKey] = kfs.map((kf) => kf[channelKey]);
      }
      onChangeLocks$(nextLocks);
    });

    const updateChannel = $((channel: ProfileChannelDef, nextVal: number) => {
      const lockedRef = lockedRatios[channel.key];
      const nextKfs = applyKeyframeChannel(
        kfs,
        safeIdx,
        channel,
        nextVal,
        lockedRef
      );
      onChangeKeyframes$(nextKfs, `profile-${channel.key}`);
    });

    return (
      <div class="sticker-widget">
        <div class="sticker-widget-header">
          <span>{labelFor(safeIdx)}</span>
          <div class="panel-heading-actions">
            {safeIdx > 0 && safeIdx < kfs.length - 1 && (
              <button
                type="button"
                class="text-button"
                onClick$={handleRemoveKeyframe}
              >
                Remove
              </button>
            )}
            <button
              type="button"
              class="text-button"
              disabled={kfs.length >= maxProfileKeyframes}
              onClick$={handleAddKeyframe}
            >
              + Add key
            </button>
          </div>
        </div>

        {/* Keyframe selector strip */}
        <div class="sticker-kf-strip" role="tablist" aria-label="Profile keyframes">
          {kfs.map((kf, idx) => (
            <button
              key={`${idx}-${kf.t}`}
              type="button"
              role="tab"
              aria-selected={idx === safeIdx}
              class={idx === safeIdx ? 'sticker-kf-pill is-active' : 'sticker-kf-pill'}
              onClick$={() => {
                activeIndex.value = idx;
              }}
            >
              {idx === 0 ? 'Top' : idx === kfs.length - 1 ? 'Base' : `${Math.round(kf.t * 100)}%`}
            </button>
          ))}
        </div>

        {profileChannels.map((channel) => {
          const lockedRef = lockedRatios[channel.key];
          const isLocked = Boolean(lockedRef);
          const [min, max] =
            channel.key === 'length'
              ? keyframeLengthLimits(values, safeIdx, lockedRef)
              : lockedChannelRange(channel, safeIdx, lockedRef);
          const val = activeKf[channel.key];

          return (
            <div key={channel.key} class="control">
              <div class="control-top">
                <label for={`kf-${channel.key}`}>{channel.label}</label>
                <div class="control-actions">
                  <button
                    type="button"
                    class={isLocked ? 'sticker-lock-btn is-locked' : 'sticker-lock-btn'}
                    title={
                      isLocked
                        ? 'Unlock keyframe ratio'
                        : 'Lock ratio across all keyframes'
                    }
                    aria-pressed={isLocked}
                    onClick$={() => toggleLock(channel.key)}
                  >
                    {isLocked ? 'Locked' : 'Lock'}
                  </button>
                  <div class="number">
                    <input
                      type="number"
                      min={min}
                      max={max}
                      step={channel.step}
                      aria-label={channel.label}
                      value={val}
                      onInput$={(_, el) => {
                        const n = Number(el.value);
                        if (Number.isFinite(n)) updateChannel(channel, n);
                      }}
                    />
                    <span aria-hidden="true">{channel.unit}</span>
                  </div>
                </div>
              </div>
              <input
                id={`kf-${channel.key}`}
                type="range"
                min={min}
                max={max}
                step={channel.step}
                value={val}
                onInput$={(_, el) => {
                  const n = Number(el.value);
                  if (Number.isFinite(n)) updateChannel(channel, n);
                }}
              />
            </div>
          );
        })}
      </div>
    );
  }
);
