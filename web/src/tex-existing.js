import { createImportDialog, element, labelledInput, translated } from './import-dialog.js';

export function createExistingTeXPicker({api, getMeta, useDirectory}) {
  const ui = createImportDialog('existing-tex-dialog','インストール済みの TeX を使う');
  const folder = labelledInput('existing-tex-folder','TeX のインストール先または bin フォルダー');
  const browse = translated('button','フォルダーを選ぶ…',{type:'button',class:'button'});
  const row = element('div',{class:'template-folder-row'}); row.append(folder.input,browse); folder.group.append(row);
  const cancel = translated('button','キャンセル',{type:'button',class:'button'});
  const apply = translated('button','この TeX を使う',{type:'button',class:'button button-primary',id:'existing-tex-use'});
  ui.body.append(folder.group);
  ui.footer.append(cancel,apply);
  cancel.onclick = () => ui.close();
  let picker;
  browse.onclick = async () => {
    if (picker) return;
    const controller = picker = new AbortController();
    browse.disabled = true; ui.clearError();
    try {
      const result = await api('/api/project/pick',{method:'POST',body:{},projectRoot:null,signal:controller.signal,timeout:0});
      if (!controller.signal.aborted && result.path) folder.input.value = result.path;
    } catch(error) { if (!controller.signal.aborted) ui.showError(error); }
    finally { picker=null; browse.disabled=false; }
  };
  ui.dialog.addEventListener('close',()=>picker?.abort());
  apply.onclick = () => ui.run(async()=>{
    picker?.abort();
    await useDirectory(folder.input.value.trim());
    ui.dialog.close();
  });
  folder.input.onkeydown = event => { if(event.key==='Enter' && !event.isComposing){event.preventDefault();apply.click();} };
  return { open(){
    const meta=getMeta();
    folder.input.placeholder=meta.platform==='windows'?'C:\\texlive\\2026':meta.platform==='darwin'?'/Library/TeX/texbin':'/usr/bin';
    folder.input.value=meta.texBin || ''; ui.open(); folder.input.focus();
  }};
}
