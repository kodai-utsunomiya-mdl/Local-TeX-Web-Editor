import { missingTeXFeatures, renderMissingSelection } from './tex-recommendations.js';
import { getLanguage } from './i18n.js';

const labels = {
  en: {
    title: 'Add TeX packages', intro: 'Add the packages your documents use to the selected TeX installation.',
    available: 'Available', missing: 'Not found', year: 'TeX Live',
    unavailable: 'Set up TeX first, or select an existing TeX Live, MacTeX or TinyTeX installation in Settings.',
    external: 'Add packages with the official management tool for this TeX installation. Refresh the package list after making changes.',
    unsupported: 'This installation cannot be changed from the app. Use its distribution’s management tool or select another TeX installation in Settings.',
    check: 'Open TeX management to check the selected installation and add packages.', manage: 'Manage TeX…',
    setup: 'Set up TeX…', openManager: 'Open the TeX management tool',
    packages: 'Packages to add', basic: 'latexmk and SyncTeX', japanese: 'Japanese typesetting',
    japaneseHelp: 'collection-langjapanese includes Japanese engines, classes and fonts, with their dependencies.',
    reinstall: 'Download these packages again if their files are missing',
    invalidPackages: 'Enter package names separated by spaces, for example: latexmk synctex.',
    docs: 'Installation and package guide', docsURL: 'https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor#manage-tex-packages-and-installations',
    addInApp: 'Install packages', managedHelp: 'Packages are installed in the TeX environment shown above.',
  },
  ja: {
    title: 'TeX パッケージを追加', intro: '原稿で使うパッケージを、選択中の TeX 環境に追加します。',
    available: '利用可能', missing: '見つかりません', year: 'TeX Live',
    unavailable: 'TeX を導入するか、設定で既存の TeX Live、MacTeX、TinyTeX を指定してください。',
    external: 'この TeX の公式管理ツールでパッケージを追加できます。変更後はパッケージ一覧を更新してください。',
    unsupported: 'この環境はアプリから変更できません。配布元の管理ツールを使うか、設定で別の TeX を選んでください。',
    check: 'TeX の管理画面で、選択中の環境を確認してパッケージの追加へ進めます。', manage: 'TeX を管理…',
    setup: 'TeX をセットアップ…', openManager: 'TeX の管理ツールを開く',
    packages: '追加するパッケージ', basic: 'latexmk と SyncTeX', japanese: '日本語の組版',
    japaneseHelp: 'collection-langjapanese には、日本語のエンジン、文書クラス、フォントと、それらが使うパッケージが含まれます。',
    reinstall: 'ファイルが欠けている場合は、同じパッケージを再取得する',
    invalidPackages: 'パッケージ名をスペースで区切って入力してください。例: latexmk synctex',
    docs: 'TeX の導入とパッケージの追加手順', docsURL: 'https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/blob/main/README.ja.md#tex-のパッケージと環境を管理する',
    addInApp: 'パッケージを追加', managedHelp: '上に表示した TeX 環境にインストールします。',
  },
};

export function parseTeXPackageNames(input) {
  const names = [...new Set(String(input || '').trim().split(/\s+/))];
  return !names.length || names.length > 128 || names.some(name => !/^[A-Za-z0-9][A-Za-z0-9+_.-]{0,127}$/.test(name)) ? null : names;
}

export function teXPackagePresets(info) {
  const programs = (info?.programs || []).filter(p => ['latexmk', 'synctex'].includes(p.name) && !p.available);
  const packages = [...new Set(programs.flatMap(p => p.packages?.length ? p.packages : [p.name]))];
  return { programs: programs.map(p => p.name), packages, japanese: ['collection-langjapanese'] };
}

