import {loadFeature} from './feature-loader.js';
import { previewCategory } from './pdf-citations.js';

// Only the hovered destination is rendered. Keep text from a handful of pages
// for nearby links, without rasterizing a document or changing its viewers.
const documents = new WeakMap();

function cacheFor(pdf) {
  if (!documents.has(pdf)) documents.set(pdf, {pages:new Map()});
  return documents.get(pdf);
}

function rowsOnPage(pdf, page) {
  const cache = cacheFor(pdf).pages, key = page.pageNumber;
  if (cache.has(key)) return cache.get(key);
  const pending = page.getTextContent().then(({items}) => {
    const viewport = page.getViewport({scale:1});
    const words = items.filter(item => item.str?.trim() && item.transform).map(item => {
      const [x,y] = viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
      return {x,y,text:item.str, width:item.width, height:Math.max(1,item.height || 10)};
    }).sort((a,b)=>a.y-b.y || a.x-b.x);
    const rows=[];
    for(const word of words) {
      let row=rows.at(-1);
      if(!row || word.y-row.y>2) {row={y:word.y,words:[],height:word.height};rows.push(row);}
      row.words.push(word); row.height=Math.max(row.height,word.height);
    }
    return rows.map(row=>{
      row.words.sort((a,b)=>a.x-b.x);
      let text='', right=-Infinity;
      for(const word of row.words){
        if(text && word.x-right>1.4)text+=' ';
        text+=word.text;right=word.x+word.width;
      }
      const edge = row.words.find(word => (word.x > viewport.width*.73 || word.x < viewport.width*.19) &&
        /^\s*\(\s*(?:[A-Za-z]\.?)?\d+(?:[.-]\d+)*[a-z]?\s*\)\s*$/.test(word.text));
      return {y:row.y,left:row.words[0].x,height:row.height,text:text.trim(),number:edge?.text.trim().slice(1,-1).trim()};
    });
  });
  cache.set(key,pending);if(cache.size>6)cache.delete(cache.keys().next().value);
  pending.catch(()=>cache.delete(key));
  return pending;
}

function namedEntries(pdf) {
  const cache=cacheFor(pdf);
  if(!cache.names) {
    cache.names=pdf.getDestinations().then(destinations => {
      const pages = new Map();
      for (const [id, dest] of destinations instanceof Map ? destinations : Object.entries(destinations || {})) {
        if (!id.startsWith('cite.') || !Array.isArray(dest)) continue;
        const key = refKey(dest[0]);
        if (!pages.has(key)) pages.set(key, []);
        pages.get(key).push(dest);
      }
      return pages;
    }).catch(e=>{delete cache.names;throw e;});
  }
  return cache.names;
}

function outlineTitles(pdf) {
  const cache=cacheFor(pdf);
  if(!cache.outline)cache.outline=pdf.getOutline().then(items=>{
    const result=new Map(), queue=[...(items||[])];
    while(queue.length){const item=queue.pop();if(typeof item.dest==='string')result.set(item.dest,item.title);
      if(item.items)for(const child of item.items)queue.push(child);}
    return result;
  }).catch(()=>new Map());
  return cache.outline;
}

function point(page,dest) {
  const [x0,, ,y1]=page.view;
  const x=Number.isFinite(dest[2])&&['XYZ','FitR'].includes(dest[1]?.name)?dest[2]:x0;
  const y=dest[1]?.name==='FitR'?dest[5]:dest[1]?.name==='XYZ'?dest[3]:['FitH','FitBH'].includes(dest[1]?.name)?dest[2]:y1;
  return page.getViewport({scale:1}).convertToViewportPoint(x,Number.isFinite(y)?y:y1)[1];
}
function refKey(ref){return Number.isInteger(ref)?'#'+ref:ref && ref.num+':'+ref.gen;}

function joinRows(rows) {
  return rows.reduce((text,row)=>{
    if(text.endsWith('-') && /^[a-z]/.test(row.text))return text.slice(0,-1)+row.text;
    return text+(text?' ':'')+row.text;
  },'').trim();
}

