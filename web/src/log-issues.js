import { getLanguage, onLanguageChange } from './i18n.js';
import { buildFailureHint, extractLogIssues, issueGuidance } from './log-issues-data.js';

const labels = {
  all: ['すべて', 'All'], error: ['エラー', 'Errors'], reference: ['相互参照', 'References'], citation: ['文献', 'Citations'], box: ['本文のはみ出しなど', 'Overfull / underfull boxes'], warning: ['その他の警告', 'Other warnings'],
  empty: ['該当するエラーや警告はありません．', 'No matching errors or warnings.'],
  running: ['コンパイル中の結果です．', 'The compilation is still running.'],
  finished: ['最後の TeX の実行で残った項目を表示します．', 'Showing issues from the final TeX pass.'],
  title: ['エラーと警告', 'Errors and warnings'], log: ['ログの行', 'Log line'],
};
const label = key => labels[key]?.[getLanguage() === 'ja' ? 0 : 1] || key;

export function createLogIssues({ container, onOpen, onLogLine }) {
  const filters = document.createElement('div'); filters.className = 'log-issue-filters'; filters.setAttribute('role', 'group');
  const status = document.createElement('p'); status.className = 'log-issue-status';
  const list = document.createElement('div'); list.className = 'log-issue-list'; list.dataset.testid = 'log-issue-list';
  const guidance = document.createElement('p'); guidance.className = 'log-guidance'; guidance.hidden = true;
  container.replaceChildren(guidance, filters, status, list); container.classList.add('log-issues');
  let selected = 'all', issues = [], running = false, failedLog = '', previousKey = '';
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
      const location = document.createElement('strong'); location.textContent = item.path ? `${item.path}${item.line ? `:${item.line}` : ''}` : `${label('log')} ${item.logLine}`;
      const message = document.createElement('span'); message.textContent = item.message; row.append(location, message);
      const advice = issueGuidance(item, getLanguage());
      if (advice && advice !== guidance.textContent) {
        const help = document.createElement('span'); help.className = 'log-issue-help';
        help.textContent = advice; row.append(help);
      }
      list.append(row);
    }
  }
  const unsubscribe = onLanguageChange(render);
  return {
    update(log, files, projectRoot, options = {}) {
      const key = `${options.running}:${options.failed}:${options.main}:${projectRoot}:${log}`;
      if (key === previousKey) return;
      previousKey = key; running = !!options.running; failedLog = options.failed ? log : '';
      issues = extractLogIssues(log, files, projectRoot, options);
      issues.sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error")); render();
    },
    reset() { previousKey = ''; issues = []; running = false; failedLog = ''; render(); },
    destroy() { unsubscribe(); container.replaceChildren(); },
  };
}
