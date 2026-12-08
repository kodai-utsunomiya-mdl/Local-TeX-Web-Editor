import {expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test,openProject,openEditor,json} from './editor-fixtures.mjs';

test('open a template destination which already exists outside the recent list', async ({page,session})=>{
  const root=path.join(session.temp,'Existing paper');
  await mkdir(root);
  await writeFile(path.join(root,'chapter.tex'),'Original manuscript\n');
  await openProject(session);await openEditor(page,session);
  await page.locator('#writing-menu > summary').click();
  await page.locator('#project-templates').click();
  await page.locator('#template-parent').fill(session.temp);
  await page.locator('#template-project-name').fill('Existing paper');
  await page.locator('#template-create-project').click();
  await expect(page.locator('.template-existing')).toContainText('Existing paper');
  await page.locator('#template-open-existing').click();
  await expect(page.locator('#template-dialog')).not.toBeVisible();
  expect((await json(session,'/api/state')).project.main).toBe('chapter.tex');
  expect(await readFile(path.join(root,'chapter.tex'),'utf8')).toBe('Original manuscript\n');
});
