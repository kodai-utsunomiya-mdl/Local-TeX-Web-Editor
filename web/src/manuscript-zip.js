import {choiceFilter} from './choice-filter.js';
import { element } from './import-dialog.js';
import { button, dialog, label } from './manuscript-actions.js';

function checkbox(text, checked = false) {
  const control = element('input', { type: 'checkbox' });
  control.checked = checked;
  const row = element('label', { class: 'archive-checkbox' });
  row.append(control, element('span', {}, text));
  return { row, control };
}

export async function manuscriptZIP({ api, project, main, save }) {
  const { el, body, actions } = dialog(
    label('原稿と関連ファイルの ZIP', 'Export a manuscript as ZIP'),
    'manuscript-export',
  );
  el.classList.add('manuscript-export');
  const fileField = element('div', { class: 'archive-field' });
  const select = element('select', { id: 'archive-main' });
  for (const file of project.files) {
    if (/\.tex$/i.test(file.path)) select.add(new Option(file.path, file.path));
  }
  if (main && [...select.options].some((option) => option.value === main)) select.value = main;
  fileField.append(element('label', { for: select.id }, label('メイン原稿', 'Main manuscript')), select);

  choiceFilter(select);

  const options = element('details', { class: 'archive-options' });
  const optionsBody = element('div', { class: 'archive-options-body' });
  const strip = checkbox(label('コピーから通常の TeX コメントを除く', 'Remove ordinary TeX comments from the copies'));
  const extra = element('textarea', {
    id: 'archive-additional',
    rows: 3,
    spellcheck: 'false',
    placeholder: 'figures/diagram.pdf',
  });
  const extraField = element('div', { class: 'archive-field' });
  extraField.append(
    element('label', { for: extra.id }, label('追加するファイル', 'Additional files')),
    element(
      'small',
      {},
      label('プロジェクトからの相対パスを 1 行に一つ入力します。', 'Enter one project-relative path per line.'),
    ),
    extra,
  );
  optionsBody.append(strip.row, extraField);
  options.append(
    element('summary', {}, label('コメントの除去・ファイルの追加', 'Remove comments or add files')),
    optionsBody,
  );

  const local = checkbox(
    label('原稿が使う個人の TeX パッケージも含める', 'Include personal TeX packages used by this manuscript'),
  );
  const localPackages = element('div', { class: 'archive-local-packages' });
  const localNames = element('pre', {hidden:''});
  localPackages.append(local.row, localNames);
  const unresolved = element('div', { class: 'archive-notice', hidden: '' });

  const inventory = element('section', { class: 'archive-inventory', hidden: '' });
  const fileCount = element('h3');
  const frame = element('div', { class: 'archive-file-frame' });
  const table = element('table');
  const names = table.createTHead().insertRow();
  for (const name of [label('元のファイル', 'Source file'), label('ZIP 内のパス', 'Path in ZIP')]) {
    names.append(element('th', { scope: 'col' }, name));
  }
  const rows = table.createTBody();
  frame.append(table);
  const pageControls = element('div', { class: 'archive-pages', hidden: '' });
  const range = element('span', { 'aria-live': 'polite' });
  const previous = button(label('前へ', 'Previous'), () => renderPage(page - 1));
  const next = button(label('次へ', 'Next'), () => renderPage(page + 1));
  pageControls.append(previous, range, next);
  inventory.append(fileCount, frame, pageControls);
  const verify = checkbox(
    label('書き出す前に、展開したコピーをコンパイルする', 'Compile an extracted copy before exporting'),
    true,
  );
  const status = element('p', { class: 'archive-status', role: 'status', hidden: '' });
  const error = element('div', { class: 'form-error', role: 'alert', hidden: '' });
  body.append(fileField, options, localPackages, unresolved, inventory, verify.row, status, error);

  let plan = null;
  let page = 0;
  let reviewed = false, checking = false, exporting = false;
  let revision = 0, timer, reviewRequest, saved;
  const controller = new AbortController();
  const close = button(label('閉じる', 'Close'), () => el.close());
  const submit = button('', run);
  submit.classList.add('button-primary');
  actions.append(close, submit);

  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  function renderPage(index) {
    if (!plan) return;
    page = index;
    const start = page * 40;
    const end = Math.min(start + 40, plan.files.length);
    rows.replaceChildren();
    for (const file of plan.files.slice(start, end)) {
      const row = rows.insertRow();
      row.insertCell().textContent = file.source;
      row.insertCell().textContent = file.name;
    }
    fileCount.textContent = label('含めるファイル', 'Included files') + ' (' + plan.files.length + ')';
    range.textContent = start + 1 + '–' + end + ' / ' + plan.files.length;
    previous.disabled = page === 0;
    next.disabled = end === plan.files.length;
    pageControls.hidden = plan.files.length <= 40;
    frame.scrollTop = 0;
  }

  function refresh() {
    for (const control of [select, strip.control, extra, local.control, verify.control]) control.disabled = exporting;
    submit.disabled = checking || exporting || !select.value;
    submit.textContent = plan || (reviewed && checking)
      ? label('ZIP を書き出す', 'Export ZIP')
      : label('含めるファイルを確認', 'Review included files');
    inventory.setAttribute('aria-busy', String(checking));
    if (!plan) previous.disabled = next.disabled = true;
  }
  function settings() {
    return {
      main: select.value, stripComments: strip.control.checked, includeLocalTeX: local.control.checked,
      additional: extra.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean),
    };
  }
  function scheduleReview(delay = 0) {
    clearTimeout(timer);
    ++revision; reviewRequest?.abort();
    plan = null; error.hidden = true;
    checking = reviewed;
    if (reviewed) {
      message(label('含めるファイルを更新しています…', 'Updating the included files…'));
      timer = setTimeout(review,delay);
    }
    refresh();
  }
  select.addEventListener('change', () => {
    local.control.checked = false;
    localNames.hidden = true;
    scheduleReview();
  });
  strip.control.addEventListener('change', () => scheduleReview());
  local.control.addEventListener('change', () => scheduleReview());
  extra.addEventListener('input', () => scheduleReview(400));

  async function review(notice = '') {
    clearTimeout(timer);
    reviewRequest?.abort();
    const current = ++revision;
    const request = reviewRequest = new AbortController();
    const selected = settings();
    reviewed = checking = true;
    error.hidden = true;
    refresh();
    message(label('含めるファイルを確認しています…', 'Checking included files…'));
    try {
      saved ||= Promise.resolve().then(save).catch(cause => { saved = null; throw cause; });
      await saved;
      if (request.signal.aborted || current !== revision) return;
      const result = await api('/api/project/manuscript-zip', {
        method:'POST',projectRoot:project.root,timeout:0,signal:request.signal,body:selected,
      });
      if (request.signal.aborted || current !== revision) return;
      plan = result;
      renderPage(0); inventory.hidden = false;
      const detected = result.localTeX || [];
      localNames.textContent = detected.length ? detected.join('\n') : label('該当する個人パッケージはありません。','No personal packages were detected.');
      localNames.hidden = !detected.length && !local.control.checked;
      unresolved.replaceChildren();
      if (plan.missing.length) {
        unresolved.append(
          element('strong', {}, label('参照先を確認してください', 'Review unresolved references')),
          element('p', {}, label('次の参照先を見つけられませんでした。原稿のパスとファイル名を確認してください。', 'The following references could not be located. Check their paths and filenames in the manuscript.')),
          element('pre', {}, plan.missing.join('\n')),
        );
      }
      unresolved.hidden = !plan.missing.length;
      message(notice);
    } catch(cause) {
      if (request.signal.aborted || current !== revision) return;
      plan = null; inventory.hidden = unresolved.hidden = true;
      message(''); error.textContent = cause.message; error.hidden = false;
    } finally {
      if (current === revision) { checking = false; refresh(); }
    }
  }

  async function run() {
    if (checking || exporting) return;
    if (!plan) return review();
    exporting = true; refresh(); error.hidden = true;
    try {
      const check = verify.control.checked;
      message(
        check
          ? label('展開した原稿をコンパイルしています…', 'Compiling the extracted manuscript…')
          : label('ZIP を作成しています…', 'Creating the ZIP…'),
      );
      const blob = await api('/api/project/manuscript-zip', {
        method:'POST', projectRoot:project.root, timeout:0, signal:controller.signal,
        responseType: 'blob',
        body: { ...settings(), token: plan.token, verify: check },
      });
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = element('a', {
        href: url,
        download: select.value
          .split('/')
          .at(-1)
          .replace(/\.tex$/i, '-source.zip'),
      });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      message(
        check
          ? label(
              '展開したコピーの組版に成功し、ZIP を書き出しました。',
              'The extracted copy compiled successfully and the ZIP was exported.',
            )
          : label('ZIP を書き出しました。', 'ZIP exported.'),
      );
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause.status === 409) {
          plan = null; exporting = false;
          await review(label('一覧を更新しました。内容を確認して書き出してください。','The list was updated. Review it before exporting.'));
          return;
        }
        message('');
        error.textContent = cause.message;
        error.hidden = false;
      }
    } finally {
      exporting = false;
      refresh();
    }
  }
  el.addEventListener(
    'close',
    () => {
      clearTimeout(timer); ++revision; reviewRequest?.abort(); controller.abort();
      el.remove();
    },
    { once: true },
  );
  refresh();
  el.showModal();
}
