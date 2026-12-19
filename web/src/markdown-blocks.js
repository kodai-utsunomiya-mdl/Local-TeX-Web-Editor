import {Plugin, Selection, TextSelection} from 'prosemirror-state';
import {t} from './i18n.js';

const choices = [
  ['quickTable','表 (3 × 3)','table grid'],
  ['image','画像を挿入','image picture figure'],
  ['code','コードブロック','code block'],
  ['quote','引用','blockquote'],
  ['math','独立した数式','equation'],
  ['inlineMath','インライン数式','inline math equation'],
  ['table','表の設定を選んで挿入…','table options'],
  ['task','チェックリスト','todo checkbox'],
  ['bullet','箇条書き','list'], ['ordered','番号付きリスト','numbered list'],
  ['h1','見出し 1','heading 1'], ['h2','見出し 2','heading 2'], ['h3','見出し 3','heading 3'],
];

function blockFor(nodes, command) {
  const paragraph = () => nodes.paragraph.create();
  if (command === 'quickTable') {
    const row = index => nodes.table_row.create(null, Array.from({length:3}, () =>
      index === 0 ? nodes.table_header.create({scope:'col'}, paragraph()) : nodes.table_cell.create(null, paragraph())));
    return nodes.table.create({hasHeader:true}, [row(0), row(1), row(2)]);
  }
  if (/^h[1-3]$/.test(command)) return nodes.heading.create({level:Number(command[1]),markup:'#'});
  if (command === 'quote') return nodes.blockquote.create(null,paragraph());
  if (command === 'code') return nodes.code_block.create({params:'',fence:'```'});
  if (command === 'math') return nodes.math_block.create();
  const list = command === 'ordered' ? nodes.ordered_list : nodes.bullet_list;
  return list.create(null,nodes.list_item.create({checked:command === 'task' ? false : null},paragraph()));
}

export function moveMarkdownBlock(state, dispatch, direction) {
  const {selection} = state, {$from,$to} = selection;
  if (!(selection instanceof TextSelection) || $from.depth < 1) return false;
  let depth = 1;
  for (let d = $from.depth; d >= 1; d--) {
    if ($from.node(d).type.spec.tableRole) return false;
    if ($from.node(d).type.name === 'list_item') { depth=d; break; }
  }
  const parent = $from.node(depth-1), index=$from.index(depth-1), other=index+direction;
  if (other<0 || other>=parent.childCount || $to.pos>$from.after(depth)) return false;
  const node=parent.child(index), neighbor=parent.child(other);
  const start=$from.before(depth)-(direction<0 ? neighbor.nodeSize : 0);
  const transaction=state.tr.replaceWith(start, start+node.nodeSize+neighbor.nodeSize,
    direction<0 ? [node,neighbor] : [neighbor,node]);
  const shift=direction*neighbor.nodeSize;
  transaction.setSelection(TextSelection.create(transaction.doc,selection.anchor+shift,selection.head+shift));
  dispatch?.(transaction.setMeta('richUserEvent','input.format').scrollIntoView());
  return true;
}

