import {expect} from '@playwright/test';
import {test,json} from './editor-fixtures.mjs';

for (const sample of ['sync','both','none']) {
  const existing=sample!=='none';
  test('first-launch TeX configuration: '+sample, async({page,session})=>{
    const meta=await json(session,'/api/state');
    const directory='C:/TeX example',bin=directory+'/bin/windows';
    const environment={directory,bin,managed:false,canInstallPackages:true};
    let first=true, job={...meta.texSetup,status:'idle',environment:existing?environment:null};
    const started=[];
    const programs=[
      {name:'latexmk',available:sample!=='both',packages:['latexmk']},{name:'pdflatex',available:true,packages:['latex-bin','pdftex']},
      {name:'synctex',available:false,packages:['synctex','synctex.windows']},
      {name:'bibtex',available:true,packages:['bibtex']},{name:'biber',available:false,packages:['biber']}
    ];
    await page.route('**/api/state*',route=>route.fulfill({json:{...meta,platform:'windows',showInitialSetup:first,
      project:null,latexmk:existing && programs[0].available?bin+'/latexmk.exe':'',synctex:existing && programs.find(p=>p.name==='synctex').available?bin+'/synctex.exe':'',texBin:existing?bin:'',
      texPackages:{bin:existing?bin:'',manager:existing?bin+'/tlmgr.bat':'',programs:existing?programs:[]},texSetup:job}}));
    await page.route('**/api/initial-setup/dismiss',route=>{first=false;return route.fulfill({json:{dismissed:true}});});
    await page.route('**/api/tex/packages',route=>route.fulfill({json:{directory,environment,revision:'local-database',packages:[]}}));
    await page.route('**/api/tex/setup',route=>{
      if(route.request().method()==='POST'){
        started.push(route.request().postDataJSON());
        job={...job,id:'install-job',status:'running',operation:'packages',stage:'packages'};
      }
      return route.fulfill({json:job});
    });
    await page.route('**/api/shortcuts',route=>route.fulfill({json:{message:'Shortcut action completed'}}));
    await page.goto(session.url+'#token='+encodeURIComponent(session.token));
    const initial=page.locator('#initial-setup-dialog');
    await expect(initial).toBeVisible();
    await expect(initial.locator('#initial-desktop')).toBeChecked();
    await expect(initial.locator('#initial-pin')).toBeChecked();
    if(existing){
      await expect(initial.locator('#tex-setup-home > .field-help')).toContainText(sample==='both'?'latexmk':'原稿と PDF の対応箇所へ移動できません');
      await expect(initial.locator('#home-tex-existing')).toBeHidden();
      await expect(initial.locator('#home-tex-setup')).toBeHidden();
      await expect(initial.locator('#home-tex-change')).toBeVisible();
      const selected=initial.locator('.tex-missing-selection');
      await expect(selected).toBeVisible();
      await expect(selected).toContainText('SyncTeX (推奨)');
      await expect(selected).not.toContainText('Biber (推奨)');
      await expect(selected.locator('input:checked')).toHaveCount(sample==='both'?2:1);
      await expect(selected).not.toContainText('日本語の組版');
      await expect(selected).not.toContainText('Biber');
      await expect(selected.getByTestId('install-selected-tex-tools')).toBeHidden();
      await expect(initial.locator('#initial-setup-install')).toBeEnabled();
      await expect(initial.locator('#initial-setup-install')).toHaveText(sample==='both'?'選んだツールをインストールして始める':'SyncTeX をインストールして始める');
      expect(started).toEqual([]);
      await initial.locator('#initial-setup-install').click();
      await expect.poll(()=>started.length).toBe(1);
      expect(started[0]).toMatchObject({directory,revision:'local-database',reinstall:false,consent:true});
      expect(new Set(started[0].packages)).toEqual(new Set([...(sample==='both'?['latexmk']:[]),'synctex','synctex.windows']));
      programs[0].available=true;
      programs.find(p=>p.name==='synctex').available=true;
      job={...job,status:'succeeded',stage:'complete'};
      await expect(initial).toBeHidden();
      await expect(page.locator('#tex-setup-dialog')).toBeHidden();
      await expect(page.locator('#welcome .tex-missing-selection')).toHaveCount(0,{timeout:15000});
      await expect(page.locator('#tex-tools-notice')).toBeHidden();
      await expect(page.locator('#welcome .tex-missing-selection')).toHaveCount(0);
      await page.reload();
      await expect(page.locator('#home-tex-change')).toBeVisible();
      await expect(page.locator('#welcome .tex-missing-selection')).toHaveCount(0);
    }else{
      await expect(initial.locator('#home-method-install')).toBeChecked();
      await initial.locator('#home-method-existing').check();
      await expect(initial.locator('#initial-setup-install')).toHaveText('TeX のフォルダーを指定…');
      await initial.locator('#home-method-install').check();
      await expect(initial.locator('#initial-setup-install')).toHaveText('TeX をインストール…');
      await initial.locator('#initial-setup-install').click();
      await expect(page.locator('#tex-setup-dialog')).toBeVisible();
      expect(started).toEqual([]);
      await page.locator('#tex-setup-close').click();
      await page.locator('#initial-setup-finish').click();
      await page.reload();
      await expect(page.locator('#home-method-install')).toBeChecked();
      await expect(initial).toBeHidden();
      await expect(page.locator('#welcome #home-tex-setup')).toBeVisible();
      await expect(page.locator('#home-reopen-setup')).toHaveCount(0);
    }
  });
}


test('a deferred missing tool stays visible and can be installed later on Home', async({page,session})=>{
  const meta=await json(session,'/api/state');
  let first=true;
  const snapshot={...meta.texSetup,status:'idle',environment:{directory:'/existing-tex',bin:'/existing-tex/bin',canInstallPackages:true}};
  await page.route('**/api/state*',route=>route.fulfill({json:{...meta,platform:'windows',project:null,showInitialSetup:first,
    latexmk:'/existing-tex/bin/latexmk',texBin:'/existing-tex/bin',synctex:'',
    texPackages:{bin:'/existing-tex/bin',manager:'/existing-tex/bin/tlmgr',programs:[{name:'synctex',available:false,packages:['synctex']}]},texSetup:snapshot}}));
  await page.route('**/api/initial-setup/dismiss',route=>{first=false;return route.fulfill({json:{dismissed:true}});});
  await page.route('**/api/shortcuts',route=>route.fulfill({json:{message:'Shortcut action completed'}}));
  await page.goto(session.url+'#token='+encodeURIComponent(session.token));
  const firstDialog=page.locator('#initial-setup-dialog');
  await expect(firstDialog).toBeVisible();
  await firstDialog.locator('#initial-setup-finish').click();
  await expect(firstDialog).toBeHidden();
  await expect(firstDialog.locator('#initial-desktop')).toBeHidden();
  await expect(page.locator('#tex-tools-notice')).toContainText('原稿と PDF の対応箇所へ移動できません');
  const selected=page.locator('#welcome [data-testid=install-selected-tex-tools]');
  await expect(selected).toBeEnabled();
  await page.reload();await expect(selected).toBeEnabled();await expect(firstDialog).toBeHidden();
  await page.locator('#settings-button').click();
  await page.locator('#settings-tab-app').click();
  await expect(page.locator('#shortcut-start-menu')).toBeVisible();
});
