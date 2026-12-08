import {t} from './i18n.js';

// Frequent background reads (session, state, drafts and build polling) never
// start a visible activity. Each foreground operation owns its completion.
const requests = new Map([
  ['/api/project/open','プロジェクトを開いています…'],
  ['/api/project/import','プロジェクトを展開しています…'],
  ['/api/project/manuscript-zip','原稿と関連ファイルをまとめています…'],
  ['/api/project/download','プロジェクトの ZIP を準備しています…'],
  ['/api/project/save-as','ZIP の保存を待っています…'],
  ['/api/project/rename','プロジェクト名を変更しています…'],
  ['/api/project/pick','フォルダーの選択を待っています…'],
  ['/api/templates','テンプレートを読み込んでいます…'],
  ['/api/templates/source','テンプレートに登録できるファイルを読み込んでいます…'],
  ['/api/templates/create-project','テンプレートから原稿を作成しています…'],
  ['/api/templates/from-zip','テンプレートの配布ファイルを読み込んでいます…'],
  ['/api/templates/files','テンプレートの原稿を読み込んでいます…'],
  ['/api/project/search','プロジェクト内を検索しています…'],
  ['/api/project/replace','置換する箇所を処理しています…'],
  ['/api/files/import','ファイルを追加しています…'],
  ['/api/assets/import','ファイルを追加しています…'],
  ['/api/file/save-as','ファイルの保存を待っています…'],
  ['/api/file/download','ダウンロードするファイルを準備しています…'],
  ['/api/tex/packages','TeX のパッケージ一覧を読み込んでいます…'],
  ['/api/tex/packages/lookup','ファイルを提供するパッケージを探しています…'],
  ['/api/tex/packages/remove-preview','削除予定のパッケージを確認しています…'],
  ['/api/tex/setup/pick','フォルダーの選択を待っています…'],
]);
export function requestActivity(path, method) {
  const query = path.indexOf('?');
  const route = query < 0 ? path : path.slice(0,query);
  if (route === '/api/tex/packages/lookup' && path.includes('local=1')) return '';
  if (route === '/api/project/delete') return method === 'GET' ? '削除対象のファイルを確認しています…' : 'プロジェクトを削除しています…';
  if (route === '/api/templates' && method !== 'GET') return 'テンプレートの変更を保存しています…';
  return requests.get(route) || '';
}

const active = new Set();
let view, message, elapsed, timer, disconnected = false;
function makeView() {
  view = document.createElement('div');
  view.id = 'pending-work'; view.className = 'pending-work';
  const spinner = document.createElement('span');
  spinner.className = 'spinner'; spinner.setAttribute('aria-hidden','true');
  message = document.createElement('span'); message.setAttribute('role','status');
  elapsed = document.createElement('small'); elapsed.setAttribute('aria-hidden','true');
  view.append(spinner,message,elapsed);
}
function paint() {
  clearTimeout(timer);
  const now = performance.now();
  let selected;
  for (const work of active) {
    if (now-work.start >= 400 && (!selected || work.priority >= selected.priority)) selected = work;
  }
  if (!selected) {
    view?.remove();
    if (active.size) timer = setTimeout(paint,Math.max(1, 401-(now-active.values().next().value.start)));
    return;
  }
  if (!view) makeView();
  const modal = document.activeElement?.closest('dialog[open]') || [...document.querySelectorAll('dialog[open]')].at(-1);
  const host = modal || document.getElementById('app-shell');
  if (host && host !== view.parentElement) {
    if (modal) host.insertBefore(view,host.querySelector(':scope > .dialog-actions'));
    else host.querySelector('.app-header')?.after(view);
  }
  const label = t(disconnected ? 'PC 上のアプリとの接続を確認しています…' : selected.label);
  if (message.textContent !== label) message.textContent = label;
  const seconds = Math.floor((now-selected.start)/1000);
  elapsed.textContent = seconds >= 5 ? t('{seconds} 秒経過',{seconds}) : '';
  timer = setTimeout(paint,1000);
}
export function pendingConnection(connected) {
  if (disconnected === !connected) return;
  disconnected = !connected;
  if (active.size) paint();
}
export function startActivity(label,priority=0) {
  const work = {label,priority,start:performance.now()};
  active.add(work);
  paint();
  return () => { active.delete(work); paint(); };
}
export async function withActivity(label, task) {
  const finish = startActivity(label);
  try { return await task(); } finally { finish(); }
}
