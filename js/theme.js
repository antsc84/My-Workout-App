// Light/dark theme. Loaded in <head> before the page draws, so there is no flash of the wrong colours.
// The choice lives in settings.theme (auto | light | dark); localStorage keeps a copy because IndexedDB is too slow for first paint.
(() => {
  const light = window.matchMedia('(prefers-color-scheme: light)');
  let pref = 'auto';
  try { pref = localStorage.getItem('theme') || 'auto'; } catch { /* storage blocked: follow the phone */ }
  function apply() {
    const mode = pref === 'light' || pref === 'dark' ? pref : light.matches ? 'light' : 'dark';
    document.documentElement.dataset.mode = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'light' ? '#f0f1f4' : '#111214');
  }
  window.setTheme = (p) => {
    pref = p || 'auto';
    try { localStorage.setItem('theme', pref); } catch { /* still applies for now */ }
    apply();
  };
  light.addEventListener('change', apply);
  document.addEventListener('visibilitychange', apply); // the phone may have switched while the app was suspended
  apply();
})();
