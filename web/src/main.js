import {enableInsertionKeys} from './insertion-keys.js';
import {referenceRemoval} from './markdown-reference-removal.js';
import {loadFeature} from './feature-loader.js';
import {choiceFilter} from './choice-filter.js';
import {startActivity,withActivity,requestActivity,pendingConnection} from './pending-work.js';
import { t, getLanguage, setLanguage } from './i18n.js';
import { EditorState, Compartment, Prec, StateEffect, StateField, Transaction } from '@codemirror/state';
import { EditorView, keymap, Decoration, scrollPastEnd } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { indentWithTab, isolateHistory, undo, redo, undoDepth } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { autocompletion, closeCompletion } from '@codemirror/autocomplete';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { isMarkdownPath as isMarkdown } from './markdown-document.js';
import { PDFFullscreen } from './pdf-appearance.js';
import { PDFViewer } from './pdf-viewer.js';
import { AssetPreview } from './asset-preview.js';
import { sourceSearch, openSourceSearchPanel } from './source-search.js';
import { attachEditorZoom, prepareEditorResize } from './editor-zoom.js';
import { createPanelLayout, normalizePanelLayout } from './panel-layout.js';
import { normalizeAppearance, normalizeHexColor, resolveAppearance } from './appearance.js';
import { createStartupSettings } from './startup-settings.js';
import { createApplicationUpdates, UpdatePreparation } from './application-updates.js';
import { createHelp } from './help.js';
import { stateForOtherView, restoredTabPaths } from './shared-editor.js';
import { NavigationHistory, afterNavigationFrame } from './navigation-history.js';
import { createProjectSearch, replaceProjectDocuments } from './project-search.js';
import { createReferenceTools } from './reference-tools.js';
import { createInsertTools } from './insert-tools.js';
import { createEditorContextMenu } from './editor-context-menu.js';
import { createDocumentTools } from './document-tools.js';
import { createFileTemplatePicker } from './file-template-picker.js';
import { createProjectHome } from './project-home.js';
import { createProjectZIP, exportProjectZIP } from './project-zip.js';
import { projectStatusFor } from './project-status.js';
import { createFileImporter } from './file-import.js';
import { createFileTreeDrag } from './file-tree-drag.js';
import { createCompiledPDFList } from './compiled-pdfs.js';
import { createCompiledPDFDeletion } from './compiled-pdf-deletion.js';
import { buildFileTree, captureFileOrder, fileModificationTime, mapFileOrder, normalizeFileOrder, normalizeFileSort, placeInFileOrder, projectListingSignature } from './file-sorting.js';
import { completionPresentation } from './completion-ui.js';
import { combineCompletionItems } from './completion-index.js';
import { createTeXCompletionSource } from './tex-completion.js';
import { sourceFolding, revealSourceRange } from './source-folding.js';
import { createOutlineTree } from './outline-tree.js';
import { wholeDocumentOutline } from './document-outline.js';
import { programLanguageName } from './program-language-name.js';
import { createFileActions, creationPath, fileActionText, fileDestinationConflict, entryContains, mapEntryPath, suggestEntryCopyPath } from './file-actions.js';
import { tags } from '@lezer/highlight';
import { SessionStore } from './session-store.js';
import { BrowserSession } from './browser-session.js';
import { browserTokenKey, editorLaunchScheme, restoreBrowserToken, rememberBrowserLanguage, registerConnectionPage } from './browser-connection.js';
import { isMac, shortcutModifier } from './platform-keys.js';
import { missingDocumentPrograms } from './tex-setup-session.js';
import { createSettingsNavigation } from './settings-navigation.js';
import { renderTeXPackagesHelp } from './tex-packages.js';
import { createTeXSetup, isTeXSetupRunning, missingTeXPrograms, teXEnvironment } from './tex-setup.js';
import { createSettingsReset } from './settings-reset.js';
import { extractTexMetadata, extractCitations, compileTarget } from './tex-tools.js';

const $ = id => document.getElementById(id);
const TOKEN_KEY = browserTokenKey;
const fragment = new URLSearchParams(location.hash.slice(1));
let token = restoreBrowserToken(fragment.get('token'));
let launchScheme = editorLaunchScheme();
if (fragment.has('token')) history.replaceState(null, '', location.pathname + location.search);

const state = {
  meta: null,
  settingsGeneration: null,
  draftsGeneration: '',
  resetDetected: false,
  resetInProgress: false,
  reloadAfterReset: false,
  reloadForUpdate: false,
  loadedVersion: '',
  updateNoticeVersion: '',
  dismissedUpdateVersion: '',
  documents: new Map(),
  assets: new Map(),
  tabOrder: [],
  directoryState: new Map(),
  fileOrder: {},
  folderPicker: null,
  pendingFiles: new Map(),
  treeButtons: new Map(),
  tabElements: new Map(),
  editor: null,
  editorZoomCleanup: null,
  activePane: 'primary',
  splitEditors: false,
  sourceRatio: 1,
  lastSurface: 'source',
  synchronizingEditors: false,
  activePath: '',
  projectGeneration: 0,
  projectEntriesVersion: 0,
  statusRequestSequence: 0,
  statusAppliedSequence: 0,
  toolsGeneration: 0,
  texPackages: null,
  texSetupBusy: false,
  openSequence: 0,
  operation: '',
  build: null,
  previewPDF: null,
  fullLog: '',
  pollTimer: null,
  polling: false,
  heartbeat: null,
  heartbeatPending: false,
  fileSyncInProgress: false,
  forceFileSync: false,
  closed: false,
  connected: false,
  connectionError: false,
  externalProjectChanged: false,
  projectStatusNotice: '',
  reportedBuild: '',
  preferences: { autoSave: true, theme: null, appearance: normalizeAppearance(), editorFontSize: 14, language: getLanguage(), panelLayout: normalizePanelLayout(), fileSort: 'name-asc', markdownEditorModes: { primary: 'rich', secondary: 'rich' }, previewVisibility: { rich: false, markdown: true, source: true }, markdownScrollSync: true, texCompletion: true, automaticCompletion: true, pdfDarkMode: false, pdfLinkPreviews: {} },
  previewContext: '',
  homeVisible: false,
  theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  saveQueue: Promise.resolve(),
  autoSaveTimer: null,
  draftTimer: null,
  sessionTimer: null,
  outlineTimer: null,
  persistenceReady: false,
  initialFilePending: false,
  session: null,
  drafts: { entries: [] },
  recoverySelection: null,
  sidebar: 'files',
  outlineScope: 'file',
  outlineMain: '',
  texIndex: new Map(),
  completionItems: { citations: [], labels: [] },
  indexing: false,
  syncing: false,
  previewMode: 'pdf',
  previewChoice: 'auto',
  lastMarkdownPath: '',
};
const readOnly = new Compartment();
const systemColorScheme = matchMedia('(prefers-color-scheme: dark)');
let appearanceDraft = null;
let help = null;
let navigationHistory = null;
let insertTools = null;
let documentTools = null;
let referenceTools = null;
let projectSearch = null;
let documentHistory = null;
let texSetup = null;
let texManagement = null;
let settingsReset = null;
let startupSettings = null;
let applicationUpdates = null;
const browserClientId = crypto.randomUUID();
let lastUpdateInteraction = Date.now();
let manualUpdateConsent = false;
let manualUpdateTimer = null;
let applicationUpdateLocked = false;
let fileTemplatePicker = null;
let logIssues = null, loadingLogIssues = null;
let bibliographyScope = null;
let markdownEditing = null;
let markdownPreview = null;
let markdownRuntime = null;
let loadingMarkdown = null;
let programModes = null;

function initializeMarkdownUI(runtime) {
  markdownPreview = new runtime.MarkdownPreview({
    container: $('markdown-preview-container'), token,
    onUserScroll: scrollSourceWithMarkdown,
    onNavigate: action => navigate(action),
    onError: error => showError(error),
    onOpenFile: (path, { fragment } = {}) => runTask(() => navigate(async () => {
      await openFile(path);
      const doc = activeDocument();
      if (doc?.path === path && isMarkdown(path) && fragment) markdownPreview.update(doc.state.doc.toString(), { path, projectRoot: state.meta.project.root, immediate: true, fragment });
      await afterNavigationFrame();
    })),
    onSourceLine: (line, path) => runTask(() => navigate(async () => {
      pauseMarkdownScrollSync();
      await goToSource(path, line);
      pauseMarkdownScrollSync();
    })),
  });
  markdownEditing = runtime.createMarkdownEditing({
    container: $('markdown-editing'), getDocument: currentDocumentSnapshot, applyEdit: applyMarkdownEdit, focusDocument: focusSourceDocument,
    getRichEditor: activeRichEditor,
    onImage: () => openWritingTool(() => insertTools.openImage()),
    onTable: () => openWritingTool(() => insertTools.openTable()),
    onNewPage: () => openWritingTool(() => documentTools.openMarkdownPage()),
    onError: showError,
  });
  markdownPreview?.setScrollSync(state.preferences.markdownScrollSync);
}

function loadMarkdownRuntime() {
  if (!loadingMarkdown) {
    loadingMarkdown = loadFeature('markdown-runtime',()=>import('./markdown-runtime.js')).then(runtime => {
      initializeMarkdownUI(runtime);
      markdownRuntime = runtime;
      return runtime;
    }).catch(error => { loadingMarkdown = null; throw error; });
  }
  return loadingMarkdown;
}

async function prepareEditorLanguage(path) {
  if (isMarkdown(path)) await loadMarkdownRuntime();
  else if (!programModes && programLanguageName(path)) programModes = await loadFeature('program-language',()=>import('./program-language.js'));
}

async function readEditorFile(path, options) {
  const [file] = await Promise.all([
    api('/api/file?path=' + encodeURIComponent(path), options),
    prepareEditorLanguage(path),
  ]);
  return file;
}
let editorContextMenu = null;
let removedFilesNotice=null;
let projectHome = null;
let projectZIP = null;
let outlineTree = null;
let fileTreeDrag = null;
let compiledPDFList = null;
let compiledPDFRenderSignature = '';
let compiledPDFVisibleCount = 0;
let recentRenderSignature = '';
const editorSlots = {
  primary: { host: $('editor'), richHost: $('markdown-rich-primary'), element: $('source-pane-primary'), select: $('primary-document'), view: null, rich: null, path: '', cleanup: null },
  secondary: { host: $('editor-secondary'), richHost: $('markdown-rich-secondary'), element: $('source-pane-secondary'), select: $('secondary-document'), view: null, rich: null, path: '', cleanup: null },
};
const editorTheme = new Compartment();
const editorLanguage = new Compartment();
const editorCompletion = new Compartment();
const editorDocumentPath = new Compartment();
const modeLabels = { project: 'latexmkrc', document: '原稿に近い latexmkrc を使う', pdflatex: 'pdfLaTeX', uplatex: 'upLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX' };
let toastTimer = null;
let lineFlashTimer = null;
let markdownScrollFrame = 0;
let markdownScrollPauseSequence = 0;
let markdownScrollPaused = false;
let draggedTabPath = '';
const lineFlash = StateEffect.define();
const lineFlashField = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    value = value.map(transaction.changes);
    for (const effect of transaction.effects) if (effect.is(lineFlash)) {
      value = effect.value == null ? Decoration.none : Decoration.set([Decoration.line({ class: 'synctex-line' }).range(transaction.state.doc.line(Math.min(transaction.state.doc.lines, Math.max(1, effect.value))).from)]);
    }
    return value;
  },
  provide: field => EditorView.decorations.from(field),
});
const darkHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#c4a7f0' },
  { tag: [tags.name, tags.variableName], color: '#b5d5e7' },
  { tag: [tags.typeName, tags.className, tags.propertyName], color: '#83cbd1' },
  { tag: [tags.string, tags.special(tags.string)], color: '#a4d6a3' },
  { tag: [tags.number, tags.bool, tags.atom], color: '#efbd8b' },
  { tag: tags.comment, color: '#8a9eae' },
  { tag: [tags.operator, tags.punctuation], color: '#a8bbca' },
  { tag: tags.meta, color: '#dcaa82' },
  { tag: tags.invalid, color: '#ff9aa5' },
]);

class APIError extends Error {
  constructor(message, status = 0, data = null) { super(message); this.name = 'APIError'; this.status = status; this.data = data; }
}

let healthRequest=null, connectionWarning;
let lastContact = 0;
function hostResponds() {
  if (!healthRequest) {
    healthRequest=fetch('/api/health',{headers:{'X-Local-Token':token},cache:'no-store',signal:AbortSignal.timeout(1800)})
      .then(response=>response.status===204 && response.headers.get('X-Local-TeX-Health')==='1')
      .catch(()=>false).finally(()=>{healthRequest=null;});
  }
  return healthRequest;
}

function setConnected(connected) {
  if (connected) ++lastContact;
  pendingConnection(connected);
  const restored = connected && !state.connected;
  state.connected = connected;
  if (state.updateNoticeVersion) renderTabUpdate();
  if (restored) {
    clearTimeout(connectionWarning);
    connectionWarning = null;
    sessionStore.retryInterruptedWrites();
    scheduleAutoSave();
  }
  if (!connected && !state.closed && state.operation !== 'shutdown') $('shutdown-button').disabled = false;
  if (connected && state.connectionError) clearError();
  const label = $('connection-status');
  label.classList.toggle('connected', connected);
  label.classList.toggle('disconnected', !connected);
  label.textContent = state.closed ? t("アプリを終了しました") : connected ? t("この PC に接続済み") : t('自動で再接続しています…');
}

const tabWorkspaceKey = 'local-tex-editor-tab-project';
const tabHomeKey = tabWorkspaceKey + '-home';
let homeTab = false, lastProject = '';
try {
  homeTab = !fragment.get('workspace') && !fragment.get('token') && sessionStorage.getItem(tabHomeKey) === '1';
} catch { /* The launch URL still selects its own project. */ }
function rememberHome(home) {
  homeTab = home;
  try {
    if (home) sessionStorage.setItem(tabHomeKey, '1');
    else sessionStorage.removeItem(tabHomeKey);
  } catch { /* Storage is optional. */ }
}
let tabProject = '', tabProjectID = '';
try { tabProject = fragment.get('workspace') || sessionStorage.getItem(tabWorkspaceKey) || ''; tabProjectID = fragment.get('workspace') ? '' : sessionStorage.getItem(tabWorkspaceKey+'-id') || ''; } catch { /* storage is optional */ }

async function api(path, { method = 'GET', body, binary = false, responseType = 'json', headers: additionalHeaders = {}, timeout = 15000, projectRoot = state.meta?.project?.root, signal, onProgress, keepalive = false } = {}) {
  if (state.resetDetected) throw new DOMException(t('初期化後の状態を使うため，アプリを開き直してください．'), 'AbortError');
  if (state.closed) throw new Error(t("アプリは終了しています．実行ファイルから開き直してください．"));
  if (!token) throw new APIError(t("接続に必要な情報が見つかりません．アプリの実行ファイルを起動して開いたページを使用してください．"), 401);
  const headers = { ...additionalHeaders, 'X-Local-Token': token, Accept: 'application/json', 'Accept-Language': getLanguage() };
  headers['X-Editor-Tab'] = browserClientId;
  const homeRequest = homeTab && (!state.meta?.project || path === '/api/state' || path.startsWith('/api/state?'));
  if (homeRequest) {
    headers['X-Editor-Home'] = '1';
    projectRoot = null;
  }
  const workspace = !homeRequest && (state.meta?.project?.root || tabProject);
  if (workspace) headers['X-Editor-Workspace'] = encodeURIComponent(workspace);
  const identity=state.meta?.project?.identity || tabProjectID;if(identity && !homeRequest)headers['X-Editor-Project-ID']=identity;
  if (state.settingsGeneration !== null) headers['X-Settings-Generation'] = state.settingsGeneration;
  if (projectRoot && !/^\/api\/(state|project\/(open|pick)|shutdown)(\?|$)/.test(path)) headers['X-Project-Root'] = encodeURIComponent(projectRoot);
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = binary ? 'application/octet-stream' : 'application/json';
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  if (signal?.aborted) cancel(); else signal?.addEventListener('abort', cancel, { once: true });
  const timer = timeout ? setTimeout(() => controller.abort(), timeout) : null;
  const activity = requestActivity(path,method);
  const finish = activity ? startActivity(activity,1) : null;
  try {
    const request = {method, headers, body:body === undefined ? undefined : binary || multipart ? body : JSON.stringify(body),
      cache:'no-store', signal:controller.signal, keepalive};
    let response;
    try {
      response = await fetch(path, request);
    } catch (error) {
      // A suspended tab may have lost a pooled loopback connection. Replay
      // only safe reads, with the original workspace, cancellation and deadline.
      if (method !== 'GET' || controller.signal.aborted || state.closed || onProgress || keepalive) throw error;
      await new Promise(resolve => setTimeout(resolve, 240));
      if (state.closed || state.resetDetected || signal?.aborted) throw new DOMException('Closed','AbortError');
      response = await fetch(path, request);
    }
    if (response.ok && onProgress && response.headers.get('content-type')?.includes('application/x-ndjson')) {
      const reader=response.body.getReader(), decoder=new TextDecoder();
      let parts=[], result;
      function consume(line) {
        if (!line.trim()) return;
        let record;
        try {record=JSON.parse(line);} catch {throw new APIError(t('アプリの応答を読み取れませんでした。'),502);}
        if (record.error) throw new APIError(record.error,record.status || 422);
        if (record.result) result=record.result; else onProgress(record);
      }
      try {
        for (;;) {
          const {value,done}=await reader.read();
          const lines=decoder.decode(value,{stream:!done}).split('\n');
          for (let i=0;i<lines.length-1;i++) {parts.push(lines[i]);consume(parts.join(''));parts=[];}
          parts.push(lines.at(-1));
          if (done) {consume(parts.join(''));break;}
        }
      } finally {reader.releaseLock();}
      if (!result) throw new APIError(t('アプリの応答を読み取れませんでした。'),502);
      setConnected(true); return result;
    }
    if (response.ok && responseType === 'blob') {
      const blob = await response.blob();
      if (state.resetDetected) throw new DOMException(t('初期化後の状態を使うため，アプリを開き直してください．'), 'AbortError');
      setConnected(true);
      return blob;
    }
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : null; }
    catch { throw new APIError(t("応答を読み取れませんでした (HTTP {value0})．{value1}", { value0: response.status, value1: text.slice(0, 500) }), response.status); }
    if (data?.resetRequired === true) handleSettingsReset(data);
    if (state.resetDetected) throw new DOMException(t('初期化後の状態を使うため，アプリを開き直してください．'), 'AbortError');
    if (!response.ok) throw new APIError(data?.error || t("処理に失敗しました (HTTP {value0})．", { value0: response.status }), response.status, data);
    setConnected(true);
    return data;
  } catch (error) {
    if (signal?.aborted || state.resetDetected) throw new DOMException(t("操作を取り消しました．"), 'AbortError');
    if (error instanceof APIError) {
      if (error.status === 401) setConnected(false);
      throw error;
    }
    if (error.name === 'AbortError') {
      const label = activity && t(activity).replace(/[… .。]+$/,'');
      const message = label ? t('「{task}」の応答がありません。処理の結果を確認してから、もう一度お試しください。',{task:label})
        : t('応答待ちがタイムアウトしました．処理が終わるまで少し待ってから，もう一度お試しください．');
      throw new APIError(message, 408);
    }
    const contact = lastContact;
    if (!state.closed && (await hostResponds() || contact !== lastContact)) {
      setConnected(true);
      throw new APIError(t('この操作の通信が中断されました。アプリには接続しています。'),503);
    }
    const wasConnected = state.connected;
    setConnected(false);
    if (wasConnected && browserSession.active) browserSession.resume();
    throw new APIError(t("PC 上のアプリに接続できません．アプリを起動すると，このタブから再接続できます．"));
  } finally { finish?.(); if (timer) clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

let syncRetryTimer = null, syncFailures = 0;
function resetSyncRetry() {
  clearTimeout(syncRetryTimer);
  syncFailures = 0;
  if ($('app-error').dataset.source === 'sync') clearError();
}
function retrySync(error, generation) {
  if (state.closed || generation !== state.projectGeneration || error?.name === 'AbortError') return;
  if (error.status === 0) { warnIfStillDisconnected(); return; }
  if (![408,502,503,504].includes(error.status)) {
    if ($('app-error').hidden) showError(error);
    return;
  }
  state.forceFileSync = true;
  clearTimeout(syncRetryTimer);
  syncFailures++;
  syncRetryTimer = setTimeout(() => {
    if (generation === state.projectGeneration && !state.closed) runTask(() => heartbeat({forceFiles:true}));
  }, Math.min(15000,1000 * 2 ** Math.min(4,syncFailures-1)));
  if (syncFailures >= 2 && $('app-error').hidden) {
    showError(new Error(t('ファイルの変更を確認できませんでした。自動で再試行しています。')),
      {label:t('再試行'),run:() => heartbeat({forceFiles:true})});
    $('app-error').dataset.source = 'sync';
  }
}
function warnIfStillDisconnected() {
  if (state.connected || state.closed || state.resetDetected || connectionWarning) return;
  connectionWarning = setTimeout(() => {
    connectionWarning = null;
    if (state.connected || state.closed || state.resetDetected || state.operation === 'shutdown' ||
        applicationUpdatePreparation.prepared || applicationUpdates?.snapshot?.phase === 'applying' ||
        !$('app-error').hidden) return;
    showError(new APIError(t('PC 上のアプリとの接続が切れています．接続が戻ると，このタブの草稿と編集位置の保存を再開します．')));
  }, 1900);
}
function showError(error, action = null) {
  if (state.closed || state.resetDetected || error?.name === 'AbortError') return;
  if (error?.featureLoad && (error.changedBuild || state.updateNoticeVersion)) {
    error.shown = true;
    state.dismissedUpdateVersion = '';
    if (error.appVersion && error.appVersion !== state.loadedVersion) {
      notifyApplicationUpdate({version:error.appVersion});
    } else if (state.updateNoticeVersion) {
      renderTabUpdate();
    } else {
      showError(new Error(t('編集画面が更新されました。続けるにはタブを再読み込みしてください。')),
        {label:t('タブを再読み込み'),run:reloadUpdatedApplication});
      $('app-error').dataset.source = 'feature';
    }
    return;
  }
  delete $('app-error').dataset.source;
  state.connectionError = !state.connected && error instanceof APIError && (error.status === 0 || error.status === 401);
  const message = error?.message || String(error);
  $('error-text').textContent = message;
  const disconnected = !state.closed && state.connectionError;
  // The Reconnect button dispatches this native link from the user's click.
  $('launch-editor').hidden = true;
  $('launch-editor').href = launchScheme + (token && error.status !== 401 ? '://connect' : '://open');
  $('app-error').hidden = false;
  const fallback = disconnected && !state.closed ? { label: t("再接続"), run: reconnectFromButton } : null;
  const buttonAction = fallback || (error?.featureLoad ? {label:t('編集画面を読み込み直す'),run:reloadUpdatedApplication} : action);
  $('error-text').title = error?.featureLoad ? String(error.cause?.message || '') : '';
  $('error-action').hidden = !buttonAction;
  $('error-action').textContent = buttonAction?.label || t("再接続");
  $('error-action').onclick = buttonAction ? () => runTask(buttonAction.run) : null;
  if (error?.featureLoad) $('app-error').dataset.source = 'feature';
  if (error && typeof error === 'object') error.shown = true;
}

function clearError() { delete $('app-error').dataset.source; state.connectionError = false; $('app-error').hidden = true; $('error-action').onclick = null; }
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200);
}
function navigate(action) { return navigationHistory ? navigationHistory.navigate(action) : action(); }
function runTask(fn) { Promise.resolve().then(fn).catch(error => { if (!error?.shown) showError(error); }); }
function onClick(id, fn) { $(id).addEventListener('click', () => runTask(fn)); }
function normalise(text) { return (text || '').replace(/\r\n?/g, '\n'); }
function basename(path) { return path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path; }
function isDirty(doc) { return !!doc && (!!doc.diskMissing || !doc.state.doc.eq(doc.savedDoc)); }
function dirtyDocuments() { return [...state.documents.values()].filter(isDirty); }
function activeDocument() { return state.documents.get(state.activePath); }
function documentText(doc) {
  if (doc.textSnapshotDoc !== doc.state.doc) { doc.textSnapshotDoc = doc.state.doc; doc.textSnapshot = doc.state.doc.toString(); }
  return doc.textSnapshot;
}
function projectIsAvailable() { return !!state.meta?.project && (!state.meta.projectStatus || state.meta.projectStatus.status === 'available'); }
function assertProjectAvailable() {
  if (!projectIsAvailable()) throw new Error(state.meta?.projectStatus?.message || t('プロジェクトの場所を確認できません．フォルダーを選び直してください．'));
}
function showProjectStatusNotice() {
  const message = state.meta?.project && !projectIsAvailable() ? state.meta.projectStatus?.message || '' : '';
  if (!message && state.projectStatusNotice && $('error-text').textContent === state.projectStatusNotice) clearError();
  if (message && message !== state.projectStatusNotice && !state.homeVisible) showError(new Error(message), { label: t('プロジェクト'), run: showHome });
  state.projectStatusNotice = message;
}
function adoptProjectName(project) {
  const previous=state.meta?.project;
  if (!project?.identity || previous?.identity!==project.identity || previous.root===project.root) return;
  const old=previous.root;
  previous.root=project.root;tabProject=project.root;
  try { sessionStorage.setItem(tabWorkspaceKey,project.root); } catch { /* optional */ }
  if (viewer.lastRequest?.projectRoot===old) viewer.lastRequest.projectRoot=project.root;
  if (assetPreview.projectRoot===old) assetPreview.projectRoot=project.root;
  navigationHistory?.mapEntries(entry=>{if(entry.projectRoot===old)entry.projectRoot=project.root;return entry;});
  for (const prefix of ['session:','drafts:']) sessionStore.renameKey(prefix+old,prefix+project.root);
  renderWorkspaceView();
}
async function renameProject(path) {
  if (!path || state.operation || state.closed) return;
  const {renameProjectDialog}=await loadFeature('manuscript-actions',()=>import('./manuscript-actions.js'));
  let focusPath = path;
  await renameProjectDialog(path,async name=>{
    setOperation('renaming-project');
    try {
      syncDrafts();persistSession();await sessionStore.flush();
      const result=await api('/api/project/rename',{method:'POST',body:{path,name},timeout:0});
      focusPath = result.root;
      if (lastProject === path) lastProject = result.root;
      adoptProjectName(result.state.project);
      await applyMeta(result.state,false);
      try { localStorage.setItem('local-tex-editor-project-rename',JSON.stringify([result.oldRoot,result.root,Date.now()])); } catch {}
    } finally { setOperation(''); }
  });
  if (state.homeVisible) {
    const card = [...document.querySelectorAll('.project-home-card')].find(item => item.dataset.projectPath === focusPath);
    card?.querySelector('[data-action="rename"]')?.focus();
  }
}

function applyProjectStatuses(meta, sequence = ++state.statusRequestSequence) {
  if (!state.meta || sequence < state.statusAppliedSequence) return false;
  state.statusAppliedSequence = sequence;
  adoptProjectName(meta.project);
  const availableBefore = projectIsAvailable();
  state.meta.recentProjects = meta.recentProjects || [];
  if (meta.recentProjectStatuses) state.meta.recentProjectStatuses = meta.recentProjectStatuses;
  if (meta.project?.root === state.meta.project?.root) state.meta.projectStatus = meta.projectStatus || null;
  if (state.homeVisible && state.meta.project && !meta.project) {
    const root = state.meta.project.root;
    state.meta.projectStatus = meta.recentProjectStatuses?.find(item => item.path === root) || state.meta.projectStatus;
  }
  renderRecent(); renderControls();
  if (availableBefore !== projectIsAvailable()) scheduleAutoSave();
  return true;
}
async function refreshProjectStatuses() {
  const generation = state.projectGeneration, entriesVersion = state.projectEntriesVersion;
  const sequence = ++state.statusRequestSequence;
  const meta = await api('/api/state');
  if (generation === state.projectGeneration && applyProjectStatuses(meta, sequence)) {
    if (meta.project?.root === state.meta?.project?.root && entriesVersion === state.projectEntriesVersion) applyProjectListing(meta.project);
    if (!state.homeVisible) await refreshOpenDocuments({ force: true });
  }
  return meta;
}
function fileDiskSignature(file) { return file ? JSON.stringify([file.kind, file.size, file.modifiedAt]) : 'missing'; }
function currentCompiledPDF() {
  const id = viewer.requestedBuildId || viewer.buildId;
  return (state.meta?.compiledPDFs || []).find(entry => entry.buildId === id) ||
    (state.previewPDF?.buildId === id ? state.previewPDF : null);
}
function compiledPDFFromBuild(build) {
  if (!build?.pdfReady || !build.pdfBuildId) return null;
  return (state.meta?.compiledPDFs || []).find(entry => entry.buildId === build.pdfBuildId) || {
    buildId: build.pdfBuildId, main: build.pdfMain || state.meta?.project?.main || '', name: '',
    sourceChanged: build.pdfSourceChanged ?? build.sourceChanged, synctexReady: build.synctexReady,
    markdownInputs: build.pdfMarkdownInputs,
  };
}
async function loadCompiledPDF(entry) {
  if (!entry || !state.meta?.project || state.closed) return;
  const generation = state.projectGeneration, previous = currentCompiledPDF();
  state.previewPDF = entry;
  const loading = viewer.load(entry.buildId, state.meta.project.root, entry.main);
  const requestGeneration = viewer.generation;
  updatePreviewNote(); renderControls();
  const loaded = await loading;
  if (generation !== state.projectGeneration || requestGeneration !== viewer.generation) return;
  if (!loaded && previous?.buildId === viewer.buildId) state.previewPDF = previous;
  updatePreviewNote(); renderControls();
}
async function openCompiledPDF(entry) {
  await navigate(async () => {
    setPreviewChoice('pdf'); setPreviewVisible(true); state.lastSurface = 'pdf';
    await loadCompiledPDF(entry); scheduleSession();
    await afterNavigationFrame();
  });
}
function renderCompiledPDFList() {
  if (!compiledPDFList) return 0;
  const options = { entries: state.meta?.compiledPDFs || [], activeBuildId: viewer.requestedBuildId || viewer.buildId,
    filter: $('file-filter').value.trim(), sort: state.preferences.fileSort };
  const signature = JSON.stringify([options, getLanguage(), !!state.operation, state.closed, state.externalProjectChanged, isRunning()]);
  if (signature !== compiledPDFRenderSignature) {
    compiledPDFRenderSignature = signature;
    compiledPDFVisibleCount = compiledPDFList.render(options);
  }
  return compiledPDFVisibleCount;
}
function sourceAffectsPDF(path, inputs = currentCompiledPDF()?.markdownInputs ?? state.build?.pdfMarkdownInputs) {
  if (!isMarkdown(path)) return true;
  if (!Array.isArray(inputs)) return true;
  const normalisePath = value => state.meta?.platform === 'windows' ? value.toLowerCase() : value;
  return inputs.some(input => normalisePath(input) === normalisePath(path));
}
function markPDFSourceChanged(path) {
  if (state.build) {
    if (!isMarkdown(path)) state.build.sourceChanged = true;
    if (state.build.pdfReady && sourceAffectsPDF(path, state.build.pdfMarkdownInputs)) state.build.pdfSourceChanged = true;
  }
  for (const entry of state.meta?.compiledPDFs || []) if (sourceAffectsPDF(path, entry.markdownInputs)) entry.sourceChanged = true;
  if (state.previewPDF && sourceAffectsPDF(path, state.previewPDF.markdownInputs)) state.previewPDF.sourceChanged = true;
}
function currentCompileTarget() {
  const doc = activeDocument();
  const fallback = state.meta?.project?.main || '';
  if (!doc || state.homeVisible) return '';
  if (doc.compileDoc !== doc.state.doc || doc.compileFallback !== fallback) {
    doc.compileDoc = doc.state.doc; doc.compileFallback = fallback;
    doc.compileMain = compileTarget(doc.path, doc.state.doc.toString(), fallback);
  }
  return doc.compileMain;
}
function updateDocumentPreview({ immediate = false } = {}) {
  syncBibliographies();
  const doc = activeDocument();
  const editingMarkdown = !!doc && isMarkdown(doc.path);
  if (editingMarkdown) state.lastMarkdownPath = doc.path;
  const markdownDocument = (editingMarkdown ? doc : state.documents.get(state.lastMarkdownPath)) || [...state.documents.values()].find(item => isMarkdown(item.path));
  state.lastMarkdownPath = markdownDocument?.path || '';
  const useMarkdown = state.previewChoice === 'markdown' || (state.previewChoice === 'auto' && editingMarkdown);
  const changed = state.previewMode !== (useMarkdown ? 'markdown' : 'pdf');
  state.previewMode = useMarkdown ? 'markdown' : 'pdf';
  $('pdf-preview').hidden = useMarkdown;
  for (const select of document.querySelectorAll('[data-preview-choice]')) select.value = state.previewChoice;
  $('pdf-pane').setAttribute('aria-label', useMarkdown ? t("Markdown のプレビュー") : t("PDF のプレビュー"));
  $('show-preview').textContent = useMarkdown ? t("プレビュー") : 'PDF';
  $('splitter').setAttribute('aria-label', t("編集画面とプレビューの幅を変更"));
  if (useMarkdown && !state.preferences.panelLayout.previewVisible) {
    $('markdown-preview-panel').hidden = true;
    markdownPreview?.hide();
    return;
  }
  if (useMarkdown) {
    if (!markdownPreview) {
      runTask(async () => { await loadMarkdownRuntime(); updateDocumentPreview({ immediate: true }); });
      return;
    }
    $('markdown-preview-panel').hidden = false;
    if (changed) viewer.search.close(false);
    const path = markdownDocument?.path || '';
    $('markdown-document-name').textContent = path || t("Markdown ファイルを開いてください");
    $('markdown-document-name').title = path;
    markdownPreview.update(markdownDocument ? documentText(markdownDocument) : '', { path, projectRoot: state.meta?.project?.root, immediate });
    markdownPreview.show();
  } else {
    if (changed) { markdownPreview?.hide(); requestAnimationFrame(() => viewer.refreshLayout()); }
    $('markdown-preview-panel').hidden = true;
  }
}
function setPreviewChoice(value) {
  state.previewChoice = ['auto', 'pdf', 'markdown'].includes(value) ? value : 'auto';
  updateDocumentPreview({ immediate: true });
  renderControls(); scheduleSession();
}
function pauseMarkdownScrollSync() {
  markdownScrollPaused = true;
  const sequence = ++markdownScrollPauseSequence;
  cancelAnimationFrame(markdownScrollFrame); markdownScrollFrame = 0;
  // Let CodeMirror finish restoring the document or moving its cursor before
  // following later scrolls made by the user.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (sequence === markdownScrollPauseSequence) markdownScrollPaused = false;
  }));
}
function scheduleMarkdownScrollSync() {
  if (markdownScrollFrame || markdownScrollPaused || !state.preferences.markdownScrollSync) return;
  markdownScrollFrame = requestAnimationFrame(() => {
    markdownScrollFrame = 0;
    const view = state.editor;
    const doc = activeDocument();
    if (markdownScrollPaused || state.closed || !view || !doc || !isMarkdown(doc.path) ||
        !state.preferences.markdownScrollSync || state.previewMode !== 'markdown' ||
        !view.scrollDOM.clientHeight || editorSlots[state.activePane].host.hidden) return;
    const height = Math.max(0, view.scrollDOM.getBoundingClientRect().top + view.scrollDOM.clientTop - view.documentTop);
    const block = view.lineBlockAtHeight(height);
    const first = view.state.doc.lineAt(block.from).number;
    const last = view.state.doc.lineAt(block.to).number;
    const fraction = block.height > 0 ? Math.min(1, Math.max(0, (height - block.top) / block.height)) : 0;
    markdownPreview.syncSourceLine(first + fraction * (last - first + 1), {
      path: doc.path, projectRoot: state.meta?.project?.root,
      atStart: view.scrollDOM.scrollTop <= 2,
      atEnd: view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight - view.scrollDOM.scrollTop <= 2,
    });
  });
}
function applyMarkdownScrollSync(enabled) {
  state.preferences.markdownScrollSync = enabled;
  $('markdown-scroll-sync').checked = enabled;
  markdownPreview?.setScrollSync(enabled);
  if (!enabled) { cancelAnimationFrame(markdownScrollFrame); markdownScrollFrame = 0; }
}
function scrollSourceWithMarkdown(position) {
  if (!state.preferences.markdownScrollSync || state.closed || state.operation || position.projectRoot !== state.meta?.project?.root) return;
  const candidates = visibleEditorSlots(position.path);
  const slot = candidates.find(([name]) => name === state.activePane)?.[1] || candidates[0]?.[1];
  if (!slot?.view || (slot.rich && !slot.richHost.hidden)) return;
  const view = slot.view;
  const sourceLine = Math.max(1, Math.min(view.state.doc.lines, position.sourceLine));
  const line = view.state.doc.line(Math.floor(sourceLine));
  const block = view.lineBlockAt(line.from);
  const firstLine = view.state.doc.lineAt(block.from).number;
  const lastLine = view.state.doc.lineAt(block.to).number;
  pauseMarkdownScrollSync();
  const offset = view.documentTop - view.scrollDOM.getBoundingClientRect().top - view.scrollDOM.clientTop;
  const target = view.scrollDOM.scrollTop + offset + block.top + (sourceLine - firstLine) / (lastLine - firstLine + 1) * block.height;
  view.scrollDOM.scrollTop = position.atStart ? 0 : position.atEnd ? view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight : Math.max(0, target);
  state.lastSurface = 'markdown'; scheduleSession();
}
function fileKind(file) { return file?.kind || 'text'; }
function rememberTab(path) { if (!state.tabOrder.includes(path)) state.tabOrder.push(path); }
function rememberEditorPosition() {
  if (state.homeVisible) return;
  for (const [, slot] of visibleEditorSlots()) {
    const doc = state.documents.get(slot.path);
    if (doc) { doc.scrollTop = slot.view.scrollDOM.scrollTop; if (slot.rich) doc.richScrollTop = slot.richHost.scrollTop; }
  }
}
function updateTreeSelection() {
  for (const [path, button] of state.treeButtons) {
    const selected = path === state.activePath;
    button.classList.toggle('active', selected); button.setAttribute('aria-current', selected ? 'true' : 'false');
    if (selected) for (let folder = button.closest('details'); folder; folder = folder.parentElement?.closest('details')) folder.open = true;
  }
}
function isRunning() { return state.build?.status === 'running'; }

