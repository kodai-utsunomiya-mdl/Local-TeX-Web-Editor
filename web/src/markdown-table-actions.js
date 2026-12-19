import {CellSelection, isInTable, selectedRect, moveTableColumn, moveTableRow} from 'prosemirror-tables';
import {markdownSchema, serializeMarkdown} from './markdown-rich-document.js';
import {swatches} from './markdown-swatches.js';
import {t} from './i18n.js';

export async function copyMarkdown(editor, text) {
  try {
    await editor.window.navigator.clipboard.writeText(text);
    const notice = editor.document.createElement('span');
    notice.className = 'rich-copy-notice';
    notice.setAttribute('role','status');
    notice.textContent = t('コピーしました');
    editor.tools.append(notice);
    editor.window.setTimeout(() => notice.remove(), 1400);
  } catch {
    editor.focus();
    editor.reportError(new Error(t('コピーできませんでした。選択したままキーボードでコピーしてください。')));
  }
}

// A rectangular selection can start below the header or right of the stub
// column. Export just its cells, with the applicable header flags.
export function selectedTableMarkdown(state) {
  const {table,top,bottom,left,right} = selectedRect(state);
  const rows = [];
  for (let r = top; r < bottom; r++) {
    const row = table.child(r);
    rows.push(row.copy(row.content.cutByIndex(left,right)));
  }
  const selected = table.type.create({
    hasHeader:top === 0 && table.attrs.hasHeader,
    hasHeaderColumn:left === 0 && table.attrs.hasHeaderColumn,
  },rows);
  return serializeMarkdown(markdownSchema.nodes.doc.create(null,selected));
}

export function createTableMenu(editor) {
  const doc = editor.document;
  const panel = doc.createElement('div');
  panel.className = 'rich-table-menu';
  panel.popover = 'auto';
  const trigger = makeButton('表の操作', () => {
    if (panel.matches(':popover-open')) { close(); return; }
    refresh();
    panel.showPopover();
    const rect = trigger.getBoundingClientRect();
    panel.style.left = Math.max(6,Math.min(rect.left,editor.window.innerWidth-panel.offsetWidth-8))+'px';
    panel.style.top = Math.max(6,Math.min(rect.bottom+6,editor.window.innerHeight-panel.offsetHeight-8))+'px';
  });
  trigger.className = 'rich-table-button rich-table-menu-trigger';
  trigger.setAttribute('aria-expanded','false');
  panel.addEventListener('toggle',() => trigger.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); editor.focus(); }
  });
  function close() { if (panel.matches(':popover-open')) panel.hidePopover(); }
  function makeButton(label, run) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.dataset.i18n = label;
    button.textContent = t(label);
    button.onmousedown = event => event.preventDefault();
    button.onclick = () => { if (editor.view.editable && isInTable(editor.view.state)) run(button); };
    return button;
  }
  const headers = [];
  for (const [attr,label] of [['hasHeader','先頭の行を見出しにする'],['hasHeaderColumn','先頭の列を見出しにする']]) {
    const wrap = doc.createElement('label'), field = doc.createElement('input'), text = doc.createElement('span');
    field.type = 'checkbox';
    text.dataset.i18n = label;
    text.textContent = t(label);
    wrap.append(field,text);
    panel.append(wrap);
    headers.push({attr,field});
    field.onchange = () => {
      const {state} = editor.view;
      if (!editor.view.editable || !isInTable(state)) return;
      const {tableStart} = selectedRect(state);
      editor.view.dispatch(state.tr.setNodeAttribute(tableStart-1,attr,field.checked).setMeta('richUserEvent','input.format'));
    };
  }
  function select(scope) {
    const {state} = editor.view;
    const {map,tableStart,top,left,bottom,right} = selectedRect(state);
    const first = (scope === 'row' ? top*map.width : 0) + (scope === 'column' ? left : 0);
    const lastRow = scope === 'row' ? bottom : map.height;
    const lastColumn = scope === 'column' ? right : map.width;
    const selection = CellSelection.create(state.doc,tableStart+map.map[first],tableStart+map.map[(lastRow-1)*map.width+lastColumn-1]);
    editor.view.dispatch(state.tr.setSelection(selection));
  }
  function dispatch(transaction) {
    editor.view.dispatch(transaction.setMeta('richUserEvent','input.format'));
  }
  function move(row, delta) {
    const {state} = editor.view;
    const rect = selectedRect(state);
    const from = row ? rect.top : rect.left;
    const moveAxis = row ? moveTableRow : moveTableColumn;
    moveAxis({from,to:from+delta})(state,dispatch);
    close(); editor.focus();
  }
  const moves = [];
  for (const [scope,label,copy,prev,next] of [
    ['row','行を選択','行をコピー','行を上へ移動','行を下へ移動'],
    ['column','列を選択','列をコピー','列を左へ移動','列を右へ移動'],
    ['table','表を選択','表をコピー'],
  ]) {
    const group = doc.createElement('div');
    group.className = 'rich-table-command-group';
    group.append(makeButton(label, () => { select(scope); close(); editor.focus(); }),
      makeButton(copy, () => { select(scope); copyMarkdown(editor,selectedTableMarkdown(editor.view.state)); close(); editor.focus(); }));
    if (prev) {
      const row = scope === 'row';
      for (const [delta,title] of [[-1,prev],[1,next]]) {
        const button = makeButton(title, () => move(row,delta));
        moves.push({row,delta,button});
        group.append(button);
      }
    }
    panel.append(group);
  }
  const label = doc.createElement('span');
  label.dataset.i18n = 'セルの背景色';
  label.textContent = t('セルの背景色');
  const colors = doc.createElement('div');
  colors.className = 'rich-cell-colors';
  for (const [key,,color] of [['背景色なし',null,null],...swatches]) {
    const button = makeButton(key, () => {
      const {state} = editor.view;
      const rect = selectedRect(state);
      const tr = state.tr;
      for (const offset of rect.map.cellsInRect(rect)) {
        const cell = rect.table.nodeAt(offset);
        if (cell.attrs.background !== color) tr.setNodeAttribute(rect.tableStart+offset,'background',color);
      }
      if (tr.docChanged) dispatch(tr);
      close(); editor.focus();
    });
    button.removeAttribute('data-i18n');
    button.title = t(key);
    button.dataset.i18nTitle = button.dataset.i18nAriaLabel = key;
    button.setAttribute('aria-label',button.title);
    button.textContent = color ? '' : '×';
    if (color) button.style.backgroundColor = color;
    colors.append(button);
  }
  panel.append(label,colors);
  function refresh() {
    const {table,map,left,right,top,bottom} = selectedRect(editor.view.state);
    for (const {attr,field} of headers) field.checked = table.attrs[attr];
    for (const {button,row,delta} of moves) {
      const start = row ? top : left, end = row ? bottom : right, limit = row ? map.height : map.width;
      button.disabled = end-start !== 1 || start+delta < 0 || start+delta >= limit;
    }
  }
  return {trigger,panel,refresh,close};
}
