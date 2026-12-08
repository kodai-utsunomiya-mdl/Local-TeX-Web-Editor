import { t } from './i18n.js';
import { createImportDialog, element, translated } from './import-dialog.js';

export function createInitialSetup({ api, getMeta, onDismiss, onShortcutResult }) {
  const ui = createImportDialog('initial-setup-dialog','初回の設定',{closeOnBackdrop:false});
  ui.dialog.classList.add('initial-setup');
  const enter = translated('button','編集を始める',{id:'initial-setup-finish',class:'button',type:'button'});
  ui.footer.append(enter);

  const shortcuts = element('fieldset',{class:'initial-shortcuts'});
  shortcuts.append(translated('legend','ショートカット'));
  function shortcutOption(id,title) {
    const label = element('label',{class:'checkbox-field'});
    const box = element('input',{id,type:'checkbox'});
    label.append(box,translated('span',title));
    return {label,box};
  }
  const desktop = shortcutOption('initial-desktop','デスクトップにショートカットを作成');
  const pin = shortcutOption('initial-pin','スタートにピン留め');
  const choices = element('div',{class:'initial-shortcut-choices'});
  choices.append(desktop.label,pin.label);
  const hint = translated('p','この画面を閉じると、チェックした項目を設定します。',{class:'field-help'});
  const result = element('p',{class:'field-help',role:'status',hidden:''});
  shortcuts.append(choices,hint,result);

  // Home and first launch use the same TeX controls and keep selections when moved.
  const tex = document.getElementById('tex-setup-home');
  const homeAnchor = document.createComment('TeX setup on Home');
  tex.before(homeAnchor);
  const windows = getMeta()?.platform === 'windows';
  const note = translated('p',windows ? '後からホームの「ショートカットと TeX の設定…」で再開できます。'
    : 'TeX の設定は後からホームで変更できます。',{class:'field-help'});
  let closing = false, finished = false;
  async function finish() {
    if (closing || finished) return;
    closing = true;
    enter.disabled = desktop.box.disabled = pin.box.disabled = true;
    const messages = [], failures = [];
    try {
      if (windows && (desktop.box.checked || pin.box.checked)) {
        result.hidden = false; result.textContent = t('Windows に設定を反映しています…');
        for (const [box,action] of [[desktop.box,'desktop'],[pin.box,'pin-start']]) {
          if (!box.checked) continue;
          try {
            const reply = await api('/api/shortcuts',{method:'POST',body:{destination:action},timeout:0,projectRoot:null});
            messages.push(reply.message);
            box.checked = false;
          } catch (error) { failures.push(error.message); }
        }
      }
      if (getMeta()?.showInitialSetup) await api('/api/initial-setup/dismiss',{method:'POST',body:{},projectRoot:null});
      finished = true;
      homeAnchor.after(tex);
      if (ui.dialog.open) ui.dialog.close();
      onDismiss();
      if (messages.length || failures.length) onShortcutResult([...messages,...failures].join(' '), failures.length > 0);
    } catch (error) { ui.showError(error); }
    finally { closing = false; enter.disabled = desktop.box.disabled = pin.box.disabled = false; }

  }
  enter.onclick = finish;
  ui.dialog.querySelector('.dialog-heading button').addEventListener('click',event=>{
    event.stopImmediatePropagation(); void finish();
  },true);
  ui.dialog.addEventListener('cancel',event=>{event.preventDefault();void finish();});
  ui.dialog.addEventListener('close',()=>{
    homeAnchor.after(tex);
    if (!finished) void finish();
  });
  return { open(manual) {
    if (ui.dialog.open || closing) return;
    finished = false; ui.clearError(); result.hidden = true;
    desktop.box.checked = pin.box.checked = !!getMeta()?.showInitialSetup;
    enter.dataset.i18n = manual ? '閉じる' : '編集を始める';
    shortcuts.hidden = !windows;
    ui.body.append(shortcuts,tex,note);
    const heading = ui.dialog.querySelector('h2');
    heading.dataset.i18n = manual ? (windows ? 'ショートカットと TeX の設定' : 'TeX の設定') : '初回の設定';
    ui.open(); heading.tabIndex = -1; heading.focus();
  }};
}
