import { expect } from '@playwright/test';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test, openProject, openEditor, setAutoSave, json } from './editor-fixtures.mjs';

test('別タブのプロジェクトを開き，左上から名前を変えても編集中の原稿を保つ', async ({page,context,session})=>{
  // Both folders live inside this test's disposable project tree.
  const otherRoot=await mkdtemp(path.join(path.dirname(session.project),'other-manuscript-'));
  const renamed=otherRoot+'-renamed';
  await writeFile(path.join(otherRoot,'main.tex'),'\\documentclass{article}\n\\begin{document}Second manuscript\\end{document}');
  await openProject(session);await openEditor(page,session);await setAutoSave(page,false);
  await page.locator('#show-project').click();await page.locator('#project-path').fill(otherRoot);
  const newTab=context.waitForEvent('page');await page.locator('#open-project-tab').click();
  const second=await newTab;
  try{
    await expect(second.getByTestId('editor').locator('.cm-content')).toContainText('Second manuscript');
    await expect(page.getByTestId('editor').locator('.cm-content')).not.toContainText('Second manuscript');
    const edit=second.getByTestId('editor').locator('.cm-content');await edit.click();await second.keyboard.press('End');await second.keyboard.insertText('unsaved-rename-text');
    await second.locator('#project-name').click();
    const form=second.locator('.manuscript-dialog[open]');await form.locator('input').fill(path.basename(renamed));
    await form.locator('.dialog-actions button').last().click();await expect(form).toHaveCount(0);
    await expect(second.locator('#project-name')).toContainText(path.basename(renamed));
    await expect(edit).toContainText('unsaved-rename-text');
    await second.locator('#save-button').click();await expect.poll(()=>readFile(path.join(renamed,'main.tex'),'utf8')).toContain('unsaved-rename-text');
    await second.reload();await expect(second.getByTestId('editor').locator('.cm-content')).toContainText('unsaved-rename-text');
    await expect(page.locator('#project-name')).toContainText(path.basename(session.project));
    await second.locator('#go-home').click();
    const renamedCard=second.locator('[data-project-path]').filter({has:second.getByRole('heading',{name:path.basename(renamed),exact:true})});
    await renamedCard.locator('[data-action="more"]').click();
    await expect(second.locator('#project-home-actions-menu').getByRole('menuitem',{name:/名前を変更|Rename/})).toBeVisible();
  }finally{await second.close();}
});

test('接続が戻ると同じタブの草稿と編集位置を再送する', async ({page, session}) => {
  await openProject(session);
  await openEditor(page, session);
  await setAutoSave(page, false);
  const editor = page.getByTestId('editor').locator('.cm-content');
  await expect(editor).toBeEditable();
  const address = session.url;
  const { project } = await json(session, '/api/state');
  await json(session, '/api/shutdown', {method:'POST', data:{}});
  await session.waitForExit();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('offline-manuscript-edit');
  await expect(page.locator('#app-error')).toBeVisible();
  await expect(editor).toContainText('offline-manuscript-edit');
  const selection = await editor.evaluate(node => node.closest('[data-testid="editor"]').dataset.line);
  await session.restart();
  expect(session.url).toBe(address);
  const stored = name => json(session, '/api/storage?key=' + encodeURIComponent(name + ':' + project.root));
  await expect.poll(async () => JSON.stringify((await stored('drafts')).value), {timeout:30000}).toContain('offline-manuscript-edit');
  await expect.poll(async () => (await stored('session')).value?.positions?.['main.tex']?.head).toBeGreaterThan(0);
  await expect(editor).toContainText('offline-manuscript-edit');
  await expect(page.getByTestId('editor')).toHaveAttribute('data-line', selection);
  await expect(page.locator('#app-error')).toBeHidden();
});

