import {t} from './i18n.js';
import {createImportDialog,element,translated} from './import-dialog.js';

// The same controls are used on Home after first launch; moving the sections
// preserves package selections, progress and event handlers across both views.
export function createInitialSetup({api,getMeta,onDismiss}) {
  const ui = createImportDialog('initial-setup-dialog','初回の設定');
  ui.dialog.classList.add('initial-setup');
  const enter = translated('button','エディタを開く',{id:'initial-setup-finish',class:'button',type:'button'});
  ui.footer.append(enter);
  const pin = document.getElementById('start-pin-offer');
  const tex = document.getElementById('tex-setup-home');
  const placements = [pin,tex].map(node=>{
    const anchor=document.createComment('initial setup return point');
    node.before(anchor);return {node,anchor};
  });
  const note=translated('p',getMeta()?.platform !== 'windows' ? 'TeX の設定は後からホームで変更できます。' : 'ここで選ばずに編集を始めても、TeX はホームで、起動用のショートカットは設定で変更できます。',{class:'field-help'});
  const error=element('p',{class:'form-error',role:'alert',hidden:''});
  ui.footer.prepend(error);
  let closing=false, finished=false;
  async function finish(){
    if(closing || finished)return;
    closing=true;enter.disabled=true;
    try{
      if (getMeta()?.showInitialSetup || getMeta()?.showStartPinOffer) await api('/api/initial-setup/dismiss',{method:'POST',body:{},projectRoot:null});
      finished=true;
      for(const {node,anchor} of placements)anchor.after(node);
      if(ui.dialog.open)ui.dialog.close();
      onDismiss();
    }catch(e){error.hidden=false;error.textContent=e.message;}
    finally{closing=false;enter.disabled=false;}
  }
  enter.onclick=finish;
  ui.dialog.querySelector('.dialog-heading button').addEventListener('click',event=>{
    event.stopImmediatePropagation();void finish();
  },true);
  ui.dialog.addEventListener('cancel',event=>{event.preventDefault();void finish();});
  ui.dialog.addEventListener('close',()=>{
    for(const {node,anchor} of placements)anchor.after(node);
    if(!finished)void finish();
  });
  return {open(manual){
    if(ui.dialog.open || closing)return;
    finished=false; error.hidden=true;
    enter.textContent=t(manual?'閉じる':'後で設定する');
    enter.dataset.i18n=manual?'閉じる':'後で設定する';
    pin.hidden=getMeta()?.platform !== 'windows';
    document.getElementById('start-pin-accept').hidden=false;
    const description=document.getElementById('start-pin-description');
    description.dataset.i18n = manual ? 'スタートからすぐに開けるように、このアプリをピン留めできます。' : 'デスクトップのショートカットは自動で作成します。スタートにもピン留めできます。';
    ui.body.append(...placements.map(p=>p.node),note);
    const heading=ui.dialog.querySelector('h2');
    heading.dataset.i18n=manual?'起動と TeX の設定':'初回の設定';
    ui.open(); heading.tabIndex=-1;heading.focus();
  }};
}
