import { getLanguage } from './i18n.js';
import { element } from './import-dialog.js';

export const label = (ja, en) => (getLanguage() === 'ja' ? ja : en);

export function button(text, handler) {
  const control = element('button', { type: 'button', class: 'button' }, text);
  control.addEventListener('click', handler);
  return control;
}

export function dialog(title, id = 'manuscript') {
  const heading = element('h2', { id: id + '-title' }, title);
  const el = element('dialog', { class: 'dialog manuscript-dialog', 'aria-labelledby': heading.id });
  const body = element('div', { class: 'manuscript-body' });
  const actions = element('div', { class: 'dialog-actions' });
  el.append(heading, body, actions);
  document.body.append(el);
  return { el, body, actions };
}

export function reviewMove(plan, isDirty) {
  const { el, body, actions } = dialog(
    label('移動に合わせて参照を更新', 'Update references when moving'),
    'reference-move',
  );
  const selected = new Set();
  const groups = element('div', { class: 'reference-files' });
  if (plan.files.length) {
    body.append(
      element(
        'p',
        { class: 'reference-intro' },
        label('参照を更新するファイルを選んでください。', 'Choose the files whose references to update.'),
      ),
      groups,
    );
  }
  for (const file of plan.files) {
    const group = element('section', { class: 'reference-file' });
    const field = element('label', { class: 'reference-file-label' });
    const check = element('input', { type: 'checkbox' });
    check.disabled = isDirty(file.path);
    check.checked = !check.disabled;
    if (check.checked) selected.add(file.path);
    field.append(check, element('strong', {}, file.path));
    group.append(field);
    if (check.disabled)
      group.append(
        element(
          'p',
          { class: 'reference-intro' },
          label(
            '未保存の編集があります。この参照を更新するには、先に原稿を保存してください。',
            'Save the edits in this file before updating its references.',
          ),
        ),
      );
    const edits = element('ul', { class: 'reference-edits' });
    for (const edit of file.edits) {
      const item = element('li');
      const location = label(edit.line + ' 行', 'Line ' + edit.line);
      item.append(
        element('span', { class: 'reference-line' }, location),
        element('code', {}, edit.before),
        element('span', { class: 'reference-arrow', 'aria-hidden': 'true' }, '→'),
        element('code', {}, edit.after),
      );
      edits.append(item);
    }
    check.addEventListener('change', () => {
      if (check.checked) selected.add(file.path);
      else selected.delete(file.path);
      apply.disabled = !selected.size;
    });
    group.append(edits);
    groups.append(group);
  }
  if (plan.unreadable?.length) {
    const omitted = element('details', { class: 'reference-unreadable' });
    omitted.append(
      element(
        'summary',
        {},
        label('参照を読み取れなかったファイル', 'Files whose references could not be read') +
          ' (' +
          plan.unreadable.length +
          ')',
      ),
      element('pre', {}, plan.unreadable.join('\n')),
    );
    body.append(omitted);
  }
  const apply = button(label('選択した参照を更新して移動', 'Update references and move'), () => finish([...selected]));
  apply.classList.add('button-primary');
  apply.disabled = !selected.size;
  let resolveResult;
  const result = new Promise((resolve) => {
    resolveResult = resolve;
  });
  function finish(value) {
    el.close();
    el.remove();
    resolveResult(value);
  }
  el.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      finish(null);
    },
    { once: true },
  );
  actions.append(
    button(label('キャンセル', 'Cancel'), () => finish(null)),
    button(label('移動のみ', 'Move only'), () => finish([])),
    apply,
  );
  el.showModal();
  return result;
}

export function renameProjectDialog(path, rename) {
  const { el, body, actions } = dialog(label('プロジェクト名を変更', 'Rename project'), 'rename-project');
  el.classList.add('project-rename-dialog');
  const original = path.replaceAll('\\', '/').split('/').at(-1);
  const destination = element('div', { class: 'rename-location' });
  destination.append(
    element('span', {}, label('現在のフォルダー', 'Current folder')),
    element('code', { dir: 'auto' }, path),
  );
  const field = element('div', { class: 'manuscript-field' });
  const input = element('input', {
    id: 'rename-project-input',
    type: 'text',
    value: original,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  field.append(element('label', { for: input.id }, label('新しいフォルダー名', 'New folder name')), input);
  const status = element('p', { class: 'form-error', role: 'alert', hidden: '' });
  body.append(destination, field, status);

  const cancel = button(label('キャンセル', 'Cancel'), () => el.close());
  let busy = false;
  const submit = button(label('名前を変更', 'Rename'), async () => {
    if (submit.disabled) return;
    busy = true;
    update();
    status.hidden = true;
    try {
      await rename(input.value);
      el.close();
    } catch (error) {
      status.textContent = error.message;
      status.hidden = false;
    } finally {
      busy = false;
      update();
    }
  });
  submit.classList.add('button-primary');
  function update() {
    cancel.disabled = input.disabled = busy;
    submit.disabled = busy || !input.value.trim() || input.value === original;
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      submit.click();
    }
  });
  el.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  actions.append(cancel, submit);
  update();
  el.showModal();
  input.focus();
  input.select();
  return new Promise((resolve) =>
    el.addEventListener(
      'close',
      () => {
        el.remove();
        resolve();
      },
      { once: true },
    ),
  );
}
