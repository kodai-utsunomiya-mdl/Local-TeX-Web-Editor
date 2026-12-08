import { t } from './i18n.js';

// Read bookmarks only when the reader opens the outline. Keep the list for
// this PDF while it is open, including the reader's expanded chapters.
export class PDFOutline {
  constructor(prefix, navigate) {
    this.button = document.getElementById(prefix + '-outline-toggle');
    this.panel = document.getElementById(prefix + '-outline');
    this.body = this.panel.querySelector('.pdf-outline-body');
    this.navigate = navigate;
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
      this.pdf = pdf; this.items = null; this.body.replaceChildren(); this.setOpen(false);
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
    if (focus) this.panel.querySelector('button').focus();
    if (!this.items && this.pdf) this.load(this.pdf);
  }
  async load(pdf) {
    this.body.textContent = t('目次を読み込んでいます…');
    const request = this.items = pdf.getOutline();
    try {
      const items = await request;
      if (request !== this.items) return;
      if (items?.length) this.body.replaceChildren(this.list(items));
      else this.body.textContent = t('この PDF には目次がありません。');
    } catch {
      if (request !== this.items) return;
      this.items = null; this.body.textContent = t('目次を読み込めませんでした。');
    }
  }
  list(items) {
    const list = document.createElement('ul');
    for (const item of items) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = item.title;
      button.disabled = !item.dest;
      button.addEventListener('click', () => {
        if (this.panel.parentElement.clientWidth < 640) this.close();
        this.navigate(item.dest);
      });
      if (item.items?.length) {
        const group = document.createElement('details'), title = document.createElement('summary');
        title.append(button); group.append(title);
        group.addEventListener('toggle', () => {
          if (group.open && group.childElementCount === 1) group.append(this.list(item.items));
        });
        li.append(group);
      } else li.append(button);
      list.append(li);
    }
    return list;
  }
}
