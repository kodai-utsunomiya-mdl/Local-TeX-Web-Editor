import {loadFeature} from './feature-loader.js';
import {choiceFilter,matchesChoice} from './choice-filter.js';
import { t, getLanguage } from './i18n.js';
import { confirmOnEnter, createImportDialog, element, labelledInput, translated } from './import-dialog.js';

function eligibleFiles(project) {
  const files = project?.files || [];
  const texNames = new Set(files.filter(file => /\.tex$/i.test(file.path)).map(file => file.path.slice(0, -4).toLowerCase()));
  return files.filter(file => {
    if (file.size > 8 * 1024 * 1024) return false;
    if (file.kind === 'text') return true;
    if (/\.pdf$/i.test(file.path) && texNames.has(file.path.slice(0, -4).toLowerCase())) return false;
    return file.kind === 'image' || file.kind === 'pdf' || /\.eps$/i.test(file.path);
  });
}

export function createTemplateManager({ api, getProject, getRecentProjects = () => [], saveAll, openProject, getPreviewPDF = () => null, onError = () => {} }) {
  const ui = createImportDialog('template-dialog', 'テンプレート');
  ui.dialog.classList.add('template-dialog');
  let templates = [], selected = '', deleteReady = false, picker = null, captureRoot = '';
  const list = element('div', { class: 'template-list', id: 'template-list', role: 'listbox', 'aria-label': t('テンプレート'), 'data-i18n-aria-label': 'テンプレート' });
  const description = element('p', { class: 'dialog-description', id: 'template-description' });
  const parent = labelledInput('template-parent', '保存先のフォルダー');
  const browse = translated('button', 'フォルダーを選ぶ', { type: 'button', class: 'button' });
  const folderRow = element('div', { class: 'template-folder-row' }); folderRow.append(parent.input, browse); parent.group.append(folderRow);
  const name = labelledInput('template-project-name', '新しいプロジェクトのフォルダー名', 'input', { value: 'new-project', maxlength: '120' });
  const create = translated('button', '作成して開く', { type: 'button', class: 'button button-primary', id: 'template-create-project' });
  const cancel = translated('button', '閉じる', { type: 'button', class: 'button' });
  confirmOnEnter(create, [parent.input, name.input]);
  let emptyProject = false;
  let existingPath = '';
  const existing = element('div', {class:'template-existing', hidden:''});
  const existingName = element('code', {dir:'auto'});
  const openExisting = translated('button','このフォルダーを開く',{type:'button',class:'button',id:'template-open-existing'});
  existing.append(existingName,openExisting);
  function offerExisting(path) {
    existingPath = path;
    existingName.textContent = path;
    existing.hidden = !path;
  }
  for (const input of [name.input,parent.input]) input.addEventListener('input',() => {
    offerExisting(''); ui.clearError();
  });
  openExisting.onclick = () => ui.run(async () => {
    if (existingPath && await openProject(existingPath) !== false) ui.dialog.close();
  });
  ui.footer.append(cancel, create);
  cancel.onclick = () => ui.close();
  const userDetails = element('details', { class: 'template-section', id: 'template-manage' });
  userDetails.append(translated('summary', '選んだテンプレートを編集する'));
  const editName = labelledInput('template-edit-name', 'テンプレートの名前', 'input', { maxlength: '80' });
  const editDescription = labelledInput('template-edit-description', '説明 (省略可)', 'textarea', { rows: '2', maxlength: '1000' });
  const manuscriptLanguage = labelledInput('template-document-language','原稿の言語','select');
  for (const [value,key] of [['','指定なし'],['en','英語向け'],['ja','日本語向け']]) manuscriptLanguage.input.append(translated('option',key,{value}));
  const update = translated('button', '名前と説明を保存', { type: 'button', class: 'button', id: 'template-update' });
  const remove = translated('button', 'テンプレートを削除', { type: 'button', class: 'button button-stop', id: 'template-delete' });
  const deleteNote = translated('p', 'もう一度押すと，選んだテンプレートの登録を削除します．', { class: 'field-help', hidden: '' });
  const editActions = element('div', { class: 'template-actions' }); editActions.append(update, remove);
  const cover=labelledInput('template-cover','見本の PDF または画像','input',{type:'file',accept:'application/pdf,image/png,image/jpeg,image/webp'});
  const currentPDF=translated('button','表示中の PDF を見本に使う',{type:'button',class:'button'});
  userDetails.append(editName.group,editDescription.group,manuscriptLanguage.group, cover.group, currentPDF, editActions, deleteNote);
  async function storeCover(id,image) {
    await api('/api/templates/preview?id='+encodeURIComponent(id),{method:'PUT',binary:true,body:image,projectRoot:null});
    const previous=snapshots.get(id);if(previous)URL.revokeObjectURL(previous);snapshots.delete(id);
  }
  cover.input.onchange=()=>ui.run(async()=>{
    const file=cover.input.files?.[0], id=selected;if(!file)return;
    const jpg=file.type==='application/pdf' || /\.pdf$/i.test(file.name) ? await renderTemplatePage(file) : await coverImage(file);
    await storeCover(id,jpg);cover.input.value='';await load();
  });
  currentPDF.onclick=()=>ui.run(async()=>{
    const pdf=getPreviewPDF();if(!pdf)return;
    await storeCover(selected,await drawTemplatePage(pdf));await load();
  });

  const captureDetails = element('section', {id: 'template-capture'});
  const captureHelp = translated('p', '保存した原稿と，選んだ画像を登録します．生成した PDF，補助ファイル，編集履歴は含めません．1 個あたり 200 ファイル・合計 32 MiB，登録数は 20 個までです．', { class: 'field-help' });
  const captureName = labelledInput('template-capture-name', 'テンプレートの名前', 'input', { maxlength: '80' });
  const captureDescription = labelledInput('template-capture-description', '説明 (省略可)', 'textarea', { rows: '2', maxlength: '1000' });
  const captureFiles = element('div', { class: 'template-files', id: 'template-files' });
  const captureCount = element('p', { class: 'field-help', id: 'template-file-count', role: 'status' });
  const selectAll = translated('button', 'すべて選ぶ', { type: 'button', class: 'button button-small' });
  const selectNone = translated('button', '選択を解除する', { type: 'button', class: 'button button-small' });
  const fileActions = element('div', { class: 'template-actions' }); fileActions.append(selectAll, selectNone);
  const capture = translated('button', '保存してテンプレートに追加', { type: 'button', class: 'button', id: 'template-save-current' });
  const fileSearch=labelledInput('template-file-search','ファイル名・パスを検索','input',{type:'search'});
  const source = labelledInput('template-source','登録元のプロジェクト','select');
  const sourceBrowse = translated('button','別のフォルダーを選ぶ…',{type:'button',class:'button',id:'template-source-browse'});
  const sourceRow = element('div',{class:'template-folder-row'});
  sourceRow.append(source.input,sourceBrowse); source.group.append(sourceRow);
  const fields = element('div',{id:'template-capture-fields'});
  captureDetails.append(source.group,fields);
  fields.append(captureHelp, captureName.group, captureDescription.group, fileSearch.group, fileActions, captureCount, captureFiles, capture);
  const importSection = element('section', {id:'template-import'});
  const distribution = labelledInput('template-distribution', 'テンプレートのファイル (ZIP、tar.gz)', 'input', {
    type: 'file', accept: '.zip,.tar.gz,.tgz',
  });
  const importFields = element('div', {class:'template-import-fields', hidden:''});
  const archiveName = labelledInput('template-import-name', 'テンプレートの名前', 'input', {maxlength:'80'});
  const main = labelledInput('template-import-main', 'メインにする原稿', 'select');
  const mainSelect = main.input;
  const importMainSearch = choiceFilter(mainSelect);
  const review = element('p', {class:'field-help', role:'status'});
  const register = translated('button','テンプレートに登録',{type:'button',class:'button button-primary',id:'template-import-register'});
  importFields.append(archiveName.group,main.group,review,register);
  const folderImport=translated('button','展開済みのフォルダーを選ぶ…',{type:'button',class:'button',id:'template-import-folder'});
  const importOptions = element('div',{class:'template-import-options'});
  const chooseArchive = translated('button','ファイルを選ぶ…',{type:'button',class:'button'});
  chooseArchive.onclick = () => distribution.input.click();
  distribution.group.hidden = true;
  const chosenSource = element('p',{class:'field-help template-import-source',dir:'auto',role:'status',hidden:''});
  importOptions.append(chooseArchive,folderImport);
  importSection.append(
    translated('p','会議・学術誌・大学のサイトからダウンロードした LaTeX テンプレートを一覧に追加できます。次回からは見本の原稿や指定のスタイルを使って、新しいプロジェクトを作成できます。',{class:'template-import-intro'}),
    translated('p','ZIP または tar.gz を選んでください。すでに展開した場合は、原稿が入ったフォルダーを選びます。',{class:'field-help'}),
    distribution.group,importOptions,chosenSource,importFields);
  let importFile=null, archiveRequest=null;
  const archiveURL=source=>'/api/templates/from-zip?'+new URLSearchParams(source.folder?{folder:source.folder}:{filename:source.name});
  function requestDistribution(source,extra='',signal) {
    return api(archiveURL(source)+extra,{method:'POST',binary:!source.folder,body:source.folder?{}:source,projectRoot:null,signal,timeout:60000});
  }
  async function inspect(source) {
    archiveRequest?.abort();importFile=null;importFields.hidden=true;ui.clearError();
    chosenSource.hidden = !source;
    chosenSource.textContent = source?.folder || source?.name || '';
    if(!source)return;
    const controller=archiveRequest=new AbortController();
    try {
      const result=await requestDistribution(source,'',controller.signal);
      if(controller.signal.aborted)return;
      importFile=source;mainSelect.replaceChildren(...result.candidates.map(p=>new Option(p,p)));mainSelect.value=result.suggested;importMainSearch.reset();
      archiveName.input.value=source.name.replace(/(?:\.tar\.gz|\.tgz|\.zip)$/i,'').slice(0,80);
      review.textContent=t('{count} ファイル',{count:result.files.length})+
        (result.ignored?.length?' · '+t('対象外のファイル: {files}',{files:result.ignored.slice(0,8).join(', ')+(result.ignored.length>8?'…':'')}):'');
      importFields.hidden=false;
    }catch(error){if(!controller.signal.aborted)ui.showError(error);}
  }
  distribution.input.onchange = () => {
    const file = distribution.input.files?.[0];
    distribution.input.value = '';
    if (file) void ui.run(() => inspect(file));
  };
  folderImport.onclick=()=>ui.run(async()=>{
    const result=await api('/api/project/pick',{method:'POST',body:{},projectRoot:null,timeout:0});
    if(result.path){distribution.input.value='';await inspect({folder:result.path,name:result.path.split(/[\\/]/).filter(Boolean).pop()});}
  });
  register.onclick=()=>ui.run(async()=>{
    const file=importFile; if(!file)return;
    if(!archiveName.input.value.trim())throw new Error(t('テンプレートの名前を入力してください．'));
    const query=new URLSearchParams({register:'1',name:archiveName.input.value.trim(),main:mainSelect.value});
    const item=await requestDistribution(file,'&'+query);
    category.input.value='all';gallerySearch.input.value='';selected=item.id;await load();showPanel(catalog,true);distribution.input.value='';importFile=null;importFields.hidden=true;chosenSource.hidden=true;
  });
  const gallerySearch=labelledInput('template-search','テンプレートを検索','input',{type:'search'});
  const category = labelledInput('template-category', '種類', 'select');
  for (const [value, label] of [['all','すべて'],['venues','会議・ジャーナル'],['general','一般の文書'],['en','英語向け'],['ja','日本語向け'],['user','自分のテンプレート']]) {
    category.input.append(translated('option',label,{value}));
  }
  const filters = element('div',{class:'template-search-row'});
  filters.append(category.group,gallerySearch.group);
  category.input.addEventListener('change',renderList);
  const larger=translated('button','見本を大きく表示',{type:'button',class:'button button-small',id:'template-enlarge-preview'});
  const large=element('dialog',{class:'dialog template-large-preview'});
  const largeTitle=element('h2'), largeImage=element('img',{alt:''});
  const dismiss=translated('button','閉じる',{type:'button',class:'button'});dismiss.onclick=()=>large.close();
  const previewControls = element('div',{class:'template-preview-controls'});
  const previous = translated('button','前へ',{type:'button',class:'button button-small'});
  const next = translated('button','次へ',{type:'button',class:'button button-small'});
  previewControls.append(previous,next,dismiss);
  large.append(largeTitle,largeImage,previewControls);
  ui.dialog.append(large);
  const previews = () => galleryItems().filter(item => item.builtin || item.preview);
  function preview(model) {
    if (!model || !(model.builtin || model.preview)) return;
    selected = model.id;
    renderSelection();
    const items = previews();
    previous.disabled = selected === items[0]?.id;
    next.disabled = selected === items.at(-1)?.id;
    largeTitle.textContent = model.name;
    largeImage.removeAttribute('src');
    largeImage.hidden = false;
    largeImage.dataset.templatePreview = model.id;
    if (!large.open) large.showModal();
    if (model.builtin) largeImage.src = '/template-previews/'+encodeURIComponent(model.id)+'.webp';
    else void displayPreview(largeImage);
  }
  function step(delta) {
    const items = previews();
    preview(items[items.findIndex(item => item.id === selected)+delta]);
  }
  larger.onclick = () => preview(entry());
  previous.onclick = () => step(-1);
  next.onclick = () => step(1);
  large.onkeydown = event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  };
  large.onclose = () => {
    largeImage.removeAttribute('src');
    delete largeImage.dataset.templatePreview;
    list.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
  };
  const details = element('div', {class:'template-selection-details'});
  details.append(description, larger);
  const catalog = element('section', {id:'template-catalog'});
  catalog.append(filters,list,details,parent.group,name.group,userDetails);
  ui.dialog.insertBefore(existing,ui.footer);
  const tabs = element('div', {class:'template-tabs', role:'tablist', 'aria-labelledby':'template-dialog-title'});
  const panels = [catalog,captureDetails,importSection];
  const labels = ['テンプレートを使う','現在のプロジェクトから追加','ダウンロードした書式を追加'];
  const buttons = panels.map((panel,index) => {
    const id = panel.id + '-tab';
    panel.setAttribute('role','tabpanel');
    panel.setAttribute('aria-labelledby',id);
    const button = translated('button',labels[index],{type:'button',role:'tab',id,'aria-controls':panel.id});
    button.onclick = () => showPanel(panel);
    tabs.append(button);
    return button;
  });
  tabs.addEventListener('keydown', event => {
    const visible = buttons.filter(button => !button.hidden && !button.disabled);
    const index = visible.indexOf(event.target);
    if (index < 0 || !['ArrowRight','ArrowLeft','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length-1 :
      (index + (event.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length;
    visible[next].click();
    visible[next].focus();
  });
  ui.dialog.insertBefore(tabs,ui.body);
  ui.body.append(...panels);
  function showPanel(panel, focusTab = false) {
    panels.forEach((candidate,index) => {
      const active = candidate === panel;
      candidate.hidden = !active;
      buttons[index].tabIndex = active ? 0 : -1;
      buttons[index].setAttribute('aria-selected',String(active));
      if (active && focusTab) buttons[index].focus();
    });
    create.hidden = panel !== catalog;
    existing.hidden = panel !== catalog || !existingPath;
    ui.clearError();
    ui.body.scrollTop = 0;
    if (panel === captureDetails && captureRoot) renderChoices();
  }
  const snapshots=new Map();
  const pendingImages=new Map();
  const imageObserver=new IntersectionObserver(items=>{
    for(const item of items)if(item.isIntersecting){
      const img=item.target;imageObserver.unobserve(img);void displayPreview(img);
    }
  },{root:list});
  async function displayPreview(img){
    const id=img.dataset.templatePreview;
    if(!id || !ui.dialog.open || !img.isConnected)return;
    try{
      let url=snapshots.get(id);
      if(!url){
        let pending=pendingImages.get(id);
        if(!pending){
          const generation=previewGeneration;
          pending=(async()=>{
            const blob=await api('/api/templates/preview?id='+encodeURIComponent(id),{responseType:'blob',projectRoot:null});
            const image=blob.type==='application/pdf' ? await renderTemplatePage(blob) : blob;
            if(generation!==previewGeneration)return '';
            const objectURL=URL.createObjectURL(image);snapshots.set(id,objectURL);return objectURL;
          })().finally(()=>{if(pendingImages.get(id)===pending)pendingImages.delete(id);});
          pendingImages.set(id,pending);
        }
        url=await pending;
      }
      if (url && img.isConnected && img.dataset.templatePreview === id) img.src = url;
    } catch { if (img.dataset.templatePreview === id) img.hidden = true; }
  }
  let previewGeneration=0;
  ui.dialog.addEventListener('close',()=>{
    ++previewGeneration;archiveRequest?.abort();imageObserver.disconnect();pendingImages.clear();
    for(const url of snapshots.values())URL.revokeObjectURL(url);
    snapshots.clear();importFile=null;distribution.input.value='';importFields.hidden=true;
  });

  const entry = () => templates.find(item => item.id === selected);
  let candidates=[], shown=[], limit=150;
  const checkedPaths=new Set();
  const selectedPaths=()=>[...checkedPaths];
  gallerySearch.input.addEventListener('input',renderList);
  const isVenueTemplate = item => item.id.startsWith('venue-') || item.id === 'builtin-prl';
  const galleryItems = () => templates.filter(item => {
    const isVenue = isVenueTemplate(item);
    const kind = item.builtin ? (isVenue ? 'venues' : 'general') : 'user';
    return (category.input.value === 'all' || category.input.value === kind || category.input.value === item.documentLanguage)
      && matchesChoice(item.name + ' ' + item.description, gallerySearch.input.value);
  });
  function countFiles() {
    const paths = selectedPaths();
    captureCount.textContent = t('{count} 個のファイルを選択しています', { count: paths.length });
    capture.disabled = paths.length === 0 || paths.length > 200;
  }
  function renderSelection() {
    const item = entry();
    description.textContent = item ? `${item.description}\n${t('{count} ファイル', { count: item.fileCount })} · ${(item.bytes / 1024).toFixed(0)} KiB` : '';
    userDetails.hidden = !item || item.builtin;currentPDF.hidden=!getPreviewPDF();
    manuscriptLanguage.input.value = item?.documentLanguage || ''; editName.input.value = item?.name || ''; editDescription.input.value = item?.description || '';
    deleteReady = false; deleteNote.hidden = true;
    for (const button of list.querySelectorAll('[data-template-id]')) {
      const active = button.dataset.templateId === selected;
      button.classList.toggle('selected', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    }
    create.disabled = !item;larger.hidden=!item || !(item.builtin || item.preview);
  }
  function renderList() {
    imageObserver.disconnect();list.replaceChildren();
    const visible=galleryItems();
    if (!visible.some(item => item.id === selected)) selected=visible[0]?.id || '';
    for (const item of visible) {
      const button = element('button', { type: 'button', class: 'template-card', 'data-template-id': item.id, role: 'option' });
      if (item.builtin || item.preview) {
        const img=element('img',{class:'template-thumbnail',alt:'',decoding:'async',loading:'lazy'});
        if(item.builtin)img.src='/template-previews/'+encodeURIComponent(item.id)+'.webp';
        else {img.dataset.templatePreview=item.id;imageObserver.observe(img);}
        button.append(img);
      } else if(item.sourceSample) {
        const sample=element('pre',{class:'template-source-sample','aria-label':t('ソースの見本')});
        sample.textContent=item.sourceSample;button.append(sample);
      }
      button.append(element('strong', {}, item.name));
      if (!isVenueTemplate(item) && item.documentLanguage) button.append(translated('span',item.documentLanguage === 'ja' ? '日本語向け' : '英語向け',{class:'field-help'}));
      else if (!item.builtin) button.append(translated('span','自分のテンプレート',{class:'field-help'}));
      button.onclick = () => { selected = item.id; renderSelection(); };
      const card = element('div',{class:'template-choice',role:'presentation'});
      card.append(button);
      if (item.builtin || item.preview) {
        const zoom = element('button',{type:'button',class:'template-zoom',title:t('見本を大きく表示'),
          'aria-label':t('見本を大きく表示')+' · '+item.name});
        zoom.onclick = () => preview(item);
        button.ondblclick = () => preview(item);
        card.append(zoom);
      }
      list.append(card);
    }
    renderSelection();
  }
  list.addEventListener('keydown', event => {
    if (event.key === ' ' && !event.repeat && event.target.matches('.template-card') && !larger.hidden) {
      event.preventDefault();
      preview(entry());
      return;
    }
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const visible=galleryItems();
    let index = visible.findIndex(item => item.id === selected);
    if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = visible.length - 1;
    else index = Math.max(0, Math.min(visible.length - 1, index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1)));
    selected = visible[index]?.id || ''; renderSelection(); list.querySelector('[aria-selected="true"]')?.focus();
  });
  function renderFiles(project) {
    captureRoot=project?.root || '';
    fields.hidden=!project;
    checkedPaths.clear(); candidates=[];captureFiles.replaceChildren();fileSearch.input.value='';limit=150;
    if (!project) return;
    const files = eligibleFiles(project);
    candidates=files.map(file=>file.path);
    if(candidates.length<=200)for(const path of candidates)checkedPaths.add(path);
    captureName.input.value=project.root.split(/[\\\\/]/).filter(Boolean).pop()||'';
    captureDescription.input.value='';
    countFiles();
  }
  let sourceRequest;
  async function inspectSource(path) {
    sourceRequest?.abort(); renderFiles(null); ui.clearError();
    if (!path) return;
    const controller=sourceRequest=new AbortController();
    try {
      const project=await api('/api/templates/source',{method:'POST',body:{path},projectRoot:null,signal:controller.signal,timeout:0});
      if (controller.signal.aborted) return;
      renderFiles(project); renderChoices();
    } catch(error) { if (!controller.signal.aborted) ui.showError(error); }
  }
  source.input.onchange=()=>inspectSource(source.input.value);
  sourceBrowse.onclick=()=>ui.run(async()=>{
    const result=await api('/api/project/pick',{method:'POST',body:{},projectRoot:null,timeout:0});
    if (!result.path) return;
    if (![...source.input.options].some(o=>o.value===result.path)) source.input.add(new Option(result.path,result.path));
    source.input.value=result.path;
    await inspectSource(result.path);
  });
  ui.dialog.addEventListener('close',()=>sourceRequest?.abort());
  function renderChoices(){
    shown=candidates.filter(path=>matchesChoice(path,fileSearch.input.value));
    const fragment=document.createDocumentFragment();
    for(const path of shown.slice(0,limit)){
      const row=element('label',{class:'checkbox-field template-file'});
      const input=element('input',{type:'checkbox',value:path});input.checked=checkedPaths.has(path);
      row.append(input,element('span',{},path));fragment.append(row);
    }
    if(shown.length>limit){
      const more=translated('button','さらに表示',{type:'button',class:'button button-small'});
      more.onclick=()=>{limit+=150;renderChoices();};fragment.append(more);
    }
    if(!shown.length)fragment.append(translated('p','一致する候補がありません。',{class:'field-help'}));
    captureFiles.replaceChildren(fragment);
    selectAll.disabled=shown.length===0 || shown.length>200 || new Set([...checkedPaths,...shown]).size>200;
    selectNone.disabled=!shown.some(p=>checkedPaths.has(p));
    selectAll.textContent=t(fileSearch.input.value?'検索結果をすべて選択':'すべて選択');
    selectNone.textContent=t(fileSearch.input.value?'検索結果の選択を解除':'選択を解除');
  }
  fileSearch.input.addEventListener('input',()=>{limit=150;renderChoices();});
  captureFiles.addEventListener('change',event=>{
    const input=event.target;
    if(input.type!=='checkbox')return;
    if(input.checked)checkedPaths.add(input.value);else checkedPaths.delete(input.value);
    countFiles();selectNone.disabled=!shown.some(p=>checkedPaths.has(p));
    selectAll.disabled=shown.length>200 || new Set([...checkedPaths,...shown]).size>200;
  });
  selectAll.onclick=()=>{for(const p of shown)checkedPaths.add(p);renderChoices();countFiles();};
  selectNone.onclick=()=>{for(const p of shown)checkedPaths.delete(p);renderChoices();countFiles();};
  async function load() {
    const result = await api('/api/templates');
    templates = result.templates || []; renderList();
  }

  browse.onclick = async () => {
    if (picker) { picker.abort(); return; }
    picker = new AbortController();
    browse.textContent = t('フォルダーの選択を取り消す');
    ui.clearError();
    try {
      const result = await api('/api/project/pick', { method: 'POST', body: {}, timeout: 0, signal: picker.signal });
      if (result?.path) { parent.input.value = result.path; offerExisting(''); }
    } catch (error) { if (error.name !== 'AbortError') ui.showError(error); }
    finally { picker = null; browse.textContent = t('フォルダーを選ぶ'); }
  };
  ui.dialog.addEventListener('close', () => { picker?.abort(); });
  create.onclick = () => ui.run(async () => {
    if (picker) throw new Error(t('フォルダーの選択を終えてから作成してください．'));
    if (!emptyProject && !entry()) return false;
    if (!parent.input.value.trim() || !name.input.value.trim()) throw new Error(t('保存先と新しいフォルダー名を入力してください．'));
    let result;
    try {
      result = await api('/api/templates/create-project', {method:'POST', projectRoot:null, body:{id:emptyProject ? 'empty' : selected,parent:parent.input.value.trim(),name:name.input.value}, timeout:90000});
    } catch (error) {
      if (error.data?.existingPath) offerExisting(error.data.existingPath);
      throw error;
    }
    offerExisting(result.path);
    if (await openProject(result.path) !== false) ui.dialog.close();
  });
  capture.onclick = () => ui.run(async () => {
    const paths = selectedPaths();
    if (!paths.length || paths.length > 200) throw new Error(t('登録するファイルを 1〜200 個選んでください．'));
    if (!captureName.input.value.trim()) throw new Error(t('テンプレートの名前を入力してください．'));
    const sourceRoot = captureRoot;
    if (!sourceRoot) return;
    const fromHome = !source.group.hidden;
    if (!fromHome) await saveAll();
    const item = await api('/api/templates', { method: 'POST', body: { name: captureName.input.value.trim(), description: captureDescription.input.value, paths, ...(fromHome ? {sourceRoot} : {}) }, timeout: 30000, projectRoot: fromHome ? null : sourceRoot });
    const pdf=!fromHome && item.main && getPreviewPDF(); if(pdf)await storeCover(item.id,await drawTemplatePage(pdf));
    selected = item.id; category.input.value='all';gallerySearch.input.value='';await load(); showPanel(catalog,true);
  });
  update.onclick = () => ui.run(async () => {
    if (!entry() || entry().builtin) return;
    await api('/api/templates', { method: 'PATCH', body: { id: selected, name: editName.input.value.trim(), description: editDescription.input.value, documentLanguage:manuscriptLanguage.input.value }, timeout: 30000 });
    await load(); userDetails.open = false;
  });
  remove.onclick = () => {
    if (!deleteReady) { deleteReady = true; deleteNote.hidden = false; return; }
    ui.run(async () => {
      await api('/api/templates', { method: 'DELETE', body: { id: selected } });
      selected = ''; await load(); userDetails.open = false;
    });
  };
  async function open({empty = false} = {}) {
    emptyProject = empty;
    const heading = ui.dialog.querySelector('h2');
    heading.dataset.i18n = empty ? '空のプロジェクトを作成' : 'テンプレート';
    ui.dialog.classList.toggle('empty-project-dialog', empty);
    for (const item of [tabs, filters, list, details, userDetails]) item.hidden = empty;
    offerExisting('');
    importFields.hidden = chosenSource.hidden = true;
    distribution.input.value = '';
    importFile = null;
    const project=getProject();
    sourceRequest?.abort();
    source.group.hidden=!!project;
    const tabKey=project?'現在のプロジェクトから追加':'プロジェクトを選んで追加';
    buttons[1].dataset.i18n=tabKey;buttons[1].textContent=t(tabKey);
    source.input.replaceChildren(new Option(t('プロジェクトを選択'), ''));
    for (const recent of getRecentProjects()) {
      const path=typeof recent==='string'?recent:recent.path || recent.root;
      if (path) source.input.add(new Option(path,path));
    }
    const actionKey=project?'保存してテンプレートに追加':'テンプレートに登録';
    capture.dataset.i18n=actionKey;capture.textContent=t(actionKey);
    category.input.value='all';gallerySearch.input.value=''; renderFiles(project); userDetails.open = false; showPanel(catalog); ui.open();
    const root = getProject()?.root || '';
    parent.input.value = root ? root.replace(/[\\/][^\\/]+[\\/]?$/, '') : '';
    if (/^[A-Za-z]:$/.test(parent.input.value)) parent.input.value += '\\';
    if (root.startsWith('/') && !parent.input.value) parent.input.value = '/';
    name.input.value = getLanguage() === 'ja' ? '新しい原稿' : 'new-project';
    if (empty) {
      create.disabled = false;
      name.input.value = '';
      parent.input.focus();
      return;
    }
    await ui.run(load);
  }
  return { open, destroy() { picker?.abort(); ui.destroy(); } };
}

async function renderTemplatePage(blob) {
  const {pdfjs,pdfResourceOptions}=await loadFeature('pdf-runtime',()=>import('./pdf-runtime.js'));
  let resourceError;
  const task=pdfjs.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,
    ...pdfResourceOptions(error => { resourceError = error; })});
  try {
    const thumbnail = await drawTemplatePage(await task.promise);
    if (resourceError) throw resourceError;
    return thumbnail;
  } finally {await task.destroy();}
}
async function drawTemplatePage(doc){
  const page=await doc.getPage(1), natural=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min(400/natural.width,450/natural.height)});
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await page.render({canvas,viewport,background:'white'}).promise;return thumbnailBlob(canvas);
}
async function coverImage(file){
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(1,400/bitmap.width,450/bitmap.height);
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(bitmap.width*scale);canvas.height=Math.ceil(bitmap.height*scale);
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);return await thumbnailBlob(canvas);
  } finally {bitmap.close();}
}
function thumbnailBlob(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error(t('見本画像を読み取れません。'))),'image/jpeg',.87));}