function setOperation(operation) {
  if (state.resetDetected) operation = 'reset';
  state.operation = operation;
  if (operation) { editorContextMenu?.close(); fileTreeDrag?.cancel(); }
  for (const doc of state.documents.values()) applyDocumentTransaction(doc, doc.state.update({ effects: readOnly.reconfigure([EditorState.readOnly.of(!!operation), EditorView.editable.of(!operation)]) }));
  renderControls();
  if (!operation) {
    scheduleAutoSave();
    if (state.heartbeatPending) runTask(heartbeat);
  }
}

function updateCursor() {
  markdownEditing?.update();
  const view = state.editor;
  if (!view || !activeDocument()) { $('cursor-status').textContent = ''; $('document-encoding').textContent = ''; delete $('editor').dataset.path; delete $('editor').dataset.line; delete $('editor').dataset.column; return; }
  const head = view.state.selection.main.head;
  const line = view.state.doc.lineAt(head);
  $('cursor-status').textContent = t("{value0} 行，{value1} 列", { value0: line.number, value1: head - line.from + 1 });
  const host = editorSlots[state.activePane].host;
  host.dataset.path = state.activePath; host.dataset.line = String(line.number); host.dataset.column = String(head - line.from + 1);
  const doc = activeDocument();
  $('document-encoding').textContent = `UTF-8 · ${doc?.lineEnding === 'crlf' ? 'CRLF' : 'LF'}`;
  updateOutlinePosition(); scheduleSession();
}

function completionExtension(path) {
  const enabled = state.preferences.texCompletion && /\.(tex|sty|cls|ltx)$/i.test(path);
  return autocompletion({
    override: enabled ? [createTeXCompletionSource(() => state.completionItems)] : [],
    activateOnTyping: !!enabled && state.preferences.automaticCompletion,
  });
}
function applyCompletionSettings() {
  for (const [, slot] of visibleEditorSlots()) closeCompletion(slot.view);
  for (const doc of state.documents.values()) applyDocumentTransaction(doc, doc.state.update({ effects: editorCompletion.reconfigure(completionExtension(doc.path)) }));
}

const bibLanguage = StreamLanguage.define({
  startState: () => ({ quoted:false, depth:0, quoteDepth:0, value:false }),
  token(stream, parserState) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^@[A-Za-z]+\s*[{(]/, false) && (stream.sol() || !parserState.quoted)) {
      parserState.quoted = parserState.value = false;
      parserState.depth = 0;
    }
    if (parserState.quoted) {
      while (!stream.eol()) {
        const c = stream.next();
        if (c === '\\') stream.next();
        else if (c === '{') parserState.depth++;
        else if (c === '}' && parserState.depth > parserState.quoteDepth) parserState.depth--;
        else if (c === '"' && parserState.depth === parserState.quoteDepth) { parserState.quoted = false; break; }
      }
      return 'string';
    }
    if (stream.match(/^@[A-Za-z]+/)) { parserState.value = false; return 'keyword'; }
    if (stream.match(/^%.*/)) return 'comment';
    if (stream.match(/^[A-Za-z][A-Za-z0-9_-]*(?=\s*=)/)) return 'propertyName';
    if (stream.match(/^\d+/)) { parserState.value = false; return 'number'; }
    if ((parserState.depth <= 1 && stream.eat('=')) || stream.eat('#')) { parserState.value = true; return 'punctuation'; }
    if (parserState.value && stream.eat('"')) {
      parserState.value = false;
      parserState.quoted = true;
      parserState.quoteDepth = parserState.depth;
      return 'string';
    }
    parserState.value = false;
    if (stream.eat('\\')) { stream.next(); return null; }
    if (stream.eat('{')) { parserState.depth++; return 'punctuation'; }
    if (stream.eat('}')) { parserState.depth = Math.max(0, parserState.depth - 1); return 'punctuation'; }
    if (stream.match(/^[{}(),=]/)) return 'punctuation';
    stream.next();
    return null;
  },
});

function documentPathExtension(path) {
  const extension = path.split('.').pop().toLowerCase();
  const language = isMarkdown(path) ? markdownRuntime.markdown() : extension === 'bib' ? bibLanguage : /^(tex|sty|cls|ltx|def|bst)$/.test(extension) ? StreamLanguage.define(stex) : programModes?.programLanguage(path) || [];
  return [sourceFolding(path), language, EditorView.updateListener.of(update => receiveEditorUpdate(update, path))];
}
function makeEditorState(path, content) {
  return EditorState.create({ doc: normalise(content), extensions: [
    basicSetup,
    editorDocumentPath.of(documentPathExtension(path)),
    sourceSearch(),
    editorTheme.of(themeExtension()),
    lineFlashField,
    EditorView.lineWrapping,
    scrollPastEnd(),
    readOnly.of([EditorState.readOnly.of(false), EditorView.editable.of(true)]),
    editorLanguage.of(editorLanguageExtension()),
    completionPresentation(),
    editorCompletion.of(completionExtension(path)),
    EditorView.domEventHandlers({ mousedown(event, view) {
      if (!(event.ctrlKey || event.metaKey) || event.button !== 0 || view.composing) return false;
      const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (position == null) return false;
      activateEditorPane(slotForView(view)); event.preventDefault(); view.dispatch({ selection: { anchor: position } }); runTask(() => navigate(() => syncForward(position))); return true;
    }, paste(event, view) {
      activateEditorPane(slotForView(view)); return insertTools?.handlePaste(event) || false;
    }, drop(event, view) {
      activateEditorPane(slotForView(view)); return insertTools?.handleDrop(event) || false;
    }, dragover(event) {
      if ([...(event.dataTransfer?.types || [])].includes('Files')) { event.preventDefault(); return true; } return false;
    } }),
    keymap.of([indentWithTab]),
    Prec.highest(keymap.of([
      { key: 'Mod-Shift-z', run: redo, preventDefault: true },
      { key: 'Mod-Shift-f', run: () => { projectSearch?.open(); return true; } },
      { key: 'Mod-s', run: view => { if (view.composing) return false; runTask(saveCurrent); return true; } },
      { key: 'Mod-Shift-s', run: view => { if (view.composing) return false; runTask(saveEveryDocument); return true; } },
      { key: 'Mod-Enter', run: view => { if (view.composing) return false; runTask(startBuild); return true; } },
    ])),
  ] });
}

function makeDocument(file) {
  const editorState = makeEditorState(file.path, file.content);
  return { path: file.path, revision: file.revision, lineEnding: file.lineEnding || 'lf', state: editorState, savedDoc: editorState.doc, saving: null, conflict: null, diskMissing: !!file.missing,
    diskSignature: fileDiskSignature(file.entry || state.meta?.project?.files?.find(entry => entry.path === file.path)), draftId: crypto.randomUUID(), visited: false };
}

function slotForView(view) { return Object.entries(editorSlots).find(([, slot]) => slot.view === view)?.[0]; }
function visibleEditorSlots(path = null) { return Object.entries(editorSlots).filter(([name, slot]) => slot.view && (!path || slot.path === path) && (name === 'primary' || state.splitEditors)); }
function editorMode(name = state.activePane) {
  return isMarkdown(editorSlots[name]?.path) && state.preferences.markdownEditorModes[name] !== 'source' ? 'rich' : 'source';
}
function activeRichEditor() { return editorMode() === 'rich' ? editorSlots[state.activePane].rich : null; }
function focusEditorSlot(name = state.activePane) {
  const slot = editorSlots[name];
  if (editorMode(name) === 'rich' && slot.rich) slot.rich.focus(); else slot?.view?.focus();
}
function previewContext() { return isMarkdown(state.activePath) ? editorMode() === 'rich' ? 'rich' : 'markdown' : 'source'; }
function markdownPreviewOnScreen() {
  return state.previewMode === 'markdown' && state.preferences.panelLayout.previewVisible &&
    (!matchMedia('(max-width: 900px)').matches || $('app-shell').classList.contains('preview-mode'));
}
function updateMarkdownPreviewButton() {
  const visible = markdownPreviewOnScreen();
  $('compile-label').textContent = t(visible ? 'プレビューを閉じる' : 'プレビューを表示');
  $('compile-button').title = $('compile-label').textContent;
  $('compile-button').setAttribute('aria-pressed',String(visible));
}
function updatePreviewVisibilityControls() {
  const visible = state.preferences.panelLayout.previewVisible;
  if (isMarkdown(activeDocument()?.path)) updateMarkdownPreviewButton();
  const button = $('toggle-preview');
  button.setAttribute('aria-pressed', String(visible));
  button.setAttribute('aria-label', t(visible ? 'プレビューを閉じる' : 'プレビューを表示'));
  button.title = t(visible ? 'プレビューを閉じる' : 'プレビューを表示');
}
function applyPreviewVisibility() {
  const context = previewContext();
  const key=context==='rich' ? JSON.stringify([context,state.projectGeneration,state.activePane,state.activePath]) : context;
  if (state.previewContext !== key) {
    state.previewContext = key;
    panelLayout.setPreviewVisible(context==='rich' ? false : state.preferences.previewVisibility[context]);
    if (!state.preferences.panelLayout.previewVisible) switchView(false);
    updateDocumentPreview();
  }
  updatePreviewVisibilityControls();
}
function setPreviewVisible(visible) {
  if (previewContext() !== 'rich') state.preferences.previewVisibility[previewContext()] = !!visible;
  panelLayout.setPreviewVisible(visible);
  if (!visible) switchView(false);
  else if (matchMedia('(max-width: 900px)').matches) switchView(true);
  else requestAnimationFrame(() => viewer.refreshLayout());
  updateDocumentPreview(); updatePreviewVisibilityControls(); savePreferences(150);
}
function updateEditorModeControls() {
  const available = !!activeDocument() && isMarkdown(state.activePath);
  $('markdown-editor-mode-label').hidden = !available;
  $('markdown-editor-mode').value = editorMode();
  $('markdown-editor-mode').disabled = !!state.operation || state.closed;
  $('markdown-scroll-sync').closest('label').hidden = editorMode() === 'rich';
  for (const [name, slot] of Object.entries(editorSlots)) {
    const rich = editorMode(name) === 'rich' && !!slot.rich;
    if (!rich) slot.rich?.find?.close();
    slot.richHost.hidden = !rich;
    if (slot.view) slot.host.hidden = rich;
    slot.element.dataset.editorMode = rich ? 'rich' : 'source';
    slot.rich?.setReadOnly(!!state.operation || state.closed);
  }
}
function synchronizeRichSelection(name, selection) {
  const slot = editorSlots[name];
  if (state.synchronizingEditors || !slot?.view || editorMode(name) !== 'rich' || !selection) return;
  const current = slot.view.state.selection.main;
  const length = slot.view.state.doc.length;
  const anchor = Math.max(0, Math.min(length, selection.anchor));
  const head = Math.max(0, Math.min(length, selection.head));
  if (current.anchor !== anchor || current.head !== head) slot.view.dispatch({ selection: { anchor, head }, annotations: Transaction.addToHistory.of(false) });
  if (name === state.activePane) updateCursor();
}
function anyEditorComposing() {
  return visibleEditorSlots().some(([name, slot]) => editorMode(name) === 'rich' ? slot.rich?.composing : slot.view.compositionStarted);
}
function ensureRichEditor(slot, name) {
  if (!slot.view || !isMarkdown(slot.path) || editorMode(name) !== 'rich') return;
  const properties = { text: slot.view.state.doc.toString(), path: slot.path, projectRoot: state.meta?.project?.root };
  if (slot.rich) { slot.rich.setDocument(properties); return; }
  slot.rich = new markdownRuntime.MarkdownRichEditor({ host: slot.richHost, ...properties, token,
    onInsertTable: selectToken => openWritingTool(()=>insertTools.openTable('',selectToken)),
    onInsertImage: selectToken => openWritingTool(()=>insertTools.openImage(null,selectToken)),
    zoom: {
      getSize: () => state.preferences.editorFontSize,
      isActive: () => editorMode(name) === 'rich' && !!state.documents.get(slot.path) && !state.closed && !state.homeVisible,
      isComposing: anyEditorComposing,
      onSize: (size, origin) => { if (applyEditorFontSize(size, origin, name)) savePreferences(650); },
    },
    onFocus: () => { state.lastSurface = 'source'; activateEditorPane(name); },
    onChange: ({ text, changes, beforeText, userEvent, selection }) => {
      const doc = state.documents.get(slot.path);
      if (!doc || !slot.view || state.closed || state.operation) return;
      if (slot.view.state.doc.toString() !== beforeText) { slot.rich.setText(slot.view.state.doc.toString()); return; }
      const event = userEvent || 'input.type';
      applyDocumentTransaction(doc, slot.view.state.update({ changes, selection, userEvent: event,
        annotations: ['input.format', 'input.insert', 'input.paste'].includes(event) ? isolateHistory.of('full') : undefined }));
      if (slot.view.state.doc.toString() !== text) slot.rich.setText(slot.view.state.doc.toString());
    },
    onSelectionChange: selection => synchronizeRichSelection(name, selection),
    onStateChange: () => { if (name === state.activePane && editorMode(name) === 'rich') markdownEditing?.update(); },
    onUndo: () => applyRichHistory(slot, undo), onRedo: () => applyRichHistory(slot, redo),
    onFind: () => { activateEditorPane(name); slot.rich?.openFind(); },
    onPaste: event => { activateEditorPane(name); return insertTools?.handlePaste(event) || false; },
    onDrop: event => { activateEditorPane(name); return insertTools?.handleDrop(event) || false; },
    onOpenFile: (path, options = {}) => openMarkdownLink(path, options, name),
    onError: showError,
  });
  const selection = slot.view.state.selection.main;
  slot.rich.selectSource(selection.anchor, selection.head);
}
function applyRichHistory(slot, command) {
  const changed = command(slot.view);
  if (changed) {
    const { anchor, head } = slot.view.state.selection.main;
    slot.rich?.focus();
    slot.rich?.selectSource(anchor, head, { scrollIntoView: true });
  }
  return changed;
}
function setMarkdownEditorMode(mode, name = state.activePane, { focus = true, persist = true } = {}) {
  const slot = editorSlots[name];
  if (!slot?.view || !isMarkdown(slot.path)) return;
  if (focus) {
    slot.restoreSequence = (slot.restoreSequence || 0) + 1;
    slot.modeChoiceRevision = (slot.modeChoiceRevision || 0) + 1;
  }
  const next = mode === 'source' ? 'source' : 'rich';
  if (editorMode(name) === 'rich' && slot.rich) synchronizeRichSelection(name, slot.rich.sourceSelection());
  state.preferences.markdownEditorModes[name] = next;
  ensureRichEditor(slot, name);
  updateEditorModeControls(); markdownEditing?.update();
  if (name === state.activePane) applyPreviewVisibility();
  panelLayout.refresh();
  const selection = slot.view.state.selection.main;
  if (focus) focusEditorSlot(name);
  if (next === 'rich') slot.rich.selectSource(selection.anchor, selection.head, { scrollIntoView: focus });
  else if (focus) slot.view.dispatch({ effects: EditorView.scrollIntoView(selection.head, { y: 'nearest' }) });
  if (persist) { savePreferences(150); scheduleSession(); }
}
async function openMarkdownLink(path, { fragment } = {}, pane = state.activePane) {
  return runTask(() => navigate(async () => {
    await openFile(path, { pane });
    const doc = activeDocument();
    if (doc?.path === path && isMarkdown(path) && fragment) {
      const counts = new Map();
      const heading = markdownRuntime.extractMarkdownOutline(documentText(doc)).find(item => {
        const slug = item.title.toLowerCase().trim().replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, '').replace(/\s/g, '-') || 'section';
        const count = counts.get(slug) || 0; counts.set(slug, count + 1);
        return (count ? `${slug}-${count}` : slug) === fragment;
      });
      if (heading) await goToSource(path, heading.line);
    }
    await afterNavigationFrame();
  }));
}

function activateEditorPane(name, focus = false) {
  const slot = editorSlots[name];
  if (!slot?.view || !state.documents.has(slot.path) || (name === 'secondary' && !state.splitEditors)) return;
  state.activePane = name; state.editor = slot.view; state.activePath = slot.path;
  const doc = state.documents.get(slot.path); doc.state = slot.view.state;
  for (const [key, item] of Object.entries(editorSlots)) item.element.classList.toggle('active', key === name);
  $('active-filename').textContent = doc.path; $('active-filename').title = doc.path;
  renderTabs(); updateTreeSelection(); updateDocumentIndicators(doc); updateCursor(); renderOutline();
  updateDocumentPreview(); renderControls(); applyPreviewVisibility();
  if (focus) focusEditorSlot(name);
  if (!state.homeVisible) document.title = `${isDirty(doc) ? '● ' : ''}${basename(doc.path)} — Local TeX Web Editor`;
}

function synchronizeEditorViews(doc, origin, changes = null) {
  if (state.synchronizingEditors) return;
  state.synchronizingEditors = true;
  try {
    for (const [, slot] of visibleEditorSlots(doc.path)) {
      slot.rich?.setText(doc.state.doc.toString(), changes);
      if (slot.view === origin) continue;
      const view = slot.view;
      const top = view.scrollDOM.scrollTop, left = view.scrollDOM.scrollLeft;
      const next = stateForOtherView(doc.state, view.state.selection, changes);
      view.setState(next);
      view.scrollDOM.scrollTop = top; view.scrollDOM.scrollLeft = left;
      view.requestMeasure({ read: () => ({ top, left }), write: position => {
        if (slot.view === view && slot.path === doc.path) { view.scrollDOM.scrollTop = position.top; view.scrollDOM.scrollLeft = position.left; }
      } });
    }
  } finally { state.synchronizingEditors = false; }
}

function applyDocumentTransaction(doc, transaction) {
  const current = visibleEditorSlots(doc.path).find(([, slot]) => slot.view.state === transaction.startState);
  if (current) current[1].view.update([transaction]);
  else {
    doc.state = transaction.state;
    synchronizeEditorViews(doc, null, transaction.changes);
    if (transaction.docChanged) { removedFilesNotice?.changed(doc,transaction.startState.doc,transaction.changes); mapSourcePositions(doc.path, transaction.changes); updateDocumentIndicators(doc); updatePreviewNote(); updateDocumentPreview(); queueDrafts(); scheduleAutoSave(); scheduleIndex(doc); }
  }
}

function mapSourcePositions(path, changes) {
  const mapPosition = value => changes.mapPos(Math.max(0, Math.min(changes.length, Number(value) || 0)));
  navigationHistory?.mapEntries?.(entry => entry.source?.path === path ? { ...entry, source: { ...entry.source, anchor: mapPosition(entry.source.anchor), head: mapPosition(entry.source.head) } } : entry);
}

function receiveEditorUpdate(update, path) {
  if (state.synchronizingEditors) return;
  const doc = state.documents.get(path);
  if (!doc) return;
  if (update.docChanged || update.selectionSet || update.view === state.editor || update.transactions.length) doc.state = update.state;
  if (update.docChanged || update.transactions.some(transaction => transaction.effects.length)) synchronizeEditorViews(doc, update.view, update.changes);
  if (update.docChanged) {
    removedFilesNotice?.changed(doc,update.startState.doc,update.changes);
    mapSourcePositions(path, update.changes);
    updateDocumentIndicators(doc); updatePreviewNote(); updateDocumentPreview(); queueDrafts(); scheduleAutoSave(); scheduleIndex(doc); }
  if ((update.selectionSet || update.docChanged) && update.view === state.editor) updateCursor();
  if ((update.docChanged || update.geometryChanged) && update.view === state.editor) scheduleMarkdownScrollSync();
}

function destroyEditorSlot(name) {
  const slot = editorSlots[name];
  slot.openSequence = (slot.openSequence || 0) + 1; slot.pendingPath = '';
  if (slot.view && state.documents.has(slot.path)) state.documents.get(slot.path).scrollTop = slot.view.scrollDOM.scrollTop;
  slot.cleanup?.(); slot.cleanup = null; slot.rich?.destroy(); slot.rich = null; slot.richHost.hidden = true;
  slot.view?.destroy(); slot.view = null; slot.path = ''; slot.host.replaceChildren();
}
function destroyEditors() {
  destroyEditorSlot('primary'); destroyEditorSlot('secondary');
  state.editor = null; state.editorZoomCleanup = null; state.activePane = 'primary'; state.splitEditors = false;
  updateSourceLayout();
}

function createEditorView(slot, name, editorState) {
  const view = new EditorView({ state: editorState, parent: slot.host });
  slot.view = view;
  view.dom.addEventListener('focusin', () => { if (slot.view === view) { state.lastSurface = 'source'; activateEditorPane(name); } });
  view.scrollDOM.addEventListener('scroll', () => {
    if (slot.view !== view) return;
    scheduleSession(); if (view === state.editor) scheduleMarkdownScrollSync();
  }, { passive: true });
  slot.cleanup = attachEditorZoom(view, {
    getSize: () => state.preferences.editorFontSize,
    isActive: () => slot.view === view && editorMode(name) !== 'rich' && !!state.documents.get(slot.path) && !state.closed && !state.homeVisible,
    isComposing: anyEditorComposing,
    onSize: (size, origin) => { if (applyEditorFontSize(size, origin, name)) savePreferences(650); },
  });
  return view;
}

function renderPaneSelectors(expandedSelect = null) {
  const files = state.meta?.project?.files || [];
  for (const slot of Object.values(editorSlots)) {
    const all = files.length <= 500 || slot.select === expandedSelect || slot.select === document.activeElement;
    const choices = [...new Set([...(all ? files.filter(file => fileKind(file) === 'text').map(file => file.path) : []), ...state.documents.keys()])];
    const signature = JSON.stringify(choices);
    if (slot.choices !== signature) {
      slot.select.replaceChildren();
      const options = document.createDocumentFragment();
      for (const path of choices) { const option = document.createElement('option'); option.value = path; option.textContent = path; options.append(option); }
      slot.select.append(options);
      slot.choices = signature;
    }
    slot.select.value = slot.path;
  }
}

function updateSourceLayout() {
  const container = $('source-workspace');
  container.classList.toggle('split', state.splitEditors);
  container.classList.toggle('stacked', state.splitEditors && container.clientWidth < 600);
  container.style.setProperty('--source-ratio', String(state.sourceRatio));
  editorSlots.primary.element.querySelector('.source-pane-heading').hidden = !state.splitEditors;
  editorSlots.secondary.element.hidden = !state.splitEditors;
  $('source-splitter').hidden = !state.splitEditors;
  $('source-splitter').setAttribute('aria-orientation', container.classList.contains('stacked') ? 'horizontal' : 'vertical');
  $('source-splitter').setAttribute('aria-valuemin', '20'); $('source-splitter').setAttribute('aria-valuemax', '80');
  $('source-splitter').setAttribute('aria-valuenow', String(Math.round(100 * state.sourceRatio / (1 + state.sourceRatio))));
  $('split-editors').setAttribute('aria-pressed', String(state.splitEditors));
  renderPaneSelectors();
}

async function toggleSplitEditors(enabled = !state.splitEditors) {
  if (state.operation || state.closed || !state.meta?.project) return;
  if (enabled) {
    if (!activeDocument()) return;
    const first = activeDocument();
    if (state.activePane !== 'primary') selectDocument(first, { pane: 'primary' });
    state.splitEditors = true; updateSourceLayout();
    const other = state.tabOrder.find(path => path !== first.path && state.documents.has(path)) || first.path;
    await openFile(other, { pane: 'secondary' });
  } else {
    rememberEditorPosition();
    destroyEditorSlot('secondary'); state.splitEditors = false;
    if (editorSlots.primary.view && state.documents.has(editorSlots.primary.path)) activateEditorPane('primary', true);
    else { state.activePane = 'primary'; state.editor = null; state.activePath = editorSlots.primary.path; }
    updateSourceLayout();
  }
  scheduleSession(); panelLayout.refresh();
}

function selectDocument(doc, { pane = state.activePane, focus = true, activate = true, position: requestedPosition = null } = {}) {
  if (pane === 'secondary' && !state.splitEditors) pane = 'primary';
  pauseMarkdownScrollSync(); rememberEditorPosition(); rememberTab(doc.path);
  const slot = editorSlots[pane];
  const sameDocument = slot.path === doc.path && slot.view;
  if (!sameDocument && slot.rich) { slot.rich.destroy(); slot.rich = null; slot.richHost.hidden = true; }
  const position = requestedPosition || (sameDocument ? { scrollTop: slot.view.scrollDOM.scrollTop, richScrollTop: slot.richHost.scrollTop, anchor: slot.view.state.selection.main.anchor, head: slot.view.state.selection.main.head }
    : (!doc.visited ? state.session?.positions?.[doc.path] : { scrollTop: doc.scrollTop || 0, richScrollTop: doc.richScrollTop || 0 }) || { scrollTop: 0 });
  doc.state = doc.state.update({ effects: readOnly.reconfigure([EditorState.readOnly.of(!!state.operation), EditorView.editable.of(!state.operation)]) }).state;
  let editorState = doc.state;
  if (position?.anchor != null) editorState = editorState.update({ selection: { anchor: Math.min(editorState.doc.length, Math.max(0, Number(position.anchor) || 0)), head: Math.min(editorState.doc.length, Math.max(0, Number(position.head) || 0)) } }).state;
  doc.visited = true; slot.path = doc.path;
  if (pane === 'primary') { assetPreview.hide(); $('editor').hidden = false; $('editor-empty').hidden = true; }
  if (slot.view) slot.view.setState(editorState); else createEditorView(slot, pane, editorState);
  doc.state = slot.view.state;
  ensureRichEditor(slot, pane);
  synchronizeEditorViews(doc, slot.view);
  if (requestedPosition && slot.rich && editorMode(pane) === 'rich') {
    const { anchor, head } = slot.view.state.selection.main;
    slot.rich.selectSource(anchor, head);
  }
  if (activate) activateEditorPane(pane, focus);
  else { renderTabs(); updateTreeSelection(); renderControls(); }
  const view = slot.view, restoreSequence = slot.restoreSequence = (slot.restoreSequence || 0) + 1;
  requestAnimationFrame(() => { if (slot.view === view && slot.path === doc.path && slot.restoreSequence === restoreSequence) {
    view.scrollDOM.scrollTop = Math.max(0, Number(position?.scrollTop) || 0);
    if (editorMode(pane) === 'rich' && slot.rich) slot.richHost.scrollTop = Math.max(0, Number(position?.richScrollTop) || 0);
  } });
  if ((/\.(tex|bib)$/i.test(doc.path) || isMarkdown(doc.path)) && doc.indexedDoc !== doc.state.doc) updateIndex(doc.path, doc.state.doc.toString());
  renderRecovery(); renderPaneSelectors(); scheduleSession(); updateDocumentPreview({ immediate: true });
}

async function openFile(path, { pane = state.activePane, focus = true } = {}) {
  return withActivity('ファイルを開いています…',() => openFileInPane(path,pane,focus));
}
async function openFileInPane(path, pane, focus) {
  if (state.operation || state.closed) return;
  const sequence = ++state.openSequence;
  const generation = state.projectGeneration;
  const file = state.meta?.project?.files?.find(item => item.path === path);
  if ((file && fileKind(file) !== 'text') || (pane === 'secondary' && !state.splitEditors)) pane = 'primary';
  const slot = editorSlots[pane];
  const paneSequence = slot.openSequence = (slot.openSequence || 0) + 1;
  slot.pendingPath = path;
  if (file && fileKind(file) !== 'text') { await selectAsset(file); return; }
  let doc = state.documents.get(path);
  if (!doc) {
    let promise = state.pendingFiles.get(path);
    if (!promise) {
      promise = readEditorFile(path).then(file => {
        if (generation !== state.projectGeneration || state.pendingFiles.get(path) !== promise) return null;
        const loaded = makeDocument(file);
        state.documents.set(path, loaded);
        return loaded;
      }).finally(() => { if (state.pendingFiles.get(path) === promise) state.pendingFiles.delete(path); });
      state.pendingFiles.set(path, promise);
    }
    try { doc = await promise; }
    catch (error) { if (generation !== state.projectGeneration) return; throw error; }
  }
  if (doc && generation === state.projectGeneration && paneSequence === slot.openSequence && !state.operation && !state.closed) {
    slot.pendingPath = '';
    selectDocument(doc, { pane, focus: focus && sequence === state.openSequence, activate: state.activePane === pane || sequence === state.openSequence });
  }
}

async function selectAsset(file) {
  rememberEditorPosition(); rememberTab(file.path);
  destroyEditorSlot('primary'); editorSlots.primary.path = file.path; state.activePane = 'primary'; state.editor = null;
  for (const [name, slot] of Object.entries(editorSlots)) slot.element.classList.toggle('active', name === 'primary');
  const asset = state.assets.get(file.path) || {};
  Object.assign(asset, file);
  state.assets.set(file.path, asset); state.activePath = file.path;
  $('editor').hidden = true; $('editor-empty').hidden = true; $('conflict-banner').hidden = true;
  $('active-filename').textContent = file.path; $('active-filename').title = file.path;
  $('save-status').textContent = ''; $('save-status').classList.remove('dirty', 'error');
  renderTabs(); updateTreeSelection(); renderControls(); updateCursor(); renderOutline(); scheduleSession();
  if (!state.homeVisible) document.title = `${basename(file.path)} — Local TeX Web Editor`;
  updateDocumentPreview();
  applyPreviewVisibility();
  await assetPreview.show(asset, state.meta.project.root);
}

