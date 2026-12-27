// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';
import { listenForSvgDrop } from '~/components/shell/svgDrop';
import { listDesigns } from '~/designs';
import { getDefaults, parseSvgExport, parseSvgSettings } from '~/lib/io';
import { buildExportSvg } from '~/lib/svg';

const designs = listDesigns();

describe('SVG drops', () => {
  it.each(designs)('opens $id from its embedded parameters', (design) => {
    const values = { ...getDefaults(design), color: '#ab3456' };
    const svg = buildExportSvg(design, values);
    expect(parseSvgExport(designs, svg)).toEqual({ designId: design.id, values });
    const other = designs.find((item) => item.id !== design.id)!;
    expect(() => parseSvgSettings(other, svg)).toThrow(other.title);
  });

  it('rejects unrecognized and modified SVGs before navigation', () => {
    const design = designs[0];
    const svg = buildExportSvg(design, getDefaults(design));
    expect(() => parseSvgExport(designs, '<svg/>')).toThrow(/parameters/);
    expect(() => parseSvgExport(designs, svg.replace('</svg>', '<path/></svg>'))).toThrow(/artwork/);
  });

  it('handles a file dropped on a child and ignores reads after cleanup', async () => {
    const dialog = document.createElement('dialog');
    const field = dialog.appendChild(document.createElement('textarea'));
    const loaded = vi.fn();
    const error = vi.fn();
    const cleanup = listenForSvgDrop(dialog, loaded, error);
    const file = new File(['<svg/>'], 'renamed.SVG');
    const send = (type: string, files: File[]) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      field.dispatchEvent(Object.assign(event, { dataTransfer: { types: ['Files'], files } }));
      return event.defaultPrevented;
    };
    expect(send('dragover', [file])).toBe(true);
    expect(send('drop', [file])).toBe(true);
    await vi.waitFor(() => expect(loaded).toHaveBeenCalledWith('<svg/>'));
    send('drop', [file, file]);
    expect(error).toHaveBeenCalledOnce();
    send('drop', [file]);
    cleanup();
    await file.text();
    expect(loaded).toHaveBeenCalledOnce();
    expect(send('drop', [file])).toBe(false);
  });
});
