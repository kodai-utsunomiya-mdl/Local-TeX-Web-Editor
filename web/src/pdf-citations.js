import {loadFeature} from './feature-loader.js';
import { referenceURL } from './citation-url.js';
import { getLanguage } from './i18n.js';
const linkSelector = '.annotationLayer [data-internal-link] a[href]';
let nextTooltipId = 0;

// PDF.js uses escape() when it puts a named destination into a link. Decode
// each escape once so Latin-1 characters, Unicode, and literal % signs agree.
export function citationDestinationFromHref(href) {
  if (typeof href !== 'string') return '';
  const hash = href.indexOf('#');
  if (hash < 0) return '';
  return href.slice(hash + 1).replace(/%u([\da-f]{4})|%([\da-f]{2})/gi,
    (_, unicode, byte) => String.fromCharCode(parseInt(unicode || byte, 16)));
}

function citationIndex(entries) {
  const result = new Map();
  for (const entry of entries || []) {
    if (typeof entry?.key !== 'string' || !entry.key || !entry.title?.trim()) continue;
    const matches = result.get(entry.key) || [];
    if (!matches.some(item => item.title === entry.title && item.author === entry.author && item.year === entry.year)) matches.push(entry);
    result.set(entry.key, matches);
  }
  return result;
}

export function citationsForDestination(destination, entries) {
  if (typeof destination !== 'string' || !destination.startsWith('cite.')) return [];
  const index = entries instanceof Map ? entries : citationIndex(entries);
  const key = destination.slice(5);
  // hyperref/natbib use cite.<key>; biblatex adds the refsection before the key.
  const matches = index.get(key);
  if (matches) return matches;
  const section = /^\d+@(.+)$/.exec(key);
  return section ? index.get(section[1]) || [] : [];
}


const details = entry => [entry.author, entry.year].filter(Boolean).join(' · ');
const summary = entries => entries.map(entry => [entry.title, details(entry), entries.length > 1 ? entry.path : ''].filter(Boolean).join('\n')).join('\n\n');
const restoreAttribute = (element, name, value) => value === null ? element.removeAttribute(name) : element.setAttribute(name, value);

export function previewCategory(destination) {
  if (destination.startsWith('nameddest=')) destination = new URLSearchParams(destination).get('nameddest') || '';
  const kind = destination.split('.')[0].toLowerCase();
  if (kind === 'cite') return 'citation';
  if (/^(?:equation|eqnarray|align(?:at)?|flalign|gather|multline|ams)\*?$/.test(kind)) return 'equation';
  if (kind === 'figure' || kind === 'table') return kind;
  if (/^(theorem|lemma|proposition|definition|assumption|corollary|remark|example|thm|lem|prop|defn|assump|cor)$/.test(kind)) return 'theorem';
  if (/^((sub)*section|chapter|part|appendix|paragraph)$/.test(kind)) return 'section';
  return 'other';
}

