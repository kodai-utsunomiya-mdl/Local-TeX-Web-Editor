// A pipe table always has a header row and cannot express row headers. Use
// standard table elements for the other layouts. Blank lines allow Markdown
// inside the cells on GitHub without enabling general HTML in the editor.
const plainCell = /^[\p{L}\p{M}\p{N} .,，．。、%°℃-]*$/u;

export function htmlTableSource(rows, alignments = [], headerRow = false, headerColumn = false, backgrounds = []) {
  const singleHeaderRow = headerRow && headerColumn && rows.length === 1;
  const lines = [singleHeaderRow ? '<table data-row-headers="true">' : '<table>', headerRow ? '<thead>' : '<tbody>'];
  rows.forEach((row,index) => {
    if (headerRow && index === 1) lines.push('</thead>','<tbody>');
    lines.push('<tr>');
    row.forEach((value,column) => {
      const scope = headerRow && index === 0 ? 'col' : headerColumn && column === 0 ? 'row' : '';
      const tag = scope ? 'th' : 'td';
      const align = alignments[column];
      const background = backgrounds[index]?.[column];
      const opening = '<' + tag + (scope ? ' scope="' + scope + '"' : '') +
        (['left','center','right'].includes(align) ? ' align="' + align + '"' : '') +
        (/^#[a-f0-9]{8}$/i.test(background) ? ' style="background-color:' + background + '"' : '') + '>';
      const closing = '</' + tag + '>';
      if (plainCell.test(value)) lines.push(opening+value+closing);
      else lines.push(opening,'',value,'',closing);
    });
    lines.push('</tr>');
  });
  lines.push(headerRow && rows.length === 1 ? '</thead>' : '</tbody>', '</table>');
  return lines.join('\n');
}

export function markdownHTMLTables(parser) {
  parser.block.ruler.before('table','html_table',(state,start,end,silent) => {
    if (state.sCount[start]-state.blkIndent >= 4) return false;
    const line = i => i < end ? state.src.slice(state.bMarks[i]+state.tShift[i],state.eMarks[i]).trim() : null;
    const startTag = line(start);
    if (startTag !== '<table>' && startTag !== '<table data-row-headers="true">') return false;
    let i = start+1, headerColumn = startTag.includes('data-row-headers');
    const headerRow = line(i) === '<thead>', rows = [];
    function readRow(head) {
      if (line(i++) !== '<tr>') return false;
      const cells = [];
      for (let tag; (tag = /^<(td|th)(?: scope="(row|col)")?(?: align="(left|center|right)")?(?: style="background-color:(#[a-fA-F0-9]{8})")?>(.*)$/.exec(line(i)));) {
        const [,name,scope,align,background,rest] = tag;
        const first = cells.length === 0;
        if (!head && first && rows.length === Number(headerRow)) headerColumn = scope === 'row';
        const expectedScope = head ? 'col' : first && headerColumn ? 'row' : undefined;
        if (scope !== expectedScope || name !== (scope ? 'th' : 'td')) return false;
        i++;
        const closing = '</' + name + '>';
        if (rest) {
          if (!rest.endsWith(closing)) return false;
          const content = rest.slice(0,-closing.length);
          if (!plainCell.test(content)) return false;
          cells.push({name,scope,align,background,content});
          continue;
        }
        while (line(i) === '') i++;
        let content = '';
        if (line(i) !== closing) {
          if (i >= end) return false;
          content = line(i++);
          while (line(i) === '') i++;
        }
        if (line(i++) !== closing) return false;
        cells.push({name,scope,align,background,content});
      }
      if (line(i++) !== '</tr>' || !cells.length || (rows.length && cells.length !== rows[0].length)) return false;
      rows.push(cells);
      return true;
    }
    if (headerRow) {
      i++;
      if (!readRow(true) || line(i++) !== '</thead>') return false;
    }
    const body = line(i) === '<tbody>';
    if (body) i++;
    while (line(i) === '<tr>') if (!readRow(false)) return false;
    if (body && line(i++) !== '</tbody>') return false;
    if (!rows.length || line(i++) !== '</table>') return false;
    if (silent) return true;
    const table = state.push('table_open','table',1);
    table.map = [start,i]; table.meta = {hasHeader:headerRow,hasHeaderColumn:headerColumn};
    let section = headerRow ? 'thead' : 'tbody';
    state.push(section+'_open',section,1);
    rows.forEach((row,index) => {
      if (headerRow && index === 1) {
        state.push('thead_close','thead',-1); section='tbody'; state.push('tbody_open','tbody',1);
      }
      state.push('tr_open','tr',1);
      for (const cell of row) {
        const open=state.push(cell.name+'_open',cell.name,1);
        if (cell.scope) open.attrSet('scope',cell.scope);
        if (cell.align) open.attrSet('style','text-align:'+cell.align);
        if (cell.background) {
          open.meta = {background:cell.background};
          open.attrSet('style', (cell.align ? 'text-align:'+cell.align+';' : '')+'background-color:'+cell.background);
        }
        const inline=state.push('inline','',0);
        inline.content=cell.content; inline.children=[];
        state.push(cell.name+'_close',cell.name,-1);
      }
      state.push('tr_close','tr',-1);
    });
    state.push(section+'_close',section,-1); state.push('table_close','table',-1);
    state.line=i;
    return true;
  },{alt:['paragraph','reference','blockquote']});
}
