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
    label('検出した個人の TeX パッケージも含める', 'Include the detected personal TeX package files'),
  );
  const localPackages = element('div', { class: 'archive-notice', hidden: '' });
  const localNames = element('pre');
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
  let busy = false;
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
    for (const control of [select, strip.control, extra, local.control, verify.control]) control.disabled = busy;
    submit.disabled = busy || !select.value;
    submit.textContent = plan
      ? label('ZIP を書き出す', 'Export ZIP')
      : label('含めるファイルを確認', 'Review included files');
  }

  function invalidate() {
    plan = null;
    inventory.hidden = unresolved.hidden = error.hidden = true;
    rows.replaceChildren();
    message('');
    refresh();
  }

  select.addEventListener('change', () => {
    local.control.checked = false;
    localPackages.hidden = true;
    invalidate();
  });
  strip.control.addEventListener('change', invalidate);
  local.control.addEventListener('change', invalidate);
  extra.addEventListener('input', invalidate);

  async function run() {
    if (busy) return;
    busy = true;
    refresh();
    error.hidden = true;
    const settings = {
      main: select.value,
      stripComments: strip.control.checked,
      includeLocalTeX: local.control.checked,
      additional: extra.value
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    };
    const request = { method: 'POST', projectRoot: project.root, timeout: 0, signal: controller.signal };
    try {
      if (!plan) {
        message(label('入力ファイルを確認しています…', 'Checking input files…'));
        await save();
        plan = await api('/api/project/manuscript-zip', { ...request, body: settings });
        renderPage(0);
        inventory.hidden = false;
        localNames.textContent = (plan.localTeX || []).join('\n');
        localPackages.hidden = !plan.localTeX?.length;
        unresolved.replaceChildren();
        if (plan.missing.length) {
          unresolved.append(
            element('strong', {}, label('参照先を確認してください', 'Review unresolved references')),
            element(
              'p',
              {},
              label(
                'プロジェクト外の図や文献を含めるには、共通の親フォルダーを開きます。',
                'To include files outside the project, open their common parent folder.',
              ),
            ),
            element('pre', {}, plan.missing.join('\n')),
          );
        }
        unresolved.hidden = !plan.missing.length;
        message('');
      } else {
        const check = verify.control.checked;
        message(
          check
            ? label('展開した原稿をコンパイルしています…', 'Compiling the extracted manuscript…')
            : label('ZIP を作成しています…', 'Creating the ZIP…'),
        );
        const blob = await api('/api/project/manuscript-zip', {
          ...request,
          responseType: 'blob',
          body: { ...settings, token: plan.token, verify: check },
        });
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
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause.status === 409) invalidate();
        message('');
        error.textContent = cause.message;
        error.hidden = false;
      }
    } finally {
      busy = false;
      refresh();
    }
  }
  el.addEventListener(
    'close',
    () => {
      controller.abort();
      el.remove();
    },
    { once: true },
  );
  refresh();
  el.showModal();
}