export class PDFCitationTitles {
  constructor({ container, eventBus, getCitations = () => [], getPDF = () => null, previewEnabled = () => true }) {
    this.container = container;
    this.eventBus = eventBus;
    this.getCitations = getCitations;
    this.getPDF = getPDF;
    this.previewEnabled = previewEnabled;
    this.previewSequence = 0;
    this.document = container.ownerDocument;
    this.window = this.document.defaultView;
    this.original = new WeakMap();
    this.index = new Map();
    this.entries = null;
    this.activeLink = null;
    this.tooltip = null;
    this.hideTimer = null;
    this.abortController = new this.window.AbortController();
    const signal = this.abortController.signal;

    container.addEventListener('pointerover', event => {
      if (event.pointerType === 'touch') return;
      this.pointer = { x:event.clientX, y:event.clientY };
      const link = event.target.closest?.(linkSelector);
      if (link && !link.contains(event.relatedTarget)) this.show(link);
    }, { signal });
    container.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch') return;
      this.pointer = {x:event.clientX, y:event.clientY};
      const link = event.target.closest?.(linkSelector);
      if (link && link !== this.activeLink) this.show(link);
    }, {signal, passive:true});
    container.addEventListener('pointerout', event => {
      if (!this.activeLink?.contains(event.target) || this.activeLink.contains(event.relatedTarget) || this.tooltip?.contains(event.relatedTarget)) return;
      this.deferHide();
    }, { signal });
    container.addEventListener('focusin', event => {
      const link = event.target.closest?.(linkSelector);
      if (link) this.show(link);
    }, { signal });
    container.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || event.shiftKey || event.target !== this.activeLink || this.tooltip?.hidden) return;
      const control = this.tooltip?.querySelector('a[href], .pdf-equation-viewport');
      if (control) { event.preventDefault(); control.focus(); }
    }, { signal });
    container.addEventListener('focusout', () => this.deferHide(), { signal });
    this.document.addEventListener('keydown', event => { if (event.key === 'Escape') { this.pointer = null; this.hide(); } }, { signal });
    this.document.addEventListener('pointerdown', event => { if (!this.tooltip?.contains(event.target)) this.hide(); }, { signal, capture: true });
    this.document.addEventListener('scroll', event => { if (!this.tooltip?.contains(event.target)) { this.hide(); this.restoreHover(); } }, { signal, capture: true });
    this.window.addEventListener('resize', () => this.hide(), { signal });

    this.onAnnotations = event => {
      if (!event.error && event.source?.div && container.contains(event.source.div)) { this.refresh(event.source.div); this.restoreHover(); }
    };
    this.onViewChange = () => { this.hide(); this.restoreHover(); };
    eventBus.on('annotationlayerrendered', this.onAnnotations);
    for (const name of ['pagesinit', 'pagesdestroy', 'scalechanging', 'pagechanging']) eventBus.on(name, this.onViewChange);
  }

  restoreHover() {
    clearTimeout(this.hoverTimer);
    if (!this.pointer) return;
    this.hoverTimer = setTimeout(() => {
      if (!this.pointer || this.activeLink) return;
      const link = this.document.elementFromPoint(this.pointer.x, this.pointer.y)?.closest(linkSelector);
      if (link && this.container.contains(link) && link.matches(':hover')) this.show(link);
    }, 120);
  }

  getIndex() {
    const entries = this.getCitations() || [];
    if (entries !== this.entries) {
      this.entries = entries;
      this.index = citationIndex(entries);
    }
    return this.index;
  }

  updateLink(link) {
    const destination = citationDestinationFromHref(link.getAttribute('href'));
    const entries = destination.startsWith('cite.') && this.previewEnabled('citation') ? citationsForDestination(destination, this.getIndex()) : [];
    if (!entries.length) {
      const original = this.original.get(link);
      if (original) {
        restoreAttribute(link, 'title', original.title);
        restoreAttribute(link, 'aria-label', original.label);
        delete link.dataset.pdfCitationKey;
        this.original.delete(link);
      }
      return [];
    }
    if (!this.original.has(link)) this.original.set(link, { title: link.getAttribute('title'), label: link.getAttribute('aria-label') });
    const text = summary(entries);
    link.dataset.pdfCitationKey = entries[0].key;
    link.setAttribute('aria-label', text);
    if (link !== this.activeLink) link.title = text;
    return entries;
  }

  refresh(root = this.container) {
    for (const link of root.querySelectorAll(linkSelector)) this.updateLink(link);
    if (this.activeLink) {
      if (this.activeLink.isConnected && this.container.contains(this.activeLink)) this.show(this.activeLink);
      else this.hide();
    }
  }

  createTooltip() {
    const fullscreen = this.document.fullscreenElement;
    const host = fullscreen?.contains(this.container) ? fullscreen : this.document.body;
    if (this.tooltip) {
      if (this.tooltip.parentElement !== host) host.append(this.tooltip);
      return;
    }
    const tooltip = this.document.createElement('div');
    tooltip.id = `pdf-citation-tooltip-${++nextTooltipId}`;
    tooltip.className = 'pdf-citation-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    const signal = this.abortController.signal;
    tooltip.addEventListener('keydown', event => {
      if (event.key === 'Escape' || (event.key === 'Tab' && event.shiftKey)) {
        event.preventDefault(); this.activeLink?.focus();
        if (event.key === 'Escape') { this.pointer = null; this.hide(); }
      }
    }, { signal });
    tooltip.addEventListener('focusout', () => this.deferHide(), { signal });
    tooltip.addEventListener('pointerenter', () => clearTimeout(this.hideTimer), { signal });
    tooltip.addEventListener('pointerleave', () => this.deferHide(), { signal });
    host.append(tooltip);
    this.tooltip = tooltip;
  }

  show(link) {
    clearTimeout(this.hideTimer);
    if (!this.container.contains(link)) return;
    if (!this.previewEnabled(previewCategory(citationDestinationFromHref(link.getAttribute('href'))))) {
      this.hide(); this.updateLink(link); return;
    }
    const entries = this.updateLink(link);
    if (!entries.length) {
      if (link !== this.activeLink || this.displayMode !== 'destination') { this.hide(); this.activeLink = link; this.displayMode='destination'; this.showDestination(link); }
      return;
    }
    if (link !== this.activeLink) this.hide();
    this.previewSequence++;clearTimeout(this.previewTimer);this.renderTask?.cancel();this.renderTask=null;
    this.createTooltip();
    this.activeLink = link;
    this.displayMode = 'citation';
    this.tooltip.classList.remove('float-preview','equation-preview');
    // The custom tooltip is also available on keyboard focus. Temporarily
    // remove the native title to avoid displaying two popups on pointer hover.
    link.removeAttribute('title');
    const describedBy = new Set((link.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    describedBy.add(this.tooltip.id);
    link.setAttribute('aria-describedby', [...describedBy].join(' '));
    this.tooltip.replaceChildren();
    for (const entry of entries) {
      this.appendCitation(entry, entries.length > 1);
    }
    this.position(link);
  }

  appendURL(parent, url) {
    if (!url) return;
    const anchor = this.document.createElement('a');
    anchor.href = url; anchor.textContent = url; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer';
    parent.append(anchor);
  }

  appendCitation(entry, showPath = false) {
    const item = this.document.createElement('div'); item.className = 'pdf-citation-entry';
    const title = this.document.createElement('strong'); title.textContent = entry.title; item.append(title);
    const authors = details(entry);
    if (authors) { const text = this.document.createElement('p'); text.textContent = authors; item.append(text); }
    const source = this.document.createElement('p'); source.className = 'pdf-citation-source';
    source.textContent = [entry.key, showPath ? entry.path : ''].filter(Boolean).join(' · '); item.append(source);
    this.appendURL(item, referenceURL(entry));
    this.tooltip.append(item);
  }

  showDestination(link) {
    const sequence = ++this.previewSequence, pdf = this.getPDF();
    if (!pdf) return;
    const current = () => sequence === this.previewSequence && this.activeLink === link && link.isConnected && pdf === this.getPDF();
    this.previewTimer = setTimeout(async () => {
      try {
        const {destinationPreview} = await loadFeature('pdf-destination-preview',()=>import('./pdf-destination-preview.js'));
        if (!current()) return;
        const result = await destinationPreview(pdf,citationDestinationFromHref(link.getAttribute('href')),Math.max(120,Math.min(540,this.window.innerWidth-54)),current,task=>{this.renderTask=task;});
        if (!result || !current()) return;
        this.createTooltip(); this.tooltip.replaceChildren();
        this.tooltip.classList.toggle('float-preview', ['figure','table'].includes(result.kind));
        this.tooltip.classList.toggle('equation-preview', result.kind==='equation');
        const label=this.document.createElement('strong'); label.textContent=(getLanguage()==='ja'?'参照先':'Reference')+' · PDF p. '+result.number;
        if (result.citation) this.appendCitation(result.citation);
        else this.tooltip.append(label);
        if (result.url) this.appendURL(this.tooltip, referenceURL(result));
        if(result.heading){const heading=this.document.createElement('p');heading.className='pdf-destination-heading';heading.textContent=result.heading;this.tooltip.append(heading);}
        if(result.text){const p=this.document.createElement('p'); p.textContent=result.text; this.tooltip.append(p);}
        let viewport;
        if (result.view) {
          viewport=this.document.createElement('div');
          viewport.className='pdf-equation-viewport'; viewport.tabIndex=0;
          viewport.setAttribute('role','region');
          viewport.setAttribute('aria-label',getLanguage()==='ja'?'数式と前後の本文':'Equation and surrounding text');
          viewport.style.height=result.view.height+'px';
          viewport.style.width=(parseFloat(result.canvas.style.width)+14)+'px';
          viewport.append(result.canvas); this.tooltip.append(viewport);
        } else if(result.canvas)this.tooltip.append(result.canvas);
        if(result.continuation)this.tooltip.append(result.continuation);
        const described = new Set((link.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
        described.add(this.tooltip.id); link.setAttribute('aria-describedby',[...described].join(' '));
        this.position(link);
        if (viewport) viewport.scrollTop = result.view.scroll;
      } catch { /* The hyperlink remains usable if the PDF has no readable destination. */ }
      finally { if(current()) this.renderTask=null; }
    },180);
  }

  position(link) {
    this.tooltip.hidden = false;
    const anchor = link.getBoundingClientRect(), popup = this.tooltip.getBoundingClientRect();
    const width = this.window.innerWidth, height = this.window.innerHeight;
    const left = Math.max(8, Math.min(anchor.left, width - popup.width - 8));
    const below = anchor.bottom + 8;
    const top = below + popup.height <= height - 8 ? below : Math.max(8, anchor.top - popup.height - 8);
    this.tooltip.style.left = `${left}px`; this.tooltip.style.top = `${top}px`;
  }

  deferHide() {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      if (!this.activeLink?.matches(':hover') && this.document.activeElement !== this.activeLink && !this.tooltip?.contains(this.document.activeElement) && !this.tooltip?.matches(':hover')) this.hide();
    }, 160);
  }

  hide() {
    this.previewSequence++; clearTimeout(this.previewTimer); this.renderTask?.cancel(); this.renderTask=null;
    clearTimeout(this.hideTimer);
    const link = this.activeLink;
    this.activeLink = null;
    if (this.tooltip) {
      this.tooltip.hidden = true;
      for (const canvas of this.tooltip.querySelectorAll('canvas')) { canvas.width=0; canvas.height=0; }
      this.tooltip.replaceChildren();
    }
    if (link) {
      const describedBy = (link.getAttribute('aria-describedby') || '').split(/\s+/).filter(value => value && value !== this.tooltip?.id);
      if (describedBy.length) link.setAttribute('aria-describedby', describedBy.join(' '));
      else link.removeAttribute('aria-describedby');
      this.updateLink(link);
    }
  }

  destroy() {
    clearTimeout(this.hoverTimer); this.pointer = null;
    this.hide();
    this.abortController.abort();
    this.eventBus.off('annotationlayerrendered', this.onAnnotations);
    for (const name of ['pagesinit', 'pagesdestroy', 'scalechanging', 'pagechanging']) this.eventBus.off(name, this.onViewChange);
    for (const link of this.container.querySelectorAll(linkSelector)) {
      const original = this.original.get(link);
      if (!original) continue;
      restoreAttribute(link, 'title', original.title);
      restoreAttribute(link, 'aria-label', original.label);
      delete link.dataset.pdfCitationKey;
    }
    this.tooltip?.remove();
  }
}
