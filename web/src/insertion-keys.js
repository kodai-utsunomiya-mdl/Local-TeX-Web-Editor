import {t} from './i18n.js';
import {shortcutModifier,isMac} from './platform-keys.js';

export const insertKeys = [
  ['I','画像を挿入'],['T','表を挿入'],['P','新しい Markdown ページ'],['L','リンクを挿入'],
  ['M','インライン数式'],['D','独立した数式'],['C','コードブロック'],
];
export const insertionKeyText=(key,modifier=shortcutModifier)=>modifier+'+; → '+key;
export function enableInsertionKeys({available,invoke,notify}) {
  let pending=0;
  function cancel(){clearTimeout(pending);pending=0;}
  function label(event){
    const el=event.target.closest?.('[data-insert-key]');if (!el)return;
    const keys = el.dataset.insertKey.split(' ');
    const text = insertKeys.filter(([k])=>keys.includes(k)).map(([k,name])=>t(name)+' ('+insertionKeyText(k)+')').join('\n');
    if (!text) return;
    el.title=text;el.setAttribute('aria-description',text);
  }
  document.addEventListener('pointerover',label);
  document.addEventListener('focusin',label);
  window.addEventListener('blur',cancel);
  document.addEventListener('keydown',event=>{
    if(event.isComposing || event.keyCode===229 || document.querySelector('dialog[open]') ||
        event.target.closest?.('textarea,input,[contenteditable="false"]') || !event.target.closest?.('.cm-content,.ProseMirror')) {cancel();return;}
    const kind=available();
    if (!kind) {cancel();return;}
    if ((isMac ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey && (event.key===';' || event.code==='Semicolon')) {
      event.preventDefault();event.stopPropagation();cancel();pending=setTimeout(cancel,4500);
      notify(insertKeys.filter(([k])=>kind==='markdown' || ['I','T'].includes(k)).map(([k,name])=>k+' '+t(name)).join(' · '));return;
    }
    if(!pending || ['Control','Meta','Shift','Alt'].includes(event.key))return;
    cancel();if(event.key==='Escape'){event.preventDefault();event.stopPropagation();return;}
    const key=event.key.toUpperCase();
    if (event.ctrlKey || event.metaKey || event.altKey || !insertKeys.some(([k])=>k===key) || (kind!=='markdown' && !['I','T'].includes(key))) return;
    event.preventDefault(); event.stopPropagation();invoke(key);
  },true);
}