function renderTabs() {
  const container = $('editor-tabs');
  const scroll = container.scrollLeft;
  container.replaceChildren();
  state.tabElements.clear();
  for (const path of state.tabOrder) {
    const doc = state.documents.get(path);
    const file = doc || state.assets.get(path) || state.meta?.project?.files?.find(file => file.path === path);
    if (!file) continue;
    const tab = document.createElement('div');
    tab.className = `editor-tab${state.activePath === path ? ' active' : ''}`;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'tab-select'; button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(state.activePath === path));
    button.dataset.path = path; button.title = path; button.disabled = !!state.operation;
    const name = document.createElement('span'); name.textContent = basename(path);
    const dirty = document.createElement('span'); dirty.className = 'tab-dirty'; dirty.hidden = !isDirty(doc); dirty.setAttribute('aria-label', t("未保存"));
    button.append(name, dirty);
    button.addEventListener('click', () => runTask(() => openFile(path)));
    tab.draggable = true;
    tab.addEventListener('dragstart', event => {
      if (state.operation) { event.preventDefault(); return; }
      draggedTabPath = path; tab.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', path);
    });
    tab.addEventListener('dragover', event => { if (draggedTabPath && draggedTabPath !== path) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; tab.classList.add('drop-before'); } });
    tab.addEventListener('dragleave', () => tab.classList.remove('drop-before'));
    tab.addEventListener('drop', event => {
      if (!draggedTabPath || draggedTabPath === path) return;
      event.preventDefault();
      const moved = draggedTabPath; draggedTabPath = '';
      state.tabOrder = state.tabOrder.filter(item => item !== moved);
      state.tabOrder.splice(state.tabOrder.indexOf(path), 0, moved);
      renderTabs(); scheduleSession();
    });
    tab.addEventListener('dragend', () => { draggedTabPath = ''; for (const element of container.children) element.classList.remove('dragging', 'drop-before'); });
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'icon-button tab-close'; close.textContent = '×';
    close.setAttribute('aria-label', t("{value0} を閉じる", { value0: path })); close.disabled = !!state.operation;
    close.addEventListener('click', () => runTask(() => doc ? closeDocument(doc) : removeOpenFile(path)));
    tab.append(button, close); container.append(tab);
    state.tabElements.set(path, { tab, button, dirty, close });
  }
  container.scrollLeft = scroll;
}

const treePageSizes = new Map();
let treePageContext = '';
function renderTree() {
  const project = state.meta?.project;
  const filter = $('file-filter').value.trim().toLocaleLowerCase();
  const context = JSON.stringify([project?.root || '', filter]);
  if (context !== treePageContext) { treePageContext = context; treePageSizes.clear(); }
  const tree = buildFileTree(project, { sort: state.preferences.fileSort, filter, locale: getLanguage(), fileOrder: state.fileOrder });
  $('file-sort').value = state.preferences.fileSort;
  const treeElement = $('file-tree'); const scroll = treeElement.scrollTop;
  const focused = treeElement.contains(document.activeElement) ? document.activeElement.closest('[data-path]') : null;
  const focusedPath = focused?.dataset.path;
  const focusedFolder = focused?.classList.contains('tree-directory');
  const focusedCompiled = treeElement.contains(document.activeElement) ? document.activeElement.closest('.compiled-pdf-button')?.dataset.buildId : '';
  const dateFormat = new Intl.DateTimeFormat(getLanguage(), { dateStyle: 'medium', timeStyle: 'medium' });
  const entryTitle = entry => {
    const time = fileModificationTime(entry.modifiedAt);
    return time === null ? entry.path : `${entry.path}\n${t('更新日時: {value0}', { value0: dateFormat.format(time) })}`;
  };
  $('file-count').textContent = String((project?.files?.length || 0) + (state.meta?.compiledPDFs?.length || 0));
  treeElement.replaceChildren(); state.treeButtons.clear();
  const compiledCount = renderCompiledPDFList();
  if (!tree.files.length && !tree.directories.length && !compiledCount) {
    const empty = document.createElement('p'); empty.className = 'tree-empty';
    empty.textContent = filter ? t("一致するファイルやフォルダーがありません．") : t("ファイルがありません．＋ からテキストファイルを作成できます．");
    treeElement.append(empty);
    if (compiledPDFList) treeElement.append(compiledPDFList.element);
    if (focusedPath || focusedCompiled) treeElement.focus({ preventScroll: true }); return;
  }
  function appendNode(node, parent) {
    const list = document.createElement('ul'); list.className = 'tree-list'; parent.append(list);
    function folderItem(child) {
      const item = document.createElement('li'); const details = document.createElement('details'); details.className = 'tree-directory';
      const { path, name } = child;
      details.dataset.testid = 'tree-folder'; details.dataset.path = path;
      details.open = !!filter || (state.directoryState.has(path) ? state.directoryState.get(path) : state.activePath.startsWith(path + '/'));
      const summary = document.createElement('summary'); summary.setAttribute('aria-label', t("{value0} フォルダー", { value0: path }));
      summary.draggable = true;
      summary.title = entryTitle(child); summary.dataset.modifiedAt = child.modifiedAt || '';
      summary.setAttribute('aria-haspopup', 'menu'); summary.setAttribute('aria-keyshortcuts', 'Shift+F10 F2 Delete Alt+ArrowUp Alt+ArrowDown');
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.classList.add('button-icon', 'folder-icon'); icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true');
      const outline = document.createElementNS('http://www.w3.org/2000/svg', 'path'); outline.setAttribute('d', 'M2 6h7l2 2h11v12H2ZM2 6V4h7l2 2h9v2'); icon.append(outline);
      const label = document.createElement('span'); label.className = 'folder-name'; label.textContent = name;
      summary.append(icon, label); details.append(summary);
      let populated = false;
      const populate = () => {
        if (!populated) { populated = true; appendNode(child, details); }
      };
      if (project.files.length <= 500 || details.open) populate();
      if (!child.files.length && !child.directories.length) { const empty = document.createElement('p'); empty.className = 'folder-empty'; empty.textContent = t("空のフォルダー"); details.append(empty); }
      details.addEventListener('toggle', () => { if (details.open && details.isConnected) populate(); if (!filter && details.isConnected) { state.directoryState.set(path, details.open); scheduleSession(); } });
      item.append(details); return item;
    }
    function fileItem(file) {
      const item = document.createElement('li'); const button = document.createElement('button');
      button.type = 'button'; button.className = `file-button${file.path === state.activePath ? ' active' : ''}`;
      button.draggable = true;
      button.dataset.testid = `file-${file.path}`; button.dataset.path = file.path; button.dataset.kind = fileKind(file); button.dataset.modifiedAt = file.modifiedAt || ''; button.title = entryTitle(file); button.disabled = !!state.operation;
      button.setAttribute('aria-current', String(file.path === state.activePath));
      button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-keyshortcuts', 'Shift+F10 F2 Delete Alt+ArrowUp Alt+ArrowDown');
      const type = document.createElement('span'); type.className = 'file-type'; type.setAttribute('aria-hidden', 'true');
      type.textContent = basename(file.path).includes('.') ? file.path.split('.').pop().slice(0, 4) : fileKind(file) === 'text' ? 'txt' : 'file';
      const name = document.createElement('span'); name.className = 'file-name'; name.textContent = basename(file.path);
      const dirty = document.createElement('span'); dirty.className = 'file-unsaved'; dirty.hidden = !isDirty(state.documents.get(file.path));
      button.append(type, name, dirty); button.addEventListener('click', () => runTask(() => openFile(file.path)));
      item.append(button); state.treeButtons.set(file.path, button); return item;
    }
    let rendered = 0;
    const appendBatch = () => {
      const fragment = document.createDocumentFragment();
      const end = Math.min(rendered ? rendered + 500 : (treePageSizes.get(node.path) || 500), node.entries.length);
      for (const entry of node.entries.slice(rendered, end)) {
        fragment.append(entry.directory ? folderItem(entry) : fileItem(entry));
      }
      rendered = end;
      if (rendered > 500) treePageSizes.set(node.path, rendered);
      if (rendered < node.entries.length) {
        const row = document.createElement('li'), more = document.createElement('button');
        more.type = 'button'; more.className = 'button button-small';
        more.textContent = t('さらに表示 ({value0} 件)', { value0: node.entries.length - rendered });
        more.addEventListener('click', () => { row.remove(); appendBatch(); });
        row.append(more); fragment.append(row);
      }
      list.append(fragment);
    };
    appendBatch();
  }
  if (tree.entries.length) appendNode(tree, treeElement);
  if (compiledPDFList) treeElement.append(compiledPDFList.element);
  treeElement.scrollTop = scroll;
  if (focusedPath) {
    const target = focusedFolder ? treeElement.querySelector(`.tree-directory[data-path="${CSS.escape(focusedPath)}"] > summary`) : state.treeButtons.get(focusedPath);
    (target || treeElement).focus({ preventScroll: true });
  } else if (focusedCompiled) {
    (treeElement.querySelector(`.compiled-pdf-button[data-build-id="${CSS.escape(focusedCompiled)}"]`) || treeElement).focus({ preventScroll: true });
  }
}

function applyProjectListing(project) {
  const current = state.meta?.project;
  if (!current || project?.root !== current.root) return;
  const settingsChanged = current.main !== project.main || current.mode !== project.mode;
  const listingChanged = !project.listingUnchanged && (
    project.listingRevision && current.listingRevision
      ? project.listingRevision !== current.listingRevision
      : projectListingSignature(current) !== projectListingSignature(project)
  );
  current.listingRevision = project.listingRevision || '';
  if (!listingChanged && !settingsChanged) return;
  current.main = project.main; current.mode = project.mode;
  state.projectEntriesVersion++;
  if (listingChanged) {
    current.files = project.files || []; current.directories = project.directories || [];
    current.directoryModifiedAt = project.directoryModifiedAt || {};
    renderTree(); renderPaneSelectors();
  }
  if (settingsChanged) renderControls();
}

async function refreshOpenDocuments({ force = false, background = false } = {}) {
  if (state.homeVisible || state.fileSyncInProgress || state.operation || state.closed || state.externalProjectChanged || !projectIsAvailable() || document.querySelector('dialog[open]')) return;
  const root = state.meta.project.root, generation = state.projectGeneration;
  const files = new Map(state.meta.project.files.map(file => [file.path, file]));
  const docs = [...state.documents.values()].filter(doc => !doc.saving && (force || doc.diskMissing && files.has(doc.path) || doc.diskSignature !== fileDiskSignature(files.get(doc.path))));
  if (!docs.length) return;
  state.fileSyncInProgress = true;
  let next = 0, updated = 0;
  try {
    const results = await Promise.allSettled([0, 1].map(async () => {
      while (next < docs.length) {
        if (state.homeVisible || state.operation || state.closed || generation !== state.projectGeneration) { state.heartbeatPending = true; return; }
        const doc = docs[next++], path = doc.path, revision = doc.revision;
        let remote;
        try { remote = await api(`/api/file?path=${encodeURIComponent(path)}`, { projectRoot: root }); }
        catch (error) { if (error.status !== 404) throw error; remote = { path, missing: true, revision: '', content: '' }; }
        if (state.homeVisible || state.closed || generation !== state.projectGeneration || state.documents.get(path) !== doc || doc.saving || doc.revision !== revision) continue;
        if (state.operation || visibleEditorSlots(path).some(([, slot]) => slot.view.composing || slot.rich?.composing)) { state.heartbeatPending = true; continue; }
        doc.diskSignature = fileDiskSignature(files.get(path));
        if (remote.missing) {
          doc.diskMissing = true;
          doc.conflict = new APIError(t('PC 上のファイルが見つかりません．編集画面の内容から作成し直す場合は，「内容を確認」を開いてください．'), 409);
        } else if (remote.revision === doc.revision) {
          doc.diskMissing = false; doc.conflict = null;
        } else {
          const content = normalise(remote.content), matchesEditor = doc.state.doc.toString() === content;
          if (!doc.state.doc.eq(doc.savedDoc) && !matchesEditor) {
            doc.conflict = new APIError(t('ディスクの内容が変更されました．編集中の内容を確認して保存してください．'), 409);
            doc.diskMissing = false;
          } else {
            doc.revision = remote.revision; doc.lineEnding = remote.lineEnding || 'lf'; doc.diskMissing = false; doc.conflict = null;
            const transaction = doc.state.update({ changes: changedText(doc.state.doc.toString(), content), annotations: isolateHistory.of('full') });
            doc.savedDoc = transaction.state.doc; applyDocumentTransaction(doc, transaction);
            updateIndex(path, content); updated++;
          }
          markPDFSourceChanged(path);
        }
        updateDocumentIndicators(doc);
      }
    }));
    if (generation !== state.projectGeneration || state.closed) return;
    syncDrafts(); updatePreviewNote();
    const failure = results.find(result => result.status === 'rejected');
    if (failure && background) throw failure.reason;
    if (failure) showError(failure.reason);
    if (updated) toast(t('{count} 個の原稿を PC 上の内容に更新しました．', { count: updated }));
  } finally { state.fileSyncInProgress = false; }
}

function updateDocumentIndicators(doc) {
  const dirty = isDirty(doc);
  const tab = state.tabElements.get(doc.path);
  if (tab) { tab.dirty.hidden = !dirty; tab.button.setAttribute('aria-label', `${doc.path}${dirty ? t("，未保存") : ''}`); }
  const treeButton = state.treeButtons.get(doc.path);
  if (treeButton) treeButton.querySelector('.file-unsaved').hidden = !dirty;
  if (state.activePath === doc.path) {
    $('save-status').textContent = doc.saving ? t("保存しています…") : doc.conflict ? t("保存の確認が必要") : dirty ? t("未保存") : t("保存済み");
    $('save-status').classList.toggle('dirty', dirty && !doc.conflict);
    $('save-status').classList.toggle('error', !!doc.conflict);
    $('conflict-banner').hidden = !doc.conflict;
    const conflictNote = $('conflict-banner').querySelector('[data-i18n]');
    conflictNote.dataset.i18n = doc.diskMissing ? 'PC 上のファイルが見つかりません．編集画面の内容から作成し直す場合は，「内容を確認」を開いてください．' : 'ディスクの内容が変更されました．編集中の内容を確認して保存してください．';
    conflictNote.textContent = t(conflictNote.dataset.i18n);
    if (!state.homeVisible) document.title = `${dirty ? '● ' : ''}${basename(doc.path)} — Local TeX Web Editor`;
  }
  renderControls();
}

async function saveDocument(doc) {
  if (doc.saving) return doc.saving;
  if (!isDirty(doc)) return true;
  assertProjectAvailable();
  const snapshot = doc.state.doc;
  const generation = state.projectGeneration;
  const preceding = state.saveQueue;
  const promise = (async () => {
    try {
      await preceding;
      if (generation !== state.projectGeneration) return false;
      const result = await api('/api/file', { method: 'PUT', timeout:60000, body: { path: doc.path, content: snapshot.toString(), revision: doc.revision } });
      if (generation !== state.projectGeneration) return false;
      doc.revision = result.revision;
      doc.lineEnding = result.lineEnding || doc.lineEnding;
      doc.savedDoc = snapshot;
      if (/\.tex$/i.test(doc.path)) syncBibliographies(true);
      doc.conflict = null; doc.diskMissing = false;
      doc.diskSignature = fileDiskSignature(result.entry || state.meta?.project?.files?.find(entry => entry.path === doc.path));
      state.projectEntriesVersion++;
      if (result.entry && state.meta?.project) {
        const project = state.meta.project;
        const files = project.files.some(file => file.path === result.entry.path)
          ? project.files.map(file => file.path === result.entry.path ? result.entry : file)
          : [...project.files, result.entry];
        applyProjectListing({ ...project, listingRevision: '', files, directoryModifiedAt: {...project.directoryModifiedAt, ...result.directoryModifiedAt} });
      }
      if (result.historyWarning) toast(result.historyWarning);
      markPDFSourceChanged(doc.path);
      updatePreviewNote();
      syncDrafts();
      return true;
    } catch (error) {
      if (error.status === 409) doc.conflict = error;
      const wrapped = new APIError(t("{value0} を保存できませんでした．{value1}", { value0: doc.path, value1: error.message || error }), error.status);
      showError(wrapped, error.status === 409 ? { label: t("内容を確認"), run: () => resolveConflict(doc) } : null);
      throw wrapped;
    } finally {
      doc.saving = null;
      if (generation === state.projectGeneration) { updateDocumentIndicators(doc); updateCursor(); }
    }
  })();
  doc.saving = promise;
  state.saveQueue = promise.catch(() => {});
  updateDocumentIndicators(doc);
  return promise;
}

async function saveAll() {
  for (const doc of state.documents.values()) {
    if (doc.saving) await doc.saving;
    if (isDirty(doc)) await saveDocument(doc);
  }
}

async function saveCurrent() {
  if (state.operation || !activeDocument()) return;
  const doc = activeDocument();
  if (doc.conflict) { await resolveConflict(doc); return; }
  if (doc.saving) await doc.saving;
  if (!isDirty(doc)) { toast(t("保存済みです．")); return; }
  await saveDocument(doc);
  clearError();
  toast(isDirty(doc) ? t("保存しました．その後の編集は未保存です．") : t("保存しました．"));
}

async function saveEveryDocument() {
  if (state.operation || !state.meta?.project) return;
  setOperation('saving');
  try { await saveAll(); clearError(); toast(t("開いているファイルを保存しました．")); }
  finally { setOperation(''); }
}

function choose({ title, description, primary = t('保存して続ける'), secondary = t('保存せずに続ける'), cancel = t('キャンセル'), downloads = [] }) {
  const dialog = $('decision-dialog');
  $('decision-title').textContent = title; $('decision-description').textContent = description;
  $('decision-primary').textContent = primary; $('decision-secondary').textContent = secondary; $('decision-secondary').hidden = !secondary;
  $('decision-cancel').textContent = cancel;
  const links = $('decision-downloads'); links.replaceChildren(); links.hidden = !downloads.length;
  const urls = [];
  for (const doc of downloads) {
    const link = document.createElement('a');
    const content = doc.lineEnding === 'crlf' ? documentText(doc).replace(/\n/g, '\r\n') : documentText(doc);
    const url = URL.createObjectURL(new Blob([content], {type:'application/octet-stream'}));
    urls.push(url); link.href = url; link.download = basename(doc.path); link.textContent = doc.path;
    links.append(link);
  }
  return new Promise(resolve => {
    let settled = false;
    const finish = value => { if (settled) return; settled = true; dialog.removeEventListener('cancel', cancelHandler); dialog.removeEventListener('close', closeHandler); if (dialog.open) dialog.close(); links.replaceChildren(); if (urls.length) setTimeout(() => urls.forEach(url => URL.revokeObjectURL(url)), 60000); resolve(value); };
    const cancelHandler = event => { event.preventDefault(); finish('cancel'); };
    const closeHandler = () => finish('cancel');
    $('decision-primary').onclick = () => finish('primary');
    $('decision-secondary').onclick = () => finish('secondary');
    $('decision-cancel').onclick = () => finish('cancel');
    dialog.addEventListener('cancel', cancelHandler); dialog.addEventListener('close', closeHandler);
    dialog.showModal();
  });
}

async function confirmUnsaved(description) {
  const pending = [...state.documents.values()].map(doc => doc.saving).filter(Boolean);
  await Promise.allSettled(pending);
  syncDrafts(); persistSession(); await sessionStore.flush();
  const dirty = dirtyDocuments();
  if (!dirty.length) return true;
  const answer = await choose({ title: t("未保存の変更があります"), description: `${dirty.map(doc => doc.path).join('\n')}\n\n${description}`, secondary: t("草稿に残して続ける") });
  if (answer === 'cancel') return false;
  if (answer === 'primary') await saveAll();
  return true;
}

async function closeDocument(doc) {
  if (state.operation) return;
  if (doc.saving) await doc.saving;
  if (isDirty(doc)) {
    const answer = await choose({ title: t("未保存のファイルを閉じますか？"), description: doc.path, primary: t("保存して閉じる"), secondary: t("保存せずに閉じる") });
    if (answer === 'cancel') return;
    if (answer === 'primary') { await saveDocument(doc); if (isDirty(doc)) return; }
    else removeDraft(doc.draftId);
  }
  await removeOpenFile(doc.path);
}

async function closeAllDocuments() {
  if (state.operation || state.closed || !state.tabOrder.length) return;
  setOperation('closing');
  try {
    await Promise.allSettled([...state.documents.values()].map(doc => doc.saving).filter(Boolean));
    const dirty = dirtyDocuments();
    if (dirty.length) {
      const answer = await choose({
        title: t('すべてのタブを閉じますか？'),
        description: dirty.map(doc => doc.path).join('\n') + '\n\n' + t('未保存の変更があります．保存してからすべてのタブを閉じますか？'),
        primary: t('保存して閉じる'), secondary: t('保存せずに閉じる'),
      });
      if (answer === 'cancel') return;
      if (answer === 'primary') {
        await saveAll();
        if (dirtyDocuments().length) return;
      } else {
        for (const doc of dirty) {
          removeDraft(doc.draftId);
          updateIndex(doc.path, doc.savedDoc.toString(), false);
        }
        rebuildIndex();
      }
    }
    rememberEditorPosition();
    ++state.openSequence;
    state.pendingFiles.clear();
    destroyEditors();
    state.documents.clear(); state.assets.clear(); state.tabOrder = [];
    state.activePath = ''; state.lastMarkdownPath = '';
    assetPreview.hide(); markdownPreview?.reset();
    $('editor').hidden = true; $('editor-empty').hidden = false;
    $('active-filename').textContent = t('原稿');
    $('active-filename').removeAttribute('title');
    $('save-status').textContent = ''; $('conflict-banner').hidden = true;
    document.title = 'Local TeX Web Editor';
    updateSourceLayout(); renderTabs(); renderTree(); renderOutline(); renderRecovery();
    updateCursor(); updatePreviewNote(); updateDocumentPreview();
    persistSession(); await sessionStore.flush();
    clearError();
  } finally { setOperation(''); }
}

async function removeOpenFile(path) {
  for (const slot of Object.values(editorSlots)) if (slot.pendingPath === path) { slot.openSequence = (slot.openSequence || 0) + 1; slot.pendingPath = ''; }
  if (state.operation) return;
  rememberEditorPosition();
  const generation = state.projectGeneration;
  const previousPane = state.activePane;
  const paths = [...state.tabOrder], index = paths.indexOf(path);
  state.documents.delete(path); state.assets.delete(path); state.tabOrder = paths.filter(item => item !== path);
  const following = [...state.tabOrder.slice(index), ...state.tabOrder.slice(0, index).reverse()];
  const next = following.find(item => state.documents.has(item) || state.meta?.project?.files?.some(file => file.path === item && fileKind(file) === 'text'));
  for (const [name, slot] of Object.entries(editorSlots)) {
    if (slot.path !== path) continue;
    destroyEditorSlot(name);
    if (next) await openFile(next, { pane: name, focus: false });
    if (generation !== state.projectGeneration || state.closed) return;
  }
  if (!editorSlots.secondary.view) state.splitEditors = false;
  if (state.activePath === path || !state.documents.has(state.activePath)) {
    const slot = editorSlots[previousPane].view ? previousPane : editorSlots.primary.view ? 'primary' : editorSlots.secondary.view ? 'secondary' : null;
    if (slot) activateEditorPane(slot, true);
    else {
      state.activePath = ''; state.editor = null; state.activePane = 'primary'; assetPreview.hide();
      $('editor').hidden = true; $('editor-empty').hidden = false; $('active-filename').textContent = t('原稿');
      $('save-status').textContent = ''; $('conflict-banner').hidden = true; updateCursor(); document.title = 'Local TeX Web Editor';
      const remaining = state.tabOrder[Math.min(index, state.tabOrder.length - 1)];
      if (remaining) runTask(() => openFile(remaining, { pane: 'primary' }));
    }
  } else if (editorSlots[previousPane].view) activateEditorPane(previousPane);
  updateSourceLayout(); renderTabs(); renderTree(); renderOutline(); renderControls(); updatePreviewNote(); updateDocumentPreview(); persistSession();
}

async function resolveConflict(doc) {
  if (!doc || state.operation) return;
  const root = state.meta?.project?.root, generation = state.projectGeneration, path = doc.path;
  const current = () => root === state.meta?.project?.root && generation === state.projectGeneration && state.documents.get(path) === doc && !state.externalProjectChanged && !state.closed;
  const remote = await diskForDraft(doc);
  if (!current() || state.operation) return;
  $('conflict-description').textContent = remote.missing
    ? t('「{path}」が PC 上に見つかりません．「編集中の内容で保存」を押すと，表示中の内容でファイルを作成し直します．', { path: doc.path })
    : t("{value0} は，読み込んだ後にディスクの内容が変更されました．保存する内容を選んでください．", { value0: doc.path });
  $('disk-content').value = remote.content;
  $('editing-content').value = doc.state.doc.toString();
  $('conflict-use-disk').disabled = !!remote.missing;
  const dialog = $('conflict-dialog');
  const choice = await new Promise(resolve => {
    let done = false;
    const finish = value => { if (done) return; done = true; dialog.removeEventListener('close', close); if (dialog.open) dialog.close(); resolve(value); };
    const close = () => finish('cancel');
    $('conflict-cancel').onclick = () => finish('cancel');
    $('conflict-use-disk').onclick = () => finish('disk');
    $('conflict-overwrite').onclick = () => finish('overwrite');
    dialog.addEventListener('close', close); dialog.showModal();
  });
  if (choice === 'cancel' || !current()) return;
  if (choice === 'disk') {
    const content = normalise(remote.content);
    doc.revision = remote.revision; doc.lineEnding = remote.lineEnding || 'lf'; doc.conflict = null; doc.diskMissing = false;
    const transaction = doc.state.update({ changes: { from: 0, to: doc.state.doc.length, insert: content } });
    doc.savedDoc = transaction.state.doc;
    applyDocumentTransaction(doc, transaction);
    clearError(); updateDocumentIndicators(doc); updatePreviewNote(); syncDrafts(); toast(t("ディスクの内容を読み込みました．"));
  } else {
    doc.revision = remote.revision;
    doc.diskMissing = !!remote.missing;
    doc.savedDoc = EditorState.create({ doc: normalise(remote.content) }).doc;
    await saveDocument(doc);
    doc.conflict = null;
    clearError(); updateDocumentIndicators(doc); toast(t("編集中の内容を保存しました．"));
  }
}

function recentPaths() {
  return (state.meta?.recentProjects || []).map(item => typeof item === 'string' ? item : item.root || item.path || '').filter(Boolean).slice(0, 12);
}
function renderRecentControls() {
  const busy = !!state.folderPicker || !!state.operation || state.closed || $('project-dialog').dataset.busy === 'true';
  for (const button of $('project-recent-list').querySelectorAll('.recent-project')) {
    button.disabled = busy || projectStatusFor(state.meta, button.dataset.path).status !== 'available';
  }
}
function renderRecent() {
  const paths = recentPaths();
  $('welcome-recent').hidden = paths.length === 0 && !state.meta?.project;
  $('project-recent').hidden = paths.length === 0;
  const signature = JSON.stringify([paths, state.meta?.projectStatus, state.meta?.recentProjectStatuses, getLanguage()]);
  if (signature === recentRenderSignature) { renderRecentControls(); projectHome?.refresh(); return; }
  recentRenderSignature = signature;
  for (const id of ['project-recent-list']) {
    $(id).replaceChildren();
    for (const path of paths.slice(0, 6)) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'recent-project'; button.title = path; button.dataset.path = path;
      const status = projectStatusFor(state.meta, path);
      const name = document.createElement('strong'); name.textContent = basename(path);
      const detail = document.createElement('span'); detail.textContent = status.status === 'available' ? path : `${path}\n${status.message}`; button.append(name, detail);
      if (status.message) button.title = `${path}\n${status.message}`;
      button.addEventListener('click', () => { showProjectDialog(); $('project-path').value = path; });
      $(id).append(button);
    }
  }
  renderRecentControls(); projectHome?.refresh();
}
let statusRoot, completedBuild='', buildNoticeTimer;
function updateBuildNotice() {
  const root=state.homeVisible ? '' : state.meta?.project?.root || '';
  if (root!==statusRoot) {completedBuild='';clearTimeout(buildNoticeTimer);texSetup?.dismissResult?.();statusRoot=root;}
  const build=state.build;
  $('build-status').parentElement.hidden=!root || !build || !(build.status==='running' || build.status==='failed' || completedBuild===build.id);
}
function renderWorkspaceView() {
  updateBuildNotice();
  renderEditorToolsNotice();
  const project = state.meta?.project;
  const home = state.homeVisible || !project;
  $('app-shell').classList.toggle('home-mode', home);
  if (!state.closed) { $('welcome').hidden = !home; $('workbench').hidden = home; }
  $('go-home').setAttribute('aria-current', home ? 'page' : 'false');
  $('project-name').textContent = home ? t('プロジェクト') : basename(project.root);
  $('project-name').disabled = home || !!state.operation || !project;
  $('project-name').closest('header').dataset.projectOpen = String(!home && !!project);
  $('project-name').title = home ? '' : t('プロジェクト名を変更')+' · '+project.root;
  $('project-name').setAttribute('aria-label',home?t('プロジェクト'):t('プロジェクト名を変更')+' · '+basename(project.root));
  if (!state.closed) document.title = home ? `${t('プロジェクト')} — Local TeX Web Editor`
    : state.activePath ? `${isDirty(activeDocument()) ? '● ' : ''}${basename(state.activePath)} — Local TeX Web Editor` : 'Local TeX Web Editor';
}
async function showHome() {
  if (state.operation || state.closed) return;
  if (state.homeVisible) { $('home-title').focus(); await refreshProjectStatuses(); return; }
  resetSyncRetry();
  rememberEditorPosition();
  syncDrafts();
  persistSession();
  lastProject = state.meta?.project?.root || '';
  rememberHome(true);
  state.homeVisible = true;
  clearTimeout(state.autoSaveTimer);
  clearTimeout(state.outlineTimer);
  bibliographyScope?.controller.abort();
  clearError();
  renderWorkspaceView();
  renderControls();
  $('home-title').focus();
  const generation = state.projectGeneration;
  // A suspended edit can still be recovered if the folder moves while Home is open.
  const pending = state.drafts.entries.length || isRunning() ||
    [...state.documents.values()].some(doc => doc.saving || isDirty(doc) || undoDepth(doc.state));
  if (pending) {
    try { await refreshProjectStatuses(); }
    catch (error) { retrySync(error, generation); }
    return;
  }
  setOperation('opening');
  try {
    await sessionStore.flush();
    if (generation !== state.projectGeneration || state.closed || !state.homeVisible) return;
    state.persistenceReady = false;
    await applyMeta({...state.meta, project:null, projectStatus:null, build:null, compiledPDFs:[]}, true);
  } finally { setOperation(''); }
  try { await refreshProjectStatuses(); }
  catch (error) { retrySync(error, state.projectGeneration); }
}
function resumeProject() {
  if (state.operation || state.closed) return;
  if (!state.meta?.project) return openCreatedProject(lastProject);
  rememberHome(false);
  state.homeVisible = false; renderWorkspaceView(); renderControls(); panelLayout.refresh();
  if (state.editor && activeDocument()) activateEditorPane(state.activePane, true);
  requestAnimationFrame(() => { viewer.refreshLayout(); assetPreview.refreshLayout?.(); });
  scheduleAutoSave();
  runTask(indexProject);
  runTask(() => heartbeat({ forceFiles:true }));
}
async function beginProjectDeletion(path) {
  if (state.operation || state.closed || isRunning()) return false;
  if (path && path !== state.meta?.project?.root) return true;
  try {
    await beginFileAction();
    await sessionStore.settle();
    return true;
  } catch (error) { setOperation(''); throw error; }
}
async function completeProjectDeletion(result) {
  const roots = new Set([result.path, ...(result.removedProjects || [])].filter(Boolean));
  const reset = state.meta?.project?.root !== result.state?.project?.root;
  if (reset) {
    state.persistenceReady = false;
    clearTimeout(state.autoSaveTimer); clearTimeout(state.draftTimer); clearTimeout(state.sessionTimer);
    if (state.meta?.project?.root) roots.add(state.meta.project.root);
  }
  for (const root of roots) { sessionStore.forget(`session:${root}`); sessionStore.forget(`drafts:${root}`); }
  await applyMeta(result.state, reset);
  rememberHome(true); state.homeVisible = true; renderRecent(); renderWorkspaceView(); clearError();
}

async function applyMeta(meta, resetProject = false, sequence = ++state.statusRequestSequence) {
  if (state.closed || state.resetDetected || sequence < state.statusAppliedSequence) return false;
  if (!resetProject) adoptProjectName(meta.project);
  if (!resetProject && state.meta?.project && meta.project?.root !== state.meta.project.root) {
    handleExternalProjectChange();
    return;
  }
  const availableBefore = projectIsAvailable();
  if (resetProject && state.persistenceReady) { syncDrafts(); persistSession(); }
  if (resetProject) resetSyncRetry();
  const generation = resetProject ? ++state.projectGeneration : state.projectGeneration;
  state.statusAppliedSequence = sequence;
  state.meta = meta;
  tabProject = meta.project?.root || ''; tabProjectID=meta.project?.identity || '';
  try{sessionStorage.setItem(tabWorkspaceKey+'-id',tabProjectID);}catch{}
  try { if (tabProject) sessionStorage.setItem(tabWorkspaceKey, tabProject); else sessionStorage.removeItem(tabWorkspaceKey); } catch { /* optional */ }
  launchScheme = editorLaunchScheme(Boolean(meta.packageIdentity));
  state.projectEntriesVersion++;
  state.texPackages = meta.texPackages || null;
  texSetup?.sync(meta.texSetup);
  state.externalProjectChanged = false;
  if (resetProject) {
    state.homeVisible = !meta.project;
    rememberHome(state.homeVisible);
    if (meta.project) lastProject = meta.project.root;
    projectSearch?.close(); documentHistory?.close();
    clearTimeout(state.autoSaveTimer); clearTimeout(state.draftTimer); clearTimeout(state.sessionTimer); clearTimeout(state.outlineTimer);
    state.persistenceReady = false; state.initialFilePending = !!meta.project; state.session = null; state.drafts = { entries: [] }; state.recoverySelection = null;
    state.outlineMain = ''; state.outlineScope = 'file';
  bibliographyScope?.controller.abort(); bibliographyScope = null;
  state.texIndex.clear(); state.completionItems = { citations: [], labels: [] }; state.indexError = ''; state.indexing = false;
    clearTimeout(state.pollTimer); state.pollTimer = null;
    state.documents.clear(); state.assets.clear(); state.tabOrder = []; state.directoryState.clear(); state.fileOrder = {}; state.pendingFiles.clear(); state.activePath = ''; ++state.openSequence;
    assetPreview.hide(); markdownPreview?.reset();
    state.previewMode = 'pdf'; state.previewChoice = 'auto'; state.lastMarkdownPath = '';
    $('pdf-preview').hidden = false; $('markdown-preview-panel').hidden = true;
    destroyEditors(); $('editor').hidden = true; $('editor-empty').hidden = false;
    $('conflict-banner').hidden = true; $('file-filter').value = ''; $('save-status').textContent = ''; $('active-filename').textContent = t("原稿");
    navigationHistory?.clear(); state.build = null; state.previewPDF = null; state.reportedBuild = ''; await viewer.reset();
  }
  if (generation !== state.projectGeneration) return;
  const project = meta.project;
  if (project && resetProject) await loadProjectSession(project.root, generation);
  if (generation !== state.projectGeneration) return;
  renderWorkspaceView();
  $('project-root').textContent = project?.root || ''; $('project-root').title = project?.root || '';
  updateApplicationDetails(meta);
  renderRecent(); renderTree(); renderTabs(); renderControls(); updateCursor(); renderOutline(); renderRecovery();
  applyBuild(meta.build, { compiledSnapshot: true });
  await openInitialFile();
  if (project && resetProject) {
    const start = () => { if (generation === state.projectGeneration) runTask(() => indexProject()); };
    if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 600 });
    else setTimeout(start, 0);
  }
  if (availableBefore !== projectIsAvailable()) scheduleAutoSave();
  return true;
}

