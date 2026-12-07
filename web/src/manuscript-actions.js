import { getLanguage } from './i18n.js';
export const label = (ja,en) => getLanguage()==='ja'?ja:en;
export function button(text, handler) {const b=document.createElement('button');b.type='button';b.className='button';b.textContent=text;b.addEventListener('click',handler);return b;}
export function dialog(title) {
  const el=document.createElement('dialog');el.className='dialog manuscript-dialog';
  const heading=document.createElement('h2');heading.textContent=title;el.append(heading);
  const body=document.createElement('div');body.className='manuscript-body';el.append(body);
  const actions=document.createElement('div');actions.className='dialog-actions';el.append(actions);document.body.append(el);
  return {el,body,actions};
}
export function paragraph(body,text){const p=document.createElement('p');p.textContent=text;body.append(p);return p;}
export function reviewMove(plan,isDirty){
  const {el,body,actions}=dialog(label('移動に合わせて参照を更新','Update references when moving'));
  paragraph(body,label('更新する原稿を選んでください．編集中の原稿は保存後に更新できます．','Select the manuscripts to update. Save unsaved manuscripts first to include them.'));
  if (plan.unreadable?.length) paragraph(body, label('参照を読み取れなかったファイル', 'Files whose references could not be read') + ': ' + plan.unreadable.join(', '));
  const selected=new Set();
  for(const file of plan.files){
    const line=document.createElement('label'), check=document.createElement('input');check.type='checkbox';check.disabled=isDirty(file.path);check.checked=!check.disabled;
    if(check.checked)selected.add(file.path);check.onchange=()=>check.checked?selected.add(file.path):selected.delete(file.path);
    line.append(check,document.createTextNode(file.path));body.append(line);
    for(const edit of file.edits){const code=document.createElement('code');code.className='move-reference';code.textContent=file.path+':'+edit.line+'   '+edit.before+' → '+edit.after;body.append(code);}
  }
  return new Promise(resolve=>{
    const finish=value=>{el.close();el.remove();resolve(value);};
    el.addEventListener('cancel',event=>{event.preventDefault();finish(null);},{once:true});
    actions.append(button(label('キャンセル','Cancel'),()=>finish(null)),button(label('移動のみ','Move only'),()=>finish([])),button(label('選択した参照を更新して移動','Update selected references and move'),()=>finish([...selected])));
    el.showModal();
  });
}

export function renameProjectDialog(path, rename) {
  const {el,body,actions}=dialog(label('プロジェクト名を変更','Rename project'));
  paragraph(body,path);
  const field=document.createElement('label'),input=document.createElement('input'),status=paragraph(body,'');
  field.append(label('新しいフォルダー名','New folder name'),input);body.prepend(field);
  const original=path.replaceAll('\\','/').split('/').at(-1);input.value=original;
  const cancel=button(label('キャンセル','Cancel'),()=>el.close());
  let busy=false;
  const submit=button(label('名前を変更','Rename'),async()=>{
    if(busy||!input.value.trim()||input.value===original)return;
    busy=true;submit.disabled=cancel.disabled=input.disabled=true;status.textContent='';
    try{await rename(input.value);el.close();}
    catch(error){status.textContent=error.message;}
    finally{busy=false;submit.disabled=cancel.disabled=input.disabled=false;}
  });
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit.click();}});
  el.addEventListener('cancel',e=>{if(busy)e.preventDefault();});status.setAttribute('role','alert');
  actions.append(cancel,submit);el.showModal();input.focus();input.select();
  return new Promise(resolve=>el.addEventListener('close',()=>{el.remove();resolve();},{once:true}));
}
