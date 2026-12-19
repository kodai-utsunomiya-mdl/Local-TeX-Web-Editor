export { buildFailureHint } from './log-issues-data.js';
import { getLanguage, onLanguageChange } from './i18n.js';
import { buildFailureHint, extractLogIssues, issueGuidance, issueTitle, diagnosticActions, compilerWorkingFolder } from './log-issues-data.js';

const labels = {
  all: ['すべて', 'All'], error: ['エラー', 'Errors'], reference: ['相互参照', 'References'], citation: ['文献', 'Citations'], box: ['本文のはみ出しなど', 'Overfull / underfull boxes'], warning: ['その他の警告', 'Other warnings'],
  empty: ['該当するエラーや警告はありません。', 'No matching errors or warnings.'],
  running: ['コンパイル中の結果です。', 'The compilation is still running.'],
  finished: ['最後の TeX の実行で残った項目を表示します。', 'Showing issues from the final TeX pass.'],
  title: ['エラーと警告', 'Errors and warnings'], log: ['ログの行', 'Log line'],
};
const label = key => labels[key]?.[getLanguage() === 'ja' ? 0 : 1] || key;

export function createLogIssues({ container, onOpen, onLogLine, onAction, lookupLocalPackage, hasProgram }) {
  const filters = document.createElement('div'); filters.className = 'log-issue-filters'; filters.setAttribute('role', 'group');
  const status = document.createElement('p'); status.className = 'log-issue-status';
  const list = document.createElement('div'); list.className = 'log-issue-list'; list.dataset.testid = 'log-issue-list';
  const guidance = document.createElement('p'); guidance.className = 'log-guidance'; guidance.hidden = true;
  container.replaceChildren(guidance, filters, status, list); container.classList.add('log-issues');
  let selected = 'all', issues = [], running = false, failedLog = '', previousKey = '';
  let projectFiles = [], root = '', cwd = '';
  const fileProviders = new Map();
  const matching = kind => kind === 'all' ? issues : issues.filter(item => kind === 'error' ? item.severity === 'error' : item.category === kind);
  function render() {
    container.hidden = false;
    guidance.textContent = failedLog ? buildFailureHint(failedLog, getLanguage()) : '';
    guidance.hidden = !guidance.textContent;
    filters.replaceChildren(); list.replaceChildren(); filters.setAttribute('aria-label', label('title'));
    for (const kind of ['all', 'error', 'reference', 'citation', 'box', 'warning']) {
      const count = matching(kind).length;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'button button-small';
      button.textContent = `${label(kind)} (${count})`; button.dataset.issueFilter = kind; button.setAttribute('aria-pressed', String(selected === kind));
      button.addEventListener('click', () => { selected = kind; render(); }); filters.append(button);
    }
    status.textContent = label(running ? 'running' : 'finished');
    const displayed = matching(selected);
    if (!displayed.length) { const empty = document.createElement('p'); empty.className = 'field-help'; empty.textContent = label('empty'); list.append(empty); }
    for (const item of displayed) {
      const sourceLink = Boolean(item.path && item.line);
      const row = document.createElement('button'); row.className = 'log-issue log-location';
      row.type = 'button';
      if (sourceLink) {
        row.dataset.path = item.path; row.dataset.line = String(item.line);
        row.addEventListener('click', () => onOpen(item.path, item.line));
      } else {
        row.title = getLanguage() === 'ja' ? '元のログの ' + item.logLine + ' 行目を表示' : 'Show line ' + item.logLine + ' of the raw log';
        row.addEventListener('click', () => onLogLine(item.logLine));
      }
      row.dataset.category = item.category; row.dataset.severity = item.severity;
      const location = document.createElement('strong'); location.textContent = item.path ? `${item.path}${item.line ? ':' + item.line + (item.lineEnd ? '–' + item.lineEnd : '') : ''}` : `${label('log')} ${item.logLine}`;
      const title = issueTitle(item, getLanguage());
      const message = document.createElement('span'); message.textContent = title || item.message; row.append(location, message);
      if (item.excerpt) { const code = document.createElement('code'); code.className = 'log-excerpt'; code.textContent = item.excerpt; row.append(code); }
      const advice = issueGuidance(item, getLanguage());
      if (advice && advice !== guidance.textContent) {
        const help = document.createElement('span'); help.className = 'log-issue-help';
        help.textContent = advice; row.append(help);
      }
      if (item.stopped) {
        const stopped = document.createElement('span'); stopped.className = 'log-issue-help';
        stopped.textContent = getLanguage() === 'ja' ? 'このエラーで組版が止まり、新しい PDF は作成されませんでした。' : 'Compilation stopped at this error and no new PDF was produced.';
        row.append(stopped);
      }
      if (title) {
        const original = document.createElement('span'); original.className = 'log-original';
        original.textContent = (getLanguage() === 'ja' ? 'TeX の原文: ' : 'TeX: ') + item.message; row.append(original);
      }
      const actions = diagnosticActions(item, projectFiles, root, cwd);
      if (!actions.length) { list.append(row); continue; }
      const group = document.createElement('div'); group.className = 'log-action-group'; group.append(row);
      for (const action of actions) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'button button-small';
        const ja = getLanguage() === 'ja';
        button.textContent = action.kind === 'compiler' ? (ja ? 'コンパイラー設定を開く' : 'Open compiler settings')
          : action.kind === 'program' ? (hasProgram?.(action.program) ? (ja?'TeX の環境を確認':'Check TeX installation') : (ja?(action.program==='biber'?'Biber':action.program)+' を追加':'Install '+action.program))
          : action.kind === 'package' ? (ja ? action.file + ' のパッケージを追加…' : 'Install package for ' + action.file + '…')
          : (ja ? '同名ファイルのパスをコピー: ' : 'Copy path to matching file: ') + action.path;
        if (action.kind === 'package' || (action.kind === 'program' && !hasProgram?.(action.program))) {
          button.classList.add('button-primary');
        }
        let provider;
        button.addEventListener('click', () => onAction(provider ? {...action, provider} : action)); group.append(button);
        if (action.kind === 'package' && !running && lookupLocalPackage) {
          if (!fileProviders.has(action.file)) fileProviders.set(action.file,lookupLocalPackage(action.file).catch(() => null));
          fileProviders.get(action.file).then(result => {
            if (!button.isConnected || result?.candidates?.length !== 1 || !result.environment?.canInstallPackages) return;
            const {name,installed} = result.candidates[0];
            provider = {name,installed,directory:result.directory,revision:result.revision};
            button.textContent = ja ? name + (installed ? ' を再インストール' : ' を追加') : (installed ? 'Reinstall ' : 'Install ') + name;
            const target = document.createElement('span');
            target.className = 'field-help'; target.textContent = (ja ? '追加先: ' : 'Install in: ') + result.directory;
            button.after(target);
          });
        }
      }
      list.append(group);
    }
  }
  const unsubscribe = onLanguageChange(render);
  return {
    update(log, files, projectRoot, options = {}) {
      const key = `${options.buildId}:${options.texBin}:${options.running}:${options.failed}:${options.main}:${projectRoot}:${log}`;
      if (key === previousKey) return;
      fileProviders.clear();
      previousKey = key; projectFiles = files; root = projectRoot || ''; cwd = compilerWorkingFolder(log, root); running = !!options.running; failedLog = options.failed ? log : '';
      issues = extractLogIssues(log, files, projectRoot, options);
      issues.sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error")); render();
    },
    reset() { previousKey = ''; issues = []; running = false; failedLog = ''; render(); },
    destroy() { unsubscribe(); container.replaceChildren(); },
  };
}
