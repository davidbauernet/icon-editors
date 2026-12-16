import { component$, type QRL } from '@qwik.dev/core';
import { MAX_SNAPSHOTS } from '~/lib/storage';

export interface RenderedSnapshot {
  id: string;
  svgMarkup: string;
  isActive: boolean;
}

export interface SnapshotStripProps {
  snapshots: RenderedSnapshot[];
  onPin$: QRL<() => void>;
  onLoad$: QRL<(id: string) => void>;
  onRemove$: QRL<(id: string) => void>;
}

export const SnapshotStrip = component$<SnapshotStripProps>(
  ({ snapshots, onPin$, onLoad$, onRemove$ }) => {
    return (
      <div class="snapshot-strip" aria-label="Pinned snapshots">
        <button
          type="button"
          class="snapshot-pin"
          disabled={snapshots.length >= MAX_SNAPSHOTS}
          onClick$={onPin$}
          title="Pin current parameters as a snapshot"
        >
          + Pin
        </button>
        <div class="snapshot-list">
          {snapshots.map((snap, index) => (
            <div
              key={snap.id}
              class={snap.isActive ? 'snapshot-card is-active' : 'snapshot-card'}
            >
              <button
                type="button"
                class="snapshot-thumb"
                title={`Load snapshot ${index + 1}`}
                aria-label={`Load snapshot ${index + 1}`}
                onClick$={() => onLoad$(snap.id)}
                dangerouslySetInnerHTML={snap.svgMarkup}
              />
              <button
                type="button"
                class="snapshot-remove"
                title={`Remove snapshot ${index + 1}`}
                aria-label={`Remove snapshot ${index + 1}`}
                onClick$={() => onRemove$(snap.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }
);
