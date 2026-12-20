import {EditorView as SearchView} from '@codemirror/view';
import {EditorState as SearchState} from '@codemirror/state';
import {searchPanelOpen, getSearchQuery} from '@codemirror/search';
import {t} from './i18n.js';
import {Plugin, PluginKey, TextSelection} from 'prosemirror-state';
import {Decoration, DecorationSet} from 'prosemirror-view';
import {sourceSearch, openSourceSearchPanel} from './source-search.js';

const matches = new PluginKey('visualFind');
export function visualMatches() {
  return new Plugin({
    key:matches,
    state:{
      init:() => DecorationSet.empty,
      apply(tr, before) {
        return tr.getMeta(matches) ?? (tr.docChanged ? DecorationSet.empty : before);
      },
    },
    props:{decorations:state => matches.getState(state)},
  });
}

// Only build this index when Find is open. A text block uses the same offsets
// as ProseMirror, even when its text crosses several emphasis or link marks.
function visibleText(doc) {
  const blocks = [];
  let text = '';
  doc.descendants((node,pos) => {
    if (!node.isTextblock) return;
    if (blocks.length) text += '\n';
    const from = text.length;
    text += node.textBetween(0,node.content.size,'',child => child.type.name === 'hard_break' ? '\n' : '\uFFFC');
    blocks.push({from,to:text.length,start:pos+1,end:pos+1+node.content.size});
    return false;
  });
  function locate(value,key) {
    let lo = 0, hi = blocks.length;
    while (lo < hi) {
      const mid = (lo+hi) >> 1;
      if (blocks[mid][key] > value) hi = mid;
      else lo = mid+1;
    }
    return blocks[Math.max(0,lo-1)];
  }
  return {
    text, blocks,
    position(offset) {
      const block = locate(offset,'from');
      return block ? block.start + Math.min(block.to,offset) - block.from : 0;
    },
    offset(pos) {
      const block = locate(pos,'start');
      return block ? block.from + Math.max(0,Math.min(pos,block.end)-block.start) : 0;
    },
  };
}