let nextList = 0;
export function blockCommandMenu(onImage, onTable) {
  let menu, matches=[], selected=0, last='', dismissed='', owner;
  const id = 'markdown-block-options-'+(++nextList);
  function close() {
    if (!menu) return;
    menu.remove(); menu=null;
    owner.dom.removeAttribute('aria-controls'); owner.dom.removeAttribute('aria-activedescendant');
  }
  function query(view) {
    const {$cursor} = view.state.selection;
    if (!view.editable || view.composing || !$cursor || $cursor.parent.type.name!=='paragraph') return null;
    const left=$cursor.parent.textBetween(Math.max(0,$cursor.parentOffset-36),$cursor.parentOffset,'','\uFFFC');
    return /(?:^|\s)\/([^\s/]{0,32})$/.exec(left)?.[1] ?? null;
  }
  function apply(view, command) {
    const text=query(view);
    if (text===null) { close(); return false; }
    const {$from}=view.state.selection, end=$from.pos, start=end-text.length-1;
    if (command==='image' || command==='table') {
      const openDialog = command === 'image' ? onImage : onTable;
      if (!openDialog) return false;
      const original=view.state.doc;
      dismissed=last;close();
      openDialog(()=>{
        if (view.isDestroyed || !view.state.doc.eq(original) || view.state.selection.head!==end) return false;
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,start,end)));
        return true;
      });
      return true;
    }
    if (command==='inlineMath') {
      const tr=view.state.tr.replaceWith(start,end,view.state.schema.nodes.math_inline.create());
      close();view.dispatch(tr.setMeta('richUserEvent','input.insert'));view.focus();
      view.nodeDOM(start)?.querySelector('.rich-math-preview')?.click();
      return true;
    }
    const pos=$from.before(1);
    const block=blockFor(view.state.schema.nodes,command);
    const tr=view.state.tr.replaceWith(pos,$from.after(1),block);
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(pos+1,tr.doc.content.size))));
    close(); view.dispatch(tr.setMeta('richUserEvent','input.format').scrollIntoView()); view.focus();
    if (command==='math') view.nodeDOM(pos)?.querySelector('.rich-math-preview')?.click();
    return true;
  }
  function highlight() {
    for(const [index,button] of [...menu.children].entries()) button.setAttribute('aria-selected', String(index===selected));
    const button=menu.children[selected];
    owner.dom.setAttribute('aria-activedescendant',button.id); button.scrollIntoView({block:'nearest'});
  }
  function update(view) {
    owner=view;
    const text=query(view);
    if(text===null || !view.hasFocus()) { close(); if(text===null)dismissed=''; return; }
    const signature=view.state.selection.from+':'+text;
    if(signature===dismissed){close();return;}
    if(menu && last===signature)return;
    last=signature;
    const cursor=view.state.selection.$cursor;
    const whole=cursor.depth===1 && cursor.parentOffset===cursor.parent.content.size && cursor.parent.textContent==='/'+text;
    matches=choices.filter(([key,label,extra]) => (whole || key==='inlineMath' || key==='image') && (key!=='image' || onImage) && (key!=='table' || onTable) && (key+' '+label+' '+t(label)+' '+extra).toLowerCase().includes(text.toLowerCase()));
    if(!matches.length){ close(); return; }
    const doc=view.dom.ownerDocument;
    if(!menu){
      menu=doc.createElement('div'); menu.className='markdown-block-menu'; menu.id=id; menu.setAttribute('role','listbox');
      menu.setAttribute('aria-label',t('挿入するブロック'));
      (doc.fullscreenElement || doc.body).append(menu); view.dom.setAttribute('aria-controls',id);
    }
    menu.replaceChildren(); selected=0;
    matches.forEach(([key,label],index)=>{
      const button=doc.createElement('button'); button.type='button'; button.tabIndex=-1;
      button.id=id+'-'+index;button.setAttribute('role','option');button.textContent=t(label);
      if (/^h[1-3]$/.test(key)) button.dataset.headingLevel=key.slice(1);
      button.onpointerdown=event=>event.preventDefault(); button.onclick=()=>apply(view,key); menu.append(button);
    });
    const rect=view.coordsAtPos(view.state.selection.head), win=doc.defaultView;
    menu.style.left=Math.max(6,Math.min(rect.left,win.innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=(rect.bottom+menu.offsetHeight+8<win.innerHeight ? rect.bottom+4 : Math.max(6,rect.top-menu.offsetHeight-4))+'px';
    highlight();
  }
  return new Plugin({
    props:{
      handleKeyDown(view,event){
        if(!menu || event.isComposing || view.composing || event.metaKey || event.ctrlKey || event.altKey)return false;
        if(event.key==='Escape'){dismissed=last;close();return true;}
        if(event.key==='ArrowDown' || event.key==='ArrowUp'){
          selected=(selected+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
          highlight(); return true;
        }
        return event.key==='Enter' && apply(view,matches[selected][0]);
      },
      handleDOMEvents:{
        blur(){close();return false;},
        compositionstart(){close();return false;},
      },
    },
    view(view){
      const dismiss=event=>{if(menu && !menu.contains(event.target instanceof Node ? event.target : null)){dismissed=last;close();}};
      const win=view.dom.ownerDocument.defaultView;
      const afterComposition = () => win.requestAnimationFrame(() => { if (!view.isDestroyed) update(view); });
      view.dom.addEventListener('compositionend', afterComposition);
      win.addEventListener('resize',dismiss); win.addEventListener('scroll',dismiss,true);
      return {update, destroy(){close();view.dom.removeEventListener('compositionend',afterComposition);win.removeEventListener('resize',dismiss);win.removeEventListener('scroll',dismiss,true);}};
    },
  });
}
