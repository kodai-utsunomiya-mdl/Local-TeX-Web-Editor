// A named destination identifies a point, often the caption baseline. Only crop
// when the PDF also provides bounds for the drawing or the table's ruling.
export async function floatBounds(page, caption, kind, rows, pdfjs) {
  const viewport = page.getViewport({scale:1});
  const full = {top:0, bottom:viewport.height};
  if (!caption) return full;
  const {OPS, Util} = pdfjs;
  const ops = await page.getOperatorList();
  const graphics = [], rules = [], stack = [];
  let transform = viewport.transform;
  function bounds(box) {
    const coords = [[box[0],box[1]], [box[0],box[3]], [box[2],box[1]], [box[2],box[3]]]
      .map(([x,y]) => [transform[0]*x+transform[2]*y+transform[4],transform[1]*x+transform[3]*y+transform[5]]);
    const xs=coords.map(p=>p[0]), ys=coords.map(p=>p[1]);
    return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
  }
  function record(box, list, rule = false) {
    if (!box) return;
    const r=bounds(box), width=r.right-r.left, height=r.bottom-r.top;
    if (width < viewport.width*(rule ? .18 : .08) || r.bottom<=0 || r.top>=viewport.height) return;
    if (rule ? height<=2 : height>=18) list.push(r);
  }
  for(let i=0;i<ops.fnArray.length;i++) {
    if (graphics.length+rules.length>4096) return full;
    const op=ops.fnArray[i], args=ops.argsArray[i];
    switch(op) {
      case OPS.save: stack.push(transform); break;
      case OPS.restore: case OPS.paintFormXObjectEnd: transform=stack.pop() || viewport.transform; break;
      case OPS.transform: transform=Util.transform(transform,args); break;
      case OPS.paintFormXObjectBegin:
        stack.push(transform);
        if(args[0]) transform=Util.transform(transform,args[0]);
        record(args[1],graphics); break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject:
        record([0,0,1,1],graphics); break;
      case OPS.constructPath: record(args[2],rules,true); break;
    }
  }
  const heading = /^(?:図|表|fig(?:ure)?\.?|table)\s*(?:[A-Z][.-]?)?\d+(?:[.-]\d+)*\s*[:：.．–—]/i;
  const captions=rows.filter(row=>heading.test(row.text));
  const before=captions.filter(row=>row.y<caption.first-2).at(-1)?.y ?? 0;
  const after=captions.find(row=>row.y>caption.last+2)?.y ?? viewport.height;
  const within=r=>r.top>=before-2 && r.bottom<=after+2;
  const items=(kind==='figure'?graphics:rules).filter(within);
  if(!items.length) return full;
  // Prefer the side adjoining the caption. Gather all panels on that side,
  // including separate graphics in multi-panel figures.
  const above=items.filter(r=>r.bottom<=caption.first+3);
  const below=items.filter(r=>r.top>=caption.last-3);
  const gapAbove=above.length ? caption.first-Math.max(...above.map(r=>r.bottom)) : Infinity;
  const gapBelow=below.length ? Math.min(...below.map(r=>r.top))-caption.last : Infinity;
  if(Math.min(gapAbove,gapBelow)>52) return full;
  const body=gapAbove<=gapBelow?above:below;
  if(kind==='table' && body.length<2) return full;
  let top=Math.min(caption.first-14,...body.map(r=>r.top));
  let bottom=Math.max(caption.last+8,...body.map(r=>r.bottom));
  // Include legends, axis labels or notes typeset outside an embedded graphic.
  for(const row of rows.filter(r=>r.y>=before && r.y<top).reverse()){
    if(top-row.y>20 || heading.test(row.text))break;
    top=Math.min(top,row.y-row.height);
  }
  for(const row of rows.filter(r=>r.y>bottom && r.y<=after)){
    if(row.y-row.height-bottom>12 || heading.test(row.text))break;
    bottom=row.y+3;
  }
  return {top:Math.max(0,top-8),bottom:Math.min(viewport.height,bottom+8)};
}
