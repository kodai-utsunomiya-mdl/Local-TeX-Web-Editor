const installActions = new WeakMap();
export function initialInstallAction(container) {
  const section = container.querySelector('.tex-missing-selection');
  return section && installActions.get(section);
}

export function missingTeXFeatures(info, requiredPrograms = []) {
  const programs = new Map((info?.programs || []).map(program => [program.name,program]));
  const engines = ['pdflatex','lualatex','xelatex','uplatex','platex'];
  const required = new Set(['latexmk','synctex',...requiredPrograms]);
  if (engines.every(name => programs.get(name)?.available === false) && !engines.some(name=>required.has(name))) required.add('pdflatex');
  const purposes = {
    latexmk:['TeX 原稿のコンパイル','Compile TeX documents'],synctex:['原稿と PDF の対応箇所へ移動','Jump between source and PDF'],
    pdflatex:['pdfLaTeX での組版','Typeset with pdfLaTeX'],
  };
  const rows = [];
  for (const name of required) {
    const program = programs.get(name);
    if (!program || program.available) continue;
    const [ja,en] = purposes[name] || ['この原稿の組版で使用','Used by this document'];
    const id = name==='synctex'?'SyncTeX':name==='pdflatex'?'pdfLaTeX':name;
    const packages=program.packages?.length?program.packages:[name];
    rows.push({id,ja,en,recommended:true,packages,repair:packages});
  }
  return rows;
}

export function renderMissingSelection({language, rows, excluded, home, target, busy, loading, canInstall, install, openManager, element}) {
  if (!rows.length) return null;
  const ja=language==='ja';
  const group=element('fieldset',undefined,'tex-missing-selection');
  group.append(element('legend',ja?'TeX 原稿の編集に必要なツール':'Tools for editing TeX documents'));
  const choices=element('div',undefined,'tex-missing-choices');
  const single=rows.length===1;
  const caption=single?(ja?rows[0].id+' をインストール':'Install '+rows[0].id):(ja?'選んだ項目をインストール':'Install selected components');
  const button=element('button',caption,'button button-primary');
  button.type='button';button.dataset.testid=home?'install-selected-tex-tools':'settings-install-selected-tex-tools';
  function refresh(){button.disabled=busy || loading || !canInstall || rows.every(row=>excluded.has(row.id));}
  for (const row of rows) {
    const label=element('label',undefined,'tex-missing-choice');
    const check=element('input');check.type='checkbox';check.checked=!excluded.has(row.id);check.value=row.id;
    check.disabled=busy;check.onchange=()=>{if(check.checked)excluded.delete(row.id);else excluded.add(row.id);refresh();};
    const name=row.id;
    const caption=element('span');
    const suffix=row.recommended ? (ja?' (推奨)':' (recommended)') : '';
    caption.append(element('strong', name+suffix),element('small',ja?row.ja:row.en));
    label.append(check);
    label.append(caption);choices.append(label);
  }
  group.append(choices,element('p',(ja?'追加先: ':'Install in: ')+target,'tex-package-location'));
  if (loading) group.append(element('p',ja?'インストール済みの項目を確認しています…':'Checking installed components…'));
  if (canInstall || loading) group.append(button);
  else {
    const help=element('p',ja?'この環境では配布元の管理ツールで追加します。':'Use your distribution’s package manager for this installation.');
    const copy=element('button',ja?'選んだパッケージ名をコピー':'Copy selected package names','button');
    copy.type='button';
    copy.onclick=async()=>{
      const packages=[...new Set(rows.filter(row=>!excluded.has(row.id)).flatMap(row=>row.packages))].join(' ');
      if(!packages)return;
      try{await navigator.clipboard.writeText(packages);help.textContent=ja?'パッケージ名をコピーしました。':'Package names copied.';}
      catch{help.textContent=packages;}
    };
    group.append(help,copy);
    if(openManager){
      const manage=element('button',ja?'TeX の管理ツールを開く':'Open the TeX management tool','button');
      manage.type='button';manage.onclick=openManager;group.append(manage);
    }
  }
  refresh();
  const action = {
    get selected() { return rows.some(row=>!excluded.has(row.id)); },
    get names() { return rows.filter(row=>!excluded.has(row.id)).map(row=>row.id); },
    get ready() { return canInstall && !button.disabled; },
    async start(continueEditing=false) {
      const selected=rows.filter(row=>!excluded.has(row.id));
      if (!this.ready || !selected.length) return false;
      const packages=[...new Set(selected.flatMap(row=>row.packages))];
      const repair=[...new Set(selected.flatMap(row=>row.repair))];
      return install(packages,repair,continueEditing);
    }
  };
  if (canInstall) installActions.set(group,action);
  button.onclick=()=>action.start();
  return group;
}