function showProjectDialog() {
  if (state.operation || state.closed) return;
  $('open-project').disabled = isRunning();
  $('project-path').value = visibleProject()?.root || '';
  $('project-tex-bin').value = state.meta?.texBin || '';
  $('project-tex-help').textContent = state.meta?.latexmk ? `latexmk: ${state.meta.latexmk}` : state.meta?.platform==='linux' ? '/usr/bin' : isMac ? t("例: /Library/TeX/texbin") : t("例: C:\\texlive\\2025\\bin\\windows");
  $('project-error').hidden = true; renderRecent();
  if (!$('project-dialog').open) $('project-dialog').showModal();
  if (state.meta?.project && !state.homeVisible) runTask(heartbeat);
  if(state.meta?.platform==='linux') $('project-path').placeholder='/home/user/Documents/paper';
  $('project-path').focus();
}

function setDialogBusy(dialog, busy) {
  dialog.dataset.busy = String(busy);
  for (const element of dialog.querySelectorAll('button, input, select')) element.disabled = busy;
}

async function openManuscriptZIP(main) {
  const project = state.meta?.project;
  if (!project || state.operation || state.closed) return;
  const {manuscriptZIP} = await loadFeature('manuscript-zip',()=>import('./manuscript-zip.js'));
  if (state.meta?.project?.root === project.root && !state.closed) await manuscriptZIP({api, project, main, save:saveAll});
}

async function requestProjectOpen(path) {
  const feedback = $('project-opening-status');
  feedback.textContent = t('「{name}」を開いています…', { name: path.split(/[\\\\/]/).filter(Boolean).pop() || path });
  feedback.hidden = false;
  const controller = new AbortController(), signal = controller.signal;
  const confirm = () => api('/api/project/opened?path=' + encodeURIComponent(path), { projectRoot:null, timeout:30000, signal });
  let timer;
  // A large or interrupted response can be held up after the host has already
  // selected the folder. Confirm that tab's selection without opening it again.
  const confirmed = new Promise(resolve => {
    async function check() {
      try { const meta = await confirm(); if (meta.project) { resolve(meta); return; } }
      catch { /* The original request supplies the error if the host is unavailable. */ }
      if (!signal.aborted) timer = setTimeout(check, 3000);
    }
    timer = setTimeout(check, 1200);
  });
  try {
    try {
      return await Promise.race([api('/api/project/open', { method:'POST', body:{path}, timeout:60000, signal }), confirmed]);
    } catch (error) {
      if (!(error instanceof APIError) || error.data?.error || ![0, 408, 502, 503, 504].includes(error.status)) throw error;
      const meta = await confirm();
      return meta.project ? meta : await api('/api/project/open', { method:'POST', body:{path}, timeout:60000, signal });
    }
  } finally { clearTimeout(timer); controller.abort(); feedback.hidden = true; }
}

async function openProject(event) {
  event.preventDefault();
  if (state.operation || state.folderPicker) return;
  const path = $('project-path').value.trim(); const texBin = $('project-tex-bin').value.trim();
  if (!path) return;
  const dialog = $('project-dialog'); $('project-error').hidden = true;
  setOperation('opening'); setDialogBusy(dialog, true);
  try {
    if (!await confirmUnsaved(t("プロジェクトを切り替える前に，変更を保存しますか？"))) return;
    if (!state.texSetupBusy && texBin !== (state.meta?.texBin || '')) await api('/api/settings', { method: 'PUT', body: { texBin } });
    const meta = await requestProjectOpen(path);
    await applyMeta(meta, true);
    dialog.close(); clearError();
  } catch (error) { $('project-error').textContent = error.message || String(error); $('project-error').hidden = false; }
  finally {
    setDialogBusy(dialog, false); setOperation('');
    runTask(openInitialFile);
  }
}

async function pickProject() {
  if (state.operation || !$('project-dialog').open) return;
  const request = state.folderPicker || { controller: new AbortController(), selected: false }; state.folderPicker = request;
  $('project-error').hidden = true; renderPickerState();
  try {
    const result = await api('/api/project/pick', { method: 'POST', body: {}, timeout: 0, signal: request.controller.signal });
    if (state.folderPicker === request && $('project-dialog').open && result.path) { $('project-path').value = result.path; request.selected = true; }
  } catch (error) {
    if (error.name !== 'AbortError' && state.folderPicker === request && $('project-dialog').open) { $('project-error').textContent = error.message || String(error); $('project-error').hidden = false; }
  } finally { if (state.folderPicker === request) { state.folderPicker = null; request.controller.abort(); renderPickerState(); if (request.selected) $('project-path').focus(); } }
}
function renderPickerState() {
  const pending = !!state.folderPicker;
  $('project-picker-status').hidden = !pending;
  $('pick-project').textContent = pending ? t("フォルダー選択画面を表示") : t("フォルダーを選ぶ…");
  for (const id of ['project-path', 'project-tex-bin', 'open-project']) $(id).disabled = pending || (id === 'project-tex-bin' && state.texSetupBusy);
  $('pick-project').disabled = false;
  renderRecentControls();
}
function cancelPicker() {
  if (!state.folderPicker) return;
  state.folderPicker.controller.abort(); state.folderPicker = null; renderPickerState();
}

function missingEditorTools() {
  const meta = state.meta;
  const programs = state.texPackages?.programs || [];
  if (!meta || !(meta.latexmk || programs.some(p => p.available) || teXEnvironment(texSetup?.snapshot).directory)) return [];
  const core = ['latexmk', 'synctex'].filter(name => meta[name] === '');
  const documentTools = state.homeVisible ? [] : missingDocumentPrograms(meta, state.build, currentCompileTarget());
  return [...new Set([...core, ...documentTools])];
}

let inspectedPackageBin = '';
let initialSetupView;
let initialSetupAutoShown = false;
async function openInitialSetup() {
  if (state.closed || document.querySelector('dialog[open]') ||
      (!state.meta?.showInitialSetup || initialSetupAutoShown)) return;
  initialSetupAutoShown = true;
  try {
    initialSetupView ||= loadFeature('initial-setup',()=>import('./initial-setup.js')).then(({createInitialSetup}) =>
      createInitialSetup({api, getMeta:()=>state.meta,
        reviewNewTeX:afterStart=>texSetup.open({reason:'home',afterStart}),
        onShortcutResult:(message, failed)=>{
          if (failed) showError(new Error(message),{label:t('設定を開く'),run:()=>showSettings('app')});
          else toast(message);
        }, onDismiss:()=>{
        state.meta.showInitialSetup=false;

      }}));
    const dialog = await initialSetupView;
    if (!state.closed && !document.querySelector('dialog[open]')) dialog.open();
  } catch (error) { initialSetupView=null; initialSetupAutoShown=false; showError(error); }
}

function renderEditorToolsNotice() {
  const snapshot = texSetup?.snapshot || state.meta?.texSetup;
  const info = state.texPackages;
  if (state.homeVisible || !state.meta?.project || state.meta.showInitialSetup) renderPackageActions($('home-tex-tools'), snapshot, true);
  if (state.meta?.showInitialSetup) queueMicrotask(openInitialSetup);
  if (texSetup && info?.manager && !snapshot?.environment && !snapshot?.managed && info.bin !== inspectedPackageBin) {
    inspectedPackageBin = info.bin;
    queueMicrotask(() => { if (state.texPackages?.bin === info.bin && !state.closed) void texSetup.refresh(); });
  }
  const missing = missingEditorTools();
  const home = state.homeVisible || !state.meta?.project;
  const doc = activeDocument();
  const texDocument = doc ? /\.(tex|ltx|bib|sty|cls)$/i.test(doc.path) : !!state.meta?.project?.main;
  const banner = $('tex-tools-notice');
  const pdf = !home && !$('pdf-preview').hidden && viewer.ready && currentCompiledPDF();
  const noMap = pdf && pdf.synctexReady === false && !missing.includes('synctex');
  banner.hidden = state.closed || (!missing.length && !noMap) || (!home && !texDocument && !pdf);
  const anchor = pdf ? $('pdf-note') : $('application-update-banner');
  if (banner.nextElementSibling !== anchor) anchor.before(banner);
  if (banner.hidden) return;
  const details = [];
  if (missing.includes('latexmk')) details.push(t('latexmk が見つからないため、TeX 原稿をコンパイルできません。'));
  if (missing.includes('synctex')) details.push(t('SyncTeX が見つかりません。PDF は表示できますが、原稿と PDF の対応箇所へ移動できません。'));
  const required = missing.filter(name => name !== 'latexmk' && name !== 'synctex');
  if (required.length) details.push(t('この原稿の組版に必要な {tools} が見つかりません。',{tools: required.join(' / ')}));
  if (noMap) details.push(t('この PDF に対応する位置情報がありません。latexmkrc で SyncTeX を有効にして再コンパイルしてください。'));
  const message = details.join(' ');
  if ($('tex-tools-notice-text').textContent !== message) $('tex-tools-notice-text').textContent = message;
  const current = teXEnvironment(texSetup?.snapshot);
  const action = $('tex-tools-notice-action');
  action.hidden = !missing.length;
  const tool = missing.map(name => name === 'synctex' ? 'SyncTeX' : name).join(' / ');
  action.textContent = current.canInstallPackages || (!snapshot?.environment && info?.manager) ? t('{tools} を追加', {tools: tool})
    : current.managerApplication ? t('TeX の管理ツールを開く') : t('TeX の導入と管理');
  action.disabled = !!state.operation || isRunning() || state.texSetupBusy;
}
function renderToolStatus() {
  $('tex-tool-status').textContent = state.meta?.latexmk ? `latexmk: ${state.meta.latexmk}` : state.meta?.toolError || t("例: C:\\texlive\\2025\\bin\\windows．空欄の場合は自動で検索します．");
  $('synctex-tool-status').textContent = state.meta?.synctex ? `synctex: ${state.meta.synctex}` : state.meta?.synctexError || t("SyncTeX で，原稿と PDF の対応する位置へ移動できます．");
  const snapshot = texSetup?.snapshot || state.meta?.texSetup;
  renderPackageActions($('tex-packages-help'), snapshot);
}
function renderPackageActions(host, snapshot, home = false) {
  if (!host) return;
  const current = teXEnvironment(snapshot);
  const environmentKnown = !!snapshot?.environment || !!snapshot?.managed;
  renderTeXPackagesHelp(host, state.texPackages, {
    requiredPrograms: state.homeVisible ? [] : missingDocumentPrograms(state.meta,state.build,currentCompileTarget()),
    home, directory: current.directory, canInstall: current.canInstallPackages, canSetup: !!snapshot?.supported, managerApplication: current.managerApplication, environmentKnown,
    busy: state.texSetupBusy || !!state.operation || isRunning(),
    onInstall: async values => {
      return texSetup?.open({reason:'packages',operation:'packages',...values});
    },
    onSetup: () => texSetup?.open({ reason: 'settings' }),
    onOpenManager: () => openTeXManagement({ openManager: true }),
    onManage: () => openTeXManagement(),
  });
}
function updateApplicationDetails(meta) {
  notifyApplicationUpdate(meta);
  if (meta.executablePath) $('application-executable').textContent = meta.executablePath;
  if (meta.installationError && meta.installationError !== state.installationNotice) {
    state.installationNotice = meta.installationError;
    showError(new Error(meta.installationError));
  }
}

// The footer identifies the code loaded by this tab. The app on the PC can
// restart independently, including while the tab is suspended.
function renderTabUpdate() {
  const target = state.updateNoticeVersion;
  const pending = !!target && !state.reloadForUpdate && !state.closed && !state.resetDetected;
  const waiting = !!state.operation || isRunning() || state.texSetupBusy;
  $('application-reload').hidden = !pending;
  $('application-reload').disabled = waiting || !state.connected;
  $('tab-reload').disabled = waiting;
  $('tab-update').hidden = !pending || !state.connected || target === state.dismissedUpdateVersion;
  if (!pending) {
    $('tab-update-message').textContent = '';
    return;
  }
  const message = state.operation === 'reloading' ? t('タブを再読み込みしています…') : waiting
    ? t('処理が終わると、このタブを v{target} に切り替えられます。', {target})
    : t('このタブは v{loaded} です。再読み込みすると v{target} に切り替わります。', {loaded:state.loadedVersion,target});
  if ($('tab-update-message').textContent !== message) $('tab-update-message').textContent = message;
}

function reloadEditorTab() {
  if (state.reloadForUpdate || state.closed || state.resetDetected) return;
  state.reloadForUpdate = true;
  renderTabUpdate();
  location.reload();
}

function notifyApplicationUpdate({version}) {
  if (!version || state.closed || state.resetDetected || state.reloadForUpdate) return false;
  if (!state.loadedVersion) {
    state.loadedVersion = version;
    $('app-version').textContent = 'v' + version;
  }
  if (state.meta) state.meta.version = version;
  $('application-version').textContent = 'v' + version;
  const target = version === state.loadedVersion ? '' : version;
  if (target && $('app-error').dataset.source === 'feature') clearError();
  if (state.updateNoticeVersion !== target) {
    state.updateNoticeVersion = target;
    state.dismissedUpdateVersion = '';
  }
  if (target && applicationUpdatePreparation.prepared) reloadEditorTab();
  else renderTabUpdate();
  return !!target;
}

function updatedApplicationAction() {
  return state.updateNoticeVersion && !state.reloadForUpdate
    ? { label: t('タブを再読み込み'), run: reloadUpdatedApplication } : null;
}

async function reloadUpdatedApplication() {
  if (state.reloadForUpdate || state.closed || state.resetDetected) return;
  if (state.operation || isRunning() || state.texSetupBusy || anyEditorComposing() || document.querySelector('dialog[open]')) {
    toast(t('実行中の操作が終わってから、タブを再読み込みしてください。'));
    return;
  }
  setOperation('reloading');
  const finish = startActivity('編集内容を記録しています…');
  try {
    rememberEditorPosition();
    if (!await confirmUnsaved(t('タブを再読み込みする前に、変更を保存しますか？'))) return;
    // A save can change draft and cursor state after the confirmation.
    syncDrafts();
    await sessionStore.settle();
    reloadEditorTab();
  } finally {
    finish();
    if (!state.reloadForUpdate) setOperation('');
  }
}

async function prepareApplicationUpdate({ automatic }) {
  const manual = !automatic && manualUpdateConsent && state.operation === 'update-request';
  if (state.closed || state.resetDetected || !state.meta || (!state.homeVisible && !state.persistenceReady) ||
    (state.operation && !manual) || isRunning() || state.texSetupBusy || state.folderPicker ||
    state.fileSyncInProgress || state.pendingFiles.size || state.externalProjectChanged || document.querySelector('dialog[open]')) {
    return { ready: false, reason: t('実行中の操作が終わるまで，アプリの更新を待っています．') };
  }
  if (anyEditorComposing()) return { ready: false, reason: t('入力中の文字が確定するまで，アプリの更新を待っています．') };
  if ([...state.documents.values()].some(doc => doc.saving) || (dirtyDocuments().length && !manual)) {
    return { ready: false, reason: t('未保存の原稿があるため，アプリの更新を待っています．') };
  }
  if (automatic && Date.now() - lastUpdateInteraction < 60000) {
    return { ready: false, reason: t('編集や画面の操作が落ち着くまで，アプリの更新を待っています．') };
  }
  clearTimeout(manualUpdateTimer); manualUpdateTimer = null;
  applicationUpdateLocked = true;
  setOperation('updating');
  rememberEditorPosition(); syncDrafts(); persistSession();
  await sessionStore.flush();
  return { ready: true };
}

function releaseApplicationUpdate() {
  applicationUpdates?.clearRestartWait();
  clearTimeout(manualUpdateTimer); manualUpdateTimer = null; manualUpdateConsent = false;
  applicationUpdateLocked = false;
  if (['updating', 'update-request'].includes(state.operation) && !state.reloadForUpdate) setOperation('');
  void applicationUpdates?.refresh();
}

async function installApplicationUpdate() {
  if (state.closed || state.operation || isRunning() || state.texSetupBusy || state.folderPicker || anyEditorComposing()) {
    throw new Error(t('実行中の処理が終わってから，アプリを更新してください．'));
  }
  $('settings-dialog').close();
  if (document.querySelector('dialog[open]')) return;
  setOperation('update-request');
  try {
    if (!await confirmUnsaved(t('アプリを更新する前に，変更を保存しますか？'))) { releaseApplicationUpdate(); return; }
    manualUpdateConsent = true;
    manualUpdateTimer = setTimeout(() => {
      if (state.operation === 'update-request') releaseApplicationUpdate();
    }, 30000);
    return await api('/api/updates/install', { method: 'POST', projectRoot: null, body: {} });
  } catch (error) { releaseApplicationUpdate(); throw error; }
}

async function reconcileApplicationUpdate(attempt, update) {
  const current = update || await api('/api/updates', { projectRoot: null });
  if (state.closed || applicationUpdatePreparation.attempt !== attempt || !attempt?.ready) return;
  // The authenticated update status already identifies the running version.
  // Do not rescan the open project before resuming its tab.
  const version = current?.currentVersion || (await api('/api/state',{projectRoot:null}))?.version;
  if (applicationUpdatePreparation.attempt !== attempt || state.closed) return;
  if (!version) throw new Error(t('アプリのバージョンを確認できませんでした。'));
  if (notifyApplicationUpdate({version})) return;
  const interrupted = attempt.applying && applicationUpdates?.waitingForRestart;
  applicationUpdates?.clearRestartWait();
  if (['preparing', 'applying'].includes(current?.phase)) return;
  applicationUpdatePreparation.cancel(attempt.id);
  if (interrupted && !current?.error) {
    showError(new Error(t('v{version} で再接続しました。新しいバージョンへの更新を確認できませんでした。', {version})),
      { label: t('今すぐ確認'), run: async () => {
        clearError();
        await api('/api/updates/check', { method: 'POST', projectRoot: null, body: {} });
        await applicationUpdates.refresh({ reportError: true });
      }});
  }
}
function updateTools(meta) {
  if (!state.meta) return;
  for (const key of ['texBin', 'latexmk', 'toolError', 'synctex', 'synctexError']) state.meta[key] = meta[key] || '';
  state.meta.texPackages = meta.texPackages || null;
  if (meta.texSetup) { state.meta.texSetup = meta.texSetup; texSetup?.sync(meta.texSetup); }
  state.texPackages = state.meta.texPackages;
  updateApplicationDetails(meta);
  if ($('settings-dialog').open) renderToolStatus();
  renderEditorToolsNotice();
  renderControls();
}

let mainDocumentFilter;
const savedSettingsFields = ['language-setting','autosave-setting','tex-completion-setting','completion-on-type-setting','editor-font-size','main-file','compile-mode','tex-bin'];
let settingsInitialValues = new Map();
let settingsNavigation;
function settingsValues() {
  const controls = [...savedSettingsFields.map($), ...$('settings-form').querySelectorAll('[data-pdf-link-preview]')];
  return new Map(controls.map(control => [control,control.type === 'checkbox' ? control.checked : control.value]));
}
function updateSettingsNotice() {
  const dirty = [...settingsValues()].some(([control,value]) => settingsInitialValues.get(control) !== value);
  const notice = $('settings-save-status');
  notice.dataset.dirty = String(dirty);
  const immediate = settingsNavigation?.selected === 'app';
  notice.textContent = dirty ? t('未保存の変更があります。') : immediate ? '' : t('変更は保存すると反映されます。');
  $('save-settings').hidden = immediate && !dirty;
  const close = $('settings-form').querySelector('.settings-actions [data-close-dialog] span');
  close.dataset.i18n = immediate && !dirty ? '閉じる' : 'キャンセル';
  close.textContent=t(close.dataset.i18n);
}
function visibleProject() {
  return state.homeVisible ? null : state.meta?.project;
}

async function showSettings(section = 'editor') {
  if (state.operation || state.closed) return;
  if (isRunning()) { showError(new Error(t("コンパイルが終了してから設定を変更してください．"))); return; }
  const project = visibleProject();
  const generation = state.projectGeneration;
  const toolsGeneration = state.toolsGeneration;
  const previousTexBin = state.meta?.texBin || '';
  $('tex-bin').value = previousTexBin;
  renderToolStatus();
  $('main-file').replaceChildren();
  for (const file of project?.files || []) if (/\.tex$/i.test(file.path)) { const option = document.createElement('option'); option.value = file.path; option.textContent = file.path; $('main-file').append(option); }
  if (project?.main && ![...$('main-file').options].some(option => option.value === project.main)) { const option = document.createElement('option'); option.value = project.main; option.textContent = project.main; $('main-file').append(option); }
  $('main-file').value = project?.main || '';
  if (mainDocumentFilter) mainDocumentFilter.reset();
  else mainDocumentFilter = choiceFilter($('main-file'));
  $('compile-mode').value = project?.mode || 'document';
  $('autosave-setting').checked = state.preferences.autoSave;
  $('tex-completion-setting').checked = state.preferences.texCompletion;
  for (const input of document.querySelectorAll('[data-pdf-link-preview]')) input.checked = state.preferences.pdfLinkPreviews[input.dataset.pdfLinkPreview] !== false;
  $('completion-on-type-setting').checked = state.preferences.automaticCompletion;
  $('completion-on-type-setting').disabled = !state.preferences.texCompletion;
  $('language-setting').value = state.preferences.language;
  $('editor-font-size').value = String(state.preferences.editorFontSize);
  $('settings-project-options').hidden = !project;
  $('main-field').hidden = !project; $('mode-field').hidden = !project;
  $('shortcut-settings').hidden = state.meta?.platform !== 'windows' || state.meta?.shortcutsSupported === false;
  $('shortcut-store-help').hidden = !state.meta?.packageIdentity;
  settingsInitialValues=settingsValues();
  settingsNavigation ||= createSettingsNavigation($('settings-dialog'),updateSettingsNotice);
  settingsNavigation.select(section);
  $('settings-error').hidden = true; $('settings-dialog').showModal(); $('settings-form').querySelector('.settings-scroll').scrollTop=0;
  void startupSettings.refresh();
  void applicationUpdates?.refresh({ reportError: true });
  try {
    const meta = await api('/api/state');
    if (generation !== state.projectGeneration || toolsGeneration !== state.toolsGeneration) return;
    if (meta.project?.root !== state.meta?.project?.root) { handleExternalProjectChange(); return; }
    updateTools(meta);
    if ($('settings-dialog').open && $('tex-bin').value === previousTexBin) {
      $('tex-bin').value = state.meta.texBin;
      settingsInitialValues.set($('tex-bin'),$('tex-bin').value);
      updateSettingsNotice();
    }
  } catch (error) {
    if ($('settings-dialog').open) { $('settings-error').textContent = error.message || String(error); $('settings-error').hidden = false; }
  }
}

function stopForSettingsReset() {
  if (state.resetDetected) return;
  state.resetDetected = true;
  renderTabUpdate();
  state.persistenceReady = false;
  ++state.projectGeneration; ++state.openSequence; ++state.toolsGeneration;
  sessionStore.stop();
  browserSession.stop();
  applicationUpdates?.stop();
  applicationUpdatePreparation.cancel();
  texSetup?.destroy(); texManagement?.destroy();
  for (const timer of [state.pollTimer, state.autoSaveTimer, state.draftTimer, state.sessionTimer, state.outlineTimer, toastTimer, lineFlashTimer]) clearTimeout(timer);
  clearInterval(state.heartbeat);
  state.heartbeatPending = false;
  appearanceDraft = null;
  $('toast').hidden = true; clearError();
  setOperation('reset');
}

function removePreviousDraftBackups(generation) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('local-tex-editor-backup:drafts:')) continue;
      let backup;
      try { backup = JSON.parse(localStorage.getItem(key)); } catch { /* An unreadable backup cannot be restored. */ }
      if ((backup?.draftsGeneration || '') !== generation) localStorage.removeItem(key);
    }
  } catch { /* The server still checks the generation when browser storage is unavailable. */ }
}

function handleSettingsReset(data) {
  if (state.resetDetected) return;
  stopForSettingsReset();
  removePreviousDraftBackups(data.draftsGeneration || '');
  const documents = dirtyDocuments().map(doc => ({
    path: doc.path, name: basename(doc.path),
    content: doc.lineEnding === 'crlf' ? documentText(doc).replace(/\n/g, '\r\n') : documentText(doc),
  }));
  settingsReset.showNotice(documents);
}

function reloadAfterSettingsReset() {
  state.reloadAfterReset = true;
  location.reload();
}

async function resetSavedInformation(selection) {
  if (state.operation || state.closed || isRunning() || state.texSetupBusy || state.folderPicker) throw new Error(t('実行中の操作が終わってから初期化してください．'));
  const persistenceReady = state.persistenceReady;
  let resumeStorage = null;
  setOperation('resetting');
  try {
    await Promise.all([...state.documents.values()].map(doc => doc.saving).filter(Boolean));
    await state.saveQueue;
    const dirty = dirtyDocuments();
    if (dirty.length) {
      const message = selection.drafts
        ? t('草稿の削除も選ばれています．未保存の変更をファイルへ保存しますか？')
        : t('未保存の変更をファイルへ保存しますか？草稿に残した場合は，プロジェクトを開いて復元できます．');
      const answer = await choose({ title: t('未保存の原稿を確認してから初期化します'), description: `${dirty.map(doc => doc.path).join('\n')}\n\n${message}`,
        primary: t('保存して初期化'), secondary: t(selection.drafts ? '保存せず初期化' : '草稿に残して初期化') });
      if (answer === 'cancel') return false;
      if (answer === 'primary') await saveAll();
    }
    if (!selection.drafts) syncDrafts();
    if (!selection.settings) persistSession();
    resumeStorage = sessionStore.pauseKeys(key => (selection.settings && (key === 'preferences' || key.startsWith('session:'))) || (selection.drafts && key.startsWith('drafts:')));
    state.persistenceReady = false;
    state.resetInProgress = true;
    for (const timer of [state.autoSaveTimer, state.draftTimer, state.sessionTimer]) clearTimeout(timer);
    await sessionStore.settle();
    const result = await api('/api/settings/reset', { method: 'POST', body: selection, projectRoot: '', timeout: 60000 });
    stopForSettingsReset();
    if (selection.settings) {
      try { localStorage.removeItem('local-tex-editor-appearance'); localStorage.removeItem('local-tex-editor-theme'); localStorage.removeItem('local-tex-editor-language'); }
      catch { /* Browser caching is optional. */ }
    }
    removePreviousDraftBackups(result.draftsGeneration || '');
    return result;
  } catch (error) {
    // A lost response can follow a completed reset. The old generation makes
    // the state request open the reload notice before any old data is written.
    if (state.resetInProgress && !state.resetDetected && error instanceof APIError && error.status === 0) {
      try { await api('/api/state'); } catch { /* Keep the original error unless a reset was observed. */ }
    }
    if (!state.resetDetected) state.persistenceReady = persistenceReady;
    throw error;
  } finally {
    state.resetInProgress = false;
    if (!state.resetDetected) resumeStorage?.();
    setOperation('');
  }
}

async function saveSettings(event) {
  event.preventDefault(); if (state.operation) return;
  const body = {};
  const language = $('language-setting').value;
  const languageChanged = language !== state.preferences.language;
  const texBin = $('tex-bin').value.trim();
  if (!state.texSetupBusy && texBin !== (state.meta?.texBin || '')) body.texBin = texBin;
  const project = visibleProject();
  if (project && $('main-file').value !== project.main) body.main = $('main-file').value;
  if (project && $('compile-mode').value !== project.mode) body.mode = $('compile-mode').value;
  setOperation('settings'); setDialogBusy($('settings-dialog'), true); $('settings-error').hidden = true;
  try {
    if (Object.keys(body).length) { ++state.toolsGeneration; const meta = await api('/api/settings', { method: 'PUT', body }); await applyMeta(meta); }
    state.preferences.autoSave = $('autosave-setting').checked;
    state.preferences.texCompletion = $('tex-completion-setting').checked;
    for (const input of document.querySelectorAll('[data-pdf-link-preview]')) state.preferences.pdfLinkPreviews[input.dataset.pdfLinkPreview] = input.checked;
    viewer.citationTitles?.refresh(); assetPreview.citationTitles?.refresh();
    state.preferences.automaticCompletion = $('completion-on-type-setting').checked;
    applyCompletionSettings();
    state.preferences.language = language;
    applyEditorFontSize($('editor-font-size').valueAsNumber);
    savePreferences(); await sessionStore.flush();
    if (state.resetDetected) return;
    applyLanguage(language);
    if (languageChanged) {
      const sequence = ++state.statusRequestSequence;
      const meta = await api('/api/state');
      if (meta.project?.root === state.meta?.project?.root) await applyMeta(meta, false, sequence);
    }
    $('settings-dialog').close(); clearError(); updateAutoSaveStatus(); toast(t("設定を保存して反映しました．"));
  }
  catch (error) { $('settings-error').textContent = error.message || String(error); $('settings-error').hidden = false; }
  finally { setDialogBusy($('settings-dialog'), false); setOperation(''); }
}

async function createShortcut(destination) {
  if (state.operation || state.closed || state.meta?.platform !== 'windows') return;
  const pin = destination === 'pin-start';
  const resultElement = $('shortcut-result');
  resultElement.removeAttribute('data-i18n');
  resultElement.hidden = false;
  resultElement.classList.remove('error');
  resultElement.setAttribute('role', 'status');
  resultElement.textContent = t(pin || destination === 'unpin-start' ? 'Windows のピン留め操作を開いています…' : destination === 'remove-desktop' ? 'ショートカットを削除しています…' : 'デスクトップにショートカットを作成しています…');
  $('shortcut-paths').hidden = true;
  setOperation('shortcut');
  setDialogBusy($('settings-dialog'), true);
  try {
    const result = await api('/api/shortcuts', { method: 'POST', body: { destination }, timeout: 0, projectRoot: null });
    resultElement.textContent = result.message;
    $('shortcut-path').textContent = result.shortcut || '';
    $('shortcut-executable').textContent = result.executable || '';
    $('shortcut-executable').parentElement.hidden = !result.executable;
    $('shortcut-paths').hidden = !result.shortcut;

  } catch (error) {
    resultElement.textContent = error.message;
    resultElement.classList.add('error');
    resultElement.setAttribute('role', 'alert');
  } finally {
    setDialogBusy($('settings-dialog'), false);
    setOperation('');
  }
}

async function refreshFiles() {
  if (state.operation || !state.meta?.project) return;
  const generation = state.projectGeneration, sequence = ++state.statusRequestSequence;
  const meta = await api('/api/state');
  if (generation !== state.projectGeneration || sequence < state.statusAppliedSequence) return;
  if (meta.project?.root !== state.meta.project.root) { handleExternalProjectChange(); return; }
  if (!await applyMeta(meta, false, sequence)) return;
  await refreshOpenDocuments({ force: true }); await indexProject(true); syncBibliographies(true); toast(t("ファイル一覧を更新しました．"));
}

let newFileFolder = '';
function newFileDestination() {
  return creationPath(newFileFolder,$('new-file-path').value);
}
function updateNewFileDestination() {
  const root = state.meta?.project?.root;
  const path = newFileDestination();
  $('new-file-destination').textContent = root ? basename(root) + '/' + path : '';
  const named = !!$('new-file-path').value.trim() && !path.endsWith('/');
  $('create-file').disabled = !named || !fileTemplatePicker?.getState().ready || !!state.operation || state.closed || !projectIsAvailable();
}
function showNewFile(folder = '') {
  if (!projectIsAvailable() || state.operation || state.closed) return;
  newFileFolder = folder;
  $('new-file-form').querySelector('.new-file-example').open = false;
  $('new-file-path').value = '';
  fileTemplatePicker.reset();
  $('new-file-error').hidden = true; $('new-file-dialog').showModal(); $('new-file-path').focus();
  $('new-file-path').setSelectionRange($('new-file-path').value.length, $('new-file-path').value.length);
}

async function fileActionAPI(endpoint,options={}) {
  if(endpoint === '/api/entry' && options.method === 'PATCH'){
    const plan=await api('/api/entry/links',{method:'POST',projectRoot:options.projectRoot,body:{path:options.body.path,newPath:options.body.newPath},timeout:0});
    if(plan.files?.length || plan.unreadable?.length){
      const {reviewMove}=await loadFeature('manuscript-actions',()=>import('./manuscript-actions.js'));
      const paths=await reviewMove(plan,path=>isDirty(state.documents.get(path)));
      if(paths===null) throw new DOMException(t('操作を取り消しました．'),'AbortError');
      options={...options,body:{...options.body,linkToken:plan.token,linkFiles:paths}};
    }
  }
  return api(endpoint,options);
}

