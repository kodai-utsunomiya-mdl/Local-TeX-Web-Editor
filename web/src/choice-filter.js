import {t} from './i18n.js';

export function matchesChoice(text, query){
  const value=text.normalize('NFKC').toLocaleLowerCase();
  return query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).every(word=>value.includes(word));
}
export function choiceFilter(select) {
  const doc = select.ownerDocument;
  const input = doc.createElement('input');
  input.type = 'search';
  input.className = 'choice-filter';
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.dataset.i18nAriaLabel = input.dataset.i18nPlaceholder = '候補を検索';
  const results = doc.createElement('div');
  results.className = 'choice-matches';
  results.id = select.id + '-matches';
  results.setAttribute('role','listbox');
  input.setAttribute('aria-controls',results.id);
  const fields = doc.createElement('div');
  fields.className = 'searchable-select';
  select.before(fields);
  fields.append(input,results,select);

  let options = [], matches = [], active = -1, visible = 0;
  function close() {
    results.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    results.replaceChildren();
    active = -1;
    visible = 0;
  }
  function appendMatches() {
    const end = Math.min(matches.length,visible+40);
    const fragment = doc.createDocumentFragment();
    for (; visible < end; visible++) {
      const row = doc.createElement('div');
      row.id = results.id + '-' + visible;
      row.setAttribute('role','option');
      row.setAttribute('aria-selected','false');
      row.dataset.index = String(visible);
      row.textContent = matches[visible].text;
      fragment.append(row);
    }
    results.append(fragment);
  }
  function filter() {
    close();
    const query = input.value.trim();
    if (!query || select.disabled) return;
    const words = query.normalize('NFKC').toLocaleLowerCase().split(/\s+/);
    matches = options.filter(option => !option.disabled && words.every(word => option.key.includes(word)));
    results.hidden = false;
    input.setAttribute('aria-expanded','true');
    if (!matches.length) {
      const empty = doc.createElement('div');
      empty.setAttribute('role','status');
      empty.textContent = t('一致する候補がありません。');
      results.append(empty);
    } else appendMatches();
  }
  function highlight(index) {
    if (index < 0 || index >= matches.length) return;
    if (active >= 0) results.children[active]?.setAttribute('aria-selected','false');
    while (index >= visible) appendMatches();
    active = index;
    const row = results.children[active];
    row.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',row.id);
    row.scrollIntoView({block:'nearest'});
  }
  function choose(index) {
    const option = matches[index];
    if (!option || select.disabled) return;
    select.value = option.value;
    input.value = '';
    close();
    select.dispatchEvent(new Event('change',{bubbles:true}));
    select.focus({preventScroll:true});
  }
  input.addEventListener('input',filter);
  input.addEventListener('focus',filter);
  input.addEventListener('keydown',event => {
    if (event.isComposing || event.keyCode === 229 || results.hidden) return;
    if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); close(); return;}
    if (!matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      highlight(event.key === 'ArrowDown' ? Math.min(active+1,matches.length-1) : Math.max(0,active-1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(active >= 0 ? active : 0);
    }
  });
  results.addEventListener('mousedown',event => event.preventDefault());
  results.addEventListener('click',event => {
    const row = event.target.closest('[role="option"]');
    if (row) choose(Number(row.dataset.index));
  });
  results.addEventListener('scroll',() => {
    if (!results.hidden && visible < matches.length && results.scrollHeight-results.scrollTop-results.clientHeight < 48) appendMatches();
  });
  fields.addEventListener('focusout',event => {if (!fields.contains(event.relatedTarget)) close();});
  select.addEventListener('focus',close);
  function reset() {
    close();
    options = [...select.options].map(o => ({text:o.textContent,value:o.value,disabled:o.disabled,key:o.textContent.normalize('NFKC').toLocaleLowerCase()}));
    input.value = '';
    input.hidden = options.length < 12;
    input.placeholder = t('候補を検索');
    input.setAttribute('aria-label',input.placeholder);
    results.setAttribute('aria-label',input.placeholder);
  }
  reset();
  return {reset,input};
}
