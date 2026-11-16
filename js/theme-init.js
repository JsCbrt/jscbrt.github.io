/* Runs synchronously in <head> to apply the saved theme before first paint. */
(function () {
  'use strict';

  const STORAGE_KEY = 'bbs.theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: light)');

  let choice = 'system';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'system' || saved === 'light' || saved === 'dark') choice = saved;
  } catch (_) {
    /* Storage can be unavailable in private or locked-down contexts. */
  }

  const resolve = () =>
    choice === 'system' ? (media.matches ? 'light' : 'dark') : choice;

  function apply() {
    root.dataset.theme = resolve();
    root.dataset.themePreference = choice;
    root.style.colorScheme = root.dataset.theme;
  }

  function setChoice(next) {
    if (next !== 'system' && next !== 'light' && next !== 'dark') return;
    choice = next;
    try { localStorage.setItem(STORAGE_KEY, choice); } catch (_) { /* ignore */ }
    apply();
    if (window.BBS && typeof window.BBS.syncThemeControls === 'function') {
      window.BBS.syncThemeControls();
    }
  }

  apply();

  const onMediaChange = () => {
    if (choice === 'system') {
      apply();
      if (window.BBS && typeof window.BBS.syncThemeControls === 'function') {
        window.BBS.syncThemeControls();
      }
    }
  };

  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onMediaChange);
  } else if (typeof media.addListener === 'function') {
    media.addListener(onMediaChange);
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    const next = event.newValue;
    if (next === 'system' || next === 'light' || next === 'dark') {
      choice = next;
      apply();
      if (window.BBS && typeof window.BBS.syncThemeControls === 'function') {
        window.BBS.syncThemeControls();
      }
    }
  });

  window.BBSTheme = {
    get choice() { return choice; },
    get resolved() { return resolve(); },
    set: setChoice,
  };
})();
