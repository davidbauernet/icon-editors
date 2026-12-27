import {
  $,
  component$,
  useSignal,
  useVisibleTask$,
  type QRL,
} from '@qwik.dev/core';
import { getDesign } from '~/designs';
import { parseSvgSettings } from '~/lib/io';
import { listenForSvgDrop } from './svgDrop';

export interface ImportExportDialogProps {
  open: boolean;
  designId: string;
  designTitle: string;
  initialText: string;
  onClose$: QRL<() => void>;
  onApply$: QRL<(text: string) => Promise<string | null> | string | null>;
}

export const ImportExportDialog = component$<ImportExportDialogProps>(
  ({ open, designId, designTitle, initialText, onClose$, onApply$ }) => {
    const dialogRef = useSignal<HTMLDialogElement>();
    const text = useSignal(initialText);
    const status = useSignal('');
    const isError = useSignal(false);

    useVisibleTask$(({ track, cleanup }) => {
      const isOpen = track(() => open);
      const nextInitial = track(() => initialText);
      const dialog = dialogRef.value;
      if (!dialog) return;

      if (isOpen) {
        text.value = nextInitial;
        status.value = '';
        isError.value = false;
        if (!dialog.open) dialog.showModal();
        cleanup(listenForSvgDrop(dialog, (code) => {
          const values = parseSvgSettings(getDesign(designId)!, code);
          text.value = JSON.stringify(values, null, 2);
          status.value = 'Parameters loaded. Press Apply to update the icon.';
          isError.value = false;
        }, (message) => {
          status.value = message;
          isError.value = true;
        }));
      } else if (dialog.open) {
        dialog.close();
      }
    }, { strategy: 'document-ready' });

    const handleCopy = $(async () => {
      try {
        await navigator.clipboard.writeText(text.value);
        status.value = 'Copied JSON parameters.';
        isError.value = false;
      } catch {
        status.value = 'Copy failed. Select the text and copy manually.';
        isError.value = true;
      }
    });

    const handleDownloadJson = $(() => {
      const blob = new Blob([text.value], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${designId}-parameters.json`;
      a.click();
      URL.revokeObjectURL(url);
      status.value = `Downloaded ${designId}-parameters.json.`;
      isError.value = false;
    });

    const handleApply = $(async () => {
      const errorMessage = await onApply$(text.value);
      if (errorMessage) {
        status.value = errorMessage;
        isError.value = true;
      } else {
        status.value = '';
        isError.value = false;
        onClose$();
      }
    });

    return (
      <dialog
        ref={dialogRef}
        class="settings-dialog"
        aria-labelledby="settings-title"
        onCancel$={(event) => {
          event.preventDefault();
          onClose$();
        }}
        onClick$={(event, el) => {
          if (event.target === el) onClose$();
        }}
      >
        <div class="dialog-heading">
          <h2 id="settings-title">Import / Export</h2>
          <button type="button" class="text-button" onClick$={onClose$}>
            Close
          </button>
        </div>
        <p class="description" style={{ marginBottom: '8px' }}>
          Copy or download {designTitle} parameters as JSON. Paste JSON or SVG
          below, or drop an exported SVG here. Press Apply to update the icon.
        </p>
        <textarea
          aria-label="Settings JSON or exported SVG"
          spellcheck={false}
          value={text.value}
          onInput$={(_, el) => {
            text.value = el.value;
          }}
        />
        <div class="dialog-actions">
          <button type="button" class="primary" onClick$={handleApply}>
            Apply
          </button>
          <button type="button" onClick$={handleCopy}>
            Copy JSON
          </button>
          <button type="button" onClick$={handleDownloadJson}>
            Download JSON
          </button>
        </div>
        <p class={isError.value ? 'status is-error' : 'status'} role="status">
          {status.value}
        </p>
      </dialog>
    );
  }
);
