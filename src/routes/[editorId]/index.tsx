import { component$ } from '@qwik.dev/core';
import {
  useLocation,
  type DocumentHead,
  type RequestHandler,
  type StaticGenerateHandler,
} from '@qwik.dev/router';
import { IconEditorShell } from '~/components/shell/IconEditorShell';
import { getDesign, listDesigns } from '~/designs';

export const onGet: RequestHandler = ({ params, status }) => {
  if (!getDesign(params.editorId)) {
    status(404);
  }
};

export const onStaticGenerate: StaticGenerateHandler = async () => {
  return {
    params: listDesigns().map((design) => ({ editorId: design.id })),
  };
};

export const head: DocumentHead = ({ params }) => {
  const design = getDesign(params.editorId);
  return {
    title: design ? `${design.title} · Parameters` : 'Editor not found',
  };
};

export default component$(() => {
  const loc = useLocation();
  const editorId = loc.params.editorId;
  return <IconEditorShell key={editorId} designId={editorId} />;
});
