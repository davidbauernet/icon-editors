import type { HistoryEntry, ParamRecord } from './types';

export const MAX_HISTORY = 80;
export const COALESCE_WINDOW_MS = 500;

export function cloneState<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

// Text entry coalesces by field and time. A pointer gesture owns a unique
// token from pointerdown through the final flush, regardless of elapsed time.
export type HistoryTag = string | number;
let gestureId = 0;

export function beginGesture(): number {
  return ++gestureId;
}

export interface HistoryState {
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  lastTag: HistoryTag | null;
  lastTime: number;
}

export function createHistoryState(): HistoryState {
  return {
    undoStack: [],
    redoStack: [],
    lastTag: null,
    lastTime: 0,
  };
}

export function pushHistoryEntry(
  history: HistoryState,
  current: HistoryEntry,
  tag?: HistoryTag
): void {
  const now = Date.now();
  if (tag !== undefined && tag === history.lastTag &&
      (typeof tag === 'number' || now - history.lastTime < COALESCE_WINDOW_MS)) {
    history.lastTime = now;
    return;
  }
  history.undoStack.push({
    values: cloneState(current.values),
    extra: cloneState(current.extra),
  });
  if (history.undoStack.length > MAX_HISTORY) {
    history.undoStack.shift();
  }
  history.redoStack.length = 0;
  history.lastTag = tag ?? null;
  history.lastTime = now;
}

export function popUndo(
  history: HistoryState,
  current: HistoryEntry
): HistoryEntry | null {
  const entry = history.undoStack.pop();
  if (!entry) return null;
  history.redoStack.push({
    values: cloneState(current.values),
    extra: cloneState(current.extra),
  });
  history.lastTag = null;
  return entry;
}

export function popRedo(
  history: HistoryState,
  current: HistoryEntry
): HistoryEntry | null {
  const entry = history.redoStack.pop();
  if (!entry) return null;
  history.undoStack.push({
    values: cloneState(current.values),
    extra: cloneState(current.extra),
  });
  history.lastTag = null;
  return entry;
}

export function entriesEqual(a: ParamRecord, b: ParamRecord): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