async function beginFileAction() {
  setOperation('file-action');
  await state.saveQueue;
  await Promise.allSettled([...state.pendingFiles.values()]);
  setOperation('file-action');
  syncDrafts(); persistSession();
}

function uploadProjectFile(path, file, { projectRoot, revision, signal } = {}) {
  return api(`/api/files/import?path=${encodeURIComponent(path)}`, {
    method: 'POST', body: file, binary: true, projectRoot, signal, timeout: 120000,
    headers: revision ? { 'X-File-Revision': revision } : {},
  });
}

async function applyImportedFile(result) {
  const paths = [...new Set((result.importedPaths || [result.path]).filter(path => typeof path === 'string' && path))];
  for (const path of paths) {
    state.texIndex.delete(path);
    for (let end = path.lastIndexOf('/'); end > 0; end = path.lastIndexOf('/', end - 1)) state.directoryState.set(path.slice(0, end), true);
  }
  await applyMeta(result.state);
  if (state.build && paths.length) {
    state.build.sourceChanged = true;
    if (state.build.pdfReady && paths.some(path => sourceAffectsPDF(path, state.build.pdfMarkdownInputs))) state.build.pdfSourceChanged = true;
  }
  for (const [, slot] of visibleEditorSlots()) for (const path of paths) slot.rich?.refreshImages(path, { caseInsensitive: state.meta?.platform === 'windows' });
  markdownPreview?.refresh();
  await indexProject();
  updatePreviewNote(); persistSession(); clearError();
}

async function inspectOpenDocuments(entry, action) {
  if (action === 'copy') return;
  for (const doc of state.documents.values()) {
    if (!entryContains(entry, doc.path)) continue;
    const listed = entry.directory && Array.isArray(entry.entries) ? entry.entries.find(item => item.path === doc.path && !item.directory) : null;
    if (entry.directory && Array.isArray(entry.entries) && !listed && action === 'delete') continue;
    const revision = entry.directory ? listed?.contentRevision ?? (await api(`/api/file?path=${encodeURIComponent(doc.path)}`)).revision : entry.contentRevision;
    if (doc.revision !== revision || doc.conflict) throw new Error(`${doc.path}\n${fileActionText('stale')}`);
  }
}

function openProjectPaths() {
  return [...state.documents.keys(), ...state.assets.keys(), ...state.tabOrder, ...state.pendingFiles.keys(), ...(state.drafts.entries || []).map(draft => draft.path)];
}

function assertNewFilePathAvailable(path, sourceEntry = null) {
  const candidates = openProjectPaths();
  const conflict = fileDestinationConflict(path, candidates, { source: sourceEntry, platform: state.meta?.platform });
  if (conflict) throw new Error(`${conflict}\n${fileActionText('occupied')}`);
}

async function handleFileDrop({ source, target, placement }) {
  const project = state.meta?.project;
  if (!projectIsAvailable() || state.operation || state.closed || state.externalProjectChanged || isRunning()) return false;
  const parentOf = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const parent = placement === 'root' ? '' : placement === 'inside' ? target.path : parentOf(target.path);
  if (source.directory && (parent === source.path || parent.startsWith(`${source.path}/`))) throw new Error(t('フォルダーをその中へ移動することはできません．'));
  const path = parent ? `${parent}/${basename(source.path)}` : basename(source.path);
  const move = path !== source.path;
  if (!move && (source.path === target.path || ['inside', 'root'].includes(placement))) return false;
  let order = captureFileOrder(project, { sort: state.preferences.fileSort, locale: getLanguage(), fileOrder: state.fileOrder });
  let finish = null;
  if (move) {
    await beginFileAction();
    try {
      const entry = await api(`/api/entry?path=${encodeURIComponent(source.path)}`, { projectRoot: project.root, timeout: 60000 });
      await inspectOpenDocuments(entry, 'rename');
      assertNewFilePathAvailable(path, entry);
      const result = await fileActionAPI('/api/entry', { method: 'PATCH', projectRoot: project.root, body: { path: entry.path, newPath: path, revision: entry.revision }, timeout: 60000 });
      order = mapFileOrder(order, entry.path, result.path, entry.directory);
      finish = await applyEntryChange(result);
      for (let end = result.path.lastIndexOf('/'); end > 0; end = result.path.lastIndexOf('/', end - 1)) state.directoryState.set(result.path.slice(0, end), true);
    } finally { setOperation(''); }
  }
  order = captureFileOrder(state.meta.project, { sort: 'manual', locale: getLanguage(), fileOrder: order });
  state.fileOrder = placeInFileOrder(order, path, { parent, anchor: ['before', 'after'].includes(placement) ? target.path : '', after: placement === 'after' });
  state.preferences.fileSort = 'manual'; savePreferences(); persistSession(); renderTree();
  await finish?.();
  const focused = source.directory ? $('file-tree').querySelector(`.tree-directory[data-path="${CSS.escape(path)}"] > summary`) : state.treeButtons.get(path);
  focused?.focus({ preventScroll: true });
  toast(move ? t('「{path}」へ移動しました．', { path }) : t('ファイル一覧の順番を変更しました．'));
  return true;
}

async function applyEntryChange(result) {
  const { oldPath, path, directory, removed } = result;
  if (result.copied) {
    if (directory) state.directoryState.set(path, true);
    for (let end = path.lastIndexOf('/'); end > 0; end = path.lastIndexOf('/', end - 1)) state.directoryState.set(path.slice(0, end), true);
    const importedPaths = directory ? result.state.project.files.filter(file => entryContains({ path, directory }, file.path)).map(file => file.path) : [path];
    await applyImportedFile({ ...result, importedPaths });
    return directory ? undefined : () => openFile(path);
  }
  if (!oldPath) { await applyMeta(result.state); persistSession(); return; }
  rememberEditorPosition(); ++state.projectGeneration;
  state.pendingFiles.clear(); clearTimeout(state.outlineTimer);
  const affected = value => !!value && entryContains({ path: oldPath, directory }, value);
  if (!removed) await prepareEditorLanguage(path);
  const mapped = value => affected(value) ? (removed ? '' : mapEntryPath(value, oldPath, path, directory)) : value;
  const wasActive = affected(state.activePath), wasMarkdown = affected(state.lastMarkdownPath);
  const previousPane = state.activePane;
  for (const slot of Object.values(editorSlots)) { slot.openSequence = (slot.openSequence || 0) + 1; slot.pendingPath = ''; }
  if (removed) {
    for (const [name, slot] of Object.entries(editorSlots)) if (affected(slot.path)) destroyEditorSlot(name);
    for (const key of state.documents.keys()) if (affected(key)) state.documents.delete(key);
    for (const key of state.assets.keys()) if (affected(key)) state.assets.delete(key);
    if (wasActive) { state.activePath = ''; state.editor = null; assetPreview.hide(); }
    if (!editorSlots.secondary.view) state.splitEditors = false;
  } else {
    for (const slot of Object.values(editorSlots)) slot.path = mapped(slot.path);
    const documents = [...state.documents];
    for (const [key, doc] of documents) if (affected(key)) { state.documents.delete(key); doc.path = mapped(key); state.documents.set(doc.path, doc); }
    for (const [key, asset] of [...state.assets]) if (affected(key)) { state.assets.delete(key); asset.path = mapped(key); state.assets.set(asset.path, asset); }
    state.activePath = mapped(state.activePath);
    for (const [key, doc] of documents) if (affected(key)) {
      applyDocumentTransaction(doc, doc.state.update({ effects: [editorDocumentPath.reconfigure(documentPathExtension(doc.path)), editorCompletion.reconfigure(completionExtension(doc.path))] }));
    }
  }
  state.tabOrder = state.tabOrder.map(mapped).filter(Boolean);
  state.lastMarkdownPath = mapped(state.lastMarkdownPath);
  state.directoryState = new Map([...state.directoryState].map(([key, value]) => [mapped(key), value]).filter(([key]) => key));
  state.fileOrder = mapFileOrder(state.fileOrder, oldPath, path, directory, removed);
  if (state.session) state.session.positions = Object.fromEntries(Object.entries(state.session.positions || {}).map(([key, value]) => [mapped(key), value]).filter(([key]) => key));
  state.drafts = { version: 1, updatedAt: Date.now(), entries: (state.drafts.entries || []).filter(item => !removed || !affected(item.path)).map(item => ({ ...item, path: mapped(item.path) })) };
  sessionStore.write(`drafts:${state.meta.project.root}`, state.drafts, 0);
  navigationHistory?.mapEntries(location => {
    for (const key of ['source', 'asset', 'markdown']) {
      if (!location[key]?.path || !affected(location[key].path)) continue;
      if (removed) return null;
      location[key].path = mapped(location[key].path);
    }
    return location;
  });
  if (wasMarkdown) markdownPreview?.reset();
  state.texIndex.clear(); state.indexing = false; state.indexError = ''; rebuildIndex();
  await applyMeta(result.state);
  for(const file of result.updatedLinks || []){
    const doc=state.documents.get(file); if(!doc || isDirty(doc))continue;
    const remote=await api('/api/file?path='+encodeURIComponent(file));
    if(isDirty(doc))continue;
    const tr=doc.state.update({changes:changedText(doc.state.doc.toString(),remote.content),annotations:isolateHistory.of('full')});
    doc.revision=remote.revision; doc.savedDoc=tr.state.doc;doc.lineEnding=remote.lineEnding;
    applyDocumentTransaction(doc,tr);updateDocumentIndicators(doc);
  }

  for (const [name, slot] of visibleEditorSlots()) {
    if (slot.rich) slot.rich.setDocument({ text: slot.view.state.doc.toString(), path: slot.path, projectRoot: state.meta?.project?.root });
    ensureRichEditor(slot, name);
  }
  if (state.build) {
    state.build.sourceChanged = true;
    if (state.build.pdfReady) state.build.pdfSourceChanged = true;
  }
  if (wasActive && removed) {
    const pane = editorSlots[previousPane].view ? previousPane : editorSlots.primary.view ? 'primary' : editorSlots.secondary.view ? 'secondary' : null;
    if (pane) activateEditorPane(pane);
    else {
      state.activePane = 'primary'; $('editor').hidden = true; $('editor-empty').hidden = false;
      $('active-filename').textContent = t('原稿'); $('save-status').textContent = ''; $('conflict-banner').hidden = true;
      document.title = 'Local TeX Web Editor';
    }
  } else if (state.documents.has(state.activePath)) activateEditorPane(state.activePane);
  updateSourceLayout(); renderTree(); renderTabs(); renderPaneSelectors(); renderOutline(); renderRecovery(); renderControls(); updateCursor(); updatePreviewNote(); updateDocumentPreview({ immediate: true });
  syncDrafts(); persistSession();
  return async () => {
    if ((!state.activePath || !editorSlots.primary.path) && state.tabOrder.length) {
      await openFile(state.tabOrder[0], { pane: 'primary', focus: !state.activePath });
      if (previousPane === 'secondary' && editorSlots.secondary.view) activateEditorPane(previousPane);
    }
    else if (wasActive && state.assets.has(state.activePath)) await selectAsset(state.assets.get(state.activePath));
    await indexProject(true); persistSession();
  };
}

async function createFile(event) {
  event.preventDefault(); if (state.operation || !projectIsAvailable()) return;
  const path = newFileDestination(); if (!path || path.endsWith('/')) return;
  setOperation('creating'); setDialogBusy($('new-file-dialog'), true); fileTemplatePicker.setBusy(true); $('new-file-error').hidden = true;
  let created = null;
  try {
    assertNewFilePathAvailable(path);
    const { content } = fileTemplatePicker.getValue();
    await prepareEditorLanguage(path);
    const file = await api('/api/file', { method: 'PUT', body: { path, content, revision: '' } });
    created = makeDocument(file); state.documents.set(file.path, created);
    const sequence = ++state.statusRequestSequence;
    const meta = await api('/api/state'); await applyMeta(meta, false, sequence);
    $('new-file-dialog').close(); clearError();
  } catch (error) { $('new-file-error').textContent = error.message || String(error); $('new-file-error').hidden = false; }
  finally { setDialogBusy($('new-file-dialog'), false); setOperation(''); fileTemplatePicker.setBusy(false); }
  if (created) selectDocument(created);
}

function showRawLog(raw) {
  $('log-panel').classList.toggle('show-raw-log', raw);
  $('build-log').hidden = !raw;
  $('log-view-raw').setAttribute('aria-pressed', String(raw));
  $('log-view-issues').setAttribute('aria-pressed', String(!raw));
}
onClick('log-view-issues', () => showRawLog(false));
onClick('log-view-raw', () => showRawLog(true));
function setLogExpanded(expanded) {
  $('log-panel').classList.toggle('expanded-log',expanded);
  const control = $('log-expand');
  const key = expanded ? '元の大きさに戻す' : '拡大';
  control.dataset.i18n = key;
  control.textContent = t(key);
  control.setAttribute('aria-pressed', String(expanded));
}
onClick('log-expand', () => setLogExpanded(!$('log-panel').classList.contains('expanded-log')));
function revealRawLogLine(line) {
  setLogVisible(true); showRawLog(true);
  const output = $('build-log');
  const lines = state.fullLog.split(/\r?\n/);
  const index = Math.max(0, Math.min(lines.length - 1, line - 1));
  const mark = document.createElement('mark'); mark.textContent = lines[index];
  output.replaceChildren(lines.slice(0, index).join('\n') + (index ? '\n' : ''), mark, '\n' + lines.slice(index + 1).join('\n'));
  output.focus({ preventScroll: true }); mark.scrollIntoView({block:'center'});
}
function setLogVisible(visible) {
  if (!visible) setLogExpanded(false);
  $('log-panel').hidden = !visible;
  if (visible) renderLogLocations();
  $('log-toggle').setAttribute('aria-expanded', String(visible));
  panelLayout.refresh();
}
function formatElapsed(ms) { const seconds = Math.max(0, Math.round(ms / 1000)); return seconds < 60 ? t("{value0} 秒", { value0: seconds }) : t("{value0} 分 {value1} 秒", { value0: Math.floor(seconds / 60), value1: seconds % 60 }); }
function updateElapsed() {
  const build = state.build;
  const ms = build?.status === 'running' && build.startedAt ? Date.now() - new Date(build.startedAt).getTime() : build?.elapsedMs;
  $('build-elapsed').textContent = typeof ms === 'number' && Number.isFinite(ms) ? formatElapsed(ms) : '';
}

function updatePreviewNote() {
  const build = state.build;
  const pdf = currentCompiledPDF();
  updatePDFDetails();
  const note = $('pdf-note'); const label = $('pdf-state');
  note.hidden = true; note.classList.remove('error'); label.classList.remove('stale');
  if (!pdf) { label.textContent = t('コンパイル前'); return; }
  const relevantBuild = build && (build.pdfBuildId === pdf.buildId || build.main === pdf.main);
  if (relevantBuild && build.status === 'failed') { note.textContent = t("最新のコンパイルに失敗しました．前回成功した PDF を表示しています．"); note.classList.add('error'); label.textContent = t("前回の PDF"); }
  else if (relevantBuild && build.status === 'cancelled') { note.textContent = t("コンパイルを停止しました．前回成功した PDF を表示しています．"); label.textContent = t("前回の PDF"); }
  else if (relevantBuild && build.status === 'running') { note.textContent = t("コンパイル中です．完了すると PDF が更新されます．"); label.textContent = t("更新待ち"); }
  else if (pdf.sourceChanged || dirtyDocuments().some(doc => sourceAffectsPDF(doc.path))) { note.textContent = t("原稿に変更があります．最新の内容を確認するにはコンパイルしてください．"); label.textContent = t("原稿に変更あり"); }
  else { label.textContent = viewer.hasRendered && viewer.buildId === pdf.buildId ? t("更新済み") : t("読み込み中"); return; }
  note.hidden = false; label.classList.add('stale');
}

function updatePDFDetails() {
  const pdf = currentCompiledPDF();
  const main = pdf?.main || '';
  $('pdf-name').textContent = pdf?.name || (main ? basename(main).replace(/\.tex$/i, '') + '.pdf' : '—');
  $('pdf-document').textContent = main || '—';
}

function applyBuild(build, { compiledSnapshot = false } = {}) {
  if (state.closed) return;
  if (build && state.build) {
    if (build.id === state.build.id && state.build.status !== 'running' && build.status === 'running') return;
    if (build.id !== state.build.id && Date.parse(build.startedAt) < Date.parse(state.build.startedAt)) return;
    // A response that began before a save must not clear that save's notice.
    if (build.id === state.build.id && state.build.sourceChanged) build = { ...build, sourceChanged: true };
    if (build.pdfBuildId && build.pdfBuildId === state.build.pdfBuildId && state.build.pdfSourceChanged) build = { ...build, pdfSourceChanged: true };
  }
  const previouslyRunning = isRunning();
  const previousBuildID=state.build?.id;
  const previousPDF = state.build?.pdfBuildId;
  state.build = build || null;
  const labels = { running: t("コンパイル中"), success: t("コンパイル完了"), failed: t("コンパイル失敗"), cancelled: t("停止しました") };
  $('build-status').textContent = labels[build?.status] || t("コンパイル前");
  $('build-status').dataset.status = build?.status || 'idle';
  if (build?.id && ['success','cancelled'].includes(build.status) && !state.homeVisible &&
      (previouslyRunning || (!compiledSnapshot && previousBuildID!==build.id))) {
    completedBuild=build.id; clearTimeout(buildNoticeTimer);
    buildNoticeTimer=setTimeout(()=>{completedBuild='';updateBuildNotice();},8000);
  }
  updateBuildNotice();
  $('log-indicator').hidden = build?.status !== 'failed';
  updateElapsed();
  if (build) {
    const text = [build.command ? `$ ${build.command}` : '', build.log || '', build.error ? `\n${build.error}` : ''].filter(Boolean).join('\n').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
    state.fullLog = text || t("プロセスからの出力を待っています…");
    const output = $('build-log'); const follow = output.scrollHeight - output.scrollTop - output.clientHeight < 55;
    const displayed = state.fullLog.length > 300000 ? t("ログの末尾 300,000 文字を表示しています．「コピー」で受け取ったログ全体を取得できます．\n\n{value0}", { value0: state.fullLog.slice(-300000) }) : state.fullLog;
    if (output.textContent !== displayed) { output.textContent = displayed; if (follow) output.scrollTop = output.scrollHeight; renderLogLocations(); }
    const exit = Number.isInteger(build.exitCode) ? t("終了コード {value0}", { value0: build.exitCode }) : t("実行中");
    $('log-meta').textContent = `${exit}${build.finishedAt ? ` · ${formatElapsed(build.elapsedMs || 0)}` : ''}`;
    if (build.status === 'failed' && state.reportedBuild !== `${build.id}:failed`) {
      state.reportedBuild = `${build.id}:failed`; setLogExpanded(false); setLogVisible(true);
      const failure = build.error || t("コンパイルに失敗しました (終了コード {value0})．ログを確認してください．", { value0: build.exitCode ?? t("不明") });
      showError(new Error(failure));
      loadLogIssues().then(({buildFailureHint}) => {
        if (state.build?.id === build.id && !$('app-error').hidden && $('error-text').textContent === failure) {
          const hint = buildFailureHint(build.log, getLanguage());
          if (hint) $('error-text').textContent = hint;
        }
      }).catch(() => {});
    }
    if (build.status === 'running') schedulePoll(650);
    else { clearTimeout(state.pollTimer); state.pollTimer = null; }
  } else {
    state.fullLog = ''; $('build-log').textContent = t("コンパイルすると，ここにコマンドとログが表示されます．"); $('log-meta').textContent = '';
    renderLogLocations();
  }
  const entries = state.meta?.compiledPDFs || [];
  const currentID = viewer.requestedBuildId || viewer.buildId;
  const currentMain = currentCompiledPDF()?.main || viewer.documentMain;
  const missingCurrentPDF = compiledSnapshot && currentID && currentMain && !entries.some(entry => entry.main === currentMain);
  if (compiledSnapshot) {
    const available = new Set(entries.map(entry => entry.main));
    navigationHistory?.mapEntries(location => !location.pdf?.main || available.has(location.pdf.main) ? location :
      location.surface === 'pdf' ? null : { ...location, pdf: null });
    if (state.session?.pdf?.main && !available.has(state.session.pdf.main)) state.session.pdf = null;
    if (state.session?.pdfPositions) for (const main of Object.keys(state.session.pdfPositions)) if (!available.has(main)) delete state.session.pdfPositions[main];
  }
  let nextPDF = null;
  // Deleting the latest build changes pdfBuildId to a remaining document. Only
  // a newly completed compilation should move away from another open PDF.
  if (build?.pdfReady && build.status === 'success' && build.id === build.pdfBuildId && build.pdfBuildId !== previousPDF) nextPDF = compiledPDFFromBuild(build);
  if (missingCurrentPDF) {
    nextPDF = compiledPDFFromBuild(build) || [...entries].sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt))[0];
  } else if (!currentID) {
    nextPDF = entries.find(entry => entry.main === state.session?.pdf?.main) || nextPDF || compiledPDFFromBuild(build) ||
      [...entries].sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt))[0];
  } else if (compiledSnapshot && !entries.some(entry => entry.buildId === currentID)) {
    nextPDF ||= entries.find(entry => entry.main === currentMain);
  }
  if (missingCurrentPDF) {
    state.previewPDF = null;
    const positions = Object.fromEntries(Object.entries(viewer.getPositions()).filter(([main]) => entries.some(entry => entry.main === main)));
    viewer.reset().catch(showError); viewer.restorePosition(null, positions);
  }
  if (nextPDF) loadCompiledPDF(nextPDF).catch(showError);
  else if (!build?.pdfReady && !state.meta?.compiledPDFs?.length && (viewer.document || viewer.loadingTask || viewer.requestedBuildId)) {
    state.previewPDF = null; viewer.reset().catch(showError);
  }
  if (compiledSnapshot) { viewer.forgetMissingDocuments(entries.map(entry => entry.main)); scheduleSession(); }
  updatePreviewNote(); renderControls();
  updateAutoSaveStatus();
  if (previouslyRunning && !isRunning()) { scheduleAutoSave(); runTask(heartbeat); }
}

function schedulePoll(delay) {
  clearTimeout(state.pollTimer);
  if (state.closed) return;
  state.pollTimer = setTimeout(() => runTask(pollBuild), delay);
}
async function pollBuild() {
  if (state.polling || state.closed || !state.meta?.project) return;
  state.polling = true;
  const generation = state.projectGeneration;
  const entriesVersion = state.projectEntriesVersion;
  const expectedId = state.build?.id;
  try {
    const build = await api('/api/build');
    if (state.closed || generation !== state.projectGeneration) return;
    if (entriesVersion !== state.projectEntriesVersion) { if (isRunning()) schedulePoll(650); return; }
    if (expectedId && state.build?.id !== expectedId && build?.id !== state.build?.id) return;
    applyBuild(build);
  }
  catch (error) { if (generation === state.projectGeneration) { showError(error); if (isRunning()) schedulePoll(3000); } }
  finally { state.polling = false; }
}

function activateDocumentAction() {
  if (!isMarkdown(activeDocument()?.path)) return startBuild();
  if (markdownPreviewOnScreen()) {
    setPreviewVisible(false);
    focusEditorSlot();
  } else {
    if (state.previewChoice === 'pdf') setPreviewChoice('auto');
    setPreviewVisible(true);
    updateDocumentPreview({immediate:true});
  }
}
async function startBuild() {
  if (state.homeVisible || state.operation || isRunning() || !projectIsAvailable() || state.closed) return;
  if (state.editor?.composing) return;
  const doc = activeDocument();
  const useMarkdown = !!doc && isMarkdown(doc.path);
  const main = currentCompileTarget();
  if (state.homeVisible || !doc) return;
  if (useMarkdown) {
    // The keyboard shortcut saves the document while reading either preview.
    setOperation('previewing');
    try {
      await saveAll();
      updateDocumentPreview({immediate:true});
      markdownPreview?.refresh();
    } finally { setOperation(''); }
    return;
  }
  if (!main) return;
  if (state.texSetupBusy || missingTeXPrograms(state.meta).length) {
    await texSetup?.open({ reason: 'compile', progress: state.texSetupBusy, target: { root: state.meta.project.root, main } });
    return;
  }
  setOperation('compiling'); $('build-status').textContent = t("ファイルを保存しています…"); clearError();
  try {
    await saveAll();
    const build = await api('/api/build', { method: 'POST', body: { main } });
    applyBuild(build);
  } catch (error) {
    if (!error?.shown) showError(error, error.status === 503
      ? { label: t('TeX をインストール…'), run: () => texSetup?.open({ reason: 'compile', target: { root: state.meta?.project?.root, main } }) } : undefined);
  }
  finally { setOperation(''); if (!isRunning()) { const current = state.build; $('build-status').textContent = current ? ({ success: t("コンパイル完了"), failed: t("コンパイル失敗"), cancelled: t("停止しました") }[current.status] || t("コンパイル前")) : t("コンパイル前"); } }
}

async function stopBuild() {
  if (!isRunning() || state.operation) return;
  $('stop-button').disabled = true;
  try { const build = await api('/api/build/stop', { method: 'POST', body: {}, timeout: 30000 }); applyBuild(build); }
  finally { renderControls(); }
}

function renderControls() {
  if (state.updateNoticeVersion) renderTabUpdate();
  removedFilesNotice?.render();
  const project = state.meta?.project;
  const available = projectIsAvailable();
  const busy = !!state.operation || state.closed;
  const doc = activeDocument();
  $('project-name').disabled = busy || state.homeVisible || !available || !project;
  const running = isRunning();
  const useMarkdown = !!doc && isMarkdown(doc.path);
  const main = currentCompileTarget();
  const pdf = currentCompiledPDF();
  const showAction = useMarkdown || !!main;
  $('compile-bar').hidden = state.homeVisible || (!running && !showAction);
  $('compile-button').hidden = !showAction;
  $('main-document').hidden = !main;
  $('compile-button').disabled = busy || running || !available || (!useMarkdown && (!main || state.texSetupBusy)) || state.externalProjectChanged;
  if (useMarkdown) updateMarkdownPreviewButton();
  else {
    $('compile-button').removeAttribute('aria-pressed');
    $('compile-label').textContent = state.operation === 'compiling' ? t("保存しています…") : running ? t("コンパイル中") : t("コンパイル");
    $('compile-button').title = t("保存して {value0} をコンパイル ({value1}+Enter)", { value0:main || t("原稿"), value1:shortcutModifier });
  }
  $('main-document-label').textContent = useMarkdown ? `${doc.path} · Markdown` : project ? `${main || t("原稿を選択")} · ${t(modeLabels[project.mode] || project.mode)}` : t("原稿を選択");
  $('main-document').title = useMarkdown ? t("編集とコンパイルの設定を開く") : t("コンパイル対象: {value0}\n既定のメイン文書とコンパイラーの設定を開く", { value0: main || t("未選択") });
  $('compile-icon').classList.toggle('spinning', running || state.operation === 'compiling');
  $('compile-icon').textContent = running || state.operation === 'compiling' ? '' : '▶';
  $('stop-button').hidden = !running; $('stop-button').disabled = busy || !running;
  $('save-button').disabled = busy || !available || !doc || !!doc.saving || !isDirty(doc) || state.externalProjectChanged;
  $('find-button').disabled = !doc || state.closed;
  const missingSynctex = state.meta && typeof state.meta.synctex === 'string' && !state.meta.synctex;
  $('synctex-forward').disabled = busy || state.syncing || !doc || !project || state.externalProjectChanged ||
    (!useMarkdown && (!(viewer.ready || (state.previewMode === 'markdown' && viewer.document)) || !pdf?.synctexReady || missingSynctex));
  $('synctex-forward').title = useMarkdown ? t("カーソル位置を Markdown で表示 ({value0}+クリックでも移動)", { value0: shortcutModifier }) : missingSynctex ? t("SyncTeX が見つかりません．設定に導入の手順があります．") : pdf?.synctexReady ? t("カーソル位置を PDF で表示 ({value0}+クリックでも移動)", { value0: shortcutModifier }) : t("SyncTeX を使うには，このアプリで PDF をコンパイルしてください．");
  $('synctex-forward').setAttribute('aria-label', t(useMarkdown ? 'Markdown のプレビューの位置へ移動' : 'PDF の位置へ移動'));
  $('main-document').disabled = busy || !project || running;
  $('settings-button').disabled = busy || running;
  $('settings-tex-setup').disabled = busy || running;
  $('settings-tex-setup').firstElementChild.textContent = t(state.texSetupBusy ? 'セットアップの進捗を見る' : 'TinyTeX をインストール…');
  $('settings-tex-management').disabled = busy || running || state.texSetupBusy || !(teXEnvironment(texSetup?.snapshot).directory || state.meta?.latexmk);
  $('tex-bin').disabled = busy || state.texSetupBusy;
  $('project-tex-bin').disabled = busy || state.texSetupBusy || !!state.folderPicker;
  $('show-project').disabled = busy;
  $('welcome-open').disabled = busy;
  const setupCannotStop = isTeXSetupRunning(texSetup?.snapshot) && texSetup.snapshot.cancelable === false;
  $('shutdown-button').disabled = state.closed || state.operation === 'shutdown' || (state.connected && (busy || setupCannotStop));
  $('shutdown-button').title = t(!state.connected ? 'このタブを閉じる' : setupCannotStop ? 'TeX の処理が終わるまでお待ちください．' : 'アプリを終了する');
  $('new-file').disabled = busy || !available;
  $('import-files').disabled = busy || !available || running;
  $('file-sort').disabled = busy || !project;
  $('close-all-tabs').disabled = busy || !state.tabOrder.length;
  $('refresh-files').disabled = busy || !project;
  $('download-pdf').disabled = !pdf || busy;
  $('save-as-pdf').disabled = !pdf || busy;
  $('copy-log').disabled = !state.fullLog;
  $('theme-toggle').disabled = state.closed;
  $('help-button').disabled = state.closed;
  help?.refresh();
  texSetup?.update();
  texManagement?.update();
  $('project-search-button').disabled = busy || !project;
  $('split-editors').disabled = busy || !doc;
  for (const id of ['reference-tools', 'document-history', 'insert-image', 'insert-table']) $(id).disabled = busy || !doc;
  for (const id of ['markdown-new-page', 'markdown-export-pdf']) $(id).disabled = busy || !useMarkdown;
  $('pdf-export-text').disabled = busy || !project;
  for (const id of ['project-templates', 'welcome-template', 'welcome-empty']) $(id).disabled = busy || running;
  for (const slot of Object.values(editorSlots)) slot.select.disabled = busy;
  for (const control of $('markdown-editing').querySelectorAll('button, select')) control.disabled = busy;
  $('toggle-preview').disabled = state.closed;
  $('go-home').disabled = busy;
  renderRecentControls(); projectHome?.refresh(); renderWorkspaceView();
  projectZIP?.refresh();
  updateEditorModeControls(); updatePreviewVisibilityControls();
  updateNavigationControls();
  renderCompiledPDFList();
  showProjectStatusNotice();
  if (fileTemplatePicker && $('new-file-dialog').open) updateNewFileDestination();
  for (const button of state.treeButtons.values()) button.disabled = busy;
  for (const tab of state.tabElements.values()) { tab.button.disabled = busy; tab.close.disabled = busy; }
}

async function fetchCompiledPDF(entry, projectRoot) {
  const response = await fetch(`/api/pdf?build=${encodeURIComponent(entry.buildId)}`, { headers: { 'X-Local-Token': token, 'X-Project-Root': encodeURIComponent(projectRoot), 'Accept-Language': getLanguage() }, cache: 'no-store' });
  if (!response.ok) { const text = await response.text(); let message = text; try { message = JSON.parse(text).error || text; } catch { /* A non-JSON error is still displayed. */ } throw new APIError(t("PDF を取得できませんでした．{value0}", { value0: message }), response.status); }
  return response.blob();
}
function compiledPDFFileName(entry) { return entry.name || basename(entry.main).replace(/\.tex$/i, '') + '.pdf'; }
async function downloadPDF(entry = currentCompiledPDF()) {
  if (entry) await exportFile({ buildId: entry.buildId }, compiledPDFFileName(entry), false);
}
async function savePDFAs(entry = currentCompiledPDF()) {
  if (entry) await exportFile({ buildId: entry.buildId }, compiledPDFFileName(entry), true);
}
async function exportFile(input, name, saveAs) {
  if (state.operation || state.closed || state.externalProjectChanged || !state.meta?.project) return;
  const projectRoot = state.meta.project.root;
  const popup = $('pdf-menu');
  if (popup.matches(':popover-open')) popup.hidePopover();
  try {
    await beginFileAction();
    const doc = input.path ? state.documents.get(input.path) : null;
    const snapshot = doc?.state.doc, edited = isDirty(doc);
    if (edited) input = { ...input, content: documentText(doc), revision: doc.revision, lineEnding: doc.lineEnding };
    if (saveAs) {
      const result = await api('/api/file/save-as', { method: 'POST', body: input, projectRoot, timeout: 0 });
      if (result.cancelled) return;
      if (result.document && doc) {
        doc.revision = result.document.revision;
        doc.lineEnding = result.document.lineEnding || doc.lineEnding;
        doc.savedDoc = snapshot; doc.conflict = null; doc.diskMissing = false;
        markPDFSourceChanged(doc.path); updatePreviewNote(); syncDrafts(); updateDocumentIndicators(doc);
      }
      toast(result.document?.historyWarning || t(edited ? '編集中の内容を含めて保存しました: {path}' : 'ファイルを保存しました: {path}', { path: result.path }));
    } else {
      const blob = await api('/api/file/download', { method: 'POST', body: input, projectRoot, responseType: 'blob', timeout: 120000 });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (edited) toast(t('編集中の内容を含めてダウンロードしました．'));
    }
  } finally { setOperation(''); }
}
async function copyCompiledPDF(entry) {
  if (state.operation || isRunning() || state.closed || !state.meta?.project) return;
  assertProjectAvailable();
  const projectRoot = state.meta.project.root;
  let file;
  setOperation('copying');
  try {
    const blob = await fetchCompiledPDF(entry, projectRoot);
    file = new File([blob], compiledPDFFileName(entry), { type: 'application/pdf', lastModified: Date.parse(entry.modifiedAt) || Date.now() });
  } finally { setOperation(''); }
  if (state.meta?.project?.root !== projectRoot || state.closed) return;
  const parent = entry.main.includes('/') ? entry.main.slice(0, entry.main.lastIndexOf('/')) : '';
  const folder = state.meta.project.directories?.includes(parent) ? parent : '';
  await fileImporter.openFiles([file], folder, { title: 'PDF をプロジェクトへコピー' });
}

