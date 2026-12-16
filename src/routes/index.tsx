import { component$ } from '@qwik.dev/core';
import { Link, type DocumentHead } from '@qwik.dev/router';
import { listDesigns } from '~/designs';
import { getDefaults } from '~/lib/io';
import { buildThumbnailSvg } from '~/lib/svg';

export const head: DocumentHead = {
  title: 'Icon Editors',
  meta: [
    {
      name: 'description',
      content: 'Parameterized SVG icon editors built with Qwik 2.0 and Qwik Router.',
    },
  ],
};

export default component$(() => {
  const designs = listDesigns();

  return (
    <main class="gallery-page">
      <div class="gallery-header">
        <h1>Parameterized Icon Editors</h1>
        <p>
          Select an icon to adjust its geometry, inspect construction guides, pin
          snapshots, and export clean 120 × 120 SVGs with embedded parameters.
        </p>
      </div>

      <div class="gallery-grid">
        {designs.map((design) => {
          const thumb = buildThumbnailSvg(design, getDefaults(design));
          return (
            <Link
              key={design.id}
              href={`/${design.id}/`}
              class="gallery-card"
            >
              <div
                class="gallery-thumb"
                aria-hidden="true"
                dangerouslySetInnerHTML={thumb}
              />
              <div class="gallery-meta">
                <h2>{design.title}</h2>
                <p>{design.description}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </main>
  );
});