test('原稿の ZIP を確認し，狭い画面で追加ファイルの指定と書き出しを行う', async ({page, session}) => {
  await writeFile(path.join(session.project, 'chapter.tex'), 'Figure observations.\n');
  await writeFile(path.join(session.project, 'main.tex'), '\\documentclass{article}\n\\begin{document}\n\\input{chapter}\n\\end{document}\n');
  await writeFile(path.join(session.project, 'notes.txt'), 'Notes for collaborators.\n');
  await openProject(session);
  await openEditor(page, session);
  await page.locator('#project-zip-button').click();
  await page.locator('#project-zip-menu [data-action="manuscript"]').click();
  const dialog = page.getByRole('dialog', {name:'原稿と関連ファイルの ZIP'});
  const files = dialog.locator('.archive-inventory');
  await expect(dialog.getByLabel('メイン原稿')).toHaveValue('main.tex');
  await expect(dialog.locator('textarea')).toBeHidden();
  await dialog.getByRole('button', {name:'含めるファイルを確認'}).click();
  await expect(files).toContainText('chapter.tex');
  await expect(files).not.toContainText('notes.txt');
  await page.setViewportSize({width:360,height:640});
  await dialog.locator('summary').click();
  await dialog.getByLabel('追加するファイル').fill('notes.txt');
  await expect(files).toContainText('notes.txt');
  await expect(dialog.getByRole('button',{name:'含めるファイルを確認'})).toHaveCount(0);
  await dialog.locator('summary').click();
  const exportButton = dialog.getByRole('button',{name:'ZIP を書き出す'});
  await expect(exportButton).toBeInViewport();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  const exported = page.waitForResponse(response => new URL(response.url()).pathname === '/api/project/manuscript-zip');
  const download = page.waitForEvent('download', {timeout: 90000});
  await exportButton.click();
  const response = await exported;
  expect(response.ok(), response.ok() ? '' : await response.text()).toBe(true);
  expect((await download).suggestedFilename()).toBe('main-source.zip');
});

test('TeX の右クリックから原稿を選び，個人パッケージを一度の確認で追加・除外できる', async ({page,session}) => {
  await writeFile(path.join(session.project,'chosen.tex'),'\\documentclass{article}\\begin{document}Test\\end{document}');
  await openProject(session);await openEditor(page,session);
  await page.getByTestId('file-chosen.tex').click({button:'right'});
  const menu=page.getByRole('menu').filter({has:page.getByRole('menuitem',{name:'この原稿と関連ファイルを ZIP にまとめる…'})});
  await expect(menu.getByRole('menuitem').first()).toHaveText('名前を変更');
  await expect(menu.getByRole('menuitem').last()).toHaveText('削除…');
  let exported;
  await page.route('**/api/project/manuscript-zip',async route=>{
    const data=route.request().postDataJSON();
    expect(data.main).toBe('chosen.tex');
    if(data.token){
      exported=data;
      return route.fulfill({contentType:'application/zip',body:Buffer.from('PK')});
    }
    const files=[{source:'chosen.tex',name:'chosen.tex'}];
    if(data.includeLocalTeX)files.push({source:'personal.sty',name:'personal.sty'});
    await route.fulfill({json:{files,localTeX:['personal.sty'],missing:[],token:data.includeLocalTeX?'with-package':'without-package'}});
  });
  await menu.getByRole('menuitem',{name:'この原稿と関連ファイルを ZIP にまとめる…'}).click();
  const dialog=page.getByRole('dialog',{name:'原稿と関連ファイルの ZIP'});
  const checkbox=dialog.getByRole('checkbox',{name:'原稿が使う個人の TeX パッケージも含める'});
  await expect(dialog.locator('#archive-main')).toHaveValue('chosen.tex');
  await expect(checkbox).toBeVisible();
  await dialog.getByRole('button',{name:'含めるファイルを確認'}).click();
  const files=dialog.locator('tbody');
  await expect(files).toContainText('chosen.tex');
  await checkbox.check();await expect(files).toContainText('personal.sty');
  await checkbox.uncheck();await expect(files).not.toContainText('personal.sty');
  await checkbox.check();await expect(files).toContainText('personal.sty');
  const download=page.waitForEvent('download');await dialog.getByRole('button',{name:'ZIP を書き出す'}).click();
  expect((await download).suggestedFilename()).toBe('chosen-source.zip');
  expect(exported).toMatchObject({includeLocalTeX:true,token:'with-package'});
});
