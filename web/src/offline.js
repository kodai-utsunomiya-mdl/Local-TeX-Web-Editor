const text = {
  en: {
    title: 'Waiting for the application',
    description: 'This tab will reopen your editor when Local TeX Web Editor starts on this computer.',
    help: 'Start the app below and approve your browser’s Open prompt. If no prompt appears, open the installed app once from its icon.',
    launch: 'Start the app and reconnect', launching: 'Waiting for the app to start. Allow your browser to open it.',
    checking: 'Checking the connection…', waiting: 'Waiting for Local TeX Web Editor to start…',
    key: 'Choose Start the app and reconnect to open an authenticated editor tab.', retry: 'Check again',
  },
  ja: {
    title: 'アプリへの接続を待っています',
    description: 'この PC で Local TeX Web Editor が起動すると、このタブに編集画面が戻ります。',
    help: '下のボタンでアプリを起動できます。ブラウザの確認画面で「開く」を選んでください。確認画面が出ない場合は、インストールしたアプリを一度アイコンから起動してください。',
    launch: 'アプリを起動して再接続', launching: 'アプリの起動を待っています。ブラウザの確認画面で「開く」を選んでください。',
    checking: '接続を確認しています…', waiting: 'Local TeX Web Editor の起動を待っています…',
    key: '「アプリを起動して再接続」を選ぶと、接続に必要な情報を含む編集画面を開きます。', retry: '接続を確認',
  },
};
let language = navigator.language?.startsWith('ja') ? 'ja' : 'en';
try { const saved = localStorage.getItem('local-tex-editor-language'); if (text[saved]) language = saved; } catch { /* Use the browser language. */ }
const labels = text[language];
document.documentElement.lang = language;
for (const [id, key] of [['title', 'title'], ['description', 'description'], ['help', 'help'], ['retry', 'retry'], ['launch', 'launch']]) document.getElementById(`connection-${id}`).textContent = labels[key];
const status = document.getElementById('connection-state');
const launch = document.getElementById('connection-launch');
let scheme = 'localtexeditor';
try { if (localStorage.getItem('local-tex-editor-installation') === 'store') scheme = 'localtexeditor-store'; } catch { /* Storage is optional. */ }
launch.href = scheme + '://connect';
let pending = null, timer, requestedAt = 0;
launch.addEventListener('click', () => { requestedAt = Date.now(); status.textContent = labels.launching; });

async function reconnect(manual = false) {
  if (pending && !manual) return;
  pending?.abort();
  clearTimeout(timer);
  const controller = new AbortController();
  pending = controller;
  let token = new URLSearchParams(location.hash.slice(1)).get('token') || '';
  if (!token) try { token = localStorage.getItem('local-tex-editor-token') || sessionStorage.getItem('local-tex-editor-token') || ''; } catch { /* A normal launch supplies a fresh connection. */ }
  if (!token) launch.href = scheme + '://open';
  if (manual || !requestedAt) status.textContent = labels.checking;
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    if (!token) { status.textContent = labels.key; return; }
    const response = await fetch('/api/session', { headers: { 'X-Local-Token': token, 'Accept-Language': language, Accept: 'text/event-stream' }, cache: 'no-store', redirect: 'error', signal: controller.signal });
    if (response.ok && response.headers.get('Content-Type')?.startsWith('text/event-stream')) {
      controller.abort();
      location.reload();
      return;
    }
    if (response.status === 401) launch.href = scheme + '://open';
    status.textContent = response.status === 401 ? labels.key : labels.waiting;
  } catch { if (pending === controller) status.textContent = Date.now() - requestedAt < 10000 ? labels.launching : labels.waiting; }
  finally {
    controller.abort(); clearTimeout(timeout);
    if (pending === controller) { pending = null; timer = setTimeout(reconnect, 1500); }
  }
}

document.getElementById('connection-retry').addEventListener('click', () => reconnect(true));
window.addEventListener('online', () => reconnect(true));
window.addEventListener('storage', () => reconnect(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reconnect(); });
reconnect();
