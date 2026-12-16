import {
  $,
  component$,
  Slot,
  useSignal,
  useVisibleTask$,
} from '@qwik.dev/core';
import { Link, useLocation } from '@qwik.dev/router';
import { listDesigns } from '~/designs';
import { safeGetItem, safeSetItem, THEME_STORAGE_KEY } from '~/lib/storage';

export default component$(() => {
  const loc = useLocation();
  const theme = useSignal<'light' | 'dark'>('light');
  const designs = listDesigns();

  useVisibleTask$(() => {
    const saved = safeGetItem(THEME_STORAGE_KEY);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved: 'light' | 'dark' =
      saved === 'light' || saved === 'dark'
        ? saved
        : prefersDark
          ? 'dark'
          : 'light';
    theme.value = resolved;
    document.documentElement.dataset.theme = resolved;
  });

  const setTheme = $((next: 'light' | 'dark') => {
    theme.value = next;
    safeSetItem(THEME_STORAGE_KEY, next);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = next;
    }
  });

  const pathname = loc.url.pathname.replace(/\/+$/, '') || '/';

  return (
    <>
      <header class="app-nav">
        <div class="app-nav-left">
          <Link href="/" class="app-brand">
            Icon Editors
          </Link>
          <nav class="app-tabs" aria-label="Icon editors">
            {designs.map((design) => {
              const href = `/${design.id}/`;
              const isCurrent = pathname === `/${design.id}`;
              return (
                <Link
                  key={design.id}
                  href={href}
                  class="app-tab"
                  aria-current={isCurrent ? 'page' : undefined}
                >
                  {design.shortTitle ?? design.title}
                </Link>
              );
            })}
          </nav>
        </div>

        <div
          class="segmented-control"
          role="radiogroup"
          aria-label="Theme"
        >
          <label>
            <input
              type="radio"
              name="app-theme"
              value="light"
              checked={theme.value === 'light'}
              onChange$={() => setTheme('light')}
            />
            <span>Light</span>
          </label>
          <label>
            <input
              type="radio"
              name="app-theme"
              value="dark"
              checked={theme.value === 'dark'}
              onChange$={() => setTheme('dark')}
            />
            <span>Dark</span>
          </label>
        </div>
      </header>
      <Slot />
    </>
  );
});
