import {expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test,json} from './editor-fixtures.mjs';

test('Home selects an existing partial TeX installation without changing the project',async({page,session})=>{
  const root = path.join(session.temp,'Existing TeX');
  const bin = path.join(root,'bin');
  await mkdir(bin,{recursive:true});
  await writeFile(path.join(bin,process.platform==='win32'?'pdflatex.exe':'pdflatex'),'test tool',{mode:0o755});
  await page.goto(session.url+'#token='+encodeURIComponent(session.token));
  await expect(page.locator('#tex-setup-home')).toBeVisible();
  if (await page.locator('#home-tex-change').isVisible()) await page.locator('#home-tex-change').click();
  await page.locator('#home-tex-existing').click();
  const dialog=page.locator('#existing-tex-dialog');
  await dialog.locator('input').fill(path.join(session.temp,'absent'));
  await dialog.locator('#existing-tex-use').click();
  await expect(dialog.locator('.form-error')).toBeVisible();
  await page.route('**/api/project/pick',route=>route.fulfill({json:{path:root}}));
  await dialog.getByRole('button',{name:'フォルダーを選ぶ…'}).click();
  await expect(dialog.locator('input')).toHaveValue(root);
  await dialog.locator('#existing-tex-use').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#tex-tools-notice')).toContainText('SyncTeX');
  await expect(page.locator('#tex-tools-notice')).toContainText('latexmk');
  await page.locator('#home-tex-tools summary').click();
  await expect(page.locator('#home-tex-tools li').filter({has:page.locator('code',{hasText:/^pdflatex$/})})).toContainText('利用可能');
  expect((await json(session,'/api/state')).project).toBeNull();
});
