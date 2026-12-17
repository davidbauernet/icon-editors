import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { qwikVite } from '@qwik.dev/core/optimizer';
import { qwikRouter } from '@qwik.dev/router/vite';
import tsconfigPaths from 'vite-tsconfig-paths';

// Normalize Windows path casing so Qwik's case-sensitive QRL cache matches resolved module paths.
const root = realpathSync.native(fileURLToPath(new URL('.', import.meta.url)));

export default defineConfig(() => {
  return {
    root,
    plugins: [qwikRouter(), qwikVite(), tsconfigPaths({ root })],
    server: {
      headers: {
        'Cache-Control': 'public, max-age=0',
      },
    },
    preview: {
      headers: {
        'Cache-Control': 'public, max-age=600',
      },
    },
  };
});
