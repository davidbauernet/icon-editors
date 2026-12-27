import { component$, useContext, useSignal, useVisibleTask$ } from '@qwik.dev/core';
import { Link, useNavigate, type DocumentHead } from '@qwik.dev/router';
import { listenForSvgDrop, pendingSvgImport } from '~/components/shell/svgDrop';
import { listDesigns } from '~/designs';
import { getDefaults, parseSvgExport } from '~/lib/io';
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
  const navigate = useNavigate();
  const pending = useContext(pendingSvgImport);
  const error = useSignal('');

  useVisibleTask$(({ cleanup }) => {
    pending.value = undefined;
    cleanup(listenForSvgDrop(document.documentElement, (code) => {
      const imported = parseSvgExport(listDesigns(), code);
      error.value = '';
      pending.value = imported;
      void navigate(`/${imported.designId}/`);
    }, (message) => {
      error.value = message;
    }));
  }, { strategy: 'document-ready' });

  return (
    <main class="gallery-page">
      <div class="gallery-header">
        <h1>Parameterized Icon Editors</h1>
        <p>
          Select an icon or drop an exported SVG anywhere on this page to open it
          with its saved parameters.
        </p>
        {error.value && <p role="alert">{error.value}</p>}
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
