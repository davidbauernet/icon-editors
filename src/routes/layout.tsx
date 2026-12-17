import {
  $,
  component$,
  Slot,
  useSignal,
  useVisibleTask$,
} from '@qwik.dev/core';
import { Link, useLocation } from '@qwik.dev/router';
import { getDesign } from '~/designs';
import { safeSetItem, THEME_STORAGE_KEY } from '~/lib/storage';

export default component$(() => {
  const loc = useLocation();
  const theme = useSignal<'light' | 'dark'>('light');

  useVisibleTask$(() => {
    const current = document.documentElement.dataset.theme;
    if (current === 'dark' || current === 'light') {
      theme.value = current;
    }
  });

  const setTheme = $((next: 'light' | 'dark') => {
    theme.value = next;
    safeSetItem(THEME_STORAGE_KEY, next);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = next;
    }
  });

  const activeDesign = loc.params.editorId
    ? getDesign(loc.params.editorId)
    : undefined;

  return (
    <>
      <header class="app-nav">
        <div class="app-nav-left">
          <Link href="/" class="app-brand">
            Icon Editors
          </Link>
          {activeDesign && (
            <>
              <span class="app-breadcrumb-sep" aria-hidden="true">
                /
              </span>
              <span class="app-page-title">{activeDesign.title}</span>
            </>
          )}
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
