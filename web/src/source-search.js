import { t, onLanguageChange } from './i18n.js';
import { Prec } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { shortcutModifier } from './platform-keys.js';
import {
  search, SearchQuery, getSearchQuery, setSearchQuery, openSearchPanel,
  closeSearchPanel, findNext, findPrevious, replaceNext, replaceAll,
} from '@codemirror/search';

const normalise = text => String(text || '').replace(/\r\n?/g, '\n');

export function sourceQuery(searchText, options = {}) {
  return new SearchQuery({
    ...options,
    search: normalise(searchText),
    replace: normalise(options.replace),
    literal: true,
  });
}

export function openSourceSearchPanel(view) {
  const selection = view.state.selection.main;
  const selected = !selection.empty && selection.to - selection.from <= 100_000
    ? view.state.sliceDoc(selection.from, selection.to) : null;
  openSearchPanel(view);
  if (selected !== null) {
    const current = getSearchQuery(view.state);
    view.dispatch({ effects: setSearchQuery.of(sourceQuery(selected, {
      caseSensitive: current.caseSensitive, wholeWord: current.wholeWord,
      replace: current.replace, regexp: false,
    })) });
  }
  return true;
}

export function sourceSearch() {
  return [
    search({ top: true, literal: true, createPanel: view => new SourceSearchPanel(view) }),
    Prec.high(keymap.of([{ key: 'Mod-f', run: openSourceSearchPanel, scope: 'editor search-panel' }])),
  ];
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

class SourceSearchPanel {
  constructor(view) {
    this.view = view;
    this.query = getSearchQuery(view.state);
    this.timer = null;
    this.matches = [];
    this.truncated = false;
    this.dom = element('div', 'source-search');
    this.dom.setAttribute('aria-label', t("原稿の検索と置換"));
    this.dom.addEventListener('keydown', event => this.keydown(event));

    const textArea = (name, label) => {
      const field = element('textarea', 'cm-textfield source-search-field');
      field.name = name;
      field.rows = 1;
      field.placeholder = label;
      field.setAttribute('aria-label', label);
      field.dataset.testid = name === 'search' ? 'source-search-input' : 'source-replace-input';
      field.spellcheck = false;
      field.setAttribute('autocapitalize', 'off');
      field.setAttribute('autocomplete', 'off');
      field.addEventListener('input', () => { if (name === 'search') this.revealMatch = true; this.commit(); });
      return field;
    };
    const button = (name, label, command, title = label) => {
      const node = element('button', 'cm-button', label);
      node.type = 'button'; node.name = name; node.title = title;
      node.setAttribute('aria-label', title);
      node.dataset.testid = `source-search-${name}`;
      node.addEventListener('click', () => {
        this.commit();
        command(view);
        if (name === 'previous' || name === 'next') this.searchField.focus({preventScroll:true});
      });
      return node;
    };

    this.searchField = textArea('search', t("検索する文字列"));
    this.searchField.setAttribute('main-field', 'true');
    this.searchField.setAttribute('aria-describedby', 'source-search-help');
    this.nextButton = button('next', '↓', findNext, t("次の一致箇所へ (Enter)"));
    this.previousButton = button('previous', '↑', findPrevious, t("前の一致箇所へ (Shift + Enter)"));
    this.count = element('span', 'source-search-count');
    this.count.setAttribute('role', 'status');
    this.count.dataset.testid = 'source-search-count';
    const close = button('close', '×', closeSearchPanel, t("検索を閉じる (Esc)"));
    const first = element('div', 'source-search-row');
    first.append(this.searchField, this.count, this.previousButton, this.nextButton, close);

    const options = element('div', 'source-search-options');
    const checkbox = (name, label) => {
      const wrapper = element('label');
      const input = element('input'); input.type = 'checkbox'; input.name = name;
      input.addEventListener('change', () => this.commit());
      wrapper.append(input, document.createTextNode(label)); options.append(wrapper);
      return input;
    };
    this.caseField = checkbox('case', t("大文字と小文字を区別"));
    this.regexpField = checkbox('regexp', t("正規表現"));
    this.wordField = checkbox('word', t("単語単位"));
    const help = element('span', 'source-search-help', t("{value0} + Enter で改行", { value0: shortcutModifier }));
    help.id = 'source-search-help'; options.append(help);

    this.replaceField = textArea('replace', t("置換後の文字列"));
    this.replaceButton = button('replace', t("置換"), replaceNext);
    this.replaceAllButton = button('replace-all', t("すべて置換"), replaceAll);
    const second = element('div', 'source-search-row source-replace-row');
    second.append(this.replaceField, this.replaceButton, this.replaceAllButton);
    this.results = element('div','source-search-matches');
    this.dom.append(first, options, second,this.results);
    this.setQuery(this.query);
    this.refreshMatches();
    this.unsubscribeLanguage = onLanguageChange(() => this.refreshLanguage());
  }

  refreshLanguage() {
    this.dom.setAttribute('aria-label', t('原稿の検索と置換'));
    for (const [field, key] of [[this.searchField, '検索する文字列'], [this.replaceField, '置換後の文字列']]) {
      field.placeholder = t(key); field.setAttribute('aria-label', t(key));
    }
    for (const [name, key] of [['next', '次の一致箇所へ (Enter)'], ['previous', '前の一致箇所へ (Shift + Enter)'], ['close', '検索を閉じる (Esc)'], ['replace', '置換'], ['replace-all', 'すべて置換']]) {
      const button = this.dom.querySelector(`button[name="${name}"]`);
      button.title = t(key); button.setAttribute('aria-label', t(key));
      if (name.startsWith('replace')) button.textContent = t(key);
    }
    for (const [field, key] of [[this.caseField, '大文字と小文字を区別'], [this.regexpField, '正規表現'], [this.wordField, '単語単位']]) field.nextSibling.textContent = t(key);
    this.dom.querySelector('.source-search-help').textContent = t('{value0} + Enter で改行', { value0: shortcutModifier });
    this.updateControls();
  }

  commit() {
    this.resizeFields();
    const query = sourceQuery(this.searchField.value, {
      replace: this.replaceField.value, caseSensitive: this.caseField.checked,
      regexp: this.regexpField.checked, wholeWord: this.wordField.checked,
    });
    if (!query.eq(this.query) || !this.query.literal) {
      this.query = query;
      this.view.dispatch({ effects: setSearchQuery.of(query) });
    }
  }

  setQuery(query) {
    this.query = query;
    this.searchField.value = query.search;
    this.replaceField.value = query.replace;
    this.caseField.checked = query.caseSensitive;
    this.regexpField.checked = query.regexp;
    this.wordField.checked = query.wholeWord;
    this.resizeFields();
  }

  resizeFields() {
    for (const field of [this.searchField, this.replaceField]) {
      field.rows = Math.max(1, Math.min(6, field.value.split('\n').length));
    }
    this.view.requestMeasure();
  }

  refreshMatches() {
    clearTimeout(this.timer);
    this.matches = [];
    this.truncated = false;
    if (this.query.valid) {
      const cursor = this.query.getCursor(this.view.state);
      while (!cursor.next().done) {
        if (this.matches.length === 10_000) { this.truncated = true; break; }
        this.matches.push({ from: cursor.value.from, to: cursor.value.to });
      }
    }
    this.resultStart = -1;
    const anchor=this.view.state.selection.main.from;
    this.updateControls();
    if (this.revealMatch && this.matches.length && document.activeElement === this.searchField) {
      const match=this.matches.find(item=>item.to>=anchor) || this.matches[0];
      this.view.dispatch({effects:EditorView.scrollIntoView(match.from,{y:'nearest'})});
    }
    this.revealMatch=false;
  }

  renderResults(start) {
    this.resultStart = start;
    this.results.replaceChildren();
    this.results.scrollTop = 0;
    const doc=this.view.state.doc;
    for (const match of this.matches.slice(start,start+12)) {
      const line=doc.lineAt(match.from), start=Math.max(line.from,match.from-30);
      const result=element('button','source-search-match');
      result.type='button';
      const hit=element('mark','',doc.sliceString(match.from,Math.min(match.to,match.from+72),' '));
      result.append(element('span','source-search-line',String(line.number)),doc.sliceString(start,match.from),hit,
        doc.sliceString(match.to,Math.min(doc.length,match.to+45), ' ').trimEnd());
      result.addEventListener('mousedown',event=>event.preventDefault());
      result.addEventListener('click',()=>{this.view.dispatch({selection:{anchor:match.from,head:match.to},scrollIntoView:true});this.searchField.focus();});
      this.results.append(result);
    }
  }

  showCurrentResult(index) {
    const start = Math.floor(Math.max(0,index)/12)*12;
    if (start !== this.resultStart) this.renderResults(start);
    const row = this.results.children[index-start];
    if (row === this.currentRow) return;
    this.currentRow?.removeAttribute('aria-current');
    this.currentRow = row;
    if (!row) return;
    row.setAttribute('aria-current','true');
    this.view.requestMeasure({
      key:this,
      read:() => {
        const bounds = this.results.getBoundingClientRect(), rect = row.getBoundingClientRect();
        return Math.min(0,rect.top - bounds.top) || Math.max(0,rect.bottom - bounds.bottom);
      },
      write:delta => {
        if (row === this.currentRow && delta) this.results.scrollTop += delta;
      },
    });
  }

  updateControls() {
    const selection = this.view.state.selection.main;
    const index = this.matches.findIndex(match => match.from === selection.from && match.to === selection.to);
    this.showCurrentResult(index);
    const total = `${this.matches.length}${this.truncated ? '+' : ''}`;
    this.count.textContent = !this.query.search ? '' : !this.query.valid ? t("正規表現を確認") : index < 0 ? t("{value0} 件", { value0: total }) : `${index + 1} / ${total}`;
    this.searchField.setAttribute('aria-invalid', String(!!this.query.search && !this.query.valid));
    this.nextButton.disabled = this.previousButton.disabled = !this.query.valid;
    this.replaceButton.disabled = this.replaceAllButton.disabled = !this.query.valid || this.view.state.readOnly;
    this.replaceField.disabled = this.view.state.readOnly;
  }

  keydown(event) {
    if (event.isComposing || this.view.composing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      closeSearchPanel(this.view);
      return;
    }
    const isField = event.target === this.searchField || event.target === this.replaceField;
    if (event.key === 'Enter' && isField) {
      event.preventDefault(); event.stopPropagation();
      if (event.ctrlKey || event.metaKey || event.altKey) {
        const field = event.target;
        field.setRangeText('\n', field.selectionStart, field.selectionEnd, 'end');
        this.commit();
      } else {
        this.commit();
        (event.target === this.replaceField ? replaceNext : event.shiftKey ? findPrevious : findNext)(this.view);
      }
      return;
    }
    if (runScopeHandlers(this.view, event, 'search-panel')) event.preventDefault();
  }

  update(update) {
    let queryChanged = false;
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (effect.is(setSearchQuery)) {
          queryChanged = true;
          if (!effect.value.eq(this.query)) this.setQuery(effect.value);
        }
      }
    }
    if (update.docChanged || queryChanged) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.refreshMatches(), 40);
    }
    this.updateControls();
  }

  mount() { this.searchField.focus(); this.searchField.select(); }
  destroy() { clearTimeout(this.timer); this.unsubscribeLanguage?.(); }
  get top() { return true; }
  get pos() { return 80; }
}
