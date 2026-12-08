// Set the theme before stylesheets and the editor bundle load.
(() => {
  let mode = 'dark';
  try {
    const saved = JSON.parse(localStorage.getItem('local-tex-editor-appearance') || 'null');
    const legacy = localStorage.getItem('local-tex-editor-theme');
    mode = ['light', 'dark', 'system'].includes(saved?.mode) ? saved.mode : ['light', 'dark'].includes(legacy) ? legacy : 'dark';
  } catch { /* Use the initial theme when browser storage is unavailable. */ }
  const theme = mode === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' : mode;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
})();

// A desktop update can interrupt loading the entry module and its imports.
window.addEventListener('error', event => {
  const script = event.target;
  if (!(script instanceof HTMLScriptElement) || new URL(script.src).pathname !== '/app.js') return;
  const key = 'local-tex-editor-boot-retry';
  try {
    if (Date.now() - Number(sessionStorage.getItem(key)) > 60000) {
      sessionStorage.setItem(key, String(Date.now())); setTimeout(() => location.reload(), 750); return;
    }
  } catch { /* Manual retry also works without browser storage. */ }
  const banner = document.getElementById('app-error'), label = document.getElementById('error-text');
  if (!banner || !label) return;
  const ja = navigator.language?.startsWith('ja');
  label.textContent = ja ? '編集画面を読み込めませんでした。' : 'The editor could not be loaded.';
  const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button';
  retry.textContent = ja ? '読み込み直す' : 'Reload editor';
  retry.onclick = () => location.reload();
  label.append(' ', retry); banner.hidden = false;
}, true);
