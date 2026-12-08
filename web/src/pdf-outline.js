import { t } from './i18n.js';

// Read bookmarks only when the reader opens the outline. Keep the list for
// this PDF while it is open, including the reader's expanded chapters.
export class PDFOutline {
  constructor(prefix, navigate) {
    this.button = document.getElementById(prefix + '-outline-toggle');
    this.panel = document.getElementById(prefix + '-outline');
    this.body = this.panel.querySelector('.pdf-outline-body');
    this.body.classList.add('outline-tree');
    this.body.addEventListener('keydown', event => this.moveFocus(event));
    this.navigate = navigate;
    this.destinations = new WeakMap();
    this.pageObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting && !this.panel.hidden) {
        this.pageObserver.unobserve(entry.target);
        void this.showPageNumber(entry.target);
      }
    }, { root:this.body });
    this.root = this.panel.closest('#pdf-preview, #asset-preview');
    this.home = document.createComment('outline toggle');
    this.button.before(this.home);
    this.full = false;
    document.addEventListener('fullscreenchange',() => {
      const full = !!this.root && document.fullscreenElement === this.root;
      if (this.full === full) return;
      this.full = full;
      this.autoOpen = full;
      if (full) {
        this.wasOpen = !this.panel.hidden;
        this.root.querySelector('.pdf-toolbar, .asset-toolbar').prepend(this.button);
        void this.openBookmarks();
      } else {
        this.home.after(this.button);
        this.setOpen(!!this.wasOpen && !!this.pdf,false);
      }
    });
    this.button.addEventListener('click', () => {
      this.autoOpen = false;
      const menu = this.button.closest(':popover-open');
      menu?.hidePopover();
      this.setOpen(this.panel.hidden);
    });
    this.panel.querySelector('button').addEventListener('click', () => this.close());
    this.panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.close(); }
    });
  }
  close() {
    this.autoOpen = false;
    this.setOpen(false);
    const button = this.button.getClientRects().length ? this.button : document.getElementById(this.button.id.split('-')[0] + '-more');
    button?.focus();
  }
  setDocument(pdf) {
    if (this.pdf !== pdf) {
      this.pageObserver.disconnect();
      this.pdf = pdf; this.items = null; this.selected = null; this.clicked = null; this.body.replaceChildren(); this.setOpen(false);
      if (pdf && this.autoOpen) void this.openBookmarks();
    }
    this.button.disabled = !pdf;
  }
  async openBookmarks() {
    const pdf = this.pdf;
    if (!pdf) return;
    if (!this.items) await this.load(pdf);
    else await this.items.catch(() => null);
    if (this.pdf === pdf && this.full && this.autoOpen && this.body.querySelector('ul')) this.setOpen(true,false);
  }
  setOpen(open, focus = true) {
    this.panel.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    this.refreshCurrent();
    if (focus) this.panel.querySelector('button').focus();
    if (!this.items && this.pdf) this.load(this.pdf);
  }
  async load(pdf) {
    this.body.textContent = t('アウトラインを読み込んでいます…');
    const request = this.items = pdf.getOutline();
    try {
      const items = await request;
      if (request !== this.items) return;
      if (items?.length) this.body.replaceChildren(this.list(items));
      else this.body.textContent = t('この PDF にはアウトラインがありません。');
    } catch {
      if (request !== this.items) return;
      this.items = null; this.body.textContent = t('アウトラインを読み込めませんでした。');
    }
  }
  refreshLanguage() {
    for (const toggle of this.body.querySelectorAll('.outline-toggle')) this.labelToggle(toggle);
  }
  labelToggle(toggle) {
    const key = toggle.getAttribute('aria-expanded') === 'true' ? '下位見出しを折りたたむ: {title}' : '下位見出しを展開: {title}';
    toggle.title = toggle.ariaLabel = t(key,{title:toggle.dataset.pdfHeading});
  }

  async showPageNumber(link) {
    const pdf = this.pdf, destination = this.destinations.get(link);
    if (!pdf || !destination) return;
    try {
      const dest = typeof destination === 'string' ? await pdf.getDestination(destination) : destination;
      if (pdf !== this.pdf || !dest?.length) return;
      const ref = dest[0];
      const page = Number.isInteger(ref) ? ref + 1 : (pdf.cachedPageNumber(ref) ?? (await pdf.getPageIndex(ref)) + 1);
      if (pdf !== this.pdf || !link.isConnected || page < 1 || page > pdf.numPages) return;
      link.dataset.page = String(page);
      link.querySelector('.outline-line').textContent = String(page);
      this.refreshCurrent();
    } catch { /* A bookmark can still be followed even if its page label is unavailable. */ }
  }
  setPage(page) {
    if (this.page === page) return;
    this.page = page;
    this.refreshCurrent();
  }
  refreshCurrent() {
    if (this.panel.hidden || !Number.isInteger(this.page)) return;
    const link = this.clicked?.dataset.page === String(this.page) ? this.clicked :
      this.body.querySelector('.outline-link[data-page="' + this.page + '"]');
    this.markCurrent(link);
  }
  markCurrent(link) {
    if (this.selected === link) return;
    this.selected?.classList.remove('active'); this.selected?.removeAttribute('aria-current');
    this.selected = link;
    if (link) { link.classList.add('active'); link.setAttribute('aria-current','location'); }
  }

  moveFocus(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest('.outline-link');
    if (!link) return;
    const item = link.closest('li'), toggle = item.querySelector(':scope > .outline-row > .outline-toggle');
    const expanded = toggle?.getAttribute('aria-expanded') === 'true';
    if (event.key === 'ArrowRight') {
      if (toggle && !expanded) toggle.click();
      else item.querySelector(':scope > ul .outline-link:not(:disabled)')?.focus();
    } else if (event.key === 'ArrowLeft') {
      if (toggle && expanded) toggle.click();
      else item.parentElement.closest('li')?.querySelector(':scope > .outline-row > .outline-link')?.focus();
    } else if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      const links = [...this.body.querySelectorAll('.outline-link:not(:disabled)')].filter(node => !node.closest('[hidden]'));
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? links.length-1 : links.indexOf(link) + (event.key === 'ArrowDown' ? 1 : -1);
      links[index]?.focus();
    } else return;
    event.preventDefault();
  }

  list(items, depth = 0) {
    const list = document.createElement('ul');
    list.className = 'outline-level';
    // Show chapters and sections at a glance. Large bookmark catalogs open
    // one branch at a time to avoid building thousands of offscreen rows.
    const expandFirstLevel = depth === 0 && items.reduce((n,item) => n + 1 + (item.items?.length || 0),0) <= 128;
    for (const item of items) {
      const li = document.createElement('li'), row = document.createElement('div');
      li.className = 'outline-item'; row.className = 'outline-row';
      li.append(row);
      let expand;
      if (item.items?.length) {
        const toggle = document.createElement('button'), arrow = document.createElement('span');
        toggle.type = 'button'; toggle.className = 'outline-toggle'; toggle.dataset.pdfHeading = item.title;
        arrow.className = 'outline-chevron'; arrow.ariaHidden = 'true';
        toggle.append(arrow); row.append(toggle);
        let children;
        expand = open => {
          if (open && !children) { children = this.list(item.items, depth + 1); li.append(children); }
          if (children) children.hidden = !open;
          row.classList.toggle('collapsed', !open);
          toggle.setAttribute('aria-expanded', String(open));
          this.labelToggle(toggle);

        };
        toggle.onclick = () => expand(toggle.getAttribute('aria-expanded') !== 'true');
        expand(expandFirstLevel);
      } else {
        const space = document.createElement('span');
        space.className = 'outline-toggle-space'; space.ariaHidden = 'true'; row.append(space);
      }
      const link = document.createElement('button'), title = document.createElement('span');
      link.type = 'button'; link.className = 'outline-link'; link.title = item.title;
      title.className = 'outline-title'; title.textContent = item.title; link.append(title);
      link.disabled = !item.dest && !expand;
      if (item.dest) {
        const page = document.createElement('span');
        page.className = 'outline-line'; page.ariaHidden = 'true';
        link.append(page);
        this.destinations.set(link,item.dest);
        this.pageObserver.observe(link);
      }
      link.onclick = () => {
        if (!item.dest) {row.querySelector('.outline-toggle')?.click();return;}
        this.clicked = link;
        this.markCurrent(link);
        if (this.panel.parentElement.clientWidth < 640) this.close();
        this.navigate(item.dest);
      };
      row.append(link); list.append(li);
    }
    return list;
  }
}
