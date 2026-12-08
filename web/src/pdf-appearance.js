import { t, onLanguageChange } from './i18n.js';
import {fullscreenReadingPosition} from './pdf-fullscreen-position.js';

export function pdfFileCaption(toolbar) {
  const row=document.createElement('div'), label=document.createElement('span'), file=document.createElement('strong'), parent=document.createElement('span');
  row.className='pdf-file-caption';row.hidden=true;row.append(label,file,parent);toolbar?.after(row);
  return (path='',source=false,companion='') => {
    row.hidden=!path;
    if (source) label.dataset.i18n='原稿'; else delete label.dataset.i18n;
    label.textContent=source ? t('原稿') : 'PDF';
    const parts=path.replaceAll('\\','/').split('/');
    file.textContent=parts.pop();
    parent.textContent=companion ? t('同じフォルダーの同名原稿: {name}',{name:companion.split('/').at(-1)}) : parts.join('/');
    row.title=companion ? path+'\n'+companion : path;
  };
}

const explanation = '画面上の PDF を暗い配色で表示します．図や写真の色も変わります．保存する PDF は元の配色です．';

export class PDFDarkMode {
  constructor({ container, button, darkMode = false, onChange }) {
    this.container = container;
    this.button = button;
    this.darkMode = !!darkMode;
    this.applicable = true;
    button?.addEventListener('click', () => {
      this.setDarkMode(!this.darkMode);
      onChange?.(this.darkMode);
    });
    this.unsubscribeLanguage = onLanguageChange(() => this.refreshLanguage());
    this.apply();
  }

  setDarkMode(enabled) {
    this.darkMode = !!enabled;
    this.apply();
  }

  setApplicable(applicable) {
    this.applicable = !!applicable;
    this.apply();
  }

  setReady(ready) {
    if (this.button) this.button.disabled = !ready;
  }

  apply() {
    this.container.dataset.pdfTheme = this.applicable && this.darkMode ? 'dark' : 'original';
    if (this.button) {
      this.button.hidden = !this.applicable;
      this.button.setAttribute('aria-pressed', String(this.darkMode));
    }
    this.refreshLanguage();
  }

  refreshLanguage() {
    if (!this.button) return;
    this.button.setAttribute('aria-label', t('PDF を暗く表示'));
    this.button.setAttribute('aria-description', t(explanation));
    this.button.title = `${t(this.darkMode ? 'PDF を元の配色に戻す' : 'PDF を暗く表示')}\n${t(explanation)}`;
  }
}

export class PDFFullscreen {
  constructor(button, onError, labelKey = 'PDF を全画面で表示', reading) {
    this.button = button;
    if (!button) return;
    this.root = document.getElementById(button.getAttribute('aria-controls'));
    this.supported = !!this.root?.requestFullscreen && document.fullscreenEnabled;
    if (!this.supported) return;
    const beforeToggle=reading && fullscreenReadingPosition(this.root,button,reading.viewer,reading.outline);

    const update = () => {
      const active = document.fullscreenElement === this.root;
      const label = t(active ? '全画面表示を終了' : labelKey);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', label);
      button.title = label;
    };
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.fullscreenElement !== this.root) return;
      if (this.root.querySelector(':popover-open, dialog[open]')) return;
      event.preventDefault();
      beforeToggle?.();
      document.exitFullscreen().catch(error => onError?.(error));
    });
    onLanguageChange(update);
    update();
    button.addEventListener('click', async () => {
      try {
        beforeToggle?.();
        const menu = button.closest('[popover]');
        if (menu?.matches(':popover-open')) menu.hidePopover();
        if (document.fullscreenElement === this.root) await document.exitFullscreen();
        else await this.root.requestFullscreen();
      } catch (error) {
        onError?.(new Error(t('全画面表示を切り替えられませんでした。') + ' ' + error.message));
      }
    });
  }

  setReady(ready, applicable = true) {
    if (!this.button) return;
    this.button.hidden = !this.supported || !applicable;
    this.button.disabled = !ready;
  }
}

