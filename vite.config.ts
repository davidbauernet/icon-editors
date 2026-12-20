import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { qwikVite } from '@qwik.dev/core/optimizer';
import { qwikRouter } from '@qwik.dev/router/vite';
import tsconfigPaths from 'vite-tsconfig-paths';

// Normalize Windows path casing so Qwik's case-sensitive QRL cache matches resolved module paths.
const root = realpathSync.native(fileURLToPath(new URL('.', import.meta.url)));

function getDevPort(): number | undefined {
  const gitOptions = { cwd: root, encoding: 'utf8' as const };
  const branch = spawnSync('git', ['symbolic-ref', '--quiet', 'HEAD'], gitOptions).stdout?.trim();
  const branchOrCommit = branch ||
    spawnSync('git', ['rev-parse', '--verify', 'HEAD'], gitOptions).stdout?.trim();

  if (!branchOrCommit) return;
  if (branchOrCommit === 'refs/heads/main') return 5173;

  let hash = 2166136261;
  for (const byte of Buffer.from(branchOrCommit)) {
    hash = Math.imul(hash ^ byte, 16777619);
  }

  const firstPort = 10_000;
  const lastPort = 49_151;
  return firstPort + ((hash >>> 0) % (lastPort - firstPort + 1));
}

export default defineConfig(({ command, isPreview }) => {
  const devPort = command === 'serve' && !isPreview ? getDevPort() : undefined;

  return {
    root,
    plugins: [qwikRouter(), qwikVite(), tsconfigPaths({ root })],
    server: {
      port: devPort,
      strictPort: devPort !== undefined,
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