async function copyLog() {
  if (!state.fullLog) return;
  await navigator.clipboard.writeText(state.fullLog);
  toast(t("ログをコピーしました．"));
}

function handleExternalProjectChange() {
  state.externalProjectChanged = true; renderControls();
  showError(new Error(t("別のタブでプロジェクトが切り替わりました．この画面の編集内容は残っています．作業中のフォルダーを開き直してください．")), {
    label: t("元のフォルダーへ戻る"),
    run: async () => { const meta = await requestProjectOpen(state.meta.project.root); await applyMeta(meta); clearError(); },
  });
}

let reconnectingFromButton = false;
async function reconnectFromButton() {
  if (reconnectingFromButton || state.closed) return;
  reconnectingFromButton = true;
  try {
    if (!state.connected) {
      // Launch only on the user's click. Automatic probes never open an app.
      $('launch-editor').click();
      $('error-text').textContent = t('アプリの起動を待っています．ブラウザの確認画面で「開く」を選んでください．');
      for (let attempt = 0; attempt < 12 && !state.connected && !state.closed; attempt++) {
        try { await api('/api/instance', {timeout:1200}); break; }
        catch (error) { if (error.status === 401 || !token) break; }
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    if (!state.closed) {
      await reconnect();
      sessionStore.retryInterruptedWrites();
    }
  } finally { reconnectingFromButton = false; }
}

async function reconnect() {
  const saved = restoreBrowserToken('');
  if (saved && saved !== token) { token = saved; browserSession.stop(); browserSession.token = saved; }
  browserSession.start();
  if (!state.meta) {
    if (state.operation !== 'initialising') await initialise();
    return;
  }
  const generation = state.projectGeneration, sequence = ++state.statusRequestSequence;
  const meta = await api('/api/state');
  if (generation !== state.projectGeneration || sequence < state.statusAppliedSequence) return;
  if (state.meta?.project && meta.project?.root !== state.meta.project.root) { handleExternalProjectChange(); return; }
  if (await applyMeta(meta, !state.meta, sequence) && state.connectionError) clearError();
}

window.addEventListener('storage', event => {
  if(event.key==='local-tex-editor-project-rename' && !state.closed)runTask(()=>heartbeat({forceFiles:true}));
  if (event.key === browserTokenKey && event.newValue && event.newValue !== token && !state.closed) runTask(reconnect);
});

let heartbeatRequest = null;
function heartbeat(options = {}) {
  if (heartbeatRequest) {
    state.forceFileSync ||= !!options.forceFiles;
    return heartbeatRequest;
  }
  heartbeatRequest = refreshFromServer(options).finally(() => { heartbeatRequest = null; });
  return heartbeatRequest;
}

async function refreshFromServer({ forceFiles = false } = {}) {
  if (state.closed) return;
  state.forceFileSync ||= forceFiles;
  // Returning to the tab during a save still needs a refresh when that save ends.
  if (state.operation) { state.heartbeatPending = true; return; }
  state.heartbeatPending = false;
  const generation = state.projectGeneration;
  const toolsGeneration = state.toolsGeneration;
  const entriesVersion = state.projectEntriesVersion;
  const sequence = ++state.statusRequestSequence;
  try {
    const query = new URLSearchParams();
    // The server shares recent large-directory scans across tabs. The explicit refresh command bypasses its cache.
    if (!state.homeVisible && state.meta?.project?.listingRevision) query.set('listing', state.meta.project.listingRevision);
    const meta = await api(query.size ? '/api/state?' + query : '/api/state', {
      headers:state.homeVisible || $('project-dialog').open ? {} : {'X-Editor-Background':'1'},
    });
    if (state.closed || generation !== state.projectGeneration || (meta.project && homeTab)) return;
    if (!applyProjectStatuses(meta, sequence)) return;
    if (toolsGeneration !== state.toolsGeneration) notifyApplicationUpdate(meta);
    if (state.homeVisible) {
      resetSyncRetry();
      if (toolsGeneration === state.toolsGeneration) updateTools(meta);
      return;
    }
    if (state.meta?.project && meta.project?.root !== state.meta.project.root) { if (!state.externalProjectChanged) handleExternalProjectChange(); return; }
    let compiledSnapshot = false;
    if (state.operation) state.heartbeatPending = true;
    else if (entriesVersion === state.projectEntriesVersion) {
      const compiledChanged = JSON.stringify(state.meta?.compiledPDFs || []) !== JSON.stringify(meta.compiledPDFs || []);
      if (state.meta) state.meta.compiledPDFs = meta.compiledPDFs || [];
      compiledSnapshot = true;
      applyProjectListing(meta.project);
      if (compiledChanged) { renderTree(); updatePreviewNote(); }
    }
    if (toolsGeneration === state.toolsGeneration) updateTools(meta);
    if (!isRunning()) applyBuild(meta.build, { compiledSnapshot });
    const force = state.forceFileSync;
    if (!state.operation && !document.querySelector('dialog[open]') && !state.fileSyncInProgress) {
      state.forceFileSync = false;
      await refreshOpenDocuments({ force, background:true });
      if (generation === state.projectGeneration) resetSyncRetry();
    }
  } catch (error) {
    retrySync(error, generation);
  }
}

function finishEditorClose(tabOnly) {
  state.closed = true; ++state.projectGeneration; ++state.openSequence;
  // Request closure before disposing views. A browser may keep a tab opened
  // from its own history, so complete session cleanup in either case.
  resetSyncRetry();
  try { window.close(); } catch { /* The closed screen provides the keyboard shortcut. */ }
  texSetup?.destroy();
  texManagement?.destroy();
  browserSession.stop();
  applicationUpdates?.stop();
  applicationUpdatePreparation.cancel();
  for (const timer of [state.pollTimer, state.autoSaveTimer, state.draftTimer, state.sessionTimer, state.outlineTimer, toastTimer, lineFlashTimer]) clearTimeout(timer);
  clearInterval(state.heartbeat); state.build = null; setConnected(false);
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* No persistent storage is required. */ }
  destroyEditors();
  state.documents.clear(); state.assets.clear(); assetPreview.hide(); markdownPreview?.reset(); viewer.reset().catch(() => {});
  $('app-shell').classList.add('app-closed');
  $('workbench').hidden = true; $('welcome').hidden = true; $('recovery-banner').hidden = true; $('toast').hidden = true;
  $('closed-screen').hidden = false;
  if (tabOnly) {
    $('closed-title').textContent = t('このタブでの編集を終了しました');
    $('connection-status').textContent = t('このタブでの編集を終了しました');
  }
  clearError();
  $('closed-message').textContent = tabOnly
    ? t('このタブは {value0}+W で閉じられます．', {value0:shortcutModifier})
    : t("このタブを閉じてください ({value0}+W)．次回は Local TeX Web Editor を開いてください．", {value0:shortcutModifier});
}

async function closeDisconnectedTab() {
  const docs = dirtyDocuments();
  if (docs.length) {
    const answer = await choose({ title: t('未保存の原稿があります'),
      description: t('PC 上のアプリが停止しています．残したい原稿は下のファイル名を押してダウンロードし，保存できたことを確認してからタブを閉じてください．'),
      downloads: docs, primary: t('このタブを閉じる'), secondary: '', cancel: t('編集に戻る') });
    if (answer !== 'primary') return;
  }
  finishEditorClose(true);
}

async function quitScope(others) {
  if (!others) return 'all';
  return choose({ title:t('ほかのタブでも編集中です'),
    description:t('ほかに {value0} 個のタブが接続しています．このタブだけ閉じると，ほかのタブでは編集とコンパイルを続けられます．', {value0:others}),
    primary:t('このタブだけ閉じる'), secondary:t('アプリ全体を終了') });
}

async function shutdown() {
  if (state.closed || state.operation === 'shutdown' || (state.connected && state.operation)) return;
  setOperation('shutdown');
  try {
    let info;
    try { info = await api('/api/instance?clientId=' + encodeURIComponent(browserClientId), {timeout:1800}); }
    catch (error) {
      if (error instanceof APIError && (error.status === 0 || error.status === 401)) { await closeDisconnectedTab(); return; }
      throw error;
    }
    const scope = await quitScope(info.otherEditors);
    if (scope === 'cancel') return;
    if (scope === 'primary') {
      if (await confirmUnsaved(t('このタブを閉じる前に，変更を保存しますか？'))) finishEditorClose(true);
      return;
    }
    if (isTeXSetupRunning(texSetup?.snapshot) && texSetup.snapshot.cancelable === false) {
      showError(new Error(t('TeX の処理が終わるまでお待ちください．'))); return;
    }
    if (!await confirmUnsaved(t('アプリを終了する前に，変更を保存しますか？'))) return;
    if (isRunning()) {
      const answer = await choose({ title: t("コンパイルを停止して終了しますか？"), description: t("実行中の TeX とローカルのアプリを終了します．"), primary: t("停止して終了"), secondary: '' });
      if (answer !== 'primary') return;
    }
    if (texSetup?.busy) {
      const answer = await choose({ title: t('TeX のセットアップを停止して終了しますか？'), description: t('実行中のセットアップとローカルのアプリを終了します．'), primary: t('停止して終了'), secondary: '' });
      if (answer !== 'primary') return;
    }
    syncDrafts(); persistSession(); await sessionStore.flush();
    let result = await api('/api/shutdown', {method:'POST', body:{clientId:browserClientId, allTabs:scope === 'secondary'}, timeout:30000});
    if (!result.ok && result.otherEditors) {
      const next = await quitScope(result.otherEditors);
      if (next === 'cancel') return;
      if (next === 'primary') { finishEditorClose(true); return; }
      result = await api('/api/shutdown', {method:'POST', body:{clientId:browserClientId, allTabs:true}, timeout:30000});
    }
    if (result.ok) finishEditorClose(false);
  } catch (error) {
    if (error instanceof APIError && (error.status === 0 || error.status === 401)) await closeDisconnectedTab();
    else throw error;
  } finally { setOperation(state.closed ? 'closed' : ''); }
}

const sessionStore = new SessionStore(api, (status, key, error) => {
  if (state.resetDetected) return;
  if (key.startsWith('drafts:') && key === `drafts:${state.meta?.project?.root}`) {
    $('draft-status').dataset.status = status;
    $('draft-status').textContent = status === 'saving' ? t("草稿を保存中…") : status === 'saved' ? t("草稿を PC に記録済み") : t("草稿の記録を確認");
  }
  if (error) {
    const item = key.startsWith('drafts:') ? t("草稿") : key.startsWith('session:') ? t("編集位置") : t("設定");
    if ([408,503].includes(error.status) && state.connected) {
      if (key.startsWith('drafts:')) $('draft-status').textContent = t('草稿の保存を再試行中…');
      return;
    }
    if (error.status === 0) {
      if (state.connected) sessionStore.retryInterruptedWrites();
      else warnIfStillDisconnected();
      return;
    }
    showError(new Error(t("{value0}を記録できませんでした．{value1}", { value0: item, value1: error.message || error })), { label: t("再保存"), run: () => sessionStore.flush({ retryConflicts: true }) });
  }
}, { getDraftsGeneration: () => state.draftsGeneration });
const applicationUpdatePreparation = new UpdatePreparation({
  clientId: browserClientId, api, prepare: prepareApplicationUpdate,
  release: () => { if (applicationUpdateLocked) releaseApplicationUpdate(); },
  onApplying: message => { applicationUpdates?.applying(message); },
  onUnavailable: () => applicationUpdates?.waitForRestart(),
  onSettled: reconcileApplicationUpdate,
  onError: () => { void applicationUpdates?.refresh(); },
});
let streamGeneration=0;
const browserSession = new BrowserSession({ token, clientId: browserClientId, onMessage: message => applicationUpdatePreparation.handle(message), onConnectionChange: async connected => {
  if (state.closed || state.resetDetected) return;
  const generation=++streamGeneration;
  if (!connected && state.connected) {
    const updating = applicationUpdatePreparation.prepared || applicationUpdates?.snapshot?.phase === 'applying';
    if (!updating) {
      // Let the session reconnect before treating one broken stream as a stopped app.
      await new Promise(resolve => setTimeout(resolve, 900));
      if (generation !== streamGeneration || state.closed || state.resetDetected) return;
    }
    const alive = await hostResponds();
    if (alive || generation !== streamGeneration || state.closed || state.resetDetected) return;
  }
  const lost = !connected && state.connected;
  const reconnecting = connected && !state.connected;
  setConnected(connected);
  const replacingApp = applicationUpdatePreparation.prepared || applicationUpdates?.snapshot?.phase === 'applying';
  if (!connected && replacingApp) applicationUpdates?.waitForRestart();
  if (connected && !applicationUpdatePreparation.prepared) applicationUpdates?.clearRestartWait();
  if (lost && state.operation !== 'shutdown' && !replacingApp)
    warnIfStillDisconnected();
  if (connected && applicationUpdatePreparation.prepared) {
    void reconcileApplicationUpdate(applicationUpdatePreparation.attempt).catch(() => { /* The update watchdog also checks the version. */ });
    return;
  }
  if (reconnecting && state.operation !== 'initialising') runTask(() => state.meta ? heartbeat({ forceFiles: true }) : initialise());
} });
const panelLayout = createPanelLayout({
  workbench: $('workbench'), shell: $('app-shell'),
  handles: { sidebar: $('sidebar-splitter'), editor: $('splitter'), log: $('log-splitter') },
  getPreferences: () => state.preferences.panelLayout,
  onChange: (value, persist) => { state.preferences.panelLayout = value; if (persist) savePreferences(150); },
});

function editorLanguageExtension() {
  return [
    EditorView.contentAttributes.of({ 'aria-label': t('原稿エディタ'), spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    EditorState.phrases.of({ 'Find': t('検索'), 'Replace': t('置換'), 'next': t('次'), 'previous': t('前'), 'all': t('すべて'), 'match case': t('大文字と小文字を区別'), 'by word': t('単語単位'), 'regexp': t('正規表現'), 'replace': t('置換'), 'replace all': t('すべて置換'), 'close': t('閉じる'), 'Go to line': t('行へ移動'), 'go': t('移動'), 'Fold line': t('折りたたむ'), 'Unfold line': t('展開') }),
  ];
}
function applyLanguage(language, { preview = false } = {}) {
  const selected = setLanguage(language);
  if (state.updateNoticeVersion) renderTabUpdate();
  if (!preview) { state.preferences.language = selected; rememberBrowserLanguage(selected); }
  $('language-setting').value = selected;
  for (const doc of state.documents.values()) {
    const transaction = doc.state.update({ effects: editorLanguage.reconfigure(editorLanguageExtension()) });
    applyDocumentTransaction(doc, transaction);
  }
  $('find-button').title = t('検索・置換 ({value0}+F)', { value0: shortcutModifier });
  $('save-button').title = t('現在のファイルを保存 ({value0}+S)', { value0: shortcutModifier });
  $('theme-toggle').setAttribute('aria-label', t(state.theme === 'dark' ? 'ライトテーマに切り替える' : 'ダークテーマに切り替える'));
  $('theme-label').textContent = t(state.theme === 'dark' ? 'ダーク' : 'ライト');
  $('project-tex-help').textContent = state.meta?.latexmk ? `latexmk: ${state.meta.latexmk}` : t(isMac ? '例: /Library/TeX/texbin' : '例: C:\\texlive\\2025\\bin\\windows');
  setConnected(state.connected);
  setSidebar(state.sidebar); renderTabs(); renderRecovery(); renderPickerState(); renderToolStatus();
  for (const doc of state.documents.values()) updateDocumentIndicators(doc);
  updateCursor(); updateAutoSaveStatus(); updateDocumentPreview();
  panelLayout.refresh();
  if (state.meta) applyBuild(state.build);
  else renderControls();
  const draftStatus = $('draft-status').dataset.status;
  $('draft-status').textContent = draftStatus === 'saving' ? t('草稿を保存中…') : draftStatus === 'saved' ? t('草稿を PC に記録済み') : draftStatus ? t('草稿の記録を確認') : availableDrafts().length ? t('前回の草稿があります') : '';
}

function themeExtension() {
  const dark = state.theme === 'dark';
  return [EditorView.theme({}, { dark }), syntaxHighlighting(dark ? darkHighlight : defaultHighlightStyle)];
}
function applyTheme(theme) {
  const previous = state.theme;
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.colorScheme = state.theme;
  $('theme-toggle').setAttribute('aria-pressed', String(state.theme === 'dark'));
  $('theme-toggle').setAttribute('aria-label', state.theme === 'dark' ? t("ライトテーマに切り替える") : t("ダークテーマに切り替える"));
  $('theme-label').textContent = state.theme === 'dark' ? t("ダーク") : t("ライト");
  if (previous !== state.theme) {
    for (const doc of state.documents.values()) {
      const transaction = doc.state.update({ effects: editorTheme.reconfigure(themeExtension()) });
      applyDocumentTransaction(doc, transaction);
    }
  }
}

function applyAppearance(value, cache = false) {
  const appearance = resolveAppearance(value, systemColorScheme.matches);
  const root = document.documentElement;
  const restore = root.style.getPropertyValue('--editor-font-family') !== appearance.fontFamily ? prepareEditorResize(activeDocument() ? state.editor : null) : () => {};
  root.dataset.palette = appearance.palette;
  root.dataset.accent = appearance.accent;
  for (const [name, color] of Object.entries(appearance.colors)) root.style.setProperty(`--${name}`, color);
  root.style.setProperty('--editor-font-family', appearance.fontFamily);
  applyTheme(appearance.theme);
  restore();
  if (cache && !state.resetDetected && !state.resetInProgress) {
    try {
      localStorage.setItem('local-tex-editor-appearance', JSON.stringify(normalizeAppearance(value)));
      localStorage.setItem('local-tex-editor-theme', appearance.theme);
    } catch { /* The PC copy is written through the storage API. */ }
  }
  if (appearanceDraft) renderAppearanceColors();
}

function renderAppearanceColors(refreshInputs = false) {
  const appearance = resolveAppearance(appearanceDraft, systemColorScheme.matches);
  const preset = resolveAppearance({ ...appearanceDraft, customColors: undefined }, systemColorScheme.matches);
  const custom = appearanceDraft.customColors?.[appearance.theme] || {};
  $('appearance-color-mode').textContent = t(appearance.theme === 'dark' ? 'ダークの色' : 'ライトの色');
  for (const [id, key] of [['background', 'surface'], ['foreground', 'text'], ['accent', 'accent']]) {
    const input = $(`appearance-${id}-input`);
    input.placeholder = preset.colors[key].toUpperCase();
    $(`appearance-${id}-swatch`).value = custom[id] || appearance.colors[key];
    if (refreshInputs) {
      input.value = (custom[id] || '').toUpperCase();
      input.setCustomValidity('');
      input.removeAttribute('aria-invalid');
    }
  }
}

function changeAppearanceColor(id, value) {
  if (!appearanceDraft) return;
  const input = $(`appearance-${id}-input`);
  const color = normalizeHexColor(value);
  const invalid = value.trim() !== '' && !color;
  input.setCustomValidity(invalid ? t('色は #RRGGBB または #RGB で入力してください．') : '');
  if (invalid) { input.setAttribute('aria-invalid', 'true'); return; }
  input.removeAttribute('aria-invalid');
  const { theme } = resolveAppearance(appearanceDraft, systemColorScheme.matches);
  const customColors = { ...appearanceDraft.customColors, [theme]: { ...appearanceDraft.customColors?.[theme], [id]: color } };
  appearanceDraft = normalizeAppearance({ ...appearanceDraft, customColors });
  applyAppearance(appearanceDraft);
}

function renderAppearanceForm() {
  for (const [id, key] of [['mode', 'mode'], ['palette', 'palette'], ['accent', 'accent'], ['font', 'editorFont']]) $(`appearance-${id}`).value = appearanceDraft[key];
  applyAppearance(appearanceDraft);
  renderAppearanceColors(true);
}

function showAppearance() {
  appearanceDraft = normalizeAppearance(state.preferences.appearance, state.preferences.theme);
  $('appearance-error').hidden = true;
  renderAppearanceForm();
  $('appearance-dialog').showModal();
}

async function saveAppearance(event) {
  event.preventDefault();
  if (!appearanceDraft || $('appearance-dialog').dataset.busy === 'true') return;
  if (!$('appearance-form').reportValidity()) return;
  const previous = state.preferences.appearance, previousTheme = state.preferences.theme;
  const appearance = normalizeAppearance(appearanceDraft);
  setDialogBusy($('appearance-dialog'), true); $('appearance-error').hidden = true;
  state.preferences.appearance = appearance;
  state.preferences.theme = appearance.mode === 'system' ? null : appearance.mode;
  try {
    savePreferences(); await sessionStore.flush();
    if (state.resetDetected) return;
    appearanceDraft = null;
    applyAppearance(appearance, true);
    $('appearance-dialog').close();
    toast(t('外観を保存しました．'));
  } catch (error) {
    state.preferences.appearance = previous; state.preferences.theme = previousTheme;
    savePreferences();
    $('appearance-error').textContent = error.message || String(error); $('appearance-error').hidden = false;
  } finally { setDialogBusy($('appearance-dialog'), false); }
}

function savePreferences(delay = 0) {
  if (!state.resetDetected && !state.resetInProgress) sessionStore.write('preferences', { ...state.preferences, updatedAt: Date.now() }, delay);
}
function applyPDFDarkMode(enabled) {
  state.preferences.pdfDarkMode = !!enabled;
  viewer.setDarkMode(state.preferences.pdfDarkMode);
  assetPreview.setDarkMode(state.preferences.pdfDarkMode);
}
function changePDFDarkMode(enabled) {
  applyPDFDarkMode(enabled);
  savePreferences();
}
function applyEditorFontSize(value, origin = null, pane = state.activePane) {
  const size = Number.isFinite(value) ? Math.min(40, Math.max(8, Math.round(value * 10) / 10)) : 14;
  const changed = state.preferences.editorFontSize !== size;
  if (!changed && document.documentElement.style.getPropertyValue('--editor-font-size') === `${size}px`) return false;
  const restore = visibleEditorSlots().map(([name, slot]) => {
    const point = name === pane ? origin : null;
    return editorMode(name) === 'rich' ? slot.rich?.prepareResize(point) : prepareEditorResize(slot.view, point);
  });
  state.preferences.editorFontSize = size;
  document.documentElement.style.setProperty('--editor-font-size', `${size}px`);
  $('editor-font-size').value = String(size);
  for (const apply of restore) apply?.();
  return changed;
}
async function loadPreferences() {
  const preferences = await sessionStore.read('preferences');
  if (preferences && typeof preferences === 'object') {
    state.preferences.autoSave = preferences.autoSave !== false;
    state.preferences.texCompletion = preferences.texCompletion !== false;
    state.preferences.automaticCompletion = preferences.automaticCompletion !== false;
    state.preferences.theme = ['light', 'dark'].includes(preferences.theme) ? preferences.theme : null;
    state.preferences.appearance = normalizeAppearance(preferences.appearance, preferences.theme);
    state.preferences.theme = state.preferences.appearance.mode === 'system' ? null : state.preferences.appearance.mode;
    state.preferences.editorFontSize = preferences.editorFontSize;
    state.preferences.panelLayout = normalizePanelLayout(preferences.panelLayout);
    state.preferences.fileSort = normalizeFileSort(preferences.fileSort);
    for (const name of ['primary', 'secondary']) state.preferences.markdownEditorModes[name] = preferences.markdownEditorModes?.[name] === 'source' ? 'source' : 'rich';
    state.preferences.previewVisibility.rich = false;
    for (const name of ['markdown', 'source']) if (typeof preferences.previewVisibility?.[name] === 'boolean') state.preferences.previewVisibility[name] = preferences.previewVisibility[name];
    state.previewContext = '';
    state.preferences.markdownScrollSync = preferences.markdownScrollSync !== false;
    state.preferences.pdfDarkMode = preferences.pdfDarkMode === true;
    state.preferences.pdfLinkPreviews = preferences.pdfLinkPreviews || {};
    if (['ja', 'en'].includes(preferences.language)) state.preferences.language = preferences.language;
  }
  applyLanguage(state.preferences.language);
  applyAppearance(state.preferences.appearance, true);
  applyEditorFontSize(state.preferences.editorFontSize);
  applyMarkdownScrollSync(state.preferences.markdownScrollSync);
  applyPDFDarkMode(state.preferences.pdfDarkMode);
  applyCompletionSettings();
  updateAutoSaveStatus();
}
function updateAutoSaveStatus() { $('autosave-status').textContent = state.preferences.autoSave ? (isRunning() ? t("自動保存はコンパイル後") : t("自動保存オン")) : t("手動で保存"); }
function scheduleAutoSave() {
  clearTimeout(state.autoSaveTimer);
  updateAutoSaveStatus();
  if (state.homeVisible || !state.preferences.autoSave || state.closed || !state.persistenceReady || !projectIsAvailable()) return;
  state.autoSaveTimer = setTimeout(() => runTask(async () => {
    if (state.operation || isRunning() || !projectIsAvailable() || state.externalProjectChanged || document.querySelector('dialog[open]')) return;
    const generation = state.projectGeneration;
    for (const doc of state.documents.values()) {
      if (doc.saving) await doc.saving;
      if (generation !== state.projectGeneration || state.documents.get(doc.path) !== doc) break;
      if (state.operation || isRunning() || state.closed) break;
      if (isDirty(doc) && !doc.conflict) await saveDocument(doc);
    }
  }), 1600);
}

function queueDrafts() {
  if (!state.persistenceReady || !state.meta?.project || state.closed) return;
  clearTimeout(state.draftTimer);
  $('draft-status').dataset.status = 'saving'; $('draft-status').textContent = t("草稿を保存中…");
  state.draftTimer = setTimeout(syncDrafts, 450);
}
function syncDrafts() {
  clearTimeout(state.draftTimer); state.draftTimer = null;
  if (!state.persistenceReady || !state.meta?.project || state.closed) return;
  const entries = new Map((state.drafts.entries || []).map(entry => [entry.id, entry]));
  let changed = false;
  for (const doc of state.documents.values()) {
    if (isDirty(doc)) {
      const content = doc.state.doc.toString();
      const previous = entries.get(doc.draftId);
      if (previous?.content === content && previous.baseRevision === doc.revision) continue;
      entries.set(doc.draftId, { id: doc.draftId, path: doc.path, baseRevision: doc.revision, content, updatedAt: Date.now(), selection: { anchor: doc.state.selection.main.anchor, head: doc.state.selection.main.head } });
      changed = true;
    } else if (entries.delete(doc.draftId)) changed = true;
  }
  if (!changed) {
    if (!sessionStore.hasPending('drafts:' + state.meta.project.root)) { $('draft-status').dataset.status = 'saved'; $('draft-status').textContent = t("草稿を PC に記録済み"); }
    return;
  }
  state.drafts = { version: 1, updatedAt: Date.now(), entries: [...entries.values()] };
  sessionStore.write(`drafts:${state.meta.project.root}`, state.drafts, 0);
  renderRecovery();
}
function removeDraft(id) {
  if (!state.meta?.project) return;
  state.drafts = { version: 1, updatedAt: Date.now(), entries: state.drafts.entries.filter(entry => entry.id !== id) };
  sessionStore.write(`drafts:${state.meta.project.root}`, state.drafts, 0);
  renderRecovery();
}
function availableDrafts() {
  const current = new Set([...state.documents.values()].map(doc => doc.draftId));
  return (state.drafts.entries || []).filter(entry => !current.has(entry.id)).sort((a, b) => b.updatedAt - a.updatedAt);
}
function renderRecovery() {
  const count = availableDrafts().length;
  $('recovery-banner').hidden = !count;
  $('recovery-summary').textContent = t("前回保存しなかった草稿が {value0} 件あります．", { value0: count });
}
async function showRecovery() {
  const entries = availableDrafts();
  if (!entries.length) return;
  $('recovery-file').replaceChildren();
  for (const entry of entries) {
    const option = document.createElement('option'); option.value = entry.id;
    option.textContent = `${entry.path} · ${new Date(entry.updatedAt).toLocaleString(getLanguage() === 'ja' ? 'ja-JP' : 'en-US')}`;
    $('recovery-file').append(option);
  }
  $('recovery-error').hidden = true; $('recovery-dialog').showModal();
  await inspectDraft();
}
async function diskForDraft(entry) {
  try { return await api(`/api/file?path=${encodeURIComponent(entry.path)}`); }
  catch (error) { if (error.status === 404) return { path: entry.path, content: '', revision: '', lineEnding: 'lf', missing: true }; throw error; }
}
async function inspectDraft() {
  const entry = state.drafts.entries.find(item => item.id === $('recovery-file').value);
  if (!entry) return;
  const dialog = $('recovery-dialog');
  setDialogBusy(dialog, true); $('recovery-error').hidden = true;
  try {
    const disk = await diskForDraft(entry);
    state.recoverySelection = entry;
    $('recovery-disk').value = disk.content; $('recovery-draft').value = entry.content;
    $('recovery-description').textContent = disk.missing ? t("ディスク上のファイルがありません．草稿を開き，保存するとファイルを作成できます．") : disk.revision === entry.baseRevision ? t("草稿を記録したときから，ディスクの内容は変わっていません．草稿をエディタで開いて作業を再開できます．") : t("草稿を記録した後に，ディスクの内容が変更されています．草稿を開いた後，保存する内容を確認してください．");
  } catch (error) { $('recovery-error').textContent = error.message || String(error); $('recovery-error').hidden = false; }
  finally { setDialogBusy(dialog, false); }
}
async function restoreDraft() {
  const entry = state.recoverySelection;
  if (!entry || state.operation) return;
  const previous = state.documents.get(entry.path);
  if (previous && isDirty(previous) && previous.state.doc.toString() !== entry.content) {
    syncDrafts(); await sessionStore.flush();
    const answer = await choose({ title: t("編集中の内容を草稿に記録しました"), description: t("{value0} の編集内容を残して，選んだ草稿を開きますか？", { value0: entry.path }), primary: t("選んだ草稿を開く"), secondary: '' });
    if (answer !== 'primary') return;
  }
  const [remote] = await Promise.all([diskForDraft(entry), prepareEditorLanguage(entry.path)]);
  const doc = makeDocument(remote);
  doc.draftId = entry.id; doc.revision = entry.baseRevision || '';
  const content = normalise(entry.content);
  doc.state = doc.state.update({ changes: { from: 0, to: doc.state.doc.length, insert: content }, selection: { anchor: Math.min(content.length, Math.max(0, entry.selection?.anchor || 0)), head: Math.min(content.length, Math.max(0, entry.selection?.head || 0)) } }).state;
  doc.visited = true;
  if (remote.revision !== doc.revision) doc.conflict = new APIError(t("草稿を記録した後にディスクの内容が変更されています．保存する内容を確認してください．"), 409);
  state.documents.set(doc.path, doc);
  const selection = doc.state.selection.main;
  rememberHome(false);
  state.homeVisible = false; renderWorkspaceView();
  $('recovery-dialog').close(); switchView(false); selectDocument(doc, { position: { anchor: selection.anchor, head: selection.head } });
  editorSlots[state.activePane].restoreSequence++;
  if (activeRichEditor()) activeRichEditor().selectSource(selection.anchor, selection.head, { scrollIntoView: true });
  else state.editor.dispatch({ effects: EditorView.scrollIntoView(state.editor.state.selection.main.head, { y: 'center' }) });
  updateIndex(doc.path, doc.state.doc.toString());
  syncDrafts(); renderRecovery(); scheduleAutoSave();
  toast(doc.conflict ? t("草稿を開きました．保存の前に，ディスクの内容との比較を確認してください．") : t("草稿を開きました．"));
}
async function deleteSelectedDraft() {
  const id = $('recovery-file').value;
  removeDraft(id); await sessionStore.flush();
  $('recovery-dialog').close();
  if (availableDrafts().length) await showRecovery();
}

function scheduleSession() {
  if (!state.persistenceReady || !state.meta?.project || state.closed) return;
  clearTimeout(state.sessionTimer);
  state.sessionTimer = setTimeout(persistSession, 650);
}
function persistSession() {
  clearTimeout(state.sessionTimer); state.sessionTimer = null;
  if (!state.persistenceReady || state.initialFilePending || !state.meta?.project || state.closed || state.homeVisible) return;
  const positions = { ...state.session?.positions };
  for (const doc of state.documents.values()) {
    const selection = doc.state.selection.main;
    positions[doc.path] = { anchor: selection.anchor, head: selection.head, scrollTop: doc.path === state.activePath && state.editor ? state.editor.scrollDOM.scrollTop : doc.scrollTop ?? positions[doc.path]?.scrollTop ?? 0,
      richScrollTop: doc.path === state.activePath && activeRichEditor() ? editorSlots[state.activePane].richHost.scrollTop : doc.richScrollTop ?? positions[doc.path]?.richScrollTop ?? 0 };
  }
  state.session = { version: 2, updatedAt: Date.now(), activePath: state.activePath, tabs: [...state.tabOrder], workspace: captureSourceWorkspace(), positions, pdf: viewer.getViewState(), pdfPositions: viewer.getPositions(), previewChoice: state.previewChoice, lastMarkdownPath: state.lastMarkdownPath, sidebar: state.sidebar, outlineScope: state.outlineScope, directories: Object.fromEntries(state.directoryState), fileOrder: state.fileOrder };
  sessionStore.write(`session:${state.meta.project.root}`, state.session, 0);
}
async function loadProjectSession(root, generation) {
  const [session, drafts] = await Promise.all([sessionStore.read(`session:${root}`), sessionStore.read(`drafts:${root}`)]);
  if (generation !== state.projectGeneration) return;
  state.session = session && typeof session === 'object' ? session : null;
  state.previewChoice = ['auto', 'pdf', 'markdown'].includes(state.session?.previewChoice) ? state.session.previewChoice : 'auto';
  state.lastMarkdownPath = isMarkdown(state.session?.lastMarkdownPath) ? state.session.lastMarkdownPath : '';
  const markdownFile = state.previewChoice === 'markdown' && state.meta.project.files?.find(file => file.path === state.lastMarkdownPath);
  if (markdownFile && markdownFile.path !== state.session?.activePath) {
    try {
      const file = await readEditorFile(markdownFile.path);
      if (generation !== state.projectGeneration) return;
      state.documents.set(file.path, makeDocument(file)); rememberTab(file.path);
    } catch (error) { if (generation === state.projectGeneration) showError(error); }
  }
  if (generation !== state.projectGeneration) return;
  state.directoryState = new Map(Object.entries(state.session?.directories || {}).filter(([, value]) => typeof value === 'boolean'));
  state.fileOrder = normalizeFileOrder(state.session?.fileOrder);
  state.drafts = { version: 1, entries: Array.isArray(drafts?.entries) ? drafts.entries.filter(entry => typeof entry?.id === 'string' && typeof entry.path === 'string' && typeof entry.content === 'string' && typeof entry.baseRevision === 'string') : [] };
  state.persistenceReady = true;
  viewer.restorePosition(state.session?.pdf, state.session?.pdfPositions);
  state.outlineScope = state.session?.outlineScope === 'document' ? 'document' : 'file';
  setSidebar(state.session?.sidebar === 'outline' ? 'outline' : 'files', false);
  renderRecovery();
  $('draft-status').textContent = availableDrafts().length ? t("前回の草稿があります") : '';
}
async function openInitialFile() {
  const project = state.meta?.project;
  if (!project || state.operation) return;
  if (state.activePath) { state.initialFilePending = false; return; }
  const generation = state.projectGeneration;
  const workspace = state.session?.workspace;
  const modeChoice = Object.fromEntries(Object.entries(editorSlots).map(([name,slot]) => [name,slot.modeChoiceRevision || 0]));
  state.tabOrder = restoredTabPaths(state.session, project.files || []);
  const noOpenTabs = Array.isArray(state.session?.tabs) && !state.session.tabs.length && !state.session.activePath && !workspace?.primary?.path && !workspace?.secondary?.path;
  const file = !noOpenTabs && (project.files?.find(item => item.path === (workspace?.primary?.path || state.session?.activePath)) || project.files?.find(item => item.path === project.main) || project.files?.find(item => /\.tex$/i.test(item.path)) || project.files?.[0]);
  try {
    if (file) await openFile(file.path, { pane: 'primary', focus: false });
    if (generation !== state.projectGeneration) return;
    const second = workspace?.split && project.files?.find(item => item.path === workspace.secondary?.path && fileKind(item) === 'text');
    if (second) {
      state.splitEditors = true; state.sourceRatio = Math.max(.25, Math.min(4, Number(workspace.ratio) || 1)); updateSourceLayout();
      await openFile(second.path, { pane: 'secondary', focus: false });
    }
    if (generation !== state.projectGeneration) return;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const name of ['primary', 'secondary']) {
      if (workspace?.[name] && (editorSlots[name].modeChoiceRevision || 0) === modeChoice[name]) restoreSourcePosition(name, workspace[name]);
    }
    const active = workspace?.activePane === 'secondary' && second ? 'secondary' : 'primary';
    if (editorSlots[active].view) activateEditorPane(active, false);
    updateSourceLayout(); renderTabs();
  } finally { if (generation === state.projectGeneration) { state.initialFilePending = false; scheduleSession(); } }
}

function sourcePosition(name = state.activePane) {
  const slot = editorSlots[name];
  if (!slot?.view || !state.documents.has(slot.path)) return slot?.path ? { path: slot.path, pane: name } : null;
  const selection = slot.view.state.selection.main;
  return { path: slot.path, pane: name, anchor: selection.anchor, head: selection.head, scrollTop: slot.view.scrollDOM.scrollTop, scrollLeft: slot.view.scrollDOM.scrollLeft,
    markdownMode: editorMode(name), richScrollTop: slot.richHost.scrollTop };
}
function captureSourceWorkspace() {
  return { split: state.splitEditors, ratio: state.sourceRatio, activePane: state.activePane, primary: sourcePosition('primary'), secondary: state.splitEditors ? sourcePosition('secondary') : null };
}
function restoreSourcePosition(name, position) {
  const slot = editorSlots[name];
  if (!slot?.view || slot.path !== position?.path) return;
  if (isMarkdown(slot.path) && ['source', 'rich'].includes(position.markdownMode)) setMarkdownEditorMode(position.markdownMode, name, { focus: false, persist: false });
  const view = slot.view;
  const anchor = Math.min(view.state.doc.length, Math.max(0, Number(position.anchor) || 0));
  const head = Math.min(view.state.doc.length, Math.max(0, Number(position.head ?? position.anchor) || 0));
  view.dispatch({ selection: { anchor, head }, effects: revealSourceRange(view.state, anchor, head), annotations: Transaction.addToHistory.of(false) });
  view.scrollDOM.scrollTop = Math.max(0, Number(position.scrollTop) || 0); view.scrollDOM.scrollLeft = Math.max(0, Number(position.scrollLeft) || 0);
  if (editorMode(name) === 'rich' && slot.rich) { slot.rich.selectSource(anchor, head); slot.richHost.scrollTop = Math.max(0, Number(position.richScrollTop) || 0); }
}
function captureNavigationLocation() {
  if (!state.meta?.project) return null;
  return { projectRoot: state.meta.project.root, source: sourcePosition(), pdf: viewer.document ? viewer.getViewState() : null, asset: assetPreview.getViewState?.(), markdown: markdownPreview?.getViewState?.(), previewChoice: state.previewChoice, previewVisible: $('app-shell').classList.contains('preview-mode'), previewOpen: state.preferences.panelLayout.previewVisible, surface: state.lastSurface };
}
async function restoreNavigationLocation(location) {
  if (!location || state.closed || state.operation || location.projectRoot !== state.meta?.project?.root) return false;
  const generation = state.projectGeneration;
  pauseMarkdownScrollSync();
  const source = location.source;
  if (location.surface === 'asset' && location.asset?.path) {
    if (source?.pane === 'secondary' && !state.splitEditors) { state.splitEditors = true; updateSourceLayout(); }
    await openFile(location.asset.path, { pane: 'primary', focus: false });
    if (generation !== state.projectGeneration) return false;
  }
  if (source?.path) {
    const pane = source.pane === 'secondary' && state.splitEditors ? 'secondary' : 'primary';
    await openFile(source.path, { pane, focus: false });
    if (generation !== state.projectGeneration || state.activePath !== source.path) return false;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (generation !== state.projectGeneration) return false;
    restoreSourcePosition(pane, source);
  }
  if (location.markdown?.path) {
    let doc = state.documents.get(location.markdown.path);
    if (!doc && state.meta?.project?.files?.some(file => file.path === location.markdown.path)) {
      const file = await readEditorFile(location.markdown.path, { projectRoot: location.projectRoot });
      if (generation !== state.projectGeneration) return false;
      doc = makeDocument(file); state.documents.set(file.path, doc); rememberTab(file.path); renderTabs();
    }
    if (doc) state.lastMarkdownPath = doc.path;
  }
  if (location.previewChoice) setPreviewChoice(location.previewChoice);
  if (typeof location.previewOpen === 'boolean') setPreviewVisible(location.previewOpen);
  switchView(!!location.previewVisible);
  if (location.pdf?.main && viewer.documentMain !== location.pdf.main) {
    const entry = (state.meta.compiledPDFs || []).find(item => item.main === location.pdf.main);
    if (entry) await loadCompiledPDF(entry);
    else return false;
  }
  if (generation !== state.projectGeneration) return false;
  const restoredPDF = location.pdf ? await viewer.applyViewState(location.pdf) : false;
  if (generation !== state.projectGeneration) return false;
  const restoredAsset = location.asset ? await assetPreview.applyViewState(location.asset) : false;
  if (generation !== state.projectGeneration) return false;
  const restoredMarkdown = location.markdown ? await markdownPreview?.applyViewState(location.markdown) : false;
  if (generation !== state.projectGeneration) return false;
  if ((location.surface === 'pdf' && !restoredPDF) || (location.surface === 'asset' && !restoredAsset) || (location.surface === 'markdown' && !restoredMarkdown)) return false;
  state.lastSurface = location.surface || 'source';
  if (state.lastSurface === 'pdf') $('pdf-scroll').focus({ preventScroll: true });
  else if (state.lastSurface === 'markdown') $('markdown-preview-container').focus({ preventScroll: true });
  else if (state.lastSurface === 'asset') $('asset-scroll').focus({ preventScroll: true });
  else focusEditorSlot();
  pauseMarkdownScrollSync(); scheduleSession();
  return true;
}
function updateNavigationControls() {
  for (const button of document.querySelectorAll('[data-navigation-back]')) button.disabled = !!state.operation || state.closed || !navigationHistory?.canBack;
  for (const button of document.querySelectorAll('[data-navigation-forward]')) button.disabled = !!state.operation || state.closed || !navigationHistory?.canForward;
}

function openDocumentSnapshots() {
  return [...state.documents.values()].map(doc => ({ path: doc.path, content: doc.state.doc.toString(), revision: doc.revision, dirty: isDirty(doc) }));
}
function currentDocumentSnapshot() {
  const doc = activeDocument();
  if (!doc || !state.editor) return null;
  return { path: doc.path, content: documentText(doc), revision: doc.revision, projectRoot: state.meta?.project?.root, position: state.editor.state.selection.main.head, ...sourcePosition(),
    ...(activeRichEditor()?.selectionSnapshot() || {}) };
}
function changedText(before, after) {
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let oldEnd = before.length, newEnd = after.length;
  while (oldEnd > from && newEnd > from && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
  return { from, to: oldEnd, insert: after.slice(from, newEnd) };
}
function replaceEditorText(path, content, expectedContent, edits = null) {
  const doc = state.documents.get(path);
  if (state.operation || state.closed || !doc || doc.state.doc.toString() !== expectedContent) throw new Error(t('原稿が変更されています．内容を開き直してから操作してください．'));
  const next = normalise(content);
  if (next === expectedContent) return;
  applyDocumentTransaction(doc, doc.state.update({ changes: edits || changedText(expectedContent, next), userEvent: 'input', annotations: isolateHistory.of('full') }));
  syncDrafts();
}
async function applyProjectReplacements(changes) {
  if (state.operation || state.closed || state.externalProjectChanged || !state.meta?.project) throw new Error(t('処理が終わってから操作してください．'));
  if (isRunning()) throw new Error(t('コンパイルが終わってから置換してください．'));
  setOperation('replacing');
  try {
    await state.saveQueue;
    if (changes.some(change => isMarkdown(change.path))) await loadMarkdownRuntime();
    return await replaceProjectDocuments(api, changes, openDocumentSnapshots(), (documents, plans) => {
      const planned = new Map(plans.map(change => [change.path, change]));
      for (const result of documents) {
        const doc = state.documents.get(result.path), plan = planned.get(result.path);
        if (doc) {
          const content = normalise(result.content);
          const transaction = doc.state.update({ changes: plan?.edits || changedText(doc.state.doc.toString(), content), userEvent: 'input', annotations: isolateHistory.of('full') });
          doc.revision = result.revision; doc.lineEnding = result.lineEnding || doc.lineEnding; doc.savedDoc = transaction.state.doc; doc.conflict = null;
          applyDocumentTransaction(doc, transaction); updateDocumentIndicators(doc);
        }
        updateIndex(result.path, result.content, false);
        if (result.historyWarning) toast(result.historyWarning);
        markPDFSourceChanged(result.path);
      }
      rebuildIndex(); updatePreviewNote(); syncDrafts();
    });
  } finally { setOperation(''); }
}
function focusSourceDocument(snapshot) {
  requestAnimationFrame(() => {
    if (!snapshot || state.closed || state.operation || snapshot.projectRoot !== state.meta?.project?.root || document.querySelector('dialog[open]')) return;
    const slot = editorSlots[snapshot.pane];
    if (slot?.view && slot.path === snapshot.path && (snapshot.pane === 'primary' || state.splitEditors)) focusEditorSlot(snapshot.pane);
  });
}
async function insertSourceText(text, snapshot = {}) {
  const { path, projectRoot, pane, anchor, head, content } = snapshot;
  if (state.operation || state.closed || projectRoot !== state.meta?.project?.root) throw new Error(t('プロジェクトが切り替わりました．原稿を開き直してから挿入してください．'));
  const doc = state.documents.get(path);
  const slot = editorSlots[pane];
  if (!doc || !slot?.view || slot.path !== path || (pane === 'secondary' && !state.splitEditors)) throw new Error(t('挿入先の原稿を開き直してください．'));
  const view = slot.view, selection = view.state.selection.main;
  if (view.state.doc.toString() !== content || selection.anchor !== anchor || selection.head !== head) throw new Error(t('原稿が変更されています．内容を開き直してから操作してください．'));
  if (snapshot.richAnchor != null) {
    const current = slot.rich?.selectionSnapshot();
    if (editorMode(pane) !== 'rich' || current?.richAnchor !== snapshot.richAnchor || current?.richHead !== snapshot.richHead) throw new Error(t('原稿や選択範囲が変わりました．挿入先を選び直して，もう一度開いてください．'));
    slot.rich.insertMarkdown(text); activateEditorPane(pane); focusSourceDocument(snapshot); syncDrafts(); return;
  }
  const from = Math.min(anchor, head), to = Math.max(anchor, head);
  applyDocumentTransaction(doc, view.state.update({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input', annotations: isolateHistory.of('full'), scrollIntoView: true }));
  activateEditorPane(pane); focusSourceDocument(snapshot);
  syncDrafts();
}
function applyMarkdownEdit(edit, snapshot) {
  const current = currentDocumentSnapshot();
  if (state.operation || state.closed || !current || current.projectRoot !== snapshot.projectRoot || current.path !== snapshot.path || current.pane !== snapshot.pane || current.content !== snapshot.content || current.anchor !== snapshot.anchor || current.head !== snapshot.head) throw new Error(t('原稿が変更されています．内容を開き直してから操作してください．'));
  const doc = activeDocument(), view = state.editor;
  applyDocumentTransaction(doc, view.state.update({ ...edit, userEvent: 'input', annotations: isolateHistory.of('full'), scrollIntoView: true }));
  focusSourceDocument(snapshot);
}
async function openCreatedProject(path) {
  if (state.operation || state.closed || isRunning()) throw new Error(t('コンパイルが終了してからプロジェクトを切り替えてください．'));
  setOperation('opening');
  try {
    if (!await confirmUnsaved(t('プロジェクトを切り替える前に，変更を保存しますか？'))) return false;
    const meta = await requestProjectOpen(path);
    await applyMeta(meta, true); clearError();
    return true;
  } finally { setOperation(''); await openInitialFile(); }
}

async function importProjectArchive({ archive, parent, name }, onCreated) {
  if (state.operation || state.closed || isRunning()) return false;
  try {
    await beginFileAction(); setOperation('importing-project');
    if (!await confirmUnsaved(t('プロジェクトを切り替える前に，変更を保存しますか？'))) return false;
    const body = new FormData(); body.append('archive', archive); body.append('parent', parent); body.append('name', name);
    const result = await api('/api/project/import', { method: 'POST', body, projectRoot: null, timeout: 0 });
    onCreated(result);
    const meta = await requestProjectOpen(result.path);
    await applyMeta(meta, true); clearError(); toast(t('ZIP からプロジェクトを開きました．'));
    return true;
  } finally { setOperation(''); await openInitialFile(); }
}

async function exportProjectArchive(saveAs = false, root = state.meta?.project?.root) {
  if (state.operation || state.closed || isRunning() || !root) return;
  const currentProjectRoot = state.meta?.project?.root || null;
  const current = root === currentProjectRoot;
  if (current && (state.externalProjectChanged || !projectIsAvailable())) return;
  const project = current ? state.meta.project : { root };
  try {
    await beginFileAction(); setOperation('exporting-project');
    const result = await exportProjectZIP({
      project, currentProjectRoot, saveAs, api, saveAll,
      flush: async () => { syncDrafts(); persistSession(); await sessionStore.flush(); },
      saveBlob: (blob, name) => {
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
    });
    if (!result?.cancelled) toast(result?.path ? t('プロジェクトの ZIP を保存しました: {path}', { path: result.path }) : t('プロジェクトの ZIP をダウンロードしました．'));
  } finally { setOperation(''); renderWorkspaceView(); }
}

function updateIndex(path, content, rebuild = true) {
  const metadata = /\.tex$/i.test(path) ? extractTexMetadata(content, path) : { outline: isMarkdown(path) ? markdownRuntime.extractMarkdownOutline(content) : [], labels: [] };
  state.texIndex.set(path, { path, ...metadata, citations: /\.bib$/i.test(path) ? extractCitations(content, path) : [] });
  const doc = state.documents.get(path);
  if (doc && doc.state.doc.toString() === content) doc.indexedDoc = doc.state.doc;
  if (rebuild) rebuildIndex();
}
// Load databases declared by the currently edited TeX manuscript or PDF's
// companion TeX file. Their entries are read-only and never become tree items.
function syncBibliographies(refresh = false) {
  const root = state.meta?.project?.root;
  if (!root || !state.activePath) return;
  const source = state.activePath.replace(/\.pdf$/i, '.tex');
  const sources = [...new Set([currentCompileTarget(), source].filter(path => /\.tex$/i.test(path)))];
  if (!sources.length) return;
  const scope = JSON.stringify([root, sources]);
  if (bibliographyScope?.key !== scope) {
    bibliographyScope?.controller.abort();
    bibliographyScope = { key: scope, revision: '', entries: [], controller: new AbortController() };
    rebuildIndex();
  } else if (!refresh || bibliographyScope.pending) return;
  const record = bibliographyScope;
  record.pending = true;
  const query = new URLSearchParams();
  for (const file of sources) query.append('source',file);
  if (record.revision) query.set('revision', record.revision);
  api('/api/project/bibliographies?' + query, { projectRoot:root, signal:record.controller.signal }).then(result => {
    if (bibliographyScope !== record || result.unchanged) return;
    record.entries = (result.files || []).map(file => ({ citations: extractCitations(file.content, file.path) }));
    record.revision = result.revision;
    rebuildIndex();
  }).catch(error => {
    if (bibliographyScope === record && error.name !== 'AbortError') state.indexError = error.message;
  }).finally(() => { record.pending = false; });
}

function rebuildIndex() {
  const previous = state.completionItems;
  state.completionItems = combineCompletionItems(previous, bibliographyScope?.entries.length ? [...bibliographyScope.entries, ...state.texIndex.values()] : state.texIndex.values());
  if (state.completionItems.citations !== previous.citations) {
    viewer.citationTitles?.refresh();
    assetPreview.citationTitles?.refresh();
  }
  renderOutline();
}
function scheduleIndex(doc) {
  clearTimeout(state.outlineTimer);
  state.outlineTimer = setTimeout(() => {
    const current = state.documents.get(doc.path);
    if (state.editor?.composing) { scheduleIndex(doc); return; }
    if (current) updateIndex(current.path, current.state.doc.toString());
  }, 400);
}
async function indexProject(force = false) {
  const project = state.meta?.project;
  if (!project || state.homeVisible) return;
  const generation = state.projectGeneration;
  if (force) state.texIndex.clear();
  const files = (project.files || []).filter(file => fileKind(file) === 'text' && /\.(tex|bib)$/i.test(file.path) && !state.texIndex.has(file.path));
  state.indexing = true; renderOutline();
  let next = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (!state.homeVisible && next < files.length && generation === state.projectGeneration) {
      const file = files[next++];
      try {
        const open = state.documents.get(file.path);
        const content = open ? open.state.doc.toString() : (await api(`/api/file?path=${encodeURIComponent(file.path)}`)).content;
        if (generation !== state.projectGeneration) return;
        updateIndex(file.path, state.documents.get(file.path)?.state.doc.toString() ?? content, false);
      } catch (error) {
        if (generation === state.projectGeneration) state.indexError = error.message || String(error);
      }
    }
  }));
  if (generation === state.projectGeneration) { state.indexing = false; if (!state.homeVisible) rebuildIndex(); }
}
function setSidebar(mode, render = true) {
  state.sidebar = mode;
  const outline = mode === 'outline';
  $('file-tree').hidden = outline; $('outline-tree').hidden = !outline;
  $('file-sort').hidden = outline;
  $('files-tab').classList.toggle('selected', !outline); $('outline-tab').classList.toggle('selected', outline);
  $('files-tab').setAttribute('aria-selected', String(!outline)); $('outline-tab').setAttribute('aria-selected', String(outline));
  $('file-filter').placeholder = outline ? t("見出しを検索") : t("ファイルを検索");
  $('file-filter').setAttribute('aria-label', outline ? t("見出しを検索") : t("ファイルを検索"));
  if (render) renderOutline();
  scheduleSession();
}
function renderOutline() {
  if (!outlineTree) return;
  const query = $('file-filter').value.trim().toLowerCase();
  const doc = activeDocument();
  const supported = !!doc && (/\.tex$/i.test(doc.path) || isMarkdown(doc.path));
  if (supported && !state.texIndex.has(doc.path)) updateIndex(doc.path, doc.state.doc.toString(), false);
  const whole = state.sidebar === 'outline' && doc && /\.tex$/i.test(doc.path);
  $('outline-scope').hidden = !whole;
  $('outline-scope').value = state.outlineScope;
  const project = state.meta?.project;
  let path = state.activePath, outline = state.texIndex.get(path)?.outline || [], scope = 'file';
  if (whole && project && state.outlineScope === 'document') {
    for (const open of state.documents.values()) {
      if (/\.tex$/i.test(open.path) && open.indexedDoc !== open.state.doc) updateIndex(open.path, open.state.doc.toString(), false);
    }
    const result = wholeDocumentOutline(state.texIndex, project, path, state.outlineMain);
    path = state.outlineMain = result.main;
    outline = result.outline; scope = 'document';
  }
  outlineTree.render({ projectRoot: project?.root || '', path, supported, outline, query, scope });
  updateOutlinePosition();
}
function updateOutlinePosition() {
  const line = state.editor ? state.editor.state.doc.lineAt(state.editor.state.selection.main.head).number : 0;
  outlineTree?.setActive({ path: state.activePath, line });
}
function loadLogIssues() {
  if (!loadingLogIssues) loadingLogIssues = loadFeature('log-issues',()=>import('./log-issues.js')).then(module => {
    logIssues = initializeLogIssues(module.createLogIssues);
    return module;
  }).catch(error => { loadingLogIssues = null; throw error; });
  return loadingLogIssues;
}
function initializeLogIssues(createLogIssues) {
  return createLogIssues({
    container: $('log-locations'), onLogLine: revealRawLogLine,
    hasProgram: name=>!!state.texPackages?.programs?.find(p=>p.name===name)?.available,
    lookupLocalPackage: file => api('/api/tex/packages/lookup?local=1&file='+encodeURIComponent(file),{projectRoot:null,timeout:15000}),
    onOpen: (path, line) => runTask(async () => {
      setLogExpanded(false);
      if ($('app-shell').classList.contains('preview-mode')) switchView(false);
      await afterNavigationFrame();
      await navigate(() => goToSource(path,line));
    }),
    onAction: action => runTask(async () => {
      if (action.kind === 'compiler') { await showSettings('tex'); if ($('settings-dialog').open) $('compile-mode').focus(); }
      else if (action.kind === 'program') {
        if (state.texPackages?.programs?.find(p=>p.name===action.program)?.available) await showSettings('tex');
        else await installNavigationTools([action.program]);
      }
      else if (action.kind === 'package') await texSetup.open({reason:'compile',operation:'packages',missingFile:action.file,confirmedProvider:action.provider});
      else if (action.kind === 'path') { await navigator.clipboard.writeText(action.path); toast(t('パスをコピーしました．')); }
    }),
  });
}
function renderLogLocations() {
  if (!logIssues) {
    if (!$('log-panel').hidden) runTask(async () => { await loadLogIssues(); renderLogLocations(); });
    return;
  }
  logIssues?.update(state.fullLog, state.meta?.project?.files || [], state.meta?.project?.root, { buildId:state.build?.id, texBin:state.meta?.texBin, running: isRunning(), failed: state.build?.status === 'failed', main: state.build?.main || state.meta?.project?.main });
}

async function goToSource(path, lineNumber, column = 1, { align = 'start', from = null, to = null } = {}) {
  if (state.operation || state.closed) return false;
  const generation = state.projectGeneration;
  await openFile(path);
  if (generation !== state.projectGeneration || state.activePath !== path || !state.editor || !activeDocument()) return false;
  editorSlots[state.activePane].restoreSequence = (editorSlots[state.activePane].restoreSequence || 0) + 1;
  switchView(false);
  const number = Math.min(state.editor.state.doc.lines, Math.max(1, Number(lineNumber) || 1));
  const line = state.editor.state.doc.line(number);
  const position = from == null ? Math.min(line.to, line.from + Math.max(0, Number(column) - 1 || 0)) : Math.max(0, Math.min(state.editor.state.doc.length, from));
  const end = to == null ? position : Math.max(position, Math.min(state.editor.state.doc.length, to));
  const margin = align === 'start' ? Math.max(24, Math.min(96, state.editor.scrollDOM.clientHeight * .12)) : 12;
  pauseMarkdownScrollSync();
  state.editor.dispatch({ selection: { anchor: position, head: end }, effects: [...revealSourceRange(state.editor.state, position, end), EditorView.scrollIntoView(position, { y: align, yMargin: margin }), lineFlash.of(number)] });
  focusEditorSlot();
  activeRichEditor()?.selectSource(position, end, { scrollIntoView: true });
  state.lastSurface = 'source';
  clearTimeout(lineFlashTimer);
  const target = activeDocument();
  lineFlashTimer = setTimeout(() => {
    if (!target || !state.documents.has(target.path)) return;
    const transaction = target.state.update({ effects: lineFlash.of(null) });
    applyDocumentTransaction(target, transaction);
  }, 2600);
  await afterNavigationFrame();
  return true;
}
function noteSourceChanged(result) {
  if (result.sourceChanged || dirtyDocuments().some(doc => sourceAffectsPDF(doc.path))) toast(t("この PDF を作成した後に原稿が変更されています．行の位置がずれる場合があります．"));
}
async function syncForward(position = null) {
  if (state.syncing || state.operation || state.closed || state.externalProjectChanged || !state.editor || !activeDocument() || !state.meta?.project) return;
  if (isMarkdown(state.activePath)) {
    const doc = activeDocument();
    const generation = state.projectGeneration;
    const offset = position == null ? state.editor.state.selection.main.head : Math.max(0, Math.min(state.editor.state.doc.length, position));
    const line = state.editor.state.doc.lineAt(offset).number;
    pauseMarkdownScrollSync();
    if (state.previewMode !== 'markdown') setPreviewChoice('markdown');
    else updateDocumentPreview({ immediate: true });
    switchView(true);
    await new Promise(resolve => requestAnimationFrame(resolve));
    if (state.closed || generation !== state.projectGeneration || doc !== activeDocument()) return;
    pauseMarkdownScrollSync();
    markdownPreview.revealSourceLine(line, { path: doc.path, projectRoot: state.meta.project.root });
    state.lastSurface = 'markdown';
    await afterNavigationFrame();
    return;
  }
  if (!viewer.document || !viewer.buildId) throw new Error(t("PDF をコンパイルしてから，原稿と PDF の位置を対応させてください．"));
  const generation = state.projectGeneration;
  const path = state.activePath;
  const view = state.editor;
  const offset = position == null ? view.state.selection.main.head : Math.max(0, Math.min(view.state.doc.length, position));
  const line = view.state.doc.lineAt(offset);
  const buildId = viewer.buildId;
  state.syncing = true; renderControls();
  try {
    if (state.previewMode === 'markdown') setPreviewChoice('pdf');
    switchView(true);
    await new Promise(resolve => requestAnimationFrame(resolve));
    await viewer.initialisePages();
    if (generation !== state.projectGeneration || buildId !== viewer.buildId) return;
    const result = await api('/api/synctex/forward', { method: 'POST', body: { buildId, path, line: line.number, column: 0 } });
    if (generation !== state.projectGeneration || buildId !== viewer.buildId) return;
    if (!result.locations?.length) throw new Error(t("{value0} の {value1} 行に対応する PDF の位置が見つかりませんでした．文章や数式の行で試してください．", { value0: path, value1: line.number }));
    const target = result.locations.find(location => location.page === viewer.pageNumber) || result.locations[0];
    switchView(true);
    await new Promise(resolve => requestAnimationFrame(resolve));
    viewer.refreshLayout();
    await viewer.showLocation(target, buildId);
    state.lastSurface = 'pdf';
    await afterNavigationFrame();
    clearError(); noteSourceChanged(result);
  } catch (error) {
    if (error.status === 503) showError(error, { label: t("設定を開く"), run: () => showSettings('tex') });
    throw error;
  } finally { state.syncing = false; renderControls(); }
}
async function syncInverse(position) {
  if (state.syncing || state.operation || !state.meta?.project) return;
  const generation = state.projectGeneration;
  state.syncing = true; renderControls();
  try {
    const result = await api('/api/synctex/inverse', { method: 'POST', body: position });
    if (generation !== state.projectGeneration || position.buildId !== viewer.buildId) return;
    if (document.fullscreenElement === $('pdf-preview')) await document.exitFullscreen();
    await goToSource(result.path, result.line, result.column);
    clearError(); noteSourceChanged(result);
  } catch (error) {
    if (error.status === 503) showError(error, { label: t("設定を開く"), run: () => showSettings('tex') });
    throw error;
  } finally { state.syncing = false; renderControls(); }
}

new PDFFullscreen($('editor-fullscreen'), showError, '編集画面を全画面で表示').setReady(true);
new PDFFullscreen($('markdown-fullscreen'), showError, 'プレビューを全画面で表示').setReady(true);

const viewer = new PDFViewer({
  token,
  previewEnabled: kind => state.preferences.pdfLinkPreviews[kind] !== false, getCitations: () => state.completionItems.citations,
  onError: error => showError(error, updatedApplicationAction() || { label: t("PDF を再表示"), run: async () => { clearError(); await viewer.retry(); } }),
  onReady: () => { updatePreviewNote(); renderControls(); },
  onPositionChange: () => scheduleSession(),
  onInverse: position => runTask(() => navigate(() => syncInverse(position))),
  onNavigate: action => navigate(action),
  onDarkModeChange: changePDFDarkMode,
});
const assetPreview = new AssetPreview({ token, onNavigate: action => navigate(action), onDarkModeChange: changePDFDarkMode, previewEnabled: kind => state.preferences.pdfLinkPreviews[kind] !== false, getCitations: () => state.completionItems.citations,
  getCompanionSource: path => {
    const source=path.replace(/\.pdf$/i,'.tex');
    return state.meta?.project?.files?.find(file=>file.path===source || (state.meta.platform==='windows' && file.path.toLowerCase()===source.toLowerCase()))?.path;
  },
  onError: error => { const action = updatedApplicationAction(); if (action) showError(error, action); },
});


navigationHistory = new NavigationHistory({ capture: captureNavigationLocation, restore: restoreNavigationLocation, onChange: updateNavigationControls });
outlineTree = createOutlineTree({ container: $('outline-tree'), onJump: (path, line) => runTask(() => navigate(() => goToSource(path, line, 1, { align: 'start' }))) });
projectSearch = createProjectSearch({
  api, getOpenDocuments: openDocumentSnapshots,
  onError: showError,
  openSource: (path, line, column, from, to) => navigate(() => goToSource(path, line, column, { from, to })),
  replaceDocuments: applyProjectReplacements,
});
// These dialogs have no visible controls until they are opened. Share an
// in-flight import between clicks, while keeping failed downloads retryable.
function openOnDemand(create) {
  let loading;
  return async (...args) => {
    const generation=state.projectGeneration;
    loading ||= create().catch(error => { loading = null; throw error; });
      const dialog = await withActivity('編集機能を読み込んでいます…',() => loading);
    if (!state.closed && !state.resetDetected && generation === state.projectGeneration) return dialog.open(...args);
  };
}
const openDocumentHistory = openOnDemand(async () => {
  const {createEditHistory} = await loadFeature('edit-history',()=>import('./edit-history.js'));
  return documentHistory = createEditHistory({ api, getActiveDocument: currentDocumentSnapshot, replaceEditorText });
});
referenceTools = createReferenceTools({
  getFiles: () => state.meta?.project?.files || [],
  readFile: async path => {
    const doc = state.documents.get(path);
    if (doc) return { content: doc.state.doc.toString(), revision: doc.revision };
    const file = await api(`/api/file?path=${encodeURIComponent(path)}`);
    return { ...file, content: normalise(file.content) };
  },
  getCurrent: currentDocumentSnapshot,
  onOpen: (path, line, column, from) => navigate(() => goToSource(path, line, column, { from })),
  onApply: plans => applyProjectReplacements(plans.map(plan => ({ ...plan, expectedContent: plan.before, edits: plan.changes.map(({ from, to, insert }) => ({ from, to, insert })) }))),
  onError: showError,
});
insertTools = createInsertTools({ api, getDocument: currentDocumentSnapshot, getProject: () => state.meta?.project, insertText: insertSourceText, refreshProject: refreshFiles, focusDocument: focusSourceDocument, onError: showError });
documentTools = createDocumentTools({
  api, token, getDocument: currentDocumentSnapshot, getProject: () => state.meta?.project,
  assertNewPath: assertNewFilePathAvailable,
  getPDF: () => {
    if (!assetPreview.root.hidden && assetPreview.document && assetPreview.ready) return { document: assetPreview.document, path: assetPreview.file.path };
    if (!$('pdf-preview').hidden && viewer.document && viewer.ready) return { document: viewer.document, path: viewer.documentMain || 'document.pdf' };
    return null;
  },
  insertText: insertSourceText, refreshProject: refreshFiles, openFile, focusDocument: focusSourceDocument, onError: showError,
});
const openTemplates = openOnDemand(async () => {
  const {createTemplateManager} = await loadFeature('template-manager',()=>import('./template-manager.js'));
  return createTemplateManager({ api, getPreviewPDF: () => !state.homeVisible && viewer.documentMain === currentCompileTarget() ? viewer.document : null,
    getProject: visibleProject,
    getRecentProjects: () => state.meta?.recentProjects || [], saveAll, openProject: openCreatedProject, onError: showError });
});
const selectExistingTeX = openOnDemand(async () => {
  const {createExistingTeXPicker} = await loadFeature('tex-existing',()=>import('./tex-existing.js'));
  return createExistingTeXPicker({api, getMeta:()=>state.meta, useDirectory:async path=>{
    const meta = await api('/api/settings',{method:'PUT',body:{texDirectory:path},projectRoot:null});
    ++state.toolsGeneration;
    updateTools(meta);
    await texSetup.refresh();
  }});
});
texSetup = createTeXSetup({
  api, getMeta: () => state.meta, home: $('tex-setup-home'), indicator: $('tex-setup-status'),
  isBlocked: () => !!state.operation || state.closed || isRunning(),
  getFallbackFocus: () => $('settings-dialog').open ? $('settings-tex-setup') : $('go-home'),
  getCompileTarget: () => {
    const doc = activeDocument();
    const main = currentCompileTarget();
    return !state.homeVisible && state.meta?.project && main && !(doc && isMarkdown(doc.path))
      ? { root: state.meta.project.root, main } : null;
  },
  onStateChange: (snapshot, { busy, checking }) => {
    const wasBusy = state.texSetupBusy;
    const changed = state.texSetupBusy !== (busy || checking) || state.meta?.texSetup?.managed !== snapshot?.managed
      || JSON.stringify(state.meta?.texSetup?.environment) !== JSON.stringify(snapshot?.environment);
    state.texSetupBusy = busy || checking;
    if (state.meta && snapshot) state.meta.texSetup = snapshot;
    if (changed && $('settings-dialog').open) renderToolStatus();
    renderControls();
    if (wasBusy && !state.texSetupBusy) void texManagement?.refresh();
  },
  onToolsChanged: async () => {
    const generation = ++state.toolsGeneration;
    const previousBin = state.meta?.texBin || '';
    const meta = await api('/api/state', { projectRoot: null });
    if (state.closed || generation !== state.toolsGeneration) return;
    updateTools(meta);
    for (const [dialog, field] of [['settings-dialog', 'tex-bin'], ['project-dialog', 'project-tex-bin']]) {
      if ($(dialog).open && ($(field).value === previousBin || previousBin !== (meta.texBin || ''))) $(field).value = meta.texBin || '';
    }
  },
  onCompile: async target => {
    if (state.meta?.project?.root !== target?.root || currentCompileTarget() !== target?.main) {
      showError(new Error(t('原稿を切り替えました．編集画面でコンパイルしてください．'))); return;
    }
    await startBuild();
  },
  onSelectExisting: () => selectExistingTeX(), onCreateSample: () => openTemplates(), onManage: () => openTeXManagement(), onClose: scheduleAutoSave,
});
const openTeXManagement = openOnDemand(async () => {
  const {createTeXManagement} = await loadFeature('tex-management',()=>import('./tex-management.js'));
  return texManagement = createTeXManagement({
    api, getMeta: () => state.meta, getSetup: () => texSetup.snapshot,
    isBusy: () => state.texSetupBusy, isBlocked: () => !!state.operation || state.closed || isRunning(),
    onInstall: () => texSetup.open({ reason: 'settings' }),
    onAdd: values => texSetup.open({ reason: 'packages', operation: 'packages', ...values }),
    onRemove: plan => texSetup.removePackages(plan), onUninstall: (inspection, confirmation) => texSetup.uninstall(inspection, confirmation),
    onEnvironment: environment => texSetup.setEnvironment(environment),
    onProgress: operation => texSetup.open({ reason: 'packages', operation, progress: true }), onClose: scheduleAutoSave,
  });
});
fileTemplatePicker = createFileTemplatePicker({
  host: $('new-file-template-picker'), pathInput: $('new-file-path'), api,
  onChange: updateNewFileDestination,
});


$('new-file-path').addEventListener('input', updateNewFileDestination);

editorContextMenu = createEditorContextMenu({
  root: $('editor-pane'),
  isBlocked: () => !!state.operation || state.closed || state.homeVisible || state.externalProjectChanged || !!document.querySelector('dialog[open]'),
  getEditor: target => {
    if (!(target instanceof Element) || target.closest('input, textarea, select, .rich-code-heading, .rich-table-tools, .rich-math-editor')) return null;
    for (const [pane, slot] of visibleEditorSlots()) {
      const kind = editorMode(pane), rich = kind === 'rich' ? slot.rich : null;
      if (kind === 'rich' && !rich) continue;
      const view = rich?.view || slot.view, content = rich ? view.dom : view.contentDOM;
      if (!content.contains(target) || rich?.readOnly || rich?.composing || view.state.readOnly) continue;
      const path = slot.path, projectRoot = state.meta?.project?.root;
      return { kind, view, path, pane, selectRichContextPosition: markdownRuntime?.selectRichContextPosition, scrollRoot: rich ? slot.richHost : view.scrollDOM,
        activate: () => { state.lastSurface = 'source'; activateEditorPane(pane); },
        isCurrent: () => slot.path === path && state.meta?.project?.root === projectRoot && editorMode(pane) === kind &&
          (pane === 'primary' || state.splitEditors) && (kind === 'rich' ? slot.rich?.view === view : slot.view === view),
      };
    }
    return null;
  },
  actions: {
    image: () => openWritingTool(() => insertTools.openImage()),
    table: () => openWritingTool(() => insertTools.openTable()),
    page: () => openWritingTool(() => documentTools.openMarkdownPage()),
    link: () => markdownEditing.openLink(),
    math: () => markdownEditing.openMath(),
    code: () => markdownEditing.openCode(),
  },
  onError: showError,
});
const fileImporter = createFileImporter({
  api, uploadFile: uploadProjectFile, getProject: visibleProject,
  isBlocked: () => !!state.operation || state.closed || !visibleProject() || !projectIsAvailable() || state.externalProjectChanged || isRunning() || !!document.querySelector('dialog[open]'),
  begin: beginFileAction, end: () => setOperation(''), checkDestination: assertNewFilePathAvailable,
  onImported: applyImportedFile, onError: showError, onNotice: toast,
});
projectZIP = createProjectZIP({
  button: $('project-zip-button'), homeButton: $('welcome-import-zip'), api, getProject: visibleProject,
  isBlocked: () => !!state.operation || state.closed || isRunning(),
  canExport: () => !!visibleProject() && projectIsAvailable() && !state.externalProjectChanged,
  onImport: importProjectArchive, onOpen: openCreatedProject, onExport: exportProjectArchive,
  onManuscript: () => openManuscriptZIP(currentCompileTarget()),
  onError: error => { if (!error?.shown) showError(error); },
});
compiledPDFList = createCompiledPDFList({
  onOpen: openCompiledPDF, onDownload: downloadPDF, onSaveAs: savePDFAs, onCopy: copyCompiledPDF, onDelete: entry => compiledPDFDeletion.open(entry), onError: showError,
  isBlocked: () => !!state.operation || state.closed || state.externalProjectChanged || isRunning() || !!document.querySelector('dialog[open]'),
});
const compiledPDFDeletion = createCompiledPDFDeletion({
  api, getProjectRoot: () => state.meta?.project?.root,
  isBlocked: () => !!state.operation || state.closed || state.externalProjectChanged || isRunning() || !!document.querySelector('dialog[open]'),
  begin: () => { assertProjectAvailable(); setOperation('deleting'); }, end: () => setOperation(''),
  onChanged: async result => { await applyMeta(result.state); clearError(); scheduleSession(); },
  onState: meta => applyMeta(meta), onNotice: toast,
  getFallbackFocus: () => $('file-tree').querySelector('.compiled-pdf-button[aria-current="true"]') || $('file-tree'),
});
const fileActions=createFileActions({
  tree: $('file-tree'), getProject: () => state.meta?.project,
  isBlocked: () => !!state.operation || state.closed || !visibleProject() || !projectIsAvailable() || state.externalProjectChanged || isRunning() || !!document.querySelector('dialog[open]'),
  begin: beginFileAction, end: () => setOperation(''), inspectOpenDocuments, checkDestination: assertNewFilePathAvailable, api: fileActionAPI,
  getCopyPath: entry => suggestEntryCopyPath(entry, [...(state.meta?.project?.files || []).map(file => file.path), ...(state.meta?.project?.directories || []), ...openProjectPaths()], { platform: state.meta?.platform }),
  getUnsavedPaths: entry => [...new Set([...state.documents.values()].filter(doc => isDirty(doc) && entryContains(entry, doc.path)).map(doc => doc.path).concat((state.drafts.entries || []).filter(draft => entryContains(entry, draft.path)).map(draft => draft.path)))],
  onChanged: applyEntryChange, onNewFile: showNewFile, onImportFiles: folder => fileImporter.open(folder), onError: error => { if (!error?.shown) showError(error); }, onNotice: toast,
  onManuscriptZIP: openManuscriptZIP,
  onDownload: entry => exportFile({ path: entry.path }, basename(entry.path), false),
  onSaveAs: entry => exportFile({ path: entry.path }, basename(entry.path), true),
  onImportProject: () => projectZIP.open(), onDownloadProject: () => exportProjectArchive(false), onSaveProjectAs: () => exportProjectArchive(true),
});
removedFilesNotice=referenceRemoval({getDocument:activeDocument,getProject:()=>state.meta?.project,loadMarkdown:loadMarkdownRuntime,
  save:saveDocument,deleteFile:(path,options)=>fileActions.deleteFile(path,options),onError:showError});

fileTreeDrag = createFileTreeDrag({
  tree: $('file-tree'), getProjectRoot: () => state.meta?.project?.root || '',
  isBlocked: () => !!state.operation || state.closed || !projectIsAvailable() || state.externalProjectChanged || isRunning() || !!document.querySelector('dialog[open]'),
  onDrop: handleFileDrop, onError: showError,
});
projectHome = createProjectHome({
  list: $('welcome-recent-list'), api,
  getMeta: () => state.meta ? { ...state.meta, build: state.build,
    lastProject: state.meta.recentProjects?.includes(lastProject) ? lastProject : '' } : null,
  getUnsavedPaths: root => root === state.meta?.project?.root ? [...new Set([
    ...dirtyDocuments().map(doc => doc.path), ...(state.drafts.entries || []).map(draft => draft.path),
  ])] : [],
  beginAction: beginProjectDeletion, endAction: () => { if (state.operation==='file-action') setOperation(''); },
  onOpen: path => path === state.meta?.project?.root ? resumeProject() : openCreatedProject(path),
  onExport: (path, saveAs) => exportProjectArchive(saveAs, path),
  canExport: path => path !== state.meta?.project?.root || !state.externalProjectChanged,
  refreshStatus: refreshProjectStatuses, onRecentChanged: applyProjectStatuses,
  onRename: path => runTask(()=>renameProject(path)), onResume: resumeProject, onDeleted: completeProjectDeletion,
  onError: error => { if (!error?.shown) showError(error); }, onNotice: toast, isBlocked: () => !!state.operation || state.closed,
});

help = createHelp({
  button: $('help-button'), dialog: $('help-dialog'), getMeta: () => state.meta, isClosed: () => state.closed,
  getActions: () => {
    const otherDialogs = [...document.querySelectorAll('dialog[open]')].filter(dialog => dialog.id !== 'help-dialog');
    const returnToSettings = otherDialogs.length === 1 && otherDialogs[0].id === 'settings-dialog';
    return {
      hasProject: !!visibleProject(),
      hasLog: !!visibleProject() && !!state.build?.id,
      log: !otherDialogs.length && !!visibleProject() && !!state.build?.id && !state.closed,
      settings: returnToSettings || (!otherDialogs.length && !state.operation && !isRunning() && !state.closed),
      returnToSettings, blockedByDialog: otherDialogs.length > 0,
    };
  },
  onOpenLog: () => { setLogVisible(true); showRawLog(false); $('log-view-issues').focus(); },
  onOpenSettings: () => { if (!$('settings-dialog').open) runTask(showSettings); },
});
applyLanguage(state.preferences.language);
$('find-button').title = t("検索・置換 ({value0}+F)", { value0: shortcutModifier });
$('save-button').title = t("現在のファイルを保存 ({value0}+S)", { value0: shortcutModifier });
if (isMac) {
  $('project-path').placeholder = '/Users/…/Documents/paper';
  $('project-tex-help').textContent = t("例: /Library/TeX/texbin");
}
let cachedAppearance = state.preferences.appearance;
try { cachedAppearance = normalizeAppearance(JSON.parse(localStorage.getItem('local-tex-editor-appearance') || 'null'), localStorage.getItem('local-tex-editor-theme')); } catch { /* Use the initial dark theme when browser storage is unavailable. */ }
applyAppearance(cachedAppearance);
onClick('theme-toggle', () => {
  state.preferences.appearance = { ...state.preferences.appearance, mode: state.theme === 'dark' ? 'light' : 'dark' };
  state.preferences.theme = state.preferences.appearance.mode;
  applyAppearance(state.preferences.appearance, true); savePreferences();
});
systemColorScheme.addEventListener('change', () => {
  const appearance = appearanceDraft || state.preferences.appearance;
  if (appearance.mode === 'system') {
    if (appearanceDraft) renderAppearanceForm();
    else applyAppearance(appearance, true);
  }
});

onClick('open-project-tab', async () => {
  const path=$('project-path').value.trim();if(!path || state.operation)return;
  const tab=window.open('about:blank','_blank');
  if(!tab){$('project-error').textContent=t('ブラウザで新しいタブを許可してください．');$('project-error').hidden=false;return;}
  tab.opener=null;
  try {
    const meta=await api('/api/project/open',{method:'POST',body:{path,newTab:true},timeout:0});
    const hash=new URLSearchParams({token,workspace:meta.project.root});
    tab.location.replace(location.origin+'/#'+hash);
    $('project-dialog').close();
  }catch(error){tab.close();$('project-error').textContent=error.message;$('project-error').hidden=false;}
});
onClick('project-name', () => renameProject(state.meta?.project?.root));
onClick('show-project', showProjectDialog); onClick('welcome-open', showProjectDialog);
onClick('go-home', showHome);
settingsReset = createSettingsReset({ api, onReset: resetSavedInformation, reload: reloadAfterSettingsReset });
startupSettings = createStartupSettings({ api });
applicationUpdates = createApplicationUpdates({
  api, onInstall: installApplicationUpdate,
  onReconnect: () => {
    $('launch-editor').href = launchScheme + '://connect';
    $('launch-editor').click();
    browserSession.resume();
  },
  onOpenSettings: () => runTask(async () => {
    await showSettings('app');
    if ($('settings-dialog').open) $('application-updates').scrollIntoView({ block: 'center', behavior: 'smooth' });
  }),
});
onClick('settings-reset-data', () => {
  if (state.operation || state.resetDetected) return;
  $('settings-dialog').close();
  return settingsReset.open();
});
onClick('settings-button', showSettings); onClick('main-document', () => showSettings('tex'));
onClick('tab-reload', reloadUpdatedApplication);
onClick('tab-update-dismiss', () => {
  state.dismissedUpdateVersion = state.updateNoticeVersion;
  renderTabUpdate();
});
onClick('application-reload', () => { $('settings-dialog').close(); return reloadUpdatedApplication(); });
onClick('settings-tex-setup', () => texSetup.open({ reason: 'settings', progress: state.texSetupBusy }));
onClick('settings-tex-management', () => openTeXManagement());
async function installNavigationTools(names) {
  if (!names.length) return;
  const bin = state.texPackages?.bin;
  if (!texSetup.snapshot?.environment && !texSetup.snapshot?.managed && state.texPackages?.manager) await texSetup.refresh();
  if (bin !== state.texPackages?.bin) return;
  const current = teXEnvironment(texSetup.snapshot);
  const programs = state.texPackages?.programs || [];
  const packages = [...new Set(names.flatMap(name => {
    const entry = programs.find(p => p.name === name);
    if (entry?.packages?.length) return entry.packages;
    return name === 'synctex' && state.meta?.platform === 'windows' ? ['synctex', 'synctex.windows'] : [name];
  }))];
  if (current.canInstallPackages) {
    return texSetup.open({ reason: 'packages', operation: 'packages', packages, repairMissing: true,
      submitToDirectory: current.directory });
  }
  if (current.managerApplication) return openTeXManagement({ openManager: true });
  if (current.directory || state.meta?.latexmk || state.texPackages?.manager) {
    return openTeXManagement({ packages, reinstall: true });
  }
  return texSetup.open({ reason: 'settings' });
}
onClick('tex-tools-notice-action', () => installNavigationTools(missingEditorTools()));
$('language-setting').addEventListener('change', event => {
  if ($('settings-dialog').open) applyLanguage(event.target.value, { preview: true });
});
$('settings-dialog').addEventListener('close', () => {
  const packageNames = $('tex-packages-help').querySelector('[data-testid="tex-package-names"]');
  if (packageNames) { packageNames.value = ''; packageNames.dispatchEvent(new Event('input')); }
  if (getLanguage() !== state.preferences.language) applyLanguage(state.preferences.language);
});
onClick('close-all-tabs', closeAllDocuments);
$('editor-tabs').addEventListener('wheel', event => {
  const tabs = $('editor-tabs');
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || tabs.scrollWidth <= tabs.clientWidth) return;
  const before = tabs.scrollLeft;
  tabs.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? tabs.clientWidth : 1);
  if (tabs.scrollLeft !== before) event.preventDefault();
}, { passive: false });
$('tex-completion-setting').addEventListener('change', () => { $('completion-on-type-setting').disabled = !$('tex-completion-setting').checked; });
onClick('open-appearance', showAppearance);
onClick('appearance-reset', () => { appearanceDraft = normalizeAppearance(); renderAppearanceForm(); });
for (const [id, key] of [['mode', 'mode'], ['palette', 'palette'], ['accent', 'accent'], ['font', 'editorFont']]) $(`appearance-${id}`).addEventListener('change', event => {
  if (!appearanceDraft) return;
  appearanceDraft[key] = event.target.value;
  renderAppearanceForm();
});
for (const id of ['background', 'foreground', 'accent']) {
  $(`appearance-${id}-input`).addEventListener('input', event => changeAppearanceColor(id, event.target.value));
  $(`appearance-${id}-swatch`).addEventListener('input', event => {
    $(`appearance-${id}-input`).value = event.target.value.toUpperCase();
    changeAppearanceColor(id, event.target.value);
  });
}
onClick('appearance-colors-reset', () => {
  if (!appearanceDraft) return;
  const { theme } = resolveAppearance(appearanceDraft, systemColorScheme.matches);
  const customColors = { ...appearanceDraft.customColors };
  delete customColors[theme];
  appearanceDraft = normalizeAppearance({ ...appearanceDraft, customColors });
  renderAppearanceForm();
});
$('appearance-form').addEventListener('submit', event => { runTask(() => saveAppearance(event)); event.preventDefault(); });
$('appearance-dialog').addEventListener('close', () => {
  if (!appearanceDraft) return;
  appearanceDraft = null;
  applyAppearance(state.preferences.appearance);
});
onClick('shortcut-remove-desktop',()=>createShortcut('remove-desktop')); onClick('shortcut-unpin',()=>createShortcut('unpin-start'));
onClick('shortcut-start-menu', () => createShortcut('pin-start')); onClick('shortcut-desktop', () => createShortcut('desktop'));
onClick('pick-project', pickProject); onClick('cancel-picker', cancelPicker); onClick('shutdown-button', shutdown);
onClick('save-button', saveCurrent); onClick('compile-button', activateDocumentAction); onClick('stop-button', stopBuild);
onClick('project-search-button', () => projectSearch.open());
onClick('split-editors', () => toggleSplitEditors());
onClick('close-second-editor', () => toggleSplitEditors(false));
function openWritingTool(action) { $('writing-menu').open = false; return action(); }
onClick('reference-tools', () => openWritingTool(() => referenceTools.open()));
onClick('document-history', () => openWritingTool(() => openDocumentHistory()));
enableInsertionKeys({
  available:()=>state.closed || state.operation ? '' : isMarkdown(state.activePath) ? 'markdown' : /\.tex$/i.test(state.activePath || '') ? 'tex' : '',
  notify:toast,invoke:key=>runTask(()=>openWritingTool(()=>{
    if (key==='I') return insertTools.openImage();
    if (key==='T') return insertTools.openTable();
    if (key==='P') return documentTools.openMarkdownPage();
    if (key==='L') return markdownEditing.openLink();
    if (key==='C') return markdownEditing.openCode();
    return markdownEditing.openMath(key==='D'?'display':'inline');
  })),
});
onClick('insert-image', () => openWritingTool(() => insertTools.openImage()));
onClick('insert-table', () => openWritingTool(() => insertTools.openTable()));
onClick('markdown-new-page', () => openWritingTool(() => documentTools.openMarkdownPage()));
onClick('markdown-export-pdf', () => openWritingTool(() => documentTools.openMarkdownPDF()));
onClick('pdf-export-text', () => openWritingTool(() => documentTools.openPDFText()));
onClick('project-templates', () => openWritingTool(() => openTemplates()));
onClick('welcome-empty', () => openTemplates({ empty:true }));
onClick('welcome-template', () => openTemplates());
for (const slot of Object.values(editorSlots)) {
  slot.select.addEventListener('focus', () => renderPaneSelectors(slot.select));
  slot.select.addEventListener('pointerdown', () => renderPaneSelectors(slot.select));
}
for (const [name, slot] of Object.entries(editorSlots)) slot.select.addEventListener('change', () => runTask(() => openFile(slot.select.value, { pane: name })));
for (const button of document.querySelectorAll('[data-navigation-back]')) button.addEventListener('click', () => runTask(() => navigationHistory.back()));
for (const button of document.querySelectorAll('[data-navigation-forward]')) button.addEventListener('click', () => runTask(() => navigationHistory.forward()));
for (const [id, surface] of [['pdf-scroll', 'pdf'], ['markdown-preview-container', 'markdown'], ['asset-scroll', 'asset']]) {
  $(id).addEventListener('pointerdown', () => { state.lastSurface = surface; }, { passive: true });
  $(id).addEventListener('focusin', () => { state.lastSurface = surface; });
}
function positionWritingMenu() {
  if (!$('writing-menu').open) return;
  const menu = $('writing-menu').querySelector('.writing-menu-items');
  const anchor = $('writing-menu').getBoundingClientRect();
  menu.style.maxHeight = `${Math.max(80, innerHeight - anchor.bottom - 16)}px`;
  menu.style.top = `${anchor.bottom + 5}px`;
  menu.style.left = `${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, anchor.right - menu.offsetWidth))}px`;
}
$('writing-menu').addEventListener('toggle', positionWritingMenu);
document.addEventListener('pointerdown', event => { if (!$('writing-menu').contains(event.target)) $('writing-menu').open = false; });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('writing-menu').open) { $('writing-menu').open = false; $('writing-menu').querySelector('summary').focus(); }
});
window.addEventListener('resize', positionWritingMenu);

