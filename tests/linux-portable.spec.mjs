import {expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test,openProject,openEditor,json} from './editor-fixtures.mjs';

test('Linux 版を展開し，原稿の保存，TeX Live での組版，PDF と Markdown の表示を行う',async({page,session})=>{
  test.skip(process.platform!=='linux');
  await writeFile(path.join(session.project,'main.tex'),'\\documentclass{article}\n\\begin{document}Linux portable test.\\end{document}\n');
  await writeFile(path.join(session.project,'notes.md'),'# Notes\n\nA local Markdown file.\n');
  await openProject(session);await openEditor(page,session);
  expect((await json(session,'/api/state')).platform).toBe('linux');
  const editor=page.locator('#editor .cm-content');await editor.click();await editor.press('Control+Home');await page.keyboard.insertText('% saved on Linux\n');
  await page.getByTestId('save-button').click();
  await page.getByTestId('compile-button').click();
  await expect(page.locator('#pdf-stage canvas[data-ready="true"]').first()).toBeVisible({timeout:90000});
  await page.getByTestId('file-notes.md').click();
  await expect(page.locator('#markdown-rich-primary h1')).toHaveText('Notes');
});
