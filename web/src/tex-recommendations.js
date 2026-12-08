const features = [
  ['latexmk', 'TeX 原稿のコンパイル', 'Compile TeX documents', ['latexmk']],
  ['SyncTeX', '原稿と PDF の対応箇所へ移動', 'Jump between source and PDF', ['synctex']],
  ['pdfLaTeX', 'pdfLaTeX での組版', 'Typeset with pdfLaTeX', ['pdflatex']],
  ['LuaLaTeX', 'LuaLaTeX での組版', 'Typeset with LuaLaTeX', ['lualatex']],
  ['XeLaTeX', 'XeLaTeX での組版と PDF 出力', 'Typeset and produce PDFs with XeLaTeX', ['xelatex','xdvipdfmx']],
  ['Japanese', '日本語の組版・文献処理', 'Japanese typesetting and bibliographies', ['platex','uplatex','dvipdfmx','upbibtex']],
  ['BibTeX', 'BibTeX での文献処理', 'Build BibTeX bibliographies', ['bibtex']],
  ['Biber', 'biblatex で Biber を使用', 'Build biblatex bibliographies with Biber', ['biber']],
];

export function missingTeXFeatures(info, japaneseInstalled) {
  const programs = new Map((info?.programs || []).map(program=>[program.name,program]));
  const rows = [];
  for (const [id,ja,en,tools] of features) {
    const missing = tools.map(name=>programs.get(name)).filter(program=>program && !program.available);
    const packages = new Set(missing.flatMap(program=>program.packages?.length ? program.packages : [program.name]));
    if (id==='Japanese' && (japaneseInstalled===false || (missing.length && japaneseInstalled!==true))) packages.add('collection-langjapanese');
    if (packages.size) rows.push({id,ja,en,packages:[...packages],repair:missing.flatMap(program=>program.packages || [])});
  }
  return rows;
}

export function renderMissingSelection({language, rows, excluded, target, busy, loading, canInstall, install, openManager, element}) {
  if (!rows.length) return null;
  const ja=language==='ja';
  const group=element('fieldset',undefined,'tex-missing-selection');
  group.append(element('legend',ja?'追加する項目':'Components to install'));
  group.append(element('p',ja?'不足している項目を選択しています。使わないものはチェックを外してください。':'Missing components are selected. Clear any you do not use.'));
  const choices=element('div',undefined,'tex-missing-choices');
  const button=element('button',ja?'選んだ項目をインストール':'Install selected components','button button-primary');
  button.type='button';button.dataset.testid='install-selected-tex-tools';
  function refresh(){button.disabled=busy || loading || !canInstall || rows.every(row=>excluded.has(row.id));}
  for (const row of rows) {
    const label=element('label',undefined,'tex-missing-choice');
    const check=element('input');check.type='checkbox';check.checked=!excluded.has(row.id);check.value=row.id;
    check.disabled=busy;check.onchange=()=>{if(check.checked)excluded.delete(row.id);else excluded.add(row.id);refresh();};
    const name=row.id==='Japanese'?(ja?'日本語の組版':'Japanese typesetting'):row.id;
    const caption=element('span');caption.append(element('strong',name),element('small',ja?row.ja:row.en));
    label.append(check,caption);choices.append(label);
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
  button.onclick=()=>{
    const selected=rows.filter(row=>!excluded.has(row.id));
    if (button.disabled || !selected.length) return;
    install([...new Set(selected.flatMap(row=>row.packages))], [...new Set(selected.flatMap(row=>row.repair))]);
  };
  return group;
}
