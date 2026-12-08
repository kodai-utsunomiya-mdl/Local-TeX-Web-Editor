import {loadFeature} from './feature-loader.js';
import { t } from './i18n.js';

let loading;
let recoveringStyles;

function textLayerIsPositioned() {
  const layer = document.createElement('div');
  layer.className = 'textLayer';
  layer.hidden = true;
  const span = document.createElement('span');
  layer.append(span);
  document.body.append(layer);
  try {
    return getComputedStyle(layer).position === 'absolute' && getComputedStyle(span).position === 'absolute';
  } finally { layer.remove(); }
}

function reloadViewerStyles() {
  const original = document.querySelector('link[rel="stylesheet"][href="/pdf_viewer.css"]');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/pdf_viewer.css';
  return new Promise((resolve, reject) => {
    const finish = success => {
      clearTimeout(timeout);
      link.onload = link.onerror = null;
      if (success && textLayerIsPositioned()) {
        original?.remove();
        resolve();
      } else {
        link.remove();
        reject(new Error(t('PDF の表示設定を読み込めませんでした．接続を確認し，PDF の表示をやり直してください．')));
      }
    };
    const timeout = setTimeout(() => finish(false), 8000);
    link.onload = () => finish(true);
    link.onerror = () => finish(false);
    // Keep PDF.js before the editor's theme and its selection overrides.
    const anchor = original || document.head.querySelector('link[rel="stylesheet"], style');
    document.head.insertBefore(link, anchor);
  });
}

function ensureViewerStyles() {
  if (recoveringStyles) return recoveringStyles;
  if (textLayerIsPositioned()) return;
  recoveringStyles = reloadViewerStyles().finally(() => { recoveringStyles = null; });
  return recoveringStyles;
}

// Both viewers need the canvas and selection layer to occupy the same page.
export async function loadPDFRuntime() {
  if (!loading) loading = loadFeature('pdf-runtime',()=>import('./pdf-runtime.js')).catch(error => { loading = null; throw error; });
  const [runtime] = await Promise.all([loading, ensureViewerStyles()]);
  return runtime;
}
