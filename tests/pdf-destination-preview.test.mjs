import test from 'node:test';
import assert from 'node:assert/strict';
import { destinationPreview, equationBounds, equationViewport } from '../web/src/pdf-destination-preview.js';

test('a citation ends at the next named destination returned by PDF.js', async () => {
  const ref = { num: 15, gen: 0 };
  const cite = [ref, { name: 'XYZ' }, 20, 700];
  const next = [{ ...ref }, { name: 'XYZ' }, 20, 641];
  const page = {
    pageNumber: 1, ref, view: [0, 0, 600, 800],
    getViewport: () => ({ height: 800, convertToViewportPoint: (x,y) => [x,800-y] }),
    getTextContent: async () => ({
      items: [[690,'A. Author. A paper title. In Proceedings, 2020.'],[630,'B. Other. A different title.']].map(([y,str]) => ({str,transform:[1,0,0,1,20,y],height:12,width:200})),
    }),
  };
  const pdf = { numPages: 1, getDestination: async () => cite, getDestinations: async () => new Map([['cite.author',cite],['cite.other',next]]), getPageIndex: async () => 0, getPage: async () => page };
  const result = await destinationPreview(pdf,'cite.author',400,()=>true,()=>{});
  assert.equal(result.citation.title,'A paper title');
  assert.equal(result.citation.author,'A. Author.');
  assert.equal(result.citation.year,'2020');
  assert.equal(result.citation.key,'author');
});

test('a tall figure includes all embedded panels and a table includes its bottom rule', async () => {
  const {floatBounds} = await import('../web/src/pdf-float-preview.js');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const {OPS} = pdfjs;
  const viewport = {height:800,width:600,transform:[1,0,0,1,0,0]};
  const frame = (top,bottom) => [null,[40,top,560,bottom]];
  const rule = y => [20,[],[40,y,560,y]];
  const currentPage = ops => ({getViewport:()=>viewport, getOperatorList:async()=>({fnArray:ops.map(x=>x[0]),argsArray:ops.map(x=>x[1])})});
  const figure=currentPage([[OPS.paintFormXObjectBegin,frame(55,360)],[OPS.paintFormXObjectEnd,[]],[OPS.paintFormXObjectBegin,frame(380,640)],[OPS.paintFormXObjectEnd,[]]]);
  const a=await floatBounds(figure,{first:660,last:676},'figure',[],pdfjs);
  assert.ok(a.top<=55 && a.bottom>=676);
  const table=currentPage([100,140,595].map(y=>[OPS.constructPath,rule(y)]));
  const b=await floatBounds(table,{first:75,last:90},'table',[],pdfjs);
  assert.ok(b.top<=75 && b.bottom>=595);
  assert.deepEqual(await floatBounds(currentPage([]),null,'table',[],pdfjs),{top:0,bottom:800});
});

test('a number on the last line includes a tall equation and the two preceding text lines', () => {
  const row=(y,text,left=60,number=null)=>({y,height:11,left,text,number});
  const rows=[row(100,'The equation follows.'),row(117,'Write the quantities as follows.'),
    row(151,'E + x',110),row(200,'= ∑',110),row(245,'+ y',110),row(270,'≤ z (1)',110,'1'),
    row(302,'A second inequality follows.'),row(355,'a ≤ b (2)',110,'2')];
  const box=equationBounds(rows,256,'equation.1',800);
  assert.ok(box.top < 90 && box.bottom > 270 && box.bottom < 344);
});

test('equation previews use free height on both sides and start inside the page', () => {
  const view=equationViewport({top:290,bottom:430},370,0,840,1,830);
  assert.ok(view.height>340 && view.scroll<220 && view.scroll+view.height>505);
  assert.equal(equationViewport({top:0,bottom:80},20,0,840,1,830).scroll,0);
  const last=equationViewport({top:740,bottom:840},790,0,840,1,830);
  assert.equal(last.scroll+last.height,840);
});
