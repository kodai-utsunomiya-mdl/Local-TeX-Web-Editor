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
    await second.locator('#go-home').click();await expect(second.locator('[data-project-path]').filter({hasText:path.basename(renamed)}).getByRole('button',{name:/名前を変更|Rename/}).first()).toBeVisible();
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