function findCaption(rows,y,kind,height) {
  const prefix=kind==='figure'?/^(?:図|fig(?:ure)?\.?)\s*(?:[A-Z][.-]?)?\d+(?:[.-]\d+)*\s*[:：.．–—]/i:
    /^(?:表|table)\s*(?:[A-Z][.-]?)?\d+(?:[.-]\d+)*\s*[:：.．–—]/i;
  const first=rows.findIndex(row=>row.y>=y-18 && row.y<=y+height*.85 && prefix.test(row.text));
  if(first<0)return null;
  const lines=[rows[first]];
  for(const row of rows.slice(first+1,first+4)){
    const last=lines.at(-1);
    if(row.y-last.y>last.height*1.65 || prefix.test(row.text) || /[.．。]$/.test(last.text))break;
    lines.push(row);
  }
  return {text:joinRows(lines).slice(0,340),first:rows[first].y,last:lines.at(-1).y};
}

// A multi-line display often anchors at its final tag. Walk from the printed
// number to the surrounding prose so a high first line stays inside the crop.
export function equationBounds(rows, anchor, name, height) {
  if (!rows.length) return {top:0,bottom:height};
  const label = name.replace(/^[^.]+\./,'');
  const numbered = rows.filter(r=>r.number);
  const same = numbered.filter(r=>r.number===label);
  const nearest = (list,y) => list.reduce((best,r)=>!best || Math.abs(r.y-y)<Math.abs(best.y-y)?r:best,null);
  const tag = nearest(same.length?same:numbered,anchor);
  const target = tag && (same.length || Math.abs(tag.y-anchor)<58) ? tag : nearest(rows,anchor);
  const index = rows.indexOf(target);
  const prose = row => {
    if (row.number) return false;
    // Natural-language lines and section headings bracket display math. Short
    // operators, indices, and isolated identifiers are part of the formula.
    const ideographs=row.text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) || [];
    const words=(row.text.match(/[A-Za-z]{2,}/g) || []).filter(w=>!/^(?:arg|min|max|log|exp|sin|cos|sup|inf|lim|det|diag|tr)$/i.test(w));
    return ideographs.length>=4 || words.length>=3 || /^\d+(?:\.\d+)*\s+\p{L}/u.test(row.text);
  };
  const textLines=rows.filter(prose);
  const lefts=textLines.map(r=>r.left).filter(Number.isFinite).sort((a,b)=>a-b);
  const margin=lefts[Math.floor(lefts.length/4)] ?? Infinity;
  const isBody=r=>prose(r) && (r.left??0)<=margin+2*r.height;
  let before=index-1, after=index+1;
  while(before>=0 && !isBody(rows[before]))before--;
  while(after<rows.length && !isBody(rows[after]))after++;
  let top=0, bottom=height;
  if (before>=0) {
    const last=rows[before];
    let context=last;
    // Include up to two adjacent lines of introduction. Inline subscripts can
    // have their own baselines in between, so examine their vertical distance.
    for(let i=before-1;i>=0 && last.y-rows[i].y<=Math.max(34,3*last.height);i--){
      if(isBody(rows[i])){context=rows[i];break;}
    }
    top=context.y-context.height-6;
  }
  if (after<rows.length) bottom=rows[after].y+6;
  // Retain a small amount of preceding context in sparse displays as well.
  top=Math.min(top,anchor-74,target.y-target.height-8);
  for(const r of rows) if(r.y+2>=top && r.y-r.height-3<top){top=r.y-r.height-3;break;}
  return {top:Math.max(0,top),bottom:Math.min(height,Math.max(target.y+8,bottom))};
}

export function equationViewport(region, anchor, stripTop, span, scale, screenHeight) {
  const ceiling = Math.max(84,Math.min(screenHeight-72,screenHeight*.74));
  const usual = Math.max(180,Math.min(440,screenHeight*.44));
  const required = (region.bottom-region.top)*scale;
  const height = Math.min(span*scale,ceiling,Math.max(usual,required+48));
  // Center the display along with its introduction and following sentence.
  // When an exceptionally tall display fills the viewport, keep its tag in view.
  const center = required<=height ? (region.top+region.bottom)/2 : anchor;
  const scroll = Math.max(0,Math.min(span*scale-height,(center-stripTop)*scale-height/2));
  return {height,scroll};
}