const sourceDivider = $('source-splitter');
let sourceDrag = null;
function applySourceRatio(fraction) {
  fraction = Math.max(.2, Math.min(.8, fraction));
  state.sourceRatio = fraction / (1 - fraction);
  $('source-workspace').style.setProperty('--source-ratio', String(state.sourceRatio));
  sourceDivider.setAttribute('aria-valuenow', String(Math.round(100 * fraction)));
}
function sourceScrollAnchors() {
  return visibleEditorSlots().map(([name, slot]) => editorMode(name) === 'rich' ? slot.rich?.prepareResize() : prepareEditorResize(slot.view));
}
function resizeSourcePanes(fraction) {
  const restores = sourceScrollAnchors();
  applySourceRatio(fraction);
  for (const restore of restores) restore?.();
  scheduleSession();
}
sourceDivider.addEventListener('pointerdown', event => {
  if (event.button !== 0 || sourceDrag || !state.splitEditors) return;
  event.preventDefault(); sourceDivider.focus(); sourceDivider.setPointerCapture(event.pointerId);
  sourceDrag = { pointer:event.pointerId, stacked:$('source-workspace').classList.contains('stacked'), bounds:$('source-workspace').getBoundingClientRect(), restores:sourceScrollAnchors(), frame:0 };
});
function pointerFraction(event) {
  const { stacked, bounds } = sourceDrag;
  return stacked ? (event.clientY - bounds.top) / bounds.height : (event.clientX - bounds.left) / bounds.width;
}
sourceDivider.addEventListener('pointermove', event => {
  if (!sourceDrag || sourceDrag.pointer !== event.pointerId) return;
  sourceDrag.fraction = pointerFraction(event);
  if (!sourceDrag.frame) sourceDrag.frame = requestAnimationFrame(() => {
    sourceDrag.frame = 0; applySourceRatio(sourceDrag.fraction);
  });
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) sourceDivider.addEventListener(name, event => {
  if (!sourceDrag || event.pointerId !== sourceDrag.pointer) return;
  cancelAnimationFrame(sourceDrag.frame);
  if (name === 'pointerup') applySourceRatio(pointerFraction(event));
  else if (sourceDrag.fraction != null) applySourceRatio(sourceDrag.fraction);
  for (const restore of sourceDrag.restores) restore?.();
  sourceDrag = null; scheduleSession();
});
sourceDivider.addEventListener('dblclick', () => resizeSourcePanes(.5));
sourceDivider.addEventListener('keydown', event => {
  const step = event.shiftKey ? .1 : .025;
  const current = state.sourceRatio / (1 + state.sourceRatio);
  const values = { ArrowLeft: current - step, ArrowUp: current - step, ArrowRight: current + step, ArrowDown: current + step, Home: .2, End: .8, Enter: .5 };
  if (Object.hasOwn(values, event.key)) { event.preventDefault(); resizeSourcePanes(values[event.key]); }
});
new ResizeObserver(([entry]) => {
  const stacked = state.splitEditors && entry.contentRect.width < 600;
  $('source-workspace').classList.toggle('stacked', stacked);
  sourceDivider.setAttribute('aria-orientation', stacked ? 'horizontal' : 'vertical');
}).observe($('source-workspace'));
for (const select of document.querySelectorAll('[data-preview-choice]')) select.addEventListener('change', () => setPreviewChoice(select.value));
$('markdown-editor-mode').addEventListener('change', () => setMarkdownEditorMode($('markdown-editor-mode').value));
onClick('toggle-preview', () => setPreviewVisible(!state.preferences.panelLayout.previewVisible));
$('markdown-scroll-sync').addEventListener('change', () => {
  applyMarkdownScrollSync($('markdown-scroll-sync').checked);
  savePreferences();
  if (state.preferences.markdownScrollSync) scheduleMarkdownScrollSync();
});
onClick('refresh-files', refreshFiles); onClick('download-pdf', downloadPDF); onClick('save-as-pdf', savePDFAs); onClick('copy-log', copyLog);
onClick('synctex-forward', () => navigate(() => syncForward()));
onClick('files-tab', () => { $('file-filter').value = ''; setSidebar('files'); });
$('outline-scope').addEventListener('change', event => {
  state.outlineScope = event.target.value; renderOutline(); scheduleSession();
});
onClick('outline-tab', () => { $('file-filter').value = ''; setSidebar('outline'); });
onClick('review-drafts', showRecovery); onClick('dismiss-recovery', () => { $('recovery-banner').hidden = true; });
onClick('restore-draft', restoreDraft); onClick('delete-draft', deleteSelectedDraft);
$('recovery-file').addEventListener('change', () => runTask(inspectDraft));
onClick('find-button', () => { if (state.editor && activeDocument()) { if (activeRichEditor()) activeRichEditor().openFind(); else openSourceSearchPanel(state.editor); } });
onClick('dismiss-error', clearError); onClick('review-conflict', () => resolveConflict(activeDocument()));
onClick('log-toggle', () => setLogVisible($('log-panel').hidden)); onClick('close-log', () => setLogVisible(false));
onClick('new-file', () => showNewFile());
$('import-files').addEventListener('click', () => fileImporter.open());
$('project-form').addEventListener('submit', event => { runTask(() => openProject(event)); event.preventDefault(); });
$('settings-form').addEventListener('input',updateSettingsNotice);
$('settings-form').addEventListener('change',updateSettingsNotice);
$('settings-form').addEventListener('submit', event => { runTask(() => saveSettings(event)); event.preventDefault(); });
$('new-file-form').addEventListener('submit', event => { runTask(() => createFile(event)); event.preventDefault(); });
$('file-filter').addEventListener('input', () => { renderTree(); renderOutline(); });
$('file-sort').addEventListener('change', () => {
  state.preferences.fileSort = normalizeFileSort($('file-sort').value);
  renderTree(); savePreferences();
});
for (const button of document.querySelectorAll('[data-close-dialog]')) button.addEventListener('click', () => {
  const dialog = $(button.dataset.closeDialog); if (dialog.dataset.busy !== 'true') dialog.close();
});
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('cancel', event => { if (dialog.dataset.busy === 'true') event.preventDefault(); });
  dialog.addEventListener('close', scheduleAutoSave);
}
$('project-dialog').addEventListener('close', cancelPicker);

