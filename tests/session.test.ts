import { describe, expect, it, vi } from 'vitest';
import { listDesigns } from '~/designs';
import { bagIconDesign as bag } from '~/designs/bag-icon';
import { flowerIconDesign as flower } from '~/designs/flower-icon';
import {
  fanFits, paintedFanBounds, placedPetals, type FlowerIconParams,
} from '~/designs/flower-icon/geometry';
import { beginGesture } from '~/lib/history';
import {
  computeBounds, getAllParameters, getDefaults, importSettingsFromText, validateSettings,
} from '~/lib/io';
import { applyAction, createSession, type EditorAction } from '~/lib/session';
import { buildArtworkInnerMarkup, buildExportSvg, buildPreview } from '~/lib/svg';
import type { IconDesign } from '~/lib/types';

function editor(design: IconDesign) {
  const state = createSession(design);
  const save = vi.fn();
  const apply = (action: EditorAction) => applyAction(state, design, action, save);
  const edit = (key: string, value: unknown, tag?: string | number) =>
    apply({ type: 'edit', key, value, tag });
  return { state, save, apply, edit };
}

describe('editor session', () => {
  it('refits the opposite curve when a sharp Bag corner becomes a miter', () => {
    const { state, edit, save } = editor(bag);
    edit('bodyCorners', 'square');
    edit('topCurveOffset', 50.4);
    edit('curveOffset', 0);
    expect(state.values).toMatchObject({ topCurveOffset: 50.2, curveOffset: 0, sideAngle: 84 });
    expect(createSession(bag, save.mock.lastCall![1]).values).toEqual(state.values);
    expect(importSettingsFromText(bag, buildExportSvg(bag, state.values))).toEqual(state.values);
  });

  function lockedFlower(topLength: number, baseLength: number) {
    const session = editor(flower);
    const [top, base] = getDefaults(flower).profileKeyframes;
    const frames = [{ ...top, length: topLength }, { ...base, length: baseLength }];
    session.edit('numPetals', 4);
    // Keep the full-length Top pair inside the canvas before switching to Axial.
    session.edit('angleDistribution', { count: 4, bearings: [20, 60] });
    session.edit('profileKeyframes', frames);
    expect(session.state.values.profileKeyframes).toEqual(frames);
    session.apply({
      type: 'edit', key: 'profileKeyframes', value: frames,
      extra: { lockedProfileRatios: { length: [topLength, baseLength] } },
    });
    return session;
  }

  it('scales locked petals below 25 px when switching to axial alignment', () => {
    const { state, edit } = lockedFlower(100, 25);
    edit('evenAlignment', 'axial');
    const p = validateSettings(flower, state.values);
    expect(p.evenAlignment).toBe('axial');
    expect(p.profileKeyframes.map(kf => kf.length)).toEqual([92.7, 23.2]);
    expect(state.extra).toEqual({ lockedProfileRatios: { length: [100, 25] } });
    expect(fanFits(p)).toBe(true);
  });

  it('rejects an impossible locked fan without changing the session or its saved values', () => {
    const { state, edit, save } = lockedFlower(110, 1);
    const before = structuredClone(state);
    save.mockClear();
    expect(() => edit('evenAlignment', 'axial')).toThrow(/Unlock petal length/);
    expect(state).toEqual(before);
    expect(save).not.toHaveBeenCalled();
    const p = validateSettings(flower, state.values);
    const bounds = paintedFanBounds(placedPetals(p), p);
    expect(Math.max(bounds.width, bounds.height)).toBeLessThanOrEqual(120);
    expect(importSettingsFromText(flower, buildExportSvg(flower, p))).toEqual(p);
  });

  it('drops stale locks on replacement and restores locks and values together on undo', () => {
    const { state, apply, edit } = editor(flower);
    const defaults = getDefaults(flower);
    const extra = { lockedProfileRatios: { length: [69.4, 46.9] } };
    apply({ type: 'edit', key: 'profileKeyframes', value: defaults.profileKeyframes, extra });
    const snapshot = {
      ...defaults, profileKeyframes: defaults.profileKeyframes.map(kf => ({ ...kf, length: 50 })),
    };
    const values = importSettingsFromText(flower, JSON.stringify(snapshot));
    apply({ type: 'replace', values });
    expect(state.extra).toEqual({ lockedProfileRatios: {} });
    apply({ type: 'undo' });
    expect(state.extra).toEqual(extra);
    expect(state.values).toEqual(defaults);
    apply({ type: 'redo' });
    expect(state.extra).toEqual({ lockedProfileRatios: {} });
    const [top, base] = snapshot.profileKeyframes;
    edit('profileKeyframes', [{ ...top, length: 51 }, base]);
    expect((state.values as FlowerIconParams).profileKeyframes[1].length).toBe(50);
    expect(values).toEqual(snapshot);
  });

  it('clears locks even when loading identical drawing parameters', () => {
    const { state, apply } = editor(flower);
    const values = getDefaults(flower);
    const extra = { lockedProfileRatios: { tipAngle: [51, 51] } };
    apply({ type: 'edit', key: 'profileKeyframes', value: values.profileKeyframes, extra });
    apply({ type: 'replace', values });
    expect(state.extra).toEqual({ lockedProfileRatios: {} });
    apply({ type: 'undo' });
    expect(state.extra).toEqual(extra);
    apply({ type: 'undo' });
    expect(state.extra).toEqual({ lockedProfileRatios: {} });
  });

  it('groups a paused drag and final flush but starts a new undo step immediately on the next drag', () => {
    const { state, edit, apply } = editor(flower);
    const first = beginGesture();
    const [top, base] = getDefaults(flower).profileKeyframes;
    const move = (length: number, tag: number) => edit('profileKeyframes', [{ ...top, length }, base], tag);
    move(62, first);
    state.history.lastTime -= 2000;
    move(61, first);
    move(60, first);
    move(59, beginGesture());
    expect(state.history.undoStack).toHaveLength(2);
    apply({ type: 'undo' });
    expect(state.values.profileKeyframes).toEqual([{ ...top, length: 60 }, base]);
    apply({ type: 'undo' });
    expect(state.values).toEqual(getDefaults(flower));
    apply({ type: 'redo' });
    expect(state.values.profileKeyframes).toEqual([{ ...top, length: 60 }, base]);
  });

  it('validates edits before invalidating redo or autosaving', () => {
    const { state, edit, save, apply } = editor(bag);
    edit('lineWeight', 5);
    apply({ type: 'undo' });
    save.mockClear();
    expect(() => edit('lineWeight', 4.55)).toThrow(/multiple/);
    expect(edit('lineWeight', 4)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    apply({ type: 'redo' });
    expect(state.values.lineWeight).toBe(5);
  });

  it.each(listDesigns())('$id keeps boundary edits reloadable and exportable', (design) => {
    const { state, edit } = editor(design);
    const params = getAllParameters(design);
    let seed = 155;
    function pick<T>(items: T[]) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return items[Math.floor((seed / 2 ** 32) * items.length)];
    }
    for (let i = 0; i < 100; i++) {
      const param = pick(params);
      if (param.type !== 'choice' && param.type !== 'number') continue;
      if (param.isDisabled?.(state.values)) continue;
      if (param.type === 'number') {
        const { min, max } = computeBounds(param, design.limits?.(state.values));
        edit(param.key, pick([min, max]));
      } else {
        edit(param.key, pick(Object.keys(param.options)));
      }
      expect(createSession(design, state.values).values).toEqual(state.values);
      if (design === flower) expect(fanFits(state.values as FlowerIconParams)).toBe(true);
    }
    const svg = buildExportSvg(design, state.values);
    expect(importSettingsFromText(design, svg)).toEqual(state.values);
  });

  it('draws the preview and exported paths once without exporting guides', () => {
    const values = getDefaults(flower);
    const design = { ...flower, draw: vi.fn(flower.draw) };
    const preview = buildPreview(design, values);
    expect(design.draw).toHaveBeenCalledTimes(1);
    expect(preview.artworkMarkup).toEqual(buildArtworkInnerMarkup(flower, values));
    expect(preview.guidesMarkup).toContain('construction');
    expect(preview.exportSvg).toEqual(buildExportSvg(flower, values));
    expect(preview.exportSvg).not.toContain('construction');
  });
});