async function crop(page,start,end,width,current,onRender,maxHeight=185) {
  const natural=page.getViewport({scale:1});
  start=Math.max(0,Math.min(start,natural.height-1));end=Math.max(start+1,Math.min(end,natural.height));
  const scale=Math.min(1.5,width/natural.width,maxHeight/(end-start));
  const view=page.getViewport({scale}), height=(end-start)*scale;
  const canvas=document.createElement('canvas'),ratio=Math.min(2,window.devicePixelRatio||1,Math.sqrt(2400000/(view.width*height)));
  canvas.width=Math.ceil(view.width*ratio);canvas.height=Math.ceil(height*ratio);
  canvas.style.width=view.width+'px';canvas.style.height=height+'px';
  if(!current())return null;
  const task=page.render({canvas,viewport:view,transform:[ratio,0,0,ratio,0,-start*scale*ratio],background:'white'});
  onRender(task);await task.promise;
  return current()?canvas:null;
}

export async function destinationPreview(pdf,name,width,current,onRender) {
  if(!pdf||!name||name.length>4096)return null;
  let dest;
  if(name.startsWith('[')){try{dest=JSON.parse(name);}catch{return null;}}
  else if(/^page=\d+(?:&|$)/.test(name))dest=[Number(new URLSearchParams(name).get('page'))-1,{name:'Fit'}];
  else {if(name.startsWith('nameddest='))name=new URLSearchParams(name).get('nameddest');dest=await pdf.getDestination(name);}
  if(!Array.isArray(dest)||!current())return null;
  const number=(Number.isInteger(dest[0])?dest[0]:await pdf.getPageIndex(dest[0]))+1;
  if(number<1||number>pdf.numPages||!current())return null;
  const page=await pdf.getPage(number);
  if(!current())return null;
  const y=point(page,dest),height=page.getViewport({scale:1}).height;
  const kind=name.split('.')[0].toLowerCase(), result={number};
  let start=y-14, end=y+150, maxHeight=185;
  if (previewCategory(name) === 'equation') {
    const rows = await rowsOnPage(pdf,page);
    if (!current()) return null;
    const region = equationBounds(rows,y,name,height);
    const pageWidth = page.getViewport({scale:1}).width;
    const width = Math.max(120, Math.min(660,window.innerWidth-68));
    const scale = Math.min(1.5,width/pageWidth);
    // An ordinary page can be scrolled without a second render. Limit the
    // backing surface of unusually long sheets around the linked display.
    const span = Math.min(height,2000/scale);
    const stripTop = Math.max(0,Math.min(height-span,(region.bottom-region.top<=span ? (region.top+region.bottom)/2 : y)-span/2));
    const canvas = await crop(page,stripTop,stripTop+span,width,current,onRender,2000);
    if (!canvas || !current()) return null;
    const view = equationViewport(region,y,stripTop,span,parseFloat(canvas.style.height)/span,window.innerHeight);
    return {number,kind:'equation',canvas,view};
  }
  if(kind==='cite') {
    const names = await namedEntries(pdf);
    const lines = [];
    const links = new Set();
    let part = page, top = y;
    // Bibliographies can continue at the top of the next page before its
    // first bookmark. Stop at that bookmark and exclude running page numbers.
    for (let i = number; i <= Math.min(number + 1, pdf.numPages); i++) {
      if (!current()) return null;
      const viewport = part.getViewport({scale:1});
      const boundaries = (names.get(refKey(part.ref)) || names.get(refKey(i - 1)) || []).map(value => point(part, value));
      const following = boundaries.filter(value => value > top + 2);
      if (i !== number && !following.length) break;
      const bottom = following.length ? Math.min(...following) : viewport.height - 20;
      const [rows, annotations] = await Promise.all([rowsOnPage(pdf, part), part.getAnnotations?.() || []]);
      lines.push(...rows.filter(row => row.y >= top - 2 && row.y < bottom && !/^\d+$/.test(row.text)));
      for (const item of annotations) {
        if (!item.url || !item.rect) continue;
        const [x0,y0,x1,y1] = item.rect;
        const [, ay] = viewport.convertToViewportPoint((x0+x1)/2, (y0+y1)/2);
        if (ay >= top-2 && ay < bottom && /^https?:\/\//i.test(item.url)) links.add(item.url);
      }
      if (following.length || i >= pdf.numPages || i !== number) break;
      part = await pdf.getPage(i+1); top = 0;
    }
    const entry = joinRows(lines).replace(/(https?:\/\/\S+\/)\s+(?=[\w?%#.-])/g, '$1');
    const fields = /^(.+?\b[\p{L}][\p{L}'’-]+\.)\s+(.+?[.!?])(?:\s+(?=(?:In\s|[\p{Lu}][\p{L} :–-]*,|arXiv|doi:|URL\b))|$)/u.exec(entry);
    const url = [...links].find(link => !/^https?:\/\/(?:dx\.)?doi\.org\//i.test(link)) || [...links][0] ||
      entry.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[.,;]+$/, '');
    const doi = entry.match(/\bdoi:\s*(10\.\d{4,9}\/\S+)/i)?.[1]?.replace(/[.,;]+$/, '');
    const withoutLinks = entry.split(/\b(?:URL|doi:|https?:\/\/)/i)[0];
    const year = withoutLinks.match(/\b(?:18|19|20)\d{2}[a-z]?\b/g)?.at(-1) || '';
    const dated = /^(.+?)\s+\(((?:18|19|20)\d{2}[a-z]?)\)\.?\s+(.+?[.!?])(?:\s|$)/u.exec(entry);
    if (fields || dated) {
      result.citation = {
        key: name.slice(5).replace(/^\d+@/, ''), title: (dated?.[3] || fields[2]).replace(/(?:,\s*(?:18|19|20)\d{2})?\.$/, ''),
        author: dated?.[1] || fields[1], year: dated?.[2] || year, url, doi,
      };
    } else if (entry) {
      result.text = entry.slice(0, 1400);
      result.url = url || (doi ? 'https://doi.org/' + doi : '');
    }
    if ((result.citation || result.text) && current()) return result;
  }else if(kind==='figure'||kind==='table') {
    const rows = await rowsOnPage(pdf,page);
    const caption = findCaption(rows,y,kind,height);
    const [{floatBounds}, {pdfjs}] = await Promise.all([loadFeature('pdf-float-preview',()=>import('./pdf-float-preview.js')),loadFeature('pdf-runtime',()=>import('./pdf-runtime.js'))]);
    if (!current()) return null;
    const cache = cacheFor(pdf);
    cache.floatRegions ||= new Map();
    let region = cache.floatRegions.get(name);
    if (!region) {
      region = await floatBounds(page,caption,kind,rows,pdfjs).catch(() => ({top:0,bottom:height}));
      if (!current()) return null;
      cache.floatRegions.set(name,region);
      if (cache.floatRegions.size > 16) cache.floatRegions.delete(cache.floatRegions.keys().next().value);
    }
    result.kind = kind;
    start = region.top; end = region.bottom;
    width = Math.max(120, Math.min(860, window.innerWidth-48));
    maxHeight = Math.max(90, Math.min(720,window.innerHeight*.76-50));
  }else if(/^(?:(?:sub)*section|chapter|part|appendix)$/.test(kind)){
    result.heading=(await outlineTitles(pdf)).get(name);
  }
  if(!current())return null;
  result.canvas=await crop(page,start,end,width,current,onRender,maxHeight);
  if(!current())return null;
  if(!result.kind && height-y<80 && number<pdf.numPages){
    const next=await pdf.getPage(number+1);if(!current())return null;
    result.continuation=await crop(next,0,190,width,current,onRender);
  }
  return current()?result:null;
}
