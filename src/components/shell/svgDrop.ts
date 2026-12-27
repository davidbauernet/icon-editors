import { createContextId, type Signal } from '@qwik.dev/core';
import type { parseSvgExport } from '~/lib/io';

// Carry the validated import across a single gallery-to-editor navigation.
export type SvgImport = ReturnType<typeof parseSvgExport>;
export const pendingSvgImport = createContextId<Signal<SvgImport | undefined>>('pending-svg-import');

export function listenForSvgDrop(
  target: HTMLElement,
  onSvg: (code: string) => void,
  onError: (message: string) => void
) {
  let revision = 0;
  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (target.dataset.svgDrag === undefined) target.dataset.svgDrag = '';
  };
  const onDragLeave = (event: DragEvent) => {
    if (!(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) {
      delete target.dataset.svgDrag;
    }
  };
  const onDrop = async (event: DragEvent) => {
    // Capture the file during the native event, before the drag data is cleared.
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    event.preventDefault();
    delete target.dataset.svgDrag;
    const current = ++revision;
    const file = files[0];
    if (files.length !== 1 || (!/\.svg$/i.test(file.name) && file.type !== 'image/svg+xml')) {
      onError('Drop one exported SVG file.');
      return;
    }
    try {
      const code = await file.text();
      if (current === revision) onSvg(code);
    } catch (error) {
      if (current === revision) {
        onError(error instanceof Error ? error.message : 'Could not read this SVG.');
      }
    }
  };
  target.addEventListener('dragover', onDragOver);
  target.addEventListener('dragleave', onDragLeave);
  target.addEventListener('drop', onDrop);
  return () => {
    revision++;
    delete target.dataset.svgDrag;
    target.removeEventListener('dragover', onDragOver);
    target.removeEventListener('dragleave', onDragLeave);
    target.removeEventListener('drop', onDrop);
  };
}
