import { expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, openProject, openEditor, request } from './editor-fixtures.mjs';

async function enterFullscreen(page, prefix) {
  const button = page.locator('#' + prefix + '-fullscreen');
  if (!await button.isVisible()) await page.locator('#' + prefix + '-more').click();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe(
    prefix === 'pdf' ? 'pdf-preview' : 'asset-preview',
  );
}

test('全画面の PDF で倍率とページを変更し，元のペインでも読んでいたページに戻る', async ({page, session}) => {
  await openProject(session);
  await openEditor(page, session);
  await page.getByTestId('file-main.tex').click();
  await page.getByTestId('compile-button').click();
  await expect(page.getByTestId('pdf-canvas')).toHaveAttribute('data-ready', 'true', {timeout: 100000});
  const result = await request(session, '/api/pdf');
  expect(result.ok).toBe(true);
  await writeFile(path.join(session.project, 'paper-copy.pdf'), Buffer.from(await result.arrayBuffer()));
  for (const prefix of ['pdf', 'asset']) {
    if (prefix === 'asset') {
      await page.locator('#refresh-files').click();
      await page.getByTestId('file-paper-copy.pdf').click();
      await expect(page.locator('#asset-pdf-stage')).toHaveAttribute('data-ready','true');
    }
    await enterFullscreen(page, prefix);
    const zoom = page.locator('#' + prefix + '-zoom');
    await zoom.selectOption('1');
    await page.locator('#' + prefix + '-zoom-in').click();
    await expect(zoom).not.toHaveValue('1');
    await page.locator('#' + prefix + '-zoom-out').click();
    const chosenZoom = await zoom.inputValue();
    await page.locator('#' + prefix + '-next').click();
    await expect(page.locator('#' + prefix + '-page')).toHaveValue('2');
    if (prefix === 'asset') await page.keyboard.press('Escape');
    else await page.locator('#pdf-fullscreen').click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id || '')).toBe('');
    await expect(page.locator('#' + prefix + '-page')).toHaveValue('2');
    await expect(page.locator('#' + prefix + '-fullscreen')).toHaveAttribute('aria-pressed', 'false');
    await expect(zoom).toHaveValue(chosenZoom);
  }
});
