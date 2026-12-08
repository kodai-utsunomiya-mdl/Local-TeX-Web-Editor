import {expect} from '@playwright/test';
import {test,openProject,openEditor,json} from './editor-fixtures.mjs';

test('a missing Biber command offers the package from the compile error',async({page,session})=>{
  await openProject(session);
  const meta=await json(session,'/api/state');
  const directory='/selected/tex',bin=directory+'/bin';
  const environment={managed:false,canInstallPackages:true,directory,bin};
  let build=null,job={...meta.texSetup,status:'idle',environment};
  const started=[];
  await page.route('**/api/state*',route=>route.fulfill({json:{...meta,latexmk:bin+'/latexmk',synctex:bin+'/synctex',texBin:bin,texSetup:job,
    texPackages:{...meta.texPackages,bin,manager:bin+'/tlmgr',programs:[{name:'latexmk',available:true},{name:'synctex',available:true},
      {name:'pdflatex',available:true},{name:'biber',available:false,packages:['biber']}]},build}}));
  await page.route('**/api/build',route=>{
    if(route.request().method()==='POST')build={id:'missing-biber',status:'failed',main:'main.tex',log:"Latexmk: applying rule 'biber main'...\\n/bin/sh: 1: biber: not found\\n",exitCode:12,error:'Missing bibliography processor',startedAt:new Date().toISOString(),pdfReady:false};
    return route.fulfill({json:build});
  });
  await page.route('**/api/tex/packages',route=>route.fulfill({json:{directory,bin,environment,revision:'confirmed-installation',packages:[]}}));
  await page.route('**/api/tex/setup',route=>{
    if(route.request().method()==='POST'){started.push(route.request().postDataJSON());job={...job,id:'adding-biber',status:'running',operation:'packages',stage:'packages'};}
    return route.fulfill({json:job});
  });
  await openEditor(page,session);
  await expect(page.locator('#tex-tools-notice')).toBeHidden();
  await page.getByTestId('compile-button').click();
  if(!await page.locator('#log-panel').isVisible())await page.locator('#log-toggle').click();
  const action=page.locator('#log-panel').getByRole('button',{name:'Biber を追加',exact:true});
  await expect(action).toBeVisible();
  expect(started).toEqual([]);
  await action.click();
  await expect.poll(()=>started.length).toBe(1);
  expect(started[0]).toMatchObject({operation:'packages',packages:['biber'],directory,revision:'confirmed-installation',reinstall:false,consent:true});
});
