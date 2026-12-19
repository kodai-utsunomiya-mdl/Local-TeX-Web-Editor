import {expect} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test, openProject, openEditor, json} from './editor-fixtures.mjs';

test('the catalog previews publisher templates and keeps file selections across searches', async ({page,session}) => {
  const dir = path.join(session.project, 'chapters');
  await mkdir(dir);
  for (let i = 0; i < 204; i++) {
    await writeFile(path.join(dir, 'chapter-' + i + '.tex'), 'Text\n');
  }
  await openProject(session);
  await openEditor(page,session);
  await page.locator('#writing-menu > summary').click();
  await page.locator('#project-templates').click();
  const gallery = page.locator('#template-search');
  const category=page.locator('#template-category');
  const cards=page.locator('#template-list .template-card');
  await expect(cards.first()).toHaveAttribute('data-template-id','builtin-article');
  await expect(cards.nth(1)).toHaveAttribute('data-template-id','builtin-japanese');
  await category.selectOption('ja');await expect(cards).toHaveCount(5);
  await category.selectOption('en');await expect(cards).toHaveCount(19);
  await expect(page.locator('[data-template-id="builtin-thesis-en"] img')).toHaveCount(1);
  await gallery.fill('ICML');
  const card = page.locator('#template-list [data-template-id="venue-icml2027"]');
  await expect(card).toBeVisible();
  await expect.poll(() => card.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await card.hover();
  await page.locator('.template-zoom').first().click();
  await expect(page.locator('.template-large-preview img')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#template-import-tab').click();
  await expect(page.locator('#template-import')).toContainText(/conference, journal or university|会議・学術誌・大学/);
  await expect(page.locator('.template-import-options button')).toHaveCount(2);
  await page.locator('#template-capture-tab').click();
  const rows = page.locator('#template-files input');
  await expect(rows).toHaveCount(150);
  const filter = page.locator('#template-file-search');
  for (const name of ['chapter-103.tex', 'chapter-203.tex']) {
    await filter.fill(name);
    await rows.check();
  }
  await filter.fill('chapter-103.tex');
  await expect(rows).toBeChecked();
  await page.locator('#template-capture-name').fill('Selected chapters');
  await page.locator('#template-save-current').click();
  const saved = page.locator('#template-list [aria-selected="true"]');
  await expect(saved).toContainText('Selected chapters');
  const id = await saved.getAttribute('data-template-id');
  const files = await json(session,'/api/templates/files?id='+id);
  expect(files.files.map(f=>f.path)).toEqual(['chapters/chapter-103.tex','chapters/chapter-203.tex']);
});
