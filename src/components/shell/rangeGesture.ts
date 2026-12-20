import { $ } from '@qwik.dev/core';
import { beginGesture, type HistoryTag } from '~/lib/history';

const end = $((_: PointerEvent, el: HTMLInputElement) => {
  delete el.dataset.gesture;
});

export const rangeGestureHandlers = {
  onPointerDown$: $((event: PointerEvent, el: HTMLInputElement) => {
    if (event.button === 0) el.dataset.gesture = String(beginGesture());
  }),
  onPointerUp$: end,
  onPointerCancel$: end,
  onLostPointerCapture$: end,
};

export function rangeTag(el: HTMLInputElement, keyboardTag: string): HistoryTag {
  return el.dataset.gesture ? Number(el.dataset.gesture) : keyboardTag;
}
