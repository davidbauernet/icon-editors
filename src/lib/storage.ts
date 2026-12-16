import type { ParamRecord, SnapshotEntry } from './types';

export const THEME_STORAGE_KEY = 'icon-editors-theme';
export const MAX_SNAPSHOTS = 6;

export function safeGetItem(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function saveDesignValues(designId: string, values: ParamRecord): void {
  safeSetItem(`${designId}-values`, JSON.stringify(values));
}

export function loadDesignValues(designId: string): unknown {
  const raw = safeGetItem(`${designId}-values`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveSnapshots(designId: string, snapshots: SnapshotEntry[]): void {
  safeSetItem(`${designId}-snapshots`, JSON.stringify(snapshots));
}

export function loadRawSnapshots(designId: string): unknown[] {
  const raw = safeGetItem(`${designId}-snapshots`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_SNAPSHOTS) : [];
  } catch {
    return [];
  }
}
