import {expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test,openProject,openEditor,json,waitUntil} from './editor-fixtures.mjs';

test('Linux 版を展開し，原稿の保存，TeX Live での組版，PDF と Markdown の表示を行う',async({page,session})=>{
  test.skip(process.platform!=='linux');
  await writeFile(path.join(session.project,'latexmkrc'),'$pdf_mode = 1;\n');
  await writeFile(path.join(session.project,'main.tex'),'\\documentclass{article}\n\\begin{document}Linux portable test.\\end{document}\n');
  await writeFile(path.join(session.project,'notes.md'),'# Notes\n\nA local Markdown file.\n');
  await openProject(session);await openEditor(page,session);
  expect((await json(session,'/api/state')).platform).toBe('linux');
  const editor=page.locator('#editor .cm-content');await editor.click();await editor.press('Control+Home');await page.keyboard.insertText('% saved on Linux\n');
  await page.getByTestId('save-button').click();
  const started = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/build' && response.request().method() === 'POST');
  await page.getByTestId('compile-button').click();
  const response = await started;
  expect(response.ok(),await response.text()).toBe(true);
  const {id}=await response.json();
  const build = await waitUntil(() => json(session,'/api/build'), b => b?.id === id && b.status !== 'running', 90000, 'Waiting for latexmk');
  expect(build.pdfReady, build.log).toBe(true);
  await expect(page.getByTestId('pdf-canvas')).toHaveAttribute('data-ready','true');
  await page.getByTestId('file-notes.md').click();
  await expect(page.locator('#markdown-rich-primary h1')).toHaveText('Notes');
});
