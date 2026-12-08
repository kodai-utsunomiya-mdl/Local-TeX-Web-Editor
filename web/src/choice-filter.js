import {t} from './i18n.js';

export function matchesChoice(text, query){
  const value=text.normalize('NFKC').toLocaleLowerCase();
  return query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).every(word=>value.includes(word));
}
export function choiceFilter(select){
  const input=select.ownerDocument.createElement('input');
  input.type='search';input.className='choice-filter';input.hidden=true;
  input.setAttribute('aria-controls',select.id); input.dataset.i18nAriaLabel='候補を検索';input.dataset.i18nPlaceholder='候補を検索';
  input.setAttribute('aria-label',t('候補を検索'));input.placeholder=t('候補を検索');
  const fields = select.ownerDocument.createElement('div');
  fields.className = 'searchable-select';
  select.before(fields);
  fields.append(input,select);
  let options=[];
  function filter(){
    const current=select.value, chosen=options.find(o=>o.value===current);
    const matches=options.filter(o=>matchesChoice(o.textContent,input.value));
    // Filtering a list must never silently select another document.
    select.replaceChildren(...(chosen && !matches.includes(chosen)?[chosen,...matches]:matches));
    if(chosen) select.value=current;
    return matches;
  }
  input.addEventListener('input',filter);
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      event.preventDefault();const matches=filter();
      if(matches.length===1){select.value=matches[0].value;select.dispatchEvent(new Event('change',{bubbles:true}));}
      select.focus();
    }
  });
  function reset(){
    options=[...select.options]; input.value='';input.hidden=options.length<12;
    input.placeholder=t('候補を検索');input.setAttribute('aria-label',input.placeholder);
  }
  reset();return {reset,input};
}
