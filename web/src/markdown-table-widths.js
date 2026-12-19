// Pipe tables have no width syntax. A comment immediately before a table
// preserves pixel widths without changing its cells in other Markdown readers.
export function markdownTableWidths(parser) {
  // Keep a normal Markdown image for readers that ignore size comments.
  parser.inline.ruler.before('html_inline','image_width',(state,silent)=>{
    if (silent || state.src[state.pos] !== '<' || state.pending) return false;
    const image = state.tokens.at(-1);
    if (image?.type !== 'image') return false;
    const match = /^<!-- image-width: (\d{1,5}) -->/.exec(state.src.slice(state.pos,state.pos+32));
    if (!match || Number(match[1]) < 1 || Number(match[1]) > 65535) return false;
    image.meta = {...image.meta, width:Number(match[1])};
    state.pos += match[0].length;
    return true;
  });
  parser.core.ruler.after('block','table_widths',state=>{
    if (!state.src.includes('column-widths:')) return;
    const tokens=state.tokens;
    for(let i=0;i+3<tokens.length;i++){
      const [paragraph,inline,close,table]=tokens.slice(i,i+4);
      if(paragraph.type!=='paragraph_open' || inline.type!=='inline' || close.type!=='paragraph_close' || table.type!=='table_open' || paragraph.map[1]!==table.map[0])continue;
      const marker=/^<!--\s*column-widths:\s*(\d+(?:[ \t]+\d+)*)\s*-->$/.exec(inline.content);
      if(!marker)continue;
      const widths=marker[1].trim().split(/\s+/).map(Number);
      if(!widths.some(Boolean)||widths.some(w=>!Number.isSafeInteger(w)||w>65535))continue;
      let j=i+4;while(j<tokens.length && tokens[j].type!=='tr_close')j++;
      if(tokens.slice(i+4,j).filter(t=>t.type==='th_open'||t.type==='td_open').length!==widths.length)continue;
      table.map[0]=paragraph.map[0];table.meta={...table.meta,widths};
      let col=0;
      for(j=i+4;j<tokens.length;j++){
        const token=tokens[j];
        if(token.type==='tr_open')col=0;
        if(token.type==='th_open'||token.type==='td_open')token.meta={...token.meta,colwidth:widths[col++]};
        if(token.type==='table_close'){token.meta={...token.meta,widths};break;}
      }
      tokens.splice(i,3);
    }
  });
  parser.renderer.rules.table_open=(tokens,i,opts,env,self)=>{
    const token=tokens[i], widths=token.meta?.widths;
    if(!widths)return self.renderToken(tokens,i,opts);
    const total=widths.reduce((sum,w)=>sum+(w||80),0);
    token.attrSet('style', widths.every(Boolean) ? 'width:'+total+'px' : 'min-width:'+total+'px;width:100%');
    const cols=widths.map(w=>'<col style="'+(w?'width:'+w+'px;':'')+'--print-column-width:'+((w||80)/total*100)+'%">').join('');
    return '<div class="markdown-sized-table">'+self.renderToken(tokens,i,opts)+'<colgroup>'+cols+'</colgroup>';
  };
  parser.renderer.rules.table_close=(tokens,i,opts,env,self)=>self.renderToken(tokens,i,opts)+(tokens[i].meta?.widths?'</div>':'');
}
