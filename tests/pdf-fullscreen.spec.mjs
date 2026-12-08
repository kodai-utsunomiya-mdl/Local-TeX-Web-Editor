import { expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, openProject, openEditor, request } from './editor-fixtures.mjs';

async function enterFullscreen(page, prefix) {
  const button = page.locator('#' + prefix + '-fullscreen');
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe(
    prefix === 'pdf' ? 'pdf-preview' : 'asset-preview',
  );
}

test('全画面の PDF で倍率とページを変更し，元のペインでも読んでいたページに戻る', async ({page, session}) => {
  await writeFile(path.join(session.project,'main.tex'),'\\documentclass{article}\n\\usepackage{hyperref}\n\\begin{document}\\section{Introduction}First page.\\subsection{Methods and measurements}Observations.\\newpage\\section{Results}Second page.\\end{document}\n');
  await writeFile(path.join(session.project,'latexmkrc'),'$pdf_mode = 1;\n');
  await openProject(session);
  await openEditor(page, session);
  await page.getByTestId('file-main.tex').click();
  await page.getByTestId('compile-button').click();
  await expect(page.getByTestId('pdf-canvas')).toHaveAttribute('data-ready', 'true', {timeout: 100000});
  await page.locator('#pdf-more').click();
  const outlineAction=page.locator('#pdf-outline-toggle'),saveAs=page.locator('#save-as-pdf');
  await expect(saveAs).toBeVisible();
  expect((await outlineAction.boundingBox()).height).toBe((await saveAs.boundingBox()).height);
  await page.keyboard.press('Escape');
  const result = await request(session, '/api/pdf');
  expect(result.ok).toBe(true);
  await writeFile(path.join(session.project, 'paper-copy.pdf'), Buffer.from(await result.arrayBuffer()));
  for (const prefix of ['pdf', 'asset']) {
    if (prefix === 'asset') {
      await page.locator('#refresh-files').click();
      await page.getByTestId('file-paper-copy.pdf').click();
      await expect(page.locator('#asset-pdf-stage')).toHaveAttribute('data-ready','true');
    }
    const pane=page.locator(prefix==='pdf'?'#pdf-preview':'#asset-preview');
    await expect(pane.locator('.pdf-file-caption strong')).toHaveText(prefix==='pdf'?'main.tex':'paper-copy.pdf');
    const viewport=page.locator('#'+prefix+'-scroll');
    const zoomControl=page.locator('#'+prefix+'-zoom');
    await zoomControl.evaluate(el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}));});
    for (let n=0;n<4;n++) await page.locator('#'+prefix+'-zoom-in').click();
    const settle=()=>page.evaluate(()=>new Promise(resolve=>{let n=0;const tick=()=>++n===6?resolve():requestAnimationFrame(tick);requestAnimationFrame(tick);}));
    await settle();
    const initial=await viewport.evaluate(el=>{el.scrollTo(85,510);return [el.scrollLeft,el.scrollTop];});
    expect(initial[0]).toBeGreaterThan(0);expect(initial[1]).toBeGreaterThan(0);
    await enterFullscreen(page,prefix);
    await expect(pane.locator('.pdf-outline ul').first()).toBeVisible();await settle();
    if(prefix==='pdf') await page.keyboard.press('Escape'); else await page.locator('#asset-fullscreen').click();
    await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false);await settle();
    const returned=await viewport.evaluate(el=>[el.scrollLeft,el.scrollTop]);
    expect(Math.abs(returned[0]-initial[0])).toBeLessThanOrEqual(2);
    expect(Math.abs(returned[1]-initial[1])).toBeLessThanOrEqual(2);
    await enterFullscreen(page,prefix);await expect(pane.locator('.pdf-outline ul').first()).toBeVisible();await settle();
    const fullTop=await viewport.evaluate(el=>el.scrollTop);
    await viewport.click({position:{x:60,y:80}});
    await viewport.press('PageDown');
    await expect.poll(()=>viewport.evaluate(el=>el.scrollTop)).toBeGreaterThan(fullTop+70);
    await settle();await page.locator('#'+prefix+'-fullscreen').click();await settle();
    const scrolled=await viewport.evaluate(el=>[el.scrollLeft,el.scrollTop]);
    expect(Math.abs(scrolled[0]-initial[0])).toBeLessThanOrEqual(2);
    expect(scrolled[1]).toBeGreaterThan(initial[1]+70);
    await enterFullscreen(page, prefix);
    const outlineButton = page.locator('#'+prefix+'-outline-toggle');
    const outline = page.locator('#'+prefix+'-outline');
    await expect(outline.getByRole('button',{name:'Introduction',exact:true})).toBeVisible();
    expect(await outlineButton.evaluate(b=>b === b.parentElement.firstElementChild)).toBe(true);
    const root=outline.getByRole('button',{name:'Introduction',exact:true}).locator('..');
    const expand=root.locator('.outline-toggle');
    if (await expand.getAttribute('aria-expanded') !== 'true') await expand.click();
    const child=outline.getByRole('button',{name:'Methods and measurements',exact:true});
    await expect(child).toBeVisible();
    await child.click();
    await expect(child).toHaveAttribute('aria-current','location');
    await expect(child.locator('.outline-line')).toHaveText('1');
    await expand.click();await expect(child).toBeHidden();
    await expect(pane.locator('.pdf-file-caption')).toHaveCount(1);
    expect(await pane.locator('.pdf-file-caption').evaluate(el=>el.parentElement.matches('.pdf-toolbar,.asset-toolbar'))).toBe(true);
    await outlineButton.click();await expect(outline).toBeHidden();
    await outlineButton.click();await expect(outline).toBeVisible();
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
    await expect(outline).toBeHidden();
    await expect(zoom).toHaveValue(chosenZoom);
  }
});
