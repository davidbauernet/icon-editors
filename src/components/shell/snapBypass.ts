import { beginGesture } from '~/lib/history';
import type { NoSerialize, Signal } from '@qwik.dev/core';

type BypassState = boolean | undefined;
type BypassListener = (state: BypassState) => void;
type ModifierKeys = Pick<PointerEvent, 'ctrlKey' | 'metaKey'>;

interface SnapBypassController {
  subscribe(listener: BypassListener): () => void;
  destroy(): void;
}

export type SnapBypassSignal = Signal<NoSerialize<SnapBypassController>>;

export interface SnapBypassDrag {
  readonly gesture: number;
  readPointer(event: ModifierKeys): boolean;
  end(): void;
}

export function createSnapBypass(target: Window): SnapBypassController {
  const listeners = new Set<BypassListener>();

  const onModifierKey = (event: KeyboardEvent) => {
    if (event.key !== 'Control' && event.key !== 'Meta') return;
    for (const listener of listeners) listener(event.ctrlKey || event.metaKey);
  };

  const onBlur = () => {
    // Forget the last modifier state without moving any handles on focus loss.
    for (const listener of listeners) listener(undefined);
  };

  target.addEventListener('keydown', onModifierKey);
  target.addEventListener('keyup', onModifierKey);
  target.addEventListener('blur', onBlur);

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      target.removeEventListener('keydown', onModifierKey);
      target.removeEventListener('keyup', onModifierKey);
      target.removeEventListener('blur', onBlur);
      listeners.clear();
    },
  };
}

export function startSnapBypassDrag(
  controller: SnapBypassController | undefined,
  event: ModifierKeys,
  onChange: (bypass: boolean) => void,
): SnapBypassDrag {
  let bypass: BypassState = event.ctrlKey || event.metaKey;
  const unsubscribe = controller?.subscribe((next) => {
    if (next === bypass) return;
    bypass = next;
    if (next !== undefined) onChange(next);
  });

  return {
    gesture: beginGesture(),
    readPointer(pointer) {
      bypass = pointer.ctrlKey || pointer.metaKey;
      return bypass;
    },
    end() {
      unsubscribe?.();
    },
  };
}