const views = new WeakMap();

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function renderTeXPackagesHelp(container, info, { managed = false, canInstall = managed, canSetup = true, managerApplication = '', environmentKnown = true,
  home = false, collection = null, directory = '', busy = false, onInstall, onSetup, onOpenManager, onManage } = {}) {
  if (!container) return;
  const language = getLanguage();
  const prefix = home ? 'home-' : '';
  const fingerprint = JSON.stringify([language, directory, collection, info, canInstall, canSetup, managerApplication, environmentKnown, busy, !!onInstall, !!onSetup, !!onOpenManager, !!onManage]);
  const previous = views.get(container);
  if (previous?.fingerprint === fingerprint) return;
  const origin = info?.bin || info?.manager || directory || '';
  const saved = previous?.origin === origin ? previous.read() : {open: previous?.read().open};
  const text = labels[language] || labels.en;
  const excluded = saved.excluded || new Set();
  const rows = missingTeXFeatures(info,collection?.installed);
  const selection = home && renderMissingSelection({language,rows,excluded,target:directory || info?.bin || '',busy,
    loading:!!collection?.loading,canInstall,element,openManager:managerApplication && onOpenManager,
    install:(packages,repairPackages)=>onInstall({packages,repairPackages,submitToDirectory:directory})});
  function mount() {
    if (home && onManage) {
      const manage=element('button',language==='ja'?'インストール済みパッケージを管理…':'Manage installed packages…','button');
      manage.dataset.i18n='インストール済みパッケージを管理…';
      manage.id='home-tex-management'; manage.type='button';manage.disabled=busy;
      manage.onclick=()=>onManage();
      const actions=element('div',undefined,'tex-package-actions');actions.append(manage);details.append(actions);
    }
    container.replaceChildren(...(selection ? [selection] : []),details);
  }
  const details = element('details', undefined, 'tex-packages');
  details.dataset.testid = prefix + 'tex-packages';
  details.open = saved.open || false;
  const title = home ? (language === 'ja' ? 'ツール一覧とパッケージ管理' : 'Tool list and package management') : text.title;
  details.append(element('summary', title), element('p', text.intro));
  const guide = element('a', text.docs);
  guide.href = text.docsURL;
  guide.target = '_blank'; guide.rel = 'noreferrer';
  const programs = element('ul', undefined, 'tex-package-programs');
  for (const program of info?.programs || []) {
    const item = element('li');
    const label = element('div', undefined, 'tex-package-program-name');
    const purpose = {
      latexmk:['組版の実行','Compilation'], synctex:['原稿と PDF 間の移動','Source/PDF navigation'],
      pdflatex:['pdfLaTeX での組版','pdfLaTeX typesetting'],lualatex:['LuaLaTeX での組版','LuaLaTeX typesetting'],xelatex:['XeLaTeX での組版','XeLaTeX typesetting'],
      xdvipdfmx:['XeLaTeX の PDF 出力','XeLaTeX PDF output'],uplatex:['日本語組版 (upLaTeX)','Japanese typesetting (upLaTeX)'],platex:['日本語組版 (pLaTeX)','Japanese typesetting (pLaTeX)'],
      dvipdfmx:['DVI から PDF への変換','DVI to PDF conversion'],upbibtex:['日本語の文献処理','Japanese bibliographies'],bibtex:['BibTeX の文献処理','BibTeX bibliographies'],biber:['biblatex の文献処理','biblatex bibliographies'],
    }[program.name];
    label.append(element('code', program.name));
    if (purpose) label.append(element('small',purpose[language === 'ja' ? 0 : 1]));
    item.append(label, element('span', program.available ? text.available : text.missing));
    item.dataset.available = String(!!program.available);
    if (!program.available && program.packages?.length && canInstall && onInstall) {
      const add = element('button', language === 'ja' ? '追加' : 'Install', 'button button-small');
      const title = language === 'ja' ? program.name + ' を追加' : 'Install ' + program.name;
      add.setAttribute('aria-label', title); add.title = title; add.type = 'button'; add.disabled = busy;
      add.onclick = () => onInstall({packages: program.packages, repairMissing:true, submitToDirectory:directory});
      item.append(add);
    }
    if (program.path) item.title = program.path;
    programs.append(item);
  }
  details.append(programs);
  if (info?.manager) {
    const location = element('p', undefined, 'tex-package-location');
    location.append(element('span', info.year ? `${text.year} ${info.year} · ` : ''), element('code', info.manager));
    details.append(location);
  }
  if (!canInstall || !onInstall) {
    const canOpenManager = !!managerApplication && !!onOpenManager;
    const canCheck = !environmentKnown && !!info?.manager && !!onManage && !home;
    details.append(element('p', canOpenManager ? text.external : canCheck ? text.check : info?.manager ? text.unsupported : text.unavailable));
    const actions = element('div', undefined, 'tex-package-actions');
    if (canOpenManager) {
      const openManager = element('button', text.openManager, 'button'); openManager.type = 'button';
      openManager.dataset.testid = prefix + 'tex-package-open-manager'; openManager.disabled = busy;
      openManager.addEventListener('click', () => { if (!busy) onOpenManager(); });
      actions.append(openManager);
    } else if (canCheck) {
      const manage = element('button', text.manage, 'button'); manage.type = 'button';
      manage.dataset.testid = prefix + 'tex-package-manage'; manage.disabled = busy;
      manage.addEventListener('click', () => { if (!busy) onManage(); });
      actions.append(manage);
    }
    if (canSetup && onSetup) {
      const setup = element('button', text.setup, 'button'); setup.type = 'button';
      setup.dataset.testid = prefix + 'tex-package-setup'; setup.disabled = busy;
      setup.addEventListener('click', () => { if (!busy) onSetup(); });
      actions.append(setup);
    }
    if (actions.childElementCount) details.append(actions);
    details.append(guide);
    mount();
    views.set(container, { fingerprint, origin, read: () => ({ ...saved, excluded, open: details.open }) });
    return;
  }

  const choices = teXPackagePresets(info);
  const packagesLabel = element('label', text.packages);
  const packages = element('input');
  packages.type = 'text'; packages.value = saved.packages || '';
  packages.placeholder = 'siunitx cleveref'; packages.spellcheck = false; packages.disabled = busy;
  packages.dataset.testid = prefix + 'tex-package-names';
  packagesLabel.append(packages);
  const error = element('p', undefined, 'tex-package-error'); error.setAttribute('role', 'status');
  const add = element('button', text.addInApp, 'button'); add.type = 'button'; add.dataset.testid = prefix + 'tex-package-add';
  const actions = element('div', undefined, 'tex-package-actions'); actions.append(add);
  function install(names, repair = false) {
    if (names?.length && !busy) onInstall({packages: names, repairMissing: repair, submitToDirectory: directory});
  }
  function update() {
    const names = parseTeXPackageNames(packages.value);
    add.disabled = busy || !names;
    error.textContent = packages.value.trim() && !names ? text.invalidPackages : '';
  }
  packages.addEventListener('input', update);
  add.addEventListener('click', () => install(parseTeXPackageNames(packages.value)));
  const presets = element('div', undefined, 'tex-package-presets');
  if (!home && choices.packages.length) {
    const name = choices.programs.map(p => p === 'synctex' ? 'SyncTeX' : p).join(' / ');
    const missingButton = element('button', language === 'ja' ? name+' を追加' : 'Install '+name, 'button');
    missingButton.type = 'button'; missingButton.disabled = busy;
    missingButton.onclick = () => install(choices.packages, true);
    presets.append(missingButton);
  }
  const japanese = element('button', language === 'ja' ? '日本語組版のパッケージを追加' : 'Install Japanese typesetting packages', 'button');
  japanese.type = 'button'; japanese.disabled = busy; japanese.onclick = () => install(choices.japanese);
  presets.append(japanese);
  details.append(element('p', text.managedHelp), packagesLabel, error, actions, presets, element('p', text.japaneseHelp), guide);
  update();
  mount();
  views.set(container, { fingerprint, origin, read: () => ({excluded, open: details.open, packages: packages.value}) });
}
