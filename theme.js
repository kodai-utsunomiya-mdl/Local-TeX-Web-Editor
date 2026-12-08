(() => {
  const key = 'local-tex-web-editor-site-theme';
  const page = document.documentElement;
  function apply(value) {
    const dark = value === 'dark';
    page.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#171c23' : '#ffffff');
    document.getElementById('site-theme')?.setAttribute('aria-pressed', String(dark));
  }
  function restore() {
    try { apply(localStorage.getItem(key)); }
    catch { apply(page.dataset.theme); }
  }
  restore();
  document.addEventListener('DOMContentLoaded', () => {
    const control = document.getElementById('site-theme');
    if (!control) return;
    control.hidden = false;
    control.setAttribute('aria-pressed', String(page.dataset.theme === 'dark'));
    control.addEventListener('click', () => {
      const value = page.dataset.theme === 'dark' ? 'light' : 'dark';
      apply(value);
      try { localStorage.setItem(key, value); } catch { /* Works for the current page without storage. */ }
    });
  }, {once: true});
  document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('.site-header');
    const nav = document.getElementById('site-nav');
    const trigger = document.getElementById('site-menu-toggle');
    const theme = document.getElementById('site-theme');
    const marker = document.createComment('desktop appearance control');
    theme.before(marker);
    const small = window.matchMedia('(max-width: 720px)');
    const close = () => {
      header.dataset.menuOpen = 'false';
      trigger.setAttribute('aria-expanded', 'false');
    };
    const layout = () => {
      close();
      header.classList.toggle('mobile-navigation', small.matches);
      if (small.matches) trigger.before(theme);
      else marker.after(theme);
    };
    trigger.addEventListener('click', () => {
      const open = header.dataset.menuOpen !== 'true';
      header.dataset.menuOpen = String(open);
      trigger.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (link?.hash === '#download' && document.querySelector('details#download')) document.getElementById('download').open = true;
      if (link) close();
    });
    document.addEventListener('click', event => { if (!header.contains(event.target) && header.dataset.menuOpen === 'true') close(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && header.dataset.menuOpen === 'true') {
        close();
        trigger.focus();
      }
    });
    small.addEventListener('change', layout);
    layout();
  }, {once: true});
  window.addEventListener('storage', event => { if (event.key === key || event.key === null) restore(); });
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
})();

// Keep the reader's place in the guide when inspecting a screenshot.
(() => {
  let dialog, image, opener, zoom, entry;
  const ja = document.documentElement.lang.startsWith('ja');
  const fit = ja ? '画面に合わせる' : 'Fit to screen';
  const original = ja ? '原寸で表示' : 'Actual size';
  function setZoom(expanded) {
    dialog.classList.toggle('actual-size', expanded);
    zoom.textContent = expanded ? fit : original;
    zoom.setAttribute('aria-pressed', String(expanded));
  }
  function create() {
    dialog = document.createElement('dialog');
    dialog.className = 'screenshot-dialog';
    dialog.setAttribute('aria-label', ja ? '画像の拡大表示' : 'Enlarged screenshot');
    const actions = document.createElement('div'); actions.className = 'screenshot-actions';
    const close = document.createElement('button'); close.type = 'button';
    close.textContent = ja ? '閉じる' : 'Close'; close.autofocus = true;
    close.onclick = () => dialog.close();
    zoom = document.createElement('button'); zoom.type = 'button';
    zoom.onclick = () => setZoom(!dialog.classList.contains('actual-size'));
    actions.append(zoom, close);
    const frame = document.createElement('div'); frame.className = 'screenshot-frame';
    image = document.createElement('img'); frame.append(image); dialog.append(actions, frame);
    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('viewing-screenshot');
      image.removeAttribute('src'); opener?.focus({preventScroll:true});
      if (entry && history.state?.screenshot === entry) history.back();
      entry = null;
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog || event.target === frame) dialog.close();
    });
    document.body.append(dialog);
  }
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || !window.HTMLDialogElement) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !/\/assets\/[^/]+\.(png|jpe?g|webp)$/i.test(url.pathname)) return;
    event.preventDefault();
    try { history.pushState({...history.state,screenshot:url.pathname},''); } catch { /* The close button still works. */ }
    open(link);
  });
  function open(link) {
    opener = link; entry = new URL(link.href).pathname;
    if (!dialog) create();
    const thumbnail = link.querySelector('img') || link.closest('figure')?.querySelector('img');
    image.alt = thumbnail?.alt || link.textContent.trim(); image.src = link.href;
    setZoom(false); document.documentElement.classList.add('viewing-screenshot'); dialog.showModal();
  }
  window.addEventListener('popstate', event => {
    if (dialog?.open) { if (event.state?.screenshot !== entry) dialog.close(); return; }
    if (!event.state?.screenshot) return;
    const link=[...document.querySelectorAll('a[href]')].find(a=>a.origin===location.origin && a.pathname===event.state.screenshot && /\/assets\/[^/]+\.(png|jpe?g|webp)$/i.test(a.pathname));
    if (link) open(link);
  });
})();
