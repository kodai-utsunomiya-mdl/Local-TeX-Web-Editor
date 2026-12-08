import { expect } from '@playwright/test';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, json, openProject, openEditor } from './editor-fixtures.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/nS8AAAAASUVORK5CYII=', 'base64');
const dialog = page => page.locator('#new-file-dialog');

async function newFileIn(page, folder) {
  await page.locator(`.tree-directory[data-path="${folder}"] > summary`).click({ button: 'right' });
  await page.locator('#file-context-menu [data-action="newFile"]').click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#new-file-path')).toHaveValue('');
  await expect(page.locator('#new-file-destination')).toContainText(folder + '/');
  await expect(page.locator('#new-file-template')).toBeEnabled();
  await expect(page.locator('#new-file-template')).toHaveValue('');
}

test('フォルダー内のファイル作成で標準と自分のテンプレートを選び，空の原稿も作成できる', async ({ page, session }, testInfo) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const destination = path.join(session.project, 'destination');
  const originals = path.join(session.project, 'template-parts');
  await mkdir(destination); await mkdir(originals);
  const originalText = '\\section{選んだ原稿}\nテンプレートに登録した本文．\n';
  await writeFile(path.join(originals, 'first.tex'), '\\section{最初の原稿}\n');
  await writeFile(path.join(originals, 'second.tex'), originalText);
  await writeFile(path.join(originals, 'figure.png'), png);
  await writeFile(path.join(destination, 'occupied.tex'), 'Keep the existing document.\n');
  await openProject(session);
  const custom = await json(session, '/api/templates', { method: 'POST', data: {
    name: '複数の原稿と画像', paths: ['template-parts/first.tex', 'template-parts/second.tex', 'template-parts/figure.png'],
  } });
  const markdown = await json(session, '/api/templates/files?id=builtin-markdown&path=notes.md');
  await writeFile(path.join(originals, 'second.tex'), 'Changed after registration.\n');
  await openEditor(page, session);

  await newFileIn(page, 'destination');
  await page.locator('#new-file-template').selectOption('builtin-markdown');
  await expect(page.locator('#new-file-template-preview')).toContainText('# Notes');
  await expect(page.locator('#new-file-path')).toHaveValue('notes.md');
  await expect(page.locator('#new-file-destination')).toContainText('destination/notes.md');
  await page.locator('#create-file').click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByTestId('editor')).toHaveAttribute('data-path', 'destination/notes.md');
  expect(await readFile(path.join(destination, 'notes.md'), 'utf8')).toBe(markdown.content);

  await newFileIn(page, 'destination');
  await page.locator('#new-file-path').fill('destination/renamed.tex');
  await page.locator('#new-file-template').selectOption(custom.id);
  await expect(page.locator('#new-file-template-file option')).toHaveCount(2);
  await page.locator('#new-file-template-file').selectOption('template-parts/second.tex');
  await expect(page.locator('#new-file-template-preview')).toContainText('テンプレートに登録した本文');
  await expect(page.locator('#new-file-path')).toHaveValue('destination/renamed.tex');
  await expect(page.locator('#new-file-template-note')).toContainText('新しいファイルにコピー');
  await page.screenshot({ path: testInfo.outputPath('create-file-from-template.png') });
  await page.locator('#create-file').click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByTestId('editor')).toHaveAttribute('data-path', 'destination/renamed.tex');
  await expect(page.getByTestId('editor').locator('.cm-content')).toContainText('テンプレートに登録した本文');
  expect(await readFile(path.join(destination, 'renamed.tex'), 'utf8')).toBe(originalText);
  expect((await readdir(destination)).sort()).toEqual(['notes.md', 'occupied.tex', 'renamed.tex']);

  await newFileIn(page, 'destination');
  await page.locator('#new-file-template').selectOption('builtin-article');
  await expect(page.locator('#new-file-template-preview')).toContainText('documentclass');
  await page.locator('#new-file-template').selectOption('');
  await expect(page.locator('#new-file-template-preview')).toBeHidden();
  await page.locator('#new-file-path').fill('destination/empty.md');
  await page.locator('#create-file').click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByTestId('editor')).toHaveAttribute('data-path', 'destination/empty.md');
  expect(await readFile(path.join(destination, 'empty.md'), 'utf8')).toBe('');

  await newFileIn(page, 'destination');
  await page.locator('#new-file-template').selectOption(custom.id);
  await expect(page.locator('#new-file-template-file option')).toHaveCount(2);
  await page.locator('#new-file-template-file').selectOption('template-parts/second.tex');
  await expect(page.locator('#new-file-template-preview')).toContainText('テンプレートに登録した本文');
  await page.locator('#new-file-path').fill('destination/occupied.tex');
  await page.locator('#create-file').click();
  await expect(page.locator('#new-file-error')).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  expect(await readFile(path.join(destination, 'occupied.tex'), 'utf8')).toBe('Keep the existing document.\n');
  await dialog(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect((await readdir(destination)).sort()).toEqual(['empty.md', 'notes.md', 'occupied.tex', 'renamed.tex']);
  expect(errors).toEqual([]);
});

test('one right-click on an unopened item opens working actions for that item', async ({page,session},testInfo) => {
  const folder=path.join(session.project,'drafts');
  await mkdir(folder);
  await writeFile(path.join(folder,'keep.md'),'# Keep');
  await writeFile(path.join(session.project,'unopened.txt'),'Unopened');
  await openProject(session);await openEditor(page,session);
  const active=page.getByTestId('editor');
  const summary=page.locator('.tree-directory[data-path="drafts"] > summary');
  await expect(summary.locator('..')).not.toHaveAttribute('open','');
  await summary.click({button:'right'});
  const menu=page.locator('#file-context-menu');
  await expect(active).toHaveAttribute('data-path','main.tex');
  await expect(menu.locator('.file-menu-target')).toHaveText('drafts');
  await menu.locator('[data-action=newFile]').click();
  await expect(page.locator('#new-file-path')).toBeFocused();
  await expect(page.locator('#new-file-path')).toHaveValue('');
  await expect(page.locator('#create-file')).toBeDisabled();
  await page.locator('#new-file-dialog').screenshot({path:testInfo.outputPath('new-file-from-folder.png')});
  await page.locator('#new-file-path').fill('plan.md');
  await expect(page.locator('#new-file-destination')).toContainText('drafts/plan.md');
  await page.locator('#new-file-path').press('Enter');
  await expect(active).toHaveAttribute('data-path','drafts/plan.md');
  expect(await readFile(path.join(folder,'plan.md'),'utf8')).toBe('');
  const file=page.getByTestId('file-unopened.txt');
  await file.scrollIntoViewIfNeeded();
  const bounds=await file.boundingBox(), tree=await page.locator('#file-tree').boundingBox();
  await page.mouse.click(tree.x+2,bounds.y+bounds.height/2,{button:'right'});
  await expect(menu.locator('.file-menu-target')).toHaveText('unopened.txt');
  await menu.locator('[data-action=rename]').click();
  await expect(page.locator('#file-action-path')).toHaveValue('unopened.txt');
  await page.locator('#file-action-path').fill('renamed.txt');
  await page.locator('#file-action-submit').click();
  await expect(page.locator('#file-action-dialog')).toBeHidden();
  expect(await readFile(path.join(session.project,'renamed.txt'),'utf8')).toBe('Unopened');
  await expect(active).toHaveAttribute('data-path','drafts/plan.md');
});
