import {
  cloneState, createHistoryState, entriesEqual, popRedo, popUndo, pushHistoryEntry,
  type HistoryState, type HistoryTag,
} from './history';
import { getDefaults, restoreSavedSettings, validateSettings } from './io';
import { saveDesignValues } from './storage';
import { roundNumber } from './svg';
import type { HistoryEntry, IconDesign, ParamRecord } from './types';

export interface EditorSession extends HistoryEntry {
  history: HistoryState;
}

export type EditorAction =
  | { type: 'edit'; key: string; value: unknown; tag?: HistoryTag; extra?: ParamRecord }
  | { type: 'replace'; values: ParamRecord }
  | { type: 'undo' | 'redo' };

export function createSession(design: IconDesign, saved?: unknown): EditorSession {
  let values = getDefaults(design);
  if (saved != null) {
    try {
      values = restoreSavedSettings(design, saved);
    } catch {
      // A broken or obsolete saved design should not block the editor.
    }
  }
  return { values, extra: design.initialExtraState?.() ?? {}, history: createHistoryState() };
}

// Fit only a detached candidate. Failed edits leave history, locks and storage intact.
export function applyAction(
  session: EditorSession,
  design: IconDesign,
  action: EditorAction,
  persist = saveDesignValues
): boolean {
  let next: HistoryEntry | null;
  if (action.type === 'edit' || action.type === 'replace') {
    const replacing = action.type === 'replace';
    const extra = replacing
      ? design.initialExtraState?.() ?? {}
      : cloneState(action.extra ?? session.extra);
    const candidate = replacing ? action.values : cloneState(session.values);
    if (!replacing) {
      const { key, value } = action;
      candidate[key] = typeof value === 'number' ? roundNumber(value) : cloneState(value);
      design.fit?.(candidate, key, extra);
    }
    const values = validateSettings(design, candidate);
    if (entriesEqual(values, session.values) && entriesEqual(extra, session.extra)) return false;
    next = { values, extra };
    pushHistoryEntry(session.history, session, replacing ? undefined : action.tag);
  } else {
    const pop = action.type === 'undo' ? popUndo : popRedo;
    next = pop(session.history, session);
    if (!next) return false;
  }
  session.values = next.values;
  session.extra = next.extra;
  persist(design.id, next.values);
  return true;
}