export class VisualFind {
  constructor(editor) {
    this.editor = editor;
    this.host = editor.document.createElement('div');
    this.host.className = 'editor-host rich-find';
    editor.host.before(this.host);
    this.index = visibleText(editor.view.state.doc);
    const {anchor,head} = editor.view.state.selection;
    this.search = new SearchView({
      parent:this.host,
      state:SearchState.create({
        doc:this.index.text,
        selection:{anchor:this.index.offset(anchor),head:this.index.offset(head)},
        extensions:[sourceSearch(),SearchState.readOnly.of(editor.readOnly)],
      }),
      dispatchTransactions:(transactions,view) => {
        view.update(transactions);
        if (!searchPanelOpen(view.state)) {
          queueMicrotask(() => {
            if (editor.find === this) { this.close(); editor.focus(); }
          });
          return;
        }
        if (this.syncing) return;
        for (const tr of transactions) {
          if (tr.docChanged) this.replace(tr);
          if (tr.selection) this.reveal(view.state.selection.main);
        }
        this.schedule();
      },
    });
    this.open();
  }
  open() {
    openSourceSearchPanel(this.search);
    this.schedule();
  }
  reveal({from,to}) {
    const view = this.editor.view;
    if (!this.index.blocks.length) return;
    const selection = TextSelection.between(view.state.doc.resolve(this.index.position(from)),view.state.doc.resolve(this.index.position(to)));
    view.dispatch(view.state.tr.setSelection(selection));
    this.scrollToMatch(selection);
  }
  scrollToMatch(selection) {
    // ProseMirror skips scrolling when focus belongs to the search field.
    // Measure after the result list and decorations have taken their space.
    const {window,host,view} = this.editor;
    window.cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = window.requestAnimationFrame(() => {
      if (this.editor.destroyed || !host.isConnected || !selection.eq(view.state.selection)) return;
      const start = view.coordsAtPos(selection.from);
      const end = view.coordsAtPos(selection.to,-1);
      const box = host.getBoundingClientRect();
      const height = end.bottom - start.top;
      if (start.top < box.top + 8 || end.bottom > box.top + host.clientHeight - 8) {
        host.scrollTop += start.top - box.top - Math.max(8,(host.clientHeight - height) / 2);
      }
      // A wide table or code block may also have its own horizontal scrollbar.
      const {node} = view.domAtPos(selection.from);
      let x = start.left;
      for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(window.getComputedStyle(el).overflowX)) {
          const left = el.getBoundingClientRect().left, before = el.scrollLeft;
          if (x < left + 4 || x + Math.max(0,end.right - start.left) > left + el.clientWidth - 4) {
            el.scrollLeft += x - left - Math.max(8,(el.clientWidth - Math.max(0,end.right - start.left)) / 2);
            x -= el.scrollLeft - before;
          }
        }
        if (el === host) break;
      }
    });
  }
  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.highlight(), 45);
  }
  highlight() {
    const query = getSearchQuery(this.search.state);
    const view = this.editor.view, ranges = [];
    if (query.valid && this.index.blocks.length) {
      const cursor = query.getCursor(this.search.state);
      const selection = this.search.state.selection.main;
      let first, selected = false;
      while (!cursor.next().done && ranges.length < 10000) {
        const {from,to} = cursor.value;
        if (from === to) continue;
        first ??= {from,to};
        const current = from === selection.from && to === selection.to;
        selected ||= current;
        ranges.push(Decoration.inline(this.index.position(from),this.index.position(to),
          {class:current ? 'rich-find-hit current' : 'rich-find-hit'}));
      }
      if (first && !selected && this.host.contains(this.editor.document.activeElement)) {
        this.reveal(first);
      } else if (selected && this.host.contains(this.editor.document.activeElement)) {
        this.scrollToMatch(view.state.selection);
      }
    }
    view.dispatch(view.state.tr.setMeta(matches,DecorationSet.create(view.state.doc,ranges)));
  }
  replace(change) {
    const view = this.editor.view;
    if (!view.editable) { this.refresh(); return; }
    const tr = view.state.tr;
    let invalid = false;
    change.changes.iterChanges((from,to,_a,_b,value) => {
      const start = tr.mapping.map(this.index.position(from));
      const end = tr.mapping.map(this.index.position(to));
      const a = tr.doc.resolve(start), b = tr.doc.resolve(end);
      if (!this.index.blocks.length || this.index.text.slice(from,to).includes('\uFFFC') ||
          (!a.sameParent(b) && (a.depth !== 1 || b.depth !== 1))) {
        invalid = true;
        return;
      }
      const marks = a.nodeAfter?.marks || a.marks();
      const lines = value.toString().split('\n');
      if (lines[0]) tr.replaceWith(start,end,view.state.schema.text(lines[0], marks));
      else tr.delete(start,end);
      let pos = start + lines[0].length;
      for (const line of lines.slice(1)) {
        if (a.parent.type.spec.code) tr.insertText('\n',pos,pos);
        else tr.insert(pos,view.state.schema.nodes.hard_break.create());
        pos++;
        if (line) tr.insert(pos,view.state.schema.text(line,marks));
        pos += line.length;
      }
    },true);
    if (invalid) {
      this.refresh();
      this.editor.reportError(new Error(t('画像や数式、表のセルをまたぐ置換はソース編集で行ってください。')));
    } else if (tr.docChanged) {
      view.dispatch(tr.setMeta('richUserEvent','input.format'));
    }
  }
  refresh() {
    this.index = visibleText(this.editor.view.state.doc);
    const doc = this.search.state.doc;
    if (doc.toString() !== this.index.text) {
      this.syncing = true;
      try { this.search.dispatch({changes:{from:0,to:doc.length,insert:this.index.text}}); }
      finally { this.syncing = false; }
    }
    this.schedule();
  }
  close() {
    clearTimeout(this.timer);
    this.editor.window.cancelAnimationFrame(this.scrollFrame);
    this.editor.find = null;
    this.search.destroy();
    this.host.remove();
    const view = this.editor.view;
    if (!this.editor.destroyed) view.dispatch(view.state.tr.setMeta(matches,DecorationSet.empty));
  }
}
