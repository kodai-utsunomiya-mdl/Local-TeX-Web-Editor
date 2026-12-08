import {TableView} from 'prosemirror-tables';
import {TextSelection} from 'prosemirror-state';
import {t} from './i18n.js';

export function leaveTable(view, endOnly=false) {
  const {state}=view, {$from,empty}=state.selection;
  if(!view.editable || !empty)return false;
  for(let d=$from.depth;d>0;d--){
    if($from.node(d).type.spec.tableRole!=='table')continue;
    if(endOnly && ($from.index(d)!==$from.node(d).childCount-1 || $from.parentOffset!==$from.parent.content.size))return false;
    return paragraphAfter(view,$from.after(d));
  }
  return false;
}
export function paragraphAfter(view,pos){
  if(!view.editable)return false;
  const {state}=view, tr=state.tr, resolved=tr.doc.resolve(pos);
  if(resolved.nodeAfter?.type!==state.schema.nodes.paragraph){
    if(!resolved.parent.canReplaceWith(resolved.index(),resolved.index(),state.schema.nodes.paragraph))return false;
    tr.insert(pos,state.schema.nodes.paragraph.create());
  }
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc,pos+1)).setMeta('richUserEvent','input.insert').scrollIntoView());
  view.focus();return true;
}
export function clickBelowLastBlock(view,event){
  if (event.button!==0 || event.shiftKey || !view.editable || event.target.closest?.('button,a,input,textarea,select')) return false;
  const doc=view.state.doc, last=doc.lastChild;
  if (!last) return false;
  const host=view.dom.closest('.markdown-rich-editor');
  if (!view.dom.contains(event.target) && event.target!==view.dom.parentElement && event.target!==host) return false;
  const dom=view.nodeDOM(doc.content.size-last.nodeSize);
  const block=last.type.spec.tableRole==='table' ? dom?.querySelector('table') : dom;
  if (!block || block.contains(event.target) || event.clientY<block.getBoundingClientRect().bottom) return false;
  event.preventDefault();
  if (last.isTextblock && last.type===view.state.schema.nodes.paragraph && last.content.size===0) {
    view.dispatch(view.state.tr.setSelection(TextSelection.create(doc,doc.content.size-1)));view.focus();return true;
  }
  return paragraphAfter(view,doc.content.size);
}

// Column boundaries are handled by ProseMirror. This grip changes the width
// of the whole table proportionally and commits a single document transaction.
export class ResizableMarkdownTable extends TableView {
  constructor(node,view,getPos){
    super(node,80); this.view=view; this.getPos=getPos;
    this.track=document.createElement('div'); this.track.className='rich-table-size-track'; this.track.contentEditable='false';
    this.grip=document.createElement('button'); this.grip.type='button'; this.grip.className='rich-table-size-grip';
    this.grip.textContent='↔';
    this.grip.dataset.i18nTitle=this.grip.dataset.i18nAriaLabel='表全体の幅を調整 (左右の矢印キーでも変更)';
    this.grip.title=t(this.grip.dataset.i18nTitle); this.grip.setAttribute('aria-label',this.grip.title);
    this.track.append(this.grip); this.dom.append(this.track); this.syncTrack();
    this.grip.addEventListener('pointerdown',e=>this.start(e));
    this.grip.addEventListener('pointermove',e=>{if(this.drag?.id===e.pointerId){
      this.drag.delta=e.clientX-this.drag.x;
      if(!this.drag.frame)this.drag.frame=requestAnimationFrame(()=>{this.drag.frame=0;this.paint(this.widths(this.drag.base,this.drag.delta));});
    }});
    this.grip.addEventListener('pointerup',e=>{if(this.drag?.id===e.pointerId){
      const {base,x}=this.drag;this.stop();
      if(Math.abs(e.clientX-x)>=2)this.commit(this.widths(base,e.clientX-x)); else this.update(this.node);
    }});
    for(const type of ['pointercancel','lostpointercapture'])this.grip.addEventListener(type,()=>{if(this.drag){this.stop();this.update(this.node);}});
    this.grip.addEventListener('dblclick',()=>{ if(view.editable)this.commit(this.measured().map(()=>0)); });
    this.grip.addEventListener('keydown',e=>{
      if(!view.editable || !['ArrowLeft','ArrowRight','Home'].includes(e.key))return;
      e.preventDefault();const base=this.measured();
      this.commit(e.key==='Home'?base.map(()=>0):this.widths(base,(e.key==='ArrowRight'?1:-1)*(e.shiftKey?48:12)));
    });
  }
  measured(){return [...this.table.rows[0].cells].map(c=>Math.max(32,c.getBoundingClientRect().width));}
  widths(base,delta){const total=base.reduce((a,b)=>a+b,0);return base.map(w=>Math.max(32,Math.min(65535,Math.round(w*(total+delta)/total))));}
  syncTrack(){this.track.dataset.fixed=String(!!this.table.style.width);this.track.style.width=this.table.style.width;this.track.style.minWidth=this.table.style.minWidth;}
  start(e){
    if(e.button!==0 || !this.view.editable || this.drag)return;
    e.preventDefault();this.grip.setPointerCapture(e.pointerId);
    this.drag={id:e.pointerId,x:e.clientX,base:this.measured(),frame:0,delta:0};
  }
  stop(){if(this.drag)cancelAnimationFrame(this.drag.frame);this.drag=null;}
  paint(widths){
    [...this.colgroup.children].forEach((c,i)=>{c.style.width=widths[i]+'px';});
    this.table.style.minWidth='';this.table.style.width=widths.reduce((a,b)=>a+b,0)+'px';this.syncTrack();
  }
  commit(widths){
    const pos=this.getPos(), {state}=this.view;
    if(!state || !Number.isInteger(pos) || !this.view.editable || state.doc.nodeAt(pos)!==this.node)return;
    const tr=state.tr;
    this.node.forEach((row,rowPos)=>row.forEach((cell,cellPos,column)=>{
      const width=widths[column]||0;
      if((cell.attrs.colwidth?.[0]||0)!==width)tr.setNodeMarkup(pos+2+rowPos+cellPos,null,{...cell.attrs,colwidth:width?[width]:null});
    }));
    if(tr.docChanged)this.view.dispatch(tr.setMeta('richUserEvent','input.format'));
  }
  stopEvent(event){return this.track.contains(event.target);}
  ignoreMutation(record){return this.track.contains(record.target)||super.ignoreMutation(record);}
  update(node){if(this.drag && node!==this.node)this.stop();const updated=super.update(node);if(updated)this.syncTrack();return updated;}
  destroy(){this.stop();}
}
