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
