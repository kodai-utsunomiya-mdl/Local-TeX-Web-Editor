import { t, getLanguage, onLanguageChange } from './i18n.js';
import { loadPDFRuntime } from './pdf-loader.js';
import { PDFSearch } from './pdf-search.js';
import { zoomPDFAt } from './pdf-zoom.js';
import { afterNavigationFrame, connectPDFNavigation } from './navigation-history.js';
import { pdfFileCaption, PDFDarkMode, PDFFullscreen, PDFToolbar } from './pdf-appearance.js';
import { PDFOutline } from './pdf-outline.js';
import { PDFCitationTitles } from './pdf-citations.js';

const cancelled = error => /RenderingCancelledException|AbortException/.test(error?.name || '') || /destroyed|cancelled/i.test(error?.message || '');
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export class PDFViewer {
  constructor({ token, onError, onReady, onPositionChange, onInverse, onNavigate, darkMode = false, onDarkModeChange, previewEnabled, getCitations }) {
    this.token = token;
    this.onError = onError;
    this.onReady = onReady;
    this.onPositionChange = onPositionChange;
    this.onInverse = onInverse;
    this.onNavigate = onNavigate;
    this.getCitations = getCitations;
    this.previewEnabled = previewEnabled;
    this.document = null;
    this.loadingTask = null;
    this.loadCompletion = Promise.resolve(false);
    this.cancelLoadWait = null;
    this.buildId = '';
    this.documentMain = '';
    this.positions = new Map();
    this.requestedBuildId = '';
    this.lastRequest = null;
    this.generation = 0;
    this.ready = false;
    this.hasRendered = false;
    this.zoomSetting = 'page-width';
    this.initialPosition = null;
    this.pendingPosition = null;
    this.pageInitialisation = null;
    this.lastLocation = null;
    this.currentCanvas = null;
    this.highlight = null;
    this.highlightTimer = null;
    this.elements = Object.fromEntries(['scroll', 'stage', 'empty', 'loading', 'prev', 'next', 'page', 'pages', 'zoom', 'zoom-in', 'zoom-out', 'dark-mode'].map(name => [name, document.getElementById(`pdf-${name}`)]));
    this.outline = new PDFOutline('pdf', dest => this.linkService.goToDestination(dest));
    this.fullscreen = new PDFFullscreen(document.getElementById('pdf-fullscreen'), onError, undefined, {viewer:()=>this.pageViewer,outline:()=>this.outline});
    this.pdfAppearance = new PDFDarkMode({ container: this.elements.scroll, button: this.elements['dark-mode'], darkMode, onChange: onDarkModeChange });
    this.unsubscribeLanguage = onLanguageChange(() => {
      this.outline.refreshLanguage();
      this.elements.empty.querySelector('h3').textContent = t(this.emptyError ? 'PDF を表示できませんでした' : 'PDF をここに表示します');
      this.elements.empty.querySelector('p').textContent = this.emptyError?.message || (this.emptyError ? String(this.emptyError) : t('原稿を保存し，コンパイルしてください．'));
    });
    this.search = new PDFSearch({ pane: document.getElementById('pdf-preview') || document.getElementById('pdf-pane'), toolbar: document.querySelector('.pdf-toolbar'), scroll: this.elements.scroll });
    const toolbar = document.querySelector('.pdf-toolbar');
    this.fileCaption = pdfFileCaption(toolbar);
    this.toolbar = new PDFToolbar({ toolbar, panel: document.getElementById('pdf-view-controls'), button: document.getElementById('pdf-more'), menu: document.getElementById('pdf-menu'), compactWidth: 700,
      alwaysVisible: [this.elements['zoom-out'], this.elements['zoom-in'], document.getElementById('pdf-fullscreen'), document.getElementById('download-pdf')],
      moveWhenNarrow: [{ element: toolbar?.querySelector('.preview-choice'), below: 500 },
        { element: this.elements.prev, below: 420 }, { element: this.elements.next, below: 420 }] });
    this.elements.prev.addEventListener('click', () => this.goToPage(this.pageNumber - 1));
    this.elements.next.addEventListener('click', () => this.goToPage(this.pageNumber + 1));
    this.elements.page.addEventListener('change', () => this.goToPage(Number(this.elements.page.value)));
    this.elements.page.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); this.elements.page.blur(); } });
    this.elements.zoom.addEventListener('change', () => {
      if (!this.ready) return;
      const value = this.elements.zoom.value;
      this.zoomSetting = value;
      this.zoomAt(null, () => { this.pageViewer.currentScaleValue = value; });
    });
    this.elements['zoom-in'].addEventListener('click', () => this.changeZoom(1));
    this.elements['zoom-out'].addEventListener('click', () => this.changeZoom(-1));
    this.elements.scroll.addEventListener('wheel', event => {
      if (!this.ready || !event.ctrlKey) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? this.elements.scroll.clientHeight : 1);
      this.zoomAt([event.clientX, event.clientY], () => this.pageViewer.updateScale({ scaleFactor: clamp(Math.exp(-delta * 0.002), 0.6, 1.5), drawingDelay: 150 }));
    }, { passive: false });
    let pinch = null;
    const touchPair = touches => ({ distance: Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY), origin: [(touches[0].clientX + touches[1].clientX) / 2, (touches[0].clientY + touches[1].clientY) / 2] });
    this.elements.scroll.addEventListener('touchstart', event => { if (this.ready && event.touches.length === 2) { event.preventDefault(); pinch = touchPair(event.touches); } }, { passive: false });
    this.elements.scroll.addEventListener('touchmove', event => {
      if (!this.ready || event.touches.length !== 2) return;
      event.preventDefault(); const next = touchPair(event.touches);
      if (pinch?.distance > 0) this.zoomAt(next.origin, () => this.pageViewer.updateScale({ scaleFactor: next.distance / pinch.distance, drawingDelay: 150 }));
      pinch = next;
    }, { passive: false });
    this.elements.scroll.addEventListener('touchend', () => { pinch = null; });
    this.elements.scroll.addEventListener('dblclick', event => this.inverseAt(event));
    let resizeTimer;
    this.resizeObserver = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        this.refreshLayout();
      }, 100);
    });
    this.resizeObserver.observe(this.elements.scroll);
    this.updateControls();
  }

  ensurePDFViewer(runtime) {
    if (this.pageViewer) return;
    const { pdfjs, EventBus, PDFViewer: DocumentViewer, PDFLinkService, LinkTarget, RenderingStates } = runtime;
    this.RenderingStates = RenderingStates;
    this.eventBus = new EventBus();
    this.citationTitles = new PDFCitationTitles({ container: this.elements.stage, eventBus: this.eventBus, getCitations: this.getCitations, previewEnabled: this.previewEnabled, getPDF: () => this.document });
    this.linkService = new PDFLinkService({ eventBus: this.eventBus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer', ignoreDestinationZoom: true });
    connectPDFNavigation(this.linkService, action => this.navigate(action), async () => { await afterNavigationFrame(); this.pageViewer.update(); });
    this.search.attachRuntime(runtime, this.eventBus, this.linkService);
    this.pageViewer = new DocumentViewer({
      container: this.elements.scroll,
      viewer: this.elements.stage,
      eventBus: this.eventBus,
      linkService: this.linkService,
      findController: this.search.controller,
      annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE,
      annotationMode: pdfjs.AnnotationMode.ENABLE,
      imageResourcesPath: '/images/',
      maxCanvasPixels: 3_000_000,
      maxCanvasDim: 8192,
      enableDetailCanvas: true,
      enableAutoLinking: false,
      minDurationToUpdateCanvas: 100,
    });
    this.linkService.setViewer(this.pageViewer);
    this.pageViewer.renderingQueue.onIdle = () => this.pageViewer.cleanup();
    this.eventBus.on('pagesinit', () => this.initialisePages().catch(error => this.report(error)));
    this.eventBus.on('pagechanging', () => { this.updateControls(); this.markCurrentCanvas(); });
    this.eventBus.on('scalechanging', event => {
      this.zoomSetting = event.presetValue || String(event.scale);
      this.updateControls(); this.drawHighlight();
    });
    this.eventBus.on('pagerender', event => {
      if (event.source === this.pageViewer.getPageView(event.pageNumber - 1) && event.source.canvas) event.source.canvas.dataset.ready = 'false';
    });
    this.eventBus.on('pagerendered', event => this.pageRendered(event));
    this.eventBus.on('updateviewarea', event => {
      if (!this.ready || !this.document) return;
      this.lastLocation = { ...event.location };
      this.markCurrentCanvas();
      this.onPositionChange?.(this.getViewState());
    });
    this.updateControls();
  }

  get pageNumber() { return this.pageViewer?.currentPageNumber || 1; }
  get darkMode() { return this.pdfAppearance.darkMode; }
  setDarkMode(enabled) { this.pdfAppearance.setDarkMode(enabled); }

  updateControls() {
    const count = this.document?.numPages || 0;
    const enabled = !!count && this.ready;
    this.outline.setDocument(enabled ? this.document : null);
    this.outline.setPage(this.pageNumber);
    this.fullscreen.setReady(enabled);
    this.pdfAppearance.setReady(enabled);
    this.search.setEnabled(enabled);
    this.elements.page.value = String(this.pageNumber);
    this.elements.page.max = String(count || 1);
    this.elements.pages.textContent = count ? String(count) : '—';
    this.elements.prev.disabled = !enabled || this.pageNumber <= 1;
    this.elements.next.disabled = !enabled || this.pageNumber >= count;
    this.elements.page.disabled = !enabled;
    this.elements.zoom.disabled = !enabled;
    this.elements['zoom-in'].disabled = !enabled || this.pageViewer?.currentScale >= 25;
    this.elements['zoom-out'].disabled = !enabled || this.pageViewer?.currentScale <= 0.1;
    const select = this.elements.zoom;
    const custom = select.querySelector('[data-custom-zoom]');
    const scale = this.pageViewer?.currentScale || 1;
    const preset = [...select.options].find(option => option !== custom && option.value === this.zoomSetting);
    if (preset) { custom.hidden = true; select.value = preset.value; }
    else { custom.hidden = false; custom.value = String(scale); custom.textContent = `${Math.round(scale * 100)}%`; select.value = custom.value; }
  }

  restorePosition(position, positions) {
    this.initialPosition = position && typeof position === 'object' ? position : null;
    this.positions = new Map(Object.entries(positions || {}).filter(([, value]) => value && typeof value === 'object').slice(-128));
  }

  forgetMissingDocuments(mains) {
    const available = new Set(mains);
    for (const main of this.positions.keys()) if (!available.has(main)) this.positions.delete(main);
    if (this.initialPosition?.main && !available.has(this.initialPosition.main)) this.initialPosition = null;
  }

  getViewState() {
    if (!this.document) return this.initialPosition;
    if (!this.ready) return this.pendingPosition ? { ...this.pendingPosition, main: this.documentMain, buildId: this.buildId } : this.initialPosition;
    const location = this.lastLocation;
    return { main: this.documentMain, buildId: this.buildId, pageNumber: location?.pageNumber || this.pageNumber, left: location?.left ?? 0, top: location?.top ?? null, zoom: this.zoomSetting };
  }

  async navigate(action) {
    try { return await (this.onNavigate ? this.onNavigate(action) : action()); }
    catch (error) { this.report(error); return false; }
  }

  async applyViewState(position) {
    if (!position) return false;
    const generation = this.generation;
    if (!this.document || !this.ready || this.requestedBuildId !== this.buildId) await this.loadCompletion;
    if (generation !== this.generation || !this.document || (position.main && position.main !== this.documentMain)) return false;
    if (this.elements.scroll.clientWidth < 50 || this.elements.scroll.clientHeight < 50) {
      this.pendingPosition = { ...position };
      this.ready = false;
      return true;
    }
    if (!this.ready) await this.initialisePages();
    if (!this.ready) return false;
    const document = this.document;
    const number = clamp(Math.round(Number(position.pageNumber) || 1), 1, document.numPages);
    const page = await document.getPage(number);
    if (generation !== this.generation || document !== this.document) return false;
    const view = this.pageViewer.getPageView(number - 1);
    if (!view?.pdfPage) view?.setPdfPage(page);
    this.clearHighlight();
    this.zoomSetting = position.zoom || this.zoomSetting;
    this.pageViewer.currentScaleValue = this.zoomSetting;
    this.pageViewer.scrollPageIntoView({ pageNumber: number,
      ...(Number.isFinite(position.left) && Number.isFinite(position.top) ? { destArray: [null, { name: 'XYZ' }, position.left, position.top, null], allowNegativeOffset: true } : {}),
      ignoreDestinationZoom: true });
    this.pageViewer.update();
    await afterNavigationFrame();
    if (generation !== this.generation) return false;
    this.pageViewer.update(); this.updateControls(); this.markCurrentCanvas();
    return true;
  }

  getPositions() {
    const current = this.getViewState();
    if (this.documentMain && current) this.positions.set(this.documentMain, current);
    return Object.fromEntries([...this.positions].slice(-128));
  }

  load(buildId, projectRoot, main = '') {
    if (!buildId) return Promise.resolve(false);
    if (buildId === this.requestedBuildId) return this.loadCompletion;
    this.cancelLoadWait?.();
    const generation = ++this.generation;
    const cancelledWait = new Promise(resolve => { this.cancelLoadWait = () => resolve(false); });
    this.loadCompletion = Promise.race([this.loadDocument(buildId, projectRoot, main, generation, cancelledWait), cancelledWait]);
    return this.loadCompletion;
  }

  async loadDocument(buildId, projectRoot, main, generation, cancelledWait) {
    this.citationTitles?.hide();
    this.requestedBuildId = buildId;
    this.lastRequest = { buildId, projectRoot, main };
    this.elements.loading.hidden = false;
    const oldPending = this.loadingTask;
    this.loadingTask = null;
    if (oldPending && oldPending !== this.document?.loadingTask) await oldPending.destroy().catch(() => {});
    if (generation !== this.generation) return;
    let task;
    try {
      const runtime = await loadPDFRuntime();
      if (generation !== this.generation) return false;
      this.ensurePDFViewer(runtime);
      task = runtime.pdfjs.getDocument({
        url: `/api/pdf?build=${encodeURIComponent(buildId)}`,
        httpHeaders: { 'X-Local-Token': this.token, 'X-Project-Root': encodeURIComponent(projectRoot), 'Accept-Language': getLanguage() },
        ...runtime.pdfResourceOptions(error => {
          if (generation !== this.generation) return;
          this.resourceFailure = generation;
          this.ready = false;
          this.elements.loading.hidden = true;
          this.report(error);
        }),
        isEvalSupported: false, enableXfa: false,
        disableAutoFetch: true,
      });
      this.loadingTask = task;
      const nextDocument = await task.promise;
      await nextDocument.getPage(1);
      if (generation !== this.generation) { await task.destroy(); return; }
      const previous = this.document;
      const current = this.getViewState();
      if (this.documentMain && current) this.positions.set(this.documentMain, current);
      const initial = !this.initialPosition?.main || this.initialPosition.main === main ? this.initialPosition : null;
      this.pendingPosition = (previous && this.documentMain === main ? current : this.positions.get(main) || initial) || { pageNumber: 1, left: 0, top: null, zoom: this.zoomSetting };
      this.initialPosition = null;
      this.document = nextDocument;
      this.documentMain = main;
      this.fileCaption(main,true);
      this.buildId = buildId;
      this.elements.stage.dataset.buildId = buildId;
      this.ready = false;
      this.hasRendered = false;
      this.lastLocation = null;
      this.currentCanvas = null;
      this.clearHighlight();
      this.elements.stage.hidden = false;
      this.elements.empty.hidden = true;
      this.linkService.setDocument(nextDocument);
      this.pageViewer.setDocument(nextDocument);
      this.pageViewer.pagesPromise?.catch(error => { if (generation === this.generation) this.report(error); });
      this.updateControls();
      await previous?.loadingTask.destroy();
      await Promise.race([this.pageViewer.firstPagePromise, cancelledWait]);
      if (generation !== this.generation) return false;
      await this.initialisePages();
      return true;
    } catch (error) {
      if (generation !== this.generation || cancelled(error)) return;
      if (task && task !== this.document?.loadingTask) await task.destroy().catch(() => {});
      if (generation !== this.generation) return;
      if (this.document && this.requestedBuildId !== this.buildId) this.requestedBuildId = this.buildId;
      this.elements.loading.hidden = true;
      if (!this.document) {
        this.emptyError = error;
        this.elements.stage.hidden = true; this.elements.empty.hidden = false;
        this.elements.empty.querySelector('h3').textContent = t("PDF を表示できませんでした");
        this.elements.empty.querySelector('p').textContent = error?.message || String(error);
      }
      this.report(error);
    }
    return false;
  }

  async initialisePages() {
    const document = this.document;
    const generation = this.generation;
    if (!document || this.ready || this.pageViewer.pdfDocument !== document || !this.pageViewer.getPageView(0)) return;
    const active = this.pageInitialisation;
    if (active?.document === document && active.generation === generation) return active.promise;
    // A hidden preview has no scrollable layout. Apply the saved page, offset,
    // and zoom together after returning from Markdown or the mobile editor.
    if (this.elements.scroll.clientWidth < 50 || this.elements.scroll.clientHeight < 50) return;
    const task = { document, generation, promise: null };
    this.pageInitialisation = task;
    task.promise = (async () => {
      try {
        const position = this.pendingPosition;
        const number = clamp(Math.round(Number(position?.pageNumber) || 1), 1, document.numPages);
        const page = await document.getPage(number);
        if (generation !== this.generation || document !== this.document || this.pageViewer.pdfDocument !== document) return;
        if (this.elements.scroll.clientWidth < 50 || this.elements.scroll.clientHeight < 50) return;
        const view = this.pageViewer.getPageView(number - 1);
        if (!view) return;
        if (!view.pdfPage) view.setPdfPage(page);
        this.pageViewer.currentPageNumber = number;
        this.zoomSetting = position?.zoom || this.zoomSetting || 'page-width';
        this.pageViewer.currentScaleValue = this.zoomSetting;
        if (Number.isFinite(position?.left) && Number.isFinite(position?.top)) {
          this.pageViewer.scrollPageIntoView({ pageNumber: number, destArray: [null, { name: 'XYZ' }, position.left, position.top, null], allowNegativeOffset: true, ignoreDestinationZoom: true });
        }
        if (this.resourceFailure===this.generation) return;
        this.ready = true;
        this.pendingPosition = null;
        this.pageViewer.update();
        this.updateControls();
        this.markCurrentCanvas();
        if (view.renderingState === this.RenderingStates.FINISHED && view.canvas) this.notifyReady();
      } catch (error) {
        if (generation === this.generation && document === this.document) throw error;
      }
    })().finally(() => { if (this.pageInitialisation === task) this.pageInitialisation = null; });
    return task.promise;
  }

  pageRendered(event) {
    if (this.resourceFailure === this.generation) return;
    const view = this.pageViewer.getPageView(event.pageNumber - 1);
    if (!view || event.source !== view || this.pageViewer.pdfDocument !== this.document) return;
    if (event.error) { this.elements.loading.hidden = true; this.report(event.error); return; }
    const canvas = view.canvas;
    if (canvas) {
      canvas.dataset.ready = 'true';
      canvas.dataset.page = String(event.pageNumber);
      canvas.dataset.buildId = this.buildId;
    }
    this.markCurrentCanvas();
    this.drawHighlight();
    if (this.ready && event.pageNumber === this.pageNumber) this.notifyReady();
  }

  markCurrentCanvas() {
    const canvas = this.pageViewer.getPageView(this.pageNumber - 1)?.canvas;
    if (this.currentCanvas && this.currentCanvas !== canvas) this.currentCanvas.removeAttribute('data-testid');
    this.currentCanvas = canvas || null;
    if (canvas) canvas.dataset.testid = 'pdf-canvas';
  }

  notifyReady() {
    this.elements.loading.hidden = true;
    this.hasRendered = true;
    this.onReady?.(this.buildId, this.document?.numPages || 0);
  }

  changeZoom(direction) {
    if (!this.ready) return;
    this.zoomAt(null, () => this.pageViewer.updateScale({ steps: direction, drawingDelay: 150 }));
  }

  zoomAt(origin, changeScale) {
    if (this.ready) zoomPDFAt(this.pageViewer, changeScale, origin);
  }

  refreshLayout() {
    if (this.elements.scroll.clientWidth < 50 || this.elements.scroll.clientHeight < 50) return;
    if (!this.ready) {
      this.initialisePages().catch(error => this.report(error));
      return;
    }
    if (this.zoomSetting === 'page-width' || this.zoomSetting === 'page-fit') this.pageViewer.currentScaleValue = this.zoomSetting;
    this.pageViewer.update();
  }

  goToPage(value) {
    if (!this.document || !this.ready) return;
    return this.navigate(async () => {
      this.pageViewer.currentPageNumber = clamp(Math.round(Number(value) || this.pageNumber), 1, this.document.numPages);
      this.pageViewer.update();
      await afterNavigationFrame();
      this.pageViewer.update(); this.updateControls(); this.markCurrentCanvas();
    });
  }

  inverseAt(event) {
    if (!this.ready || !this.document || event.target.closest('input, textarea, select, button')) return;
    const element = event.target.closest('.page[data-page-number]');
    if (!element) return;
    const number = Number(element.dataset.pageNumber);
    const view = this.pageViewer.getPageView(number - 1);
    if (!view?.pdfPage) return;
    const rect = (element.querySelector('.canvasWrapper') || element).getBoundingClientRect();
    const x = (event.clientX - rect.left) * view.viewport.width / rect.width;
    const y = (event.clientY - rect.top) * view.viewport.height / rect.height;
    const point = view.viewport.convertToPdfPoint(x, y);
    const bounds = view.pdfPage.view;
    event.preventDefault();
    this.onInverse?.({ buildId: this.buildId, page: number, x: point[0] - bounds[0], y: bounds[3] - point[1] });
  }

  async showLocation(location, buildId = this.buildId) {
    if (!this.document || !this.ready || buildId !== this.buildId) return false;
    const document = this.document;
    const number = clamp(Math.round(Number(location.page) || 1), 1, document.numPages);
    const page = await document.getPage(number);
    if (document !== this.document || buildId !== this.buildId) return false;
    const view = this.pageViewer.getPageView(number - 1);
    if (!view.pdfPage) view.setPdfPage(page);
    const bounds = page.view;
    const x = bounds[0] + location.x;
    const y = bounds[3] - location.y;
    this.pageViewer.scrollPageIntoView({ pageNumber: number, destArray: [null, { name: 'XYZ' }, x, y, null], ignoreDestinationZoom: true, center: 'vertical' });
    this.pageViewer.update();
    this.clearHighlight();
    this.highlight = { ...location, page: number, buildId };
    this.drawHighlight();
    this.highlightTimer = setTimeout(() => this.clearHighlight(), 2800);
    return true;
  }

  drawHighlight() {
    const location = this.highlight;
    if (!location || location.buildId !== this.buildId) return;
    const view = this.pageViewer.getPageView(location.page - 1);
    if (!view?.pdfPage) return;
    const bounds = view.pdfPage.view;
    const x = bounds[0] + location.x;
    const y = bounds[3] - location.y;
    // PDF.js 6 uses point conversion for rectangles as well. Transform both
    // corners so the highlight follows the viewport's scale and page rotation.
    const start = view.viewport.convertToViewportPoint(x, y);
    const end = view.viewport.convertToViewportPoint(x + Math.max(4, location.width || 0), y - Math.max(4, location.height || 0));
    let mark = view.div.querySelector('.synctex-highlight');
    if (!mark) { mark = document.createElement('div'); mark.className = 'synctex-highlight'; mark.dataset.testid = 'synctex-highlight'; mark.setAttribute('aria-hidden', 'true'); view.div.append(mark); }
    mark.style.left = `${Math.min(start[0], end[0]) - 4}px`;
    mark.style.top = `${Math.min(start[1], end[1]) - 3}px`;
    mark.style.width = `${Math.abs(end[0] - start[0]) + 8}px`;
    mark.style.height = `${Math.abs(end[1] - start[1]) + 6}px`;
  }

  clearHighlight() {
    clearTimeout(this.highlightTimer);
    this.highlight = null;
    for (const mark of this.elements.stage.querySelectorAll('.synctex-highlight')) mark.remove();
  }

  report(error) {
    if (!cancelled(error)) {
      this.elements.loading.hidden = true;
      this.onError?.(new Error(t("PDF の表示に失敗しました．{value0}", { value0: error?.message || error })));
    }
  }

  async retry() {
    const request = this.lastRequest;
    if (!request) return;
    this.requestedBuildId = '';
    await this.load(request.buildId, request.projectRoot, request.main);
  }

  async reset() {
    this.citationTitles?.hide();
    this.emptyError = null;
    ++this.generation;
    this.cancelLoadWait?.(); this.cancelLoadWait = null; this.loadCompletion = Promise.resolve(false);
    const loadingTask = this.loadingTask;
    const document = this.document;
    this.loadingTask = null; this.document = null;
    this.buildId = ''; this.requestedBuildId = ''; this.lastRequest = null;
    this.documentMain = ''; this.positions.clear();
    this.fileCaption('');
    this.ready = false; this.hasRendered = false; this.initialPosition = null; this.pendingPosition = null; this.pageInitialisation = null; this.lastLocation = null; this.currentCanvas = null;
    delete this.elements.stage.dataset.buildId;
    this.clearHighlight();
    this.search.reset();
    this.pageViewer?.setDocument(null); this.linkService?.setDocument(null);
    this.elements.stage.hidden = true; this.elements.empty.hidden = false;
    this.elements.empty.querySelector('h3').textContent = t("PDF をここに表示します");
    this.elements.empty.querySelector('p').textContent = t("原稿を保存し，コンパイルしてください．");
    this.elements.loading.hidden = true;
    this.updateControls();
    await document?.loadingTask.destroy().catch(() => {});
    if (loadingTask && loadingTask !== document?.loadingTask) await loadingTask.destroy().catch(() => {});
  }
}
