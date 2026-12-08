export function createSettingsNavigation(dialog, onChange) {
  const tabs = [...dialog.querySelectorAll('#settings-sections [role=tab]')];
  const scroll = dialog.querySelector('.settings-scroll');
  const list = dialog.querySelector('#settings-sections');
  const compact = matchMedia('(max-width: 640px)');
  const orientation = () => list.setAttribute('aria-orientation',compact.matches?'horizontal':'vertical');
  compact.addEventListener('change',orientation);
  orientation();
  let selected = 'editor';
  function select(key,focus=false) {
    const target = tabs.find(tab=>tab.id==='settings-tab-'+key) || tabs[0];
    selected = target.id.slice('settings-tab-'.length);
    for (const tab of tabs) {
      const active = tab === target;
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
    scroll.scrollTop=0;
    if (focus) target.focus();
    onChange(selected);
  }
  for (const [index,tab] of tabs.entries()) {
    tab.addEventListener('click',()=>select(tab.id.slice('settings-tab-'.length)));
    tab.addEventListener('keydown',event=>{
      const delta = {ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
      if (!delta && event.key!=='Home' && event.key!=='End') return;
      event.preventDefault();
      const next = event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+delta+tabs.length)%tabs.length;
      select(tabs[next].id.slice('settings-tab-'.length),true);
    });
  }
  dialog.addEventListener('invalid',event=>{
    const panel=event.target.closest('[role=tabpanel]');
    if(panel?.hidden) select(panel.id.slice('settings-panel-'.length));
  },true);
  return {select,get selected(){return selected;}};
}