export class PDFToolbar {
  constructor({ toolbar, panel, button, menu = panel, compactWidth = 600, label = 'PDF の操作', moveWhenNarrow = [], alwaysVisible = [] }) {
    menu ||= panel;
    this.toolbar = toolbar; this.panel = panel; this.button = button; this.menu = menu;
    this.compactWidth = compactWidth; this.label = label;
    if (!toolbar || !panel || !button) return;
    if (menu !== panel) {
      this.panelMarker = document.createComment('inline PDF controls');
      panel.before(this.panelMarker);
    }
    this.homes = moveWhenNarrow.filter(item => item.element).map(item => {
      const marker = document.createComment('toolbar control'); item.element.before(marker);
      return { ...item, marker };
    });
    this.persistent = document.createElement('div');
    this.persistent.className = 'pdf-persistent-controls';
    this.persistent.hidden = true;
    button.before(this.persistent);
    this.persistentHomes = alwaysVisible.filter(Boolean).map(element => {
      const marker = document.createComment('persistent toolbar control'); element.before(marker);
      return { element, marker };
    });
    button.popoverTargetElement = menu;
    menu.addEventListener('toggle', () => {
      const open = menu.matches(':popover-open');
      button.setAttribute('aria-expanded', String(open));
      if (open) {
        this.positionMenu();
        (menu.querySelector('button:not(:disabled), select:not(:disabled), input:not(:disabled)') || menu).focus({ preventScroll: true });
      }
    });
    // The search field is outside the toolbar popup. Let it receive focus as
    // soon as the search action opens the search bar.
    panel.addEventListener('click', event => {
      if (event.target.closest('.pdf-search-toggle, #download-pdf') && menu.matches(':popover-open')) menu.hidePopover();
    });
    toolbar.parentElement?.addEventListener('focusin', event => {
      if (event.target.closest('.pdf-search-bar') && menu.matches(':popover-open')) menu.hidePopover();
    });
    this.resizeObserver = new ResizeObserver(() => this.refresh());
    this.resizeObserver.observe(toolbar);
    this.unsubscribeLanguage = onLanguageChange(() => this.refreshLanguage());
    this.refreshLanguage(); this.refresh();
  }

  setLabel(label) { this.label = label; this.refreshLanguage(); }

  refreshLanguage() {
    if (!this.button) return;
    this.button.setAttribute('aria-label', t(this.label)); this.button.title = t(this.label);
  }

  refresh() {
    if (!this.toolbar || !this.panel || !this.button) return;
    const width = this.toolbar.clientWidth;
    if (!width) return;
    const compact = width < this.compactWidth;
    this.toolbar.dataset.pdfCompact = String(compact);
    this.toolbar.dataset.pdfNarrow = String(width < 400);
    this.toolbar.dataset.pdfTiny = String(width < 300);
    this.button.hidden = !compact && !this.panelMarker;
    if (this.panelMarker) {
      if (compact) {
        if (this.panel.parentElement !== this.menu) this.menu.append(this.panel);
      } else if (this.panel.previousSibling !== this.panelMarker) this.panelMarker.after(this.panel);
    } else if (compact) this.panel.setAttribute('popover', 'auto');
    else {
      if (this.menu.matches(':popover-open')) this.menu.hidePopover();
      this.menu.removeAttribute('popover');
      this.button.setAttribute('aria-expanded', 'false');
      this.menu.style.removeProperty('left'); this.menu.style.removeProperty('top');
    }
    for (const { element, marker, below, destination } of [...this.homes].reverse()) {
      if (width < below && (compact || destination)) {
        (destination || this.panel).prepend(element);
      } else if (element.previousSibling !== marker) {
        marker.after(element);
      }
    }
    this.persistent.hidden = !compact || !this.persistentHomes.length;
    for (const { element, marker } of this.persistentHomes) {
      if (compact) {
        if (element.parentElement !== this.persistent) this.persistent.append(element);
      } else if (element.previousSibling !== marker) marker.after(element);
    }
    if (this.menu.matches(':popover-open')) this.positionMenu();
  }

  positionMenu() {
    const anchor = this.button.getBoundingClientRect(), panel = this.menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(anchor.right - panel.width, innerWidth - panel.width - 8));
    const top = anchor.bottom + 6 + panel.height <= innerHeight - 8 ? anchor.bottom + 6 : Math.max(8, anchor.top - panel.height - 6);
    this.menu.style.left = `${left}px`; this.menu.style.top = `${top}px`;
  }
}
