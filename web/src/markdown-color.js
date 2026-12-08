// Only the literal color forms written by the editor produce HTML.
export function markdownColor(parser) {
  parser.inline.ruler.before('html_inline','text_color',(state,silent)=>{
    const start=state.pos;
    if (state.src.charCodeAt(start)!==60) return false;
    const source=state.src.slice(start,Math.min(start+54,state.posMax));
    const color=/^<span style="color:\s*(#[\da-f]{6})">/i.exec(source);
    const tag=color || /^<mark style="background-color:\s*(#[\da-f]{6}(?:[\da-f]{2})?)">/i.exec(source);
    if (!tag) return false;
    const name=color?'span':'mark', type=color?'text_color':'highlight';
    const close='</'+name+'>', content=start+tag[0].length;
    const end=state.src.indexOf(close,content);
    if (end<content || end+close.length>state.posMax) return false;
    if (!silent) {
      const token=state.push(type+'_open',name,1);
      token.attrSet('style',(color?'color:':'background-color:')+tag[1].toLowerCase());
      const limit=state.posMax;state.pos=content;state.posMax=end;
      state.md.inline.tokenize(state);state.posMax=limit;
      state.push(type+'_close',name,-1);
    }
    state.pos=end+close.length;
    return true;
  });
}
