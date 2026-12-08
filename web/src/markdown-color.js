// Render only this literal color notation. Markdown still escapes arbitrary HTML.
export function markdownColor(parser) {
  parser.inline.ruler.before('html_inline', 'text_color', (state, silent) => {
    const start = state.pos;
    if (!state.src.startsWith('<span style="color:', start)) return false;
    const tag = /^<span style="color:\s*(#[\da-f]{6})">/i.exec(state.src.slice(start, start + 36));
    if (!tag) return false;
    const contentStart = start + tag[0].length;
    const end = state.src.indexOf('</span>', contentStart);
    if (end < contentStart || end + 7 > state.posMax) return false;
    if (!silent) {
      const token = state.push('text_color_open', 'span', 1);
      token.attrSet('style', 'color:' + tag[1].toLowerCase());
      const limit = state.posMax;
      state.pos = contentStart; state.posMax = end;
      state.md.inline.tokenize(state);
      state.posMax = limit;
      state.push('text_color_close', 'span', -1);
    }
    state.pos = end + 7;
    return true;
  });
}