onClick('sidebar-toggle', () => {
  const collapsed = $('app-shell').classList.toggle('sidebar-collapsed');
  $('sidebar-toggle').setAttribute('aria-expanded', String(!collapsed));
  panelLayout.refresh();
});
if (matchMedia('(max-width: 640px)').matches) { $('app-shell').classList.add('sidebar-collapsed'); $('sidebar-toggle').setAttribute('aria-expanded', 'false'); }
function switchView(preview) {
  if (preview) {
    panelLayout.setPreviewVisible(true);

  }
  $('app-shell').classList.toggle('preview-mode', preview);
  $('show-preview').classList.toggle('selected', preview); $('show-editor').classList.toggle('selected', !preview);
  $('show-preview').setAttribute('aria-pressed', String(preview)); $('show-editor').setAttribute('aria-pressed', String(!preview));
  panelLayout.refresh();
  updatePreviewVisibilityControls();
  if (preview) { updateDocumentPreview(); requestAnimationFrame(() => viewer.refreshLayout()); }
}
onClick('show-editor', () => switchView(false)); onClick('show-preview', () => { setPreviewVisible(true); switchView(true); });

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
  if (state.homeVisible || !state.meta?.project) return;
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault(); runTask(() => event.key === 'ArrowLeft' ? navigationHistory.back() : navigationHistory.forward()); return;
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); if (!state.operation && state.meta?.project) projectSearch.open(); return; }
  if (!event.ctrlKey && !event.metaKey) return;
  if (event.isComposing || state.editor?.composing || document.querySelector('dialog[open]')) return;
  if (event.target.closest('.cm-editor')) return;
  if (event.key.toLowerCase() === 's') { event.preventDefault(); runTask(event.shiftKey ? saveEveryDocument : saveCurrent); }
  else if (event.key === 'Enter') { event.preventDefault(); runTask(startBuild); }
});
window.addEventListener('beforeunload', event => {
  if (state.closed || state.reloadAfterReset || state.reloadForUpdate) return;
  if (!state.resetDetected && !state.resetInProgress) { syncDrafts(); persistSession(); sessionStore.flush().catch(() => {}); }
  if (dirtyDocuments().length || [...state.documents.values()].some(doc => doc.saving)) { event.preventDefault(); event.returnValue = ''; }
});
function pauseBrowserSession() {
  if (state.closed || state.resetDetected || state.resetInProgress) return;
  syncDrafts(); persistSession(); sessionStore.flushOnHide();
  browserSession.stop();
  applicationUpdates?.stop();
}
function resumeBrowserSession(replaceConnection = false) {
  if (state.closed || state.resetDetected || state.resetInProgress) return;
  if (replaceConnection) browserSession.resume();
  else browserSession.start();
  if (state.persistenceReady || state.homeVisible) applicationUpdates?.start();
  runTask(() => sessionStore.resume());
  runTask(() => heartbeat({ forceFiles: true })); scheduleAutoSave();
}
window.addEventListener('pagehide', pauseBrowserSession);
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  if (state.reloadForUpdate) {
    state.reloadForUpdate = false;
    applicationUpdatePreparation.cancel();
    if (state.operation === 'reloading') setOperation('');
  }
  resumeBrowserSession(true);
});
for (const type of ['keydown', 'pointerdown', 'wheel', 'input', 'compositionstart']) {
  document.addEventListener(type, () => { lastUpdateInteraction = Date.now(); }, { capture: true, passive: true });
}
window.addEventListener('focus', () => { lastUpdateInteraction = Date.now(); });
window.addEventListener('online', () => {
  if (!state.connected) resumeBrowserSession(true);
});
window.addEventListener('focus', () => {
  if (!state.connected && !state.closed && !state.resetDetected && browserSession.active) browserSession.resume();
  if (state.persistenceReady || state.homeVisible) runTask(() => heartbeat({ forceFiles: true })); });
document.addEventListener('freeze', pauseBrowserSession);
document.addEventListener('resume', () => resumeBrowserSession(true));
document.addEventListener('visibilitychange', () => {
  if (state.resetDetected || state.resetInProgress) return;
  if (document.visibilityState === 'visible') resumeBrowserSession(true);
  else { syncDrafts(); persistSession(); sessionStore.flush().catch(() => {}); }
});
setInterval(() => { if (isRunning()) updateElapsed(); }, 1000);

async function initialState() {
  for (const delay of [250, 600, 1500, 3000, 0]) {
    try { return await api('/api/state', { timeout: 30000 }); }
    catch (error) {
      if (!delay || state.closed || ![0, 408, 502, 503, 504].includes(error.status)) throw error;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

async function initialise() {
  const finish = startActivity('編集画面を準備しています…');
  setOperation('initialising');
  try {
    const sequence = ++state.statusRequestSequence;
    const meta = await initialState();
    state.settingsGeneration = meta.settingsGeneration || '';
    state.draftsGeneration = meta.draftsGeneration || '';
    await loadPreferences();
    await applyMeta(meta, true, sequence);
    clearInterval(state.heartbeat);
    state.heartbeat = setInterval(() => {
      if (!document.hidden) runTask(heartbeat);
    }, 30000);
    registerConnectionPage();
    try { sessionStorage.removeItem('local-tex-editor-boot-retry'); } catch { /* Optional. */ }
  } catch (error) { showError(error); }
  finally { finish(); setOperation(''); runTask(openInitialFile); applicationUpdates?.start(); }
}
browserSession.start();
initialise();
