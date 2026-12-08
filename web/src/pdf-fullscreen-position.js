// Track the displayed document, including position within a page. Raw scroll
// offsets are useful only when returning to exactly the same pane and scale.
function position(viewer) {
  if (!viewer?.pdfDocument) return null;
  const box=viewer.container, r=box.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const x=r.left+box.clientLeft, y=r.top+box.clientTop;
  const hit=document.elementFromPoint(x+box.clientWidth/2,y+2)?.closest('.page[data-page-number]');
  const page=hit && viewer.viewer.contains(hit) ? Number(hit.dataset.pageNumber) : viewer.currentPageNumber;
  const view=viewer.getPageView(page-1), surface=view?.div.querySelector('.canvasWrapper') || view?.div;
  const rect=surface?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  const point=view.viewport.convertToPdfPoint((x-rect.left)*view.viewport.width/rect.width,(y-rect.top)*view.viewport.height/rect.height);
  return {doc:viewer.pdfDocument,page,point,width:box.clientWidth,height:box.clientHeight,scale:viewer.currentScale,left:box.scrollLeft,top:box.scrollTop};
}

function restore(viewer,pos,delta) {
  if (!pos || viewer?.pdfDocument !== pos.doc) return;
  const box=viewer.container;
  const preset=viewer.currentScaleValue;
  if (preset==='page-width' || preset==='page-fit') viewer.currentScaleValue=preset;
  if (box.clientWidth===pos.width && box.clientHeight===pos.height && viewer.currentScale===pos.scale) {
    box.scrollLeft=pos.left;box.scrollTop=pos.top;
  } else {
    const view=viewer.getPageView(pos.page-1);
    const rect=(view?.div.querySelector('.canvasWrapper') || view?.div)?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    const [px,py]=view.viewport.convertToViewportPoint(...pos.point), base=box.getBoundingClientRect();
    box.scrollLeft+=rect.left+px*rect.width/view.viewport.width-base.left-box.clientLeft;
    box.scrollTop+=rect.top+py*rect.height/view.viewport.height-base.top-box.clientTop;
  }
  if (delta && box.clientWidth===delta.original.width && Math.abs(viewer.currentScale-delta.original.scale)<0.0001) {
    // A wider full-screen viewport can clamp scrollLeft or center the page.
    // Carry across only the reader's horizontal movement from that layout.
    box.scrollLeft=delta.original.left + delta.dx * viewer.currentScale/delta.scale;
    if (delta.dy===0 && box.clientHeight===delta.original.height) box.scrollTop=delta.original.top;
  }
  viewer.update();
}

export function fullscreenReadingPosition(root,button,getViewer,getOutline) {
  let original=null,fullStart=null,lastRead=null,interacted=false,full=false,sequence=0,scrollFrame=0;
  function remember() {
    if (interacted && document.fullscreenElement===root) lastRead=position(getViewer()) || lastRead;
  }
  function beforeToggle() {
    if (document.fullscreenElement===root) remember();
    else { original=position(getViewer());fullStart=null;lastRead=null;interacted=false; }
  }
  function input(event) {
    if (document.fullscreenElement!==root || button.contains(event.target) || event.key==='Escape') return;
    interacted=true;sequence++;remember();
  }
  for (const type of ['pointerdown','wheel','touchstart','keydown']) root.addEventListener(type,input,{capture:true,passive:true});
  root.addEventListener('scroll',event=>{
    if (interacted && full && event.target===getViewer()?.container && !scrollFrame) {
      scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;remember();});
    }
  },true);
  document.addEventListener('fullscreenchange',()=>{
    const next=document.fullscreenElement===root;
    if (next===full) return;
    full=next;
    const target=next || !interacted ? original : lastRead;
    const delta=!next && original && fullStart && lastRead && lastRead.doc===original.doc && fullStart.doc===original.doc && Math.abs(fullStart.scale-lastRead.scale)<0.0001
      ? {original,dx:lastRead.left-fullStart.left,dy:lastRead.top-fullStart.top,scale:lastRead.scale} : null;
    const serial=++sequence;
    // Fit-to-width and bookmark layout are updated by ResizeObserver. Restore
    // again after PDF.js has applied that scale, unless the reader has moved.
    const settle=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if (serial!==sequence) return;
      restore(getViewer(),target,delta);
      if (next) fullStart=position(getViewer());
    }));
    settle();
    if (next && getOutline()?.items) Promise.resolve(getOutline().items).then(settle,()=>{});
  });
  return beforeToggle;
}
