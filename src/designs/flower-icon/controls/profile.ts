import { roundNumber } from '~/lib/svg';
import {
  applyKeyframeChannel, currentPetalBearings, keyframeLengthLimits,
  lockedChannelRange, minKeyframeGap, profileChannels, snapToStep,
  type FlowerIconParams, type ProfileChannelDef, type ProfileKeyframe,
} from '../geometry';

type Locks = Record<string, number[]>;

export function syncLocks(lockedRatios: Locks, nextKfs: ProfileKeyframe[]): Locks {
  const nextLocks: Record<string, number[]> = {};
  for (const ch of profileChannels) {
    if (Object.hasOwn(lockedRatios, ch.key)) {
      nextLocks[ch.key] = nextKfs.map((kf) => kf[ch.key]);
    }
  }
  return nextLocks;
}

export function channelBounds(
  p: FlowerIconParams, kfIndex: number, channel: ProfileChannelDef, locks: Locks
): [number, number] {
  const ref = locks[channel.key];
  const valid = ref?.length === p.profileKeyframes.length ? ref : undefined;
  return channel.key === 'length'
    ? keyframeLengthLimits(p, kfIndex, valid)
    : lockedChannelRange(channel, kfIndex, valid);
}

export function timelinePosition(
  p: FlowerIconParams, idx: number, position: number, disableSnap: boolean
): number {
  const curKfs = p.profileKeyframes;
  const minT = curKfs[idx - 1].t + minKeyframeGap;
  const maxT = curKfs[idx + 1].t - minKeyframeGap;
  let t = Math.max(minT, Math.min(maxT, position));
  if (!disableSnap) {
    const curBearings = currentPetalBearings(p);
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
  return roundNumber(t);
}

export function dragProfile(
  p: FlowerIconParams, locks: Locks, idx: number,
  grip: string, side: number, pt: { x: number; y: number }, disableSnap: boolean
): ProfileKeyframe[] {
  const kfs = p.profileKeyframes;
  const edit = (frames: ProfileKeyframe[], channel: ProfileChannelDef, value: number) => {
    const [min, max] = channelBounds(p, idx, channel, locks);
    return applyKeyframeChannel(
      frames, idx, channel, Math.max(min, Math.min(max, snapToStep(channel, value))), locks[channel.key]
    );
  };
  if (grip === 'tip') return edit(kfs, profileChannels[0], -pt.y);
  const isTip = grip === 'tipHandle';
  const length = kfs[idx].length;
  const angleChannel = profileChannels[isTip ? 1 : 3];
  const lenChannel = profileChannels[isTip ? 2 : 4];
  const across = Math.max(0, side * pt.x);
  const along = Math.max(0, isTip ? pt.y + length : -pt.y);
  let angle = across < 1e-6 && along < 1e-6
    ? kfs[idx][angleChannel.key]
    : (Math.atan2(across, along) * 180) / Math.PI;
  if (!disableSnap) {
    angle = [0, 45, 90].find((target) => Math.abs(angle - target) <= 2.5) ?? angle;
  }
  const rotated = edit(kfs, angleChannel, angle);
  return edit(rotated, lenChannel, (Math.hypot(across, along) / length) * 100);
}
