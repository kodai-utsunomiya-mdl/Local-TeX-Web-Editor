import { test, expect } from '@playwright/test';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const repository = path.resolve(import.meta.dirname, '..');
const origin = 'http://127.0.0.1:41543';
const pixelPNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABQAAAAKCAIAAAA7N+mxAAAAF0lEQVR4nGNUbipkIBcwka1zVPOI0QwArkYBKjdurAMAAAAASUVORK5CYII=', 'base64');
let javascript;

test.beforeAll(async () => {
  const bundled = await build({
    stdin: {
      contents: `import { MarkdownRichEditor } from './markdown-rich-editor.js';
        import { EditorState } from '@codemirror/state';
        import { history, undo, redo, isolateHistory } from '@codemirror/commands';
        import { setLanguage } from './i18n.js';
        setLanguage('ja');
        window.richChanges = []; window.richSelections = []; window.richErrors = []; window.richLinks = []; window.revokedImages = []; window.richStateChanges = 0;
        const revoke = URL.revokeObjectURL.bind(URL); URL.revokeObjectURL = url => { revokedImages.push(url); revoke(url); };
        let canonical;
        const applySource = transaction => {
          canonical = transaction.state;
          rich.setText(canonical.doc.toString(), transaction.changes);
          const selection = canonical.selection.main; rich.selectSource(selection.anchor, selection.head);
        };
        window.openRich = (text, path = 'notes/main.md', projectRoot = '/project/原稿') => {
          window.rich?.destroy();
          richChanges.length = richSelections.length = richErrors.length = richLinks.length = 0; richStateChanges = 0;
          window.richFontSize = 14; window.richZooms = [];
          document.documentElement.style.setProperty('--editor-font-size', '14px');
          canonical = EditorState.create({ doc: text, extensions: [history()] });
          window.rich = new MarkdownRichEditor({ host: document.getElementById('rich-host'), text, path, projectRoot, token: 'rich-test-token',
            zoom: { getSize: () => richFontSize, onSize: (size, origin) => {
              const restore = rich.prepareResize(origin);
              window.richFontSize = Math.round(size * 10) / 10;
              document.documentElement.style.setProperty('--editor-font-size', richFontSize + 'px');
              restore(); richZooms.push(richFontSize);
            } },
            onChange: change => {
              if (change.beforeText !== canonical.doc.toString()) throw new Error('The canonical source changed.');
              const transaction = canonical.update({ changes: change.changes, selection: change.selection, userEvent: change.userEvent,
                annotations: change.userEvent !== 'input.type' ? isolateHistory.of('full') : undefined });
              canonical = transaction.state; richChanges.push(change);
              rich.setText(canonical.doc.toString(), transaction.changes);
            },
            onSelectionChange: selection => { richSelections.push(selection); canonical = canonical.update({ selection }).state; },
            onStateChange: () => { richStateChanges++; },
            onUndo: () => undo({ state: canonical, dispatch: applySource }), onRedo: () => redo({ state: canonical, dispatch: applySource }),
            onFind: () => { window.findRequested = true; },
            onOpenFile: (path, options) => richLinks.push({ path, ...options }), onError: error => richErrors.push(String(error.message || error)),
          });
        };
        window.sourceText = () => canonical.doc.toString();
        window.selectRichText = text => { const from = rich.text.indexOf(text); rich.selectSource(from, from + text.length); rich.focus(); };
        window.pasteRich = (plain, html = '') => {
          const data = new DataTransfer(); data.setData('text/plain', plain); if (html) data.setData('text/html', html);
          rich.view.dom.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
        };
        openRich('');`,
      resolveDir: path.join(repository, 'web/src'),
    },
    bundle: true, format: 'esm', write: false,
  });
  javascript = bundled.outputFiles[0].text;
});

async function openEditor(page, text) {
  const requests = [];
  await page.route(`${origin}/**`, async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === '/rich.js') return route.fulfill({ contentType: 'text/javascript', body: javascript });
    if (url.pathname === '/api/asset') {
      requests.push({ path: url.searchParams.get('path'), headers: request.headers() });
      return route.fulfill({ contentType: 'image/png', body: pixelPNG });
    }
    if (['/style.css', '/markdown-rich-editor.css'].includes(url.pathname)) return route.fulfill({ contentType: 'text/css', body: await readFile(path.join(repository, 'web/src', url.pathname.slice(1))) });
    if (/^\/katex\/(?:katex\.min\.css|fonts\/[\w.-]+\.(?:woff2?|ttf))$/.test(url.pathname)) {
      const contentType = url.pathname.endsWith('.css') ? 'text/css' : 'font/woff2';
      return route.fulfill({ contentType, body: await readFile(path.join(repository, 'node_modules/katex/dist', url.pathname.slice('/katex/'.length))) });
    }
    if (url.pathname !== '/') return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="ja"><head><meta charset="utf-8">
      <link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/markdown-rich-editor.css"><link rel="stylesheet" href="/katex/katex.min.css">
      <style>body { display: flex; } #rich-host { width: 100%; height: 100%; }</style>
      </head><body><div id="rich-host"></div><script type="module" src="/rich.js"></script></body></html>` });
  });
  await page.goto(origin);
  await expect.poll(() => page.evaluate(() => typeof window.rich?.destroy === 'function')).toBe(true);
  await page.evaluate(text => openRich(text), text);
  return requests;
}
async function checkErrors(page) { expect(await page.evaluate(() => richErrors)).toEqual([]); }

test('画像は左クリックで右上に削除ボタンが現れ，画像や箇条書きの下で本文を続けられる',async({page})=>{
  const sample='![Figure](figures/chart.png)';
  await openEditor(page,sample);
  const rich=page.locator('.markdown-rich-document');
  const image=rich.locator('.rich-image img');
  await image.click();const remove=rich.locator('.rich-image-remove');
  await expect(remove).toBeVisible();await remove.click();await expect(image).toHaveCount(0);
  await rich.press(process.platform==='darwin'?'Meta+z':'Control+z');await expect(image).toBeVisible();
  for (const [source,tag] of [[sample,'img'],['- First\n- Second','ul'],['> A quotation','blockquote'],['a $x$','.rich-math-inline'],['$$\ny\n$$','.rich-math-block']]) {
    await page.evaluate(text=>openRich(text),source);
    const rect=await rich.locator(tag).first().boundingBox();
    await page.mouse.click(rect.x+8,rect.y+rect.height+14);await page.keyboard.insertText('Following paragraph');
    await expect(rich.locator(':scope > p').last()).toHaveText('Following paragraph');
  }
});

test('数式を選んで Delete を押すと式だけを削除し，入力欄では文字だけを削除する',async({page})=>{
  const sample='Before $xy$ after.\n\n$$\nz+w\n$$';
  await openEditor(page,sample);
  const rich=page.locator('.markdown-rich-document'), inline=rich.locator('.rich-math-inline');
  await inline.locator('.rich-math-preview').click();await page.keyboard.press('Delete');
  await expect(inline).toHaveCount(0);await expect(rich.locator('.rich-math-block')).toHaveCount(1);
  await rich.press(process.platform==='darwin'?'Meta+z':'Control+z');await expect(inline).toHaveCount(1);
  await inline.locator('.rich-math-preview').click();const field=inline.locator('textarea');await field.focus();
  await field.press('Home');await field.press('Delete');await expect(field).toHaveValue('y');await expect(inline).toHaveCount(1);
});

test('本文の末尾の表からクリックまたはキー操作で次の段落を書ける',async({page})=>{
  const text='| A | B |\n| --- | --- |\n| 1 | 2 |\n';
  await openEditor(page,text);
  const rich=page.locator('.markdown-rich-document');
  const table=rich.locator('table').first();
  await expect(table).toBeVisible();
  const bounds=await table.boundingBox();
  await page.mouse.click(bounds.x+20,bounds.y+bounds.height+14);
  await page.keyboard.insertText('After the table');
  await expect(rich.locator(':scope > p').last()).toHaveText('After the table');
  await page.evaluate(value=>openRich(value),text);
  await rich.locator('td').last().click();
  await page.keyboard.press(process.platform==='darwin'?'Meta+Enter':'Control+Enter');await page.keyboard.insertText('Next paragraph');
  await expect(rich.locator(':scope > p').last()).toHaveText('Next paragraph');
});

test('wheel，ピンチ，Safari のジェスチャーで文字を拡大し，本文と選択範囲と Undo を続ける', async ({ page }) => {
  const original = Array.from({ length: 70 }, (_, index) => `Paragraph ${index + 1}: text for the visual editor.\n\n`).join('');
  await openEditor(page, original);
  const paragraph = page.locator('.markdown-rich-document p').filter({ hasText: 'Paragraph 35:' });
  await paragraph.scrollIntoViewIfNeeded();
  await page.evaluate(() => { selectRichText('Paragraph 35'); rich.command('bold'); });
  await expect(paragraph.locator('strong')).toHaveText('Paragraph 35');
  const before = await page.evaluate(() => {
    window.zoomDocument = rich.view.state.doc; window.zoomSelection = rich.view.state.selection;
    const box = rich.view.coordsAtPos(zoomSelection.from);
    return { top: box.top, x: box.left + 2, y: (box.top + box.bottom) / 2, browserScale: window.visualViewport.scale };
  });
  await page.mouse.move(before.x, before.y);
  await page.keyboard.down('Control'); await page.mouse.wheel(0, -80); await page.keyboard.up('Control');
  await expect.poll(() => page.evaluate(() => richFontSize)).toBe(16.4);
  expect(await page.evaluate(() => rich.view.state.doc === zoomDocument && rich.view.state.selection.eq(zoomSelection))).toBe(true);
  expect(Math.abs(await page.evaluate(() => rich.view.coordsAtPos(zoomSelection.from).top) - before.top)).toBeLessThan(2);

  const point = await paragraph.evaluate(element => { const box = element.getBoundingClientRect(); return { x: box.left + 110, y: box.top + 12 }; });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  try {
    const points = distance => [{ x: point.x - distance, y: point.y, id: 1 }, { x: point.x + distance, y: point.y, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(20) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(30) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => richFontSize)).toBe(24.6);
  } finally { await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.detach(); }
  expect(await page.evaluate(() => rich.view.state.doc === zoomDocument && rich.view.state.selection.eq(zoomSelection))).toBe(true);
  await page.evaluate(point => {
    for (const [type, scale] of [['gesturestart', 1], ['gesturechange', .75], ['gestureend', .75]]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { scale, clientX: point.x, clientY: point.y }); rich.host.dispatchEvent(event);
    }
  }, point);
  await expect.poll(() => page.evaluate(() => richFontSize)).toBe(18.5);
  expect(await page.evaluate(() => rich.view.state.doc === zoomDocument && rich.view.state.selection.eq(zoomSelection))).toBe(true);
  expect(await page.evaluate(() => window.visualViewport.scale)).toBe(before.browserScale);
  expect(await page.evaluate(() => richChanges.length)).toBe(1);
  await page.keyboard.press('Control+z'); await expect(paragraph.locator('strong')).toHaveCount(0);
  expect(await page.evaluate(() => sourceText())).toBe(original);
  await page.keyboard.press('Control+Shift+Z'); await expect(paragraph.locator('strong')).toHaveText('Paragraph 35');
  await checkErrors(page);
});

test('数式の TeX とコード言語で IME を入力中は拡大を止め，確定後も同じ入力欄と選択範囲を使う', async ({ page }) => {
  await openEditor(page, 'Before\n\n$$\nx^2\n$$\n\n```js\nconst n = 1;\n```\n');
  await page.locator('.rich-math-preview').click();
  for (const selector of ['.rich-math-input', '.rich-code-language']) {
    const field = page.locator(selector); await field.focus();
    await field.evaluate(element => {
      window.compositionField = element;
      element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      element.value = '日本語'; element.setSelectionRange(1, 2);
      element.dispatchEvent(new InputEvent('input', { bubbles: true, data: '日本語', inputType: 'insertCompositionText', isComposing: true }));
    });
    await expect.poll(() => page.evaluate(() => rich.composing)).toBe(true);
    const size = await page.evaluate(() => richFontSize);
    expect(await field.evaluate(element => {
      const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, metaKey: true, deltaY: -120 });
      element.dispatchEvent(wheel);
      const start = new Event('gesturestart', { bubbles: true, cancelable: true }); element.dispatchEvent(start);
      const change = Object.assign(new Event('gesturechange', { bubbles: true, cancelable: true }), { scale: 2 }); element.dispatchEvent(change);
      element.dispatchEvent(new Event('gestureend', { bubbles: true, cancelable: true }));
      return wheel.defaultPrevented && start.defaultPrevented && change.defaultPrevented;
    })).toBe(true);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    expect(await page.evaluate(() => richFontSize)).toBe(size);
    expect(await field.evaluate(element => element === compositionField && document.activeElement === element && element.value === '日本語' && element.selectionStart === 1 && element.selectionEnd === 2)).toBe(true);
    await field.evaluate(element => element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語' })));
    await expect.poll(() => page.evaluate(() => rich.composing)).toBe(false);
    await field.evaluate(element => {
      const box = element.getBoundingClientRect();
      element.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -60, clientX: box.left + 30, clientY: box.top + 20 }));
    });
    await expect.poll(() => page.evaluate(() => richFontSize)).toBeGreaterThan(size);
    expect(await field.evaluate(element => element === compositionField && document.activeElement === element && element.value === '日本語' && element.selectionStart === 1 && element.selectionEnd === 2)).toBe(true);
  }
  expect(await page.locator('.rich-math-input').evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBe(await page.evaluate(() => richFontSize));
  expect(await page.evaluate(() => sourceText())).toContain('日本語');
  await checkErrors(page);
});

test('開いた Markdown を変えずに表示し，装飾と入力を原稿の Undo で戻せる', async ({ page }) => {
  const original = '#  Title\n\nA sentence.\n\n~~~txt\nunchanged\n~~~\n\n[reference]: next.md\n';
  await openEditor(page, original);
  await expect(page.locator('.markdown-rich-document h1')).toHaveText('Title');
  expect(await page.evaluate(() => sourceText())).toBe(original);
  expect(await page.evaluate(() => richChanges.length)).toBe(0);
  expect(await page.evaluate(() => {
    const state = rich.view.state;
    rich.setDocument({ text: rich.text, path: rich.path, projectRoot: rich.projectRoot });
    return state === rich.view.state;
  })).toBe(true);
  await page.evaluate(() => selectRichText('sentence'));
  await page.keyboard.press('Control+b');
  await expect(page.locator('.markdown-rich-document strong')).toHaveText('sentence');
  expect(await page.evaluate(() => sourceText())).toContain('**sentence**');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.markdown-rich-document strong')).toHaveCount(0);
  expect(await page.evaluate(() => sourceText())).toBe(original);
  await page.keyboard.press('Control+Shift+Z');
  await expect(page.locator('.markdown-rich-document strong')).toHaveText('sentence');
  await page.evaluate(() => { rich.selectSource(rich.text.indexOf('sentence') + 8); rich.focus(); });
  await page.keyboard.type(' updated');
  expect(await page.evaluate(() => sourceText())).toContain('updated');
  expect(await page.evaluate(() => sourceText())).toContain('~~~txt\nunchanged\n~~~');
  await checkErrors(page);
});

test('表のセルを編集し，行列を増減して Enter と Tab で移動する', async ({ page }) => {
  await openEditor(page, '| A | B |\n| --- | --- |\n| one | two |\n');
  await page.evaluate(() => selectRichText('one')); await page.keyboard.type('edited');
  await expect(page.locator('td').first()).toHaveText('edited');
  await page.keyboard.press('Tab'); await page.keyboard.type(' plus');
  await expect(page.locator('td').nth(1)).toContainText('plus');
  await page.keyboard.press('Enter');
  await expect(page.locator('table tr')).toHaveCount(3);
  await page.keyboard.type('new row');
  expect(await page.evaluate(() => sourceText())).toContain('new row');
  await page.evaluate(() => { selectRichText('A'); rich.command('addRowBefore'); });
  await expect(page.locator('table tr')).toHaveCount(4);
  await expect(page.locator('table tr').first().locator('th')).toHaveCount(2);
  await expect(page.locator('table tr').nth(1).locator('th')).toHaveCount(0);
  await page.locator('table th').first().click();
  await page.locator('[data-rich-command="deleteRow"]').click();
  await expect(page.locator('table tr')).toHaveCount(3);
  await expect(page.locator('table tr').first().locator('th')).toHaveCount(2);
  await page.evaluate(() => { selectRichText('edited'); rich.command('addColumnAfter'); });
  await expect(page.locator('table tr').first().locator('th')).toHaveCount(3);
  await page.locator('[data-rich-command="deleteColumn"]').click();
  await expect(page.locator('table tr').first().locator('th')).toHaveCount(2);
  await page.setViewportSize({ width: 320, height: 650 });
  expect(await page.locator('#rich-host').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await checkErrors(page);
});

test('タスクのチェックと Markdown の入力規則を使い，リストを入れ子にできる', async ({ page }) => {
  await openEditor(page, '- [ ] First\n- [x] Second\n');
  const checks = page.locator('.rich-task-checkbox');
  await checks.first().check();
  expect(await page.evaluate(() => sourceText())).toContain('- [x] First');
  await page.evaluate(() => { selectRichText('Second'); rich.selectSource(rich.text.indexOf('Second') + 6); rich.focus(); });
  await page.keyboard.press('Enter'); await page.keyboard.type('Third');
  await expect(checks).toHaveCount(3); await expect(checks.nth(2)).not.toBeChecked();
  await page.keyboard.press('Tab'); await expect(page.locator('.markdown-rich-document ul ul')).toHaveCount(1);
  await page.keyboard.press('Shift+Tab'); await expect(page.locator('.markdown-rich-document ul ul')).toHaveCount(0);
  await page.evaluate(() => openRich(''));
  await page.locator('.markdown-rich-document').click(); await page.keyboard.type('# Heading');
  await expect(page.locator('.markdown-rich-document h1')).toHaveText('Heading');
  await page.keyboard.press('Enter'); await page.keyboard.type('- [ ] New task');
  await expect(page.locator('.rich-task-checkbox')).toHaveCount(1);
  expect(await page.evaluate(() => sourceText())).toContain('- [ ] New task');
  await checkErrors(page);
});

test('数式を TeX で編集し，日本語の入力中にも同じ入力欄を使う', async ({ page }) => {
  await openEditor(page, 'Equation $`x^2`$.\n\n$$\na+b\n$$\n');
  await expect(page.locator('.rich-math .katex')).toHaveCount(2);
  await page.locator('.rich-math-preview').first().click();
  const input = page.locator('.rich-math-input').first();
  await input.fill('x_1^2');
  expect(await page.evaluate(() => sourceText())).toContain('$`x_1^2`$');
  expect(await input.evaluate(element => {
    const selection = element.selectionStart;
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    window.mathInputBefore = element;
    rich.setDocument({ text: rich.text, path: rich.path, projectRoot: rich.projectRoot });
    return document.activeElement === element && element.selectionStart === selection;
  })).toBe(true);
  await input.evaluate(element => {
    element.value = '\\text{日本語} + x';
    element.setSelectionRange(element.value.length, element.value.length);
    element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText', data: '日本語', isComposing: true }));
    element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語' }));
  });
  expect(await page.evaluate(() => mathInputBefore === document.querySelector('.rich-math-input'))).toBe(true);
  expect(await page.evaluate(() => sourceText())).toContain('\\text{日本語} + x');
  await input.press('Escape');
  await page.evaluate(() => rich.command('math', { displayMode: true }));
  await expect(page.locator('.rich-math-input:visible')).toHaveCount(1);
  await page.locator('.rich-math-input:visible').fill('\\frac{1}{n}');
  expect(await page.evaluate(() => sourceText())).toContain('\\frac{1}{n}');
  await page.evaluate(() => rich.setReadOnly(true));
  await expect(page.locator('.rich-math-input:visible')).toHaveAttribute('readonly', '');
  expect(await page.evaluate(() => rich.command('bold'))).toBe(false);
  await checkErrors(page);
});

test('Markdown の貼付けとコードを編集し，外部更新で編集通知を増やさない', async ({ page }) => {
  await openEditor(page, 'Text\n');
  await page.evaluate(() => { selectRichText('Text'); pasteRich('## Pasted\n\n**bold** text\n\n```js\nconst x = 1;\n```\n'); });
  await expect(page.locator('.markdown-rich-document h2')).toHaveText('Pasted');
  await expect(page.locator('.markdown-rich-document strong')).toHaveText('bold');
  const language = page.locator('.rich-code-language'); await language.fill('typescript');
  expect(await page.evaluate(() => sourceText())).toContain('```typescript');
  await page.evaluate(() => selectRichText('const x = 1;')); await page.keyboard.type('const x: number = 2;');
  await expect(page.locator('.rich-code-block code')).toHaveText('const x: number = 2;');
  await page.evaluate(() => {
    window.countBeforeExternal = richChanges.length;
    rich.setText('New external text\n');
    rich.selectSource(3);
  });
  await expect(page.locator('.markdown-rich-document')).toContainText('New external text');
  expect(await page.evaluate(() => richChanges.length === countBeforeExternal)).toBe(true);
  await checkErrors(page);
});

test('ローカル画像を認証して表示し，外部画像はリンクにし，文書のリンクを開く', async ({ page }) => {
  const requests = await openEditor(page, '![図](../images/figure.png)\n\n![External](https://example.com/image.png)\n\n[Next](next.md#section)\n');
  const local = page.locator('.rich-image img');
  await expect(local).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => local.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(requests).toHaveLength(1);
  expect(requests[0].path).toBe('images/figure.png');
  expect(requests[0].headers['x-local-token']).toBe('rich-test-token');
  expect(requests[0].headers['x-project-root']).toBe(encodeURIComponent('/project/原稿'));
  await expect(page.getByRole('link', { name: 'External' })).toHaveAttribute('href', 'https://example.com/image.png');
  await expect(page.locator('img[src^="https:"]')).toHaveCount(0);
  await page.getByRole('link', { name: 'Next' }).click({ modifiers: ['Control'] });
  expect(await page.evaluate(() => richLinks)).toEqual([{ path: 'notes/next.md', fragment: 'section' }]);
  const imageURL = await local.getAttribute('src');
  await page.evaluate(() => rich.setText('Text only\n'));
  expect(await page.evaluate(url => revokedImages.includes(url), imageURL)).toBe(true);
  await page.evaluate(() => { openRich('Text'); selectRichText('Text'); pasteRich('bad', '<a href="javascript:window.executedLink=true">bad</a>'); });
  const invalid = page.locator('a[data-rich-link]');
  await expect(invalid).toHaveAttribute('data-rich-link', 'javascript:window.executedLink=true');
  await expect(invalid).not.toHaveAttribute('href', /.+/);
  await invalid.click({ modifiers: ['Control'] });
  expect(await page.evaluate(() => Boolean(window.executedLink))).toBe(false);
  await checkErrors(page);
});

test('画像を上書きした後，同じ画像の表示をまとめて更新する', async ({ page }) => {
  const original = '![First](../images/figure.png)\n\n![Second](../images/figure.png)\n\n![Other](../images/other.png)\n';
  const requests = await openEditor(page, original);
  const first = page.getByRole('img', { name: 'First', exact: true });
  const second = page.getByRole('img', { name: 'Second', exact: true });
  const other = page.getByRole('img', { name: 'Other', exact: true });
  await expect(first).toHaveAttribute('src', /^blob:/);
  await expect(second).toHaveAttribute('src', /^blob:/);
  await expect(other).toHaveAttribute('src', /^blob:/);
  const previous = await first.getAttribute('src'), otherURL = await other.getAttribute('src');
  expect(await second.getAttribute('src')).toBe(previous);
  expect(requests).toHaveLength(2);
  expect(await page.evaluate(() => rich.refreshImages('images/figure.png'))).toBe(true);
  await expect(first).toHaveAttribute('src', /^blob:/);
  await expect(first).not.toHaveAttribute('src', previous);
  await expect(second).toHaveAttribute('src', await first.getAttribute('src'));
  await expect(other).toHaveAttribute('src', otherURL);
  expect(requests.filter(request => request.path === 'images/figure.png')).toHaveLength(2);
  expect(requests.filter(request => request.path === 'images/other.png')).toHaveLength(1);
  expect(await page.evaluate(url => revokedImages.includes(url), previous)).toBe(true);
  expect(await page.evaluate(() => sourceText())).toBe(original);
  expect(await page.evaluate(() => richChanges.length)).toBe(0);
  await page.evaluate(() => { rich.refreshImages('images/figure.png'); rich.refreshImages('images/figure.png'); });
  await expect(first).toHaveAttribute('src', /^blob:/);
  await expect(second).toHaveAttribute('src', await first.getAttribute('src'));
  await checkErrors(page);
});


test('横線を Enter と Space で確定して続きへ進み，入力規則を取り消せる', async ({ page }) => {
  await openEditor(page, '');
  await page.locator('.markdown-rich-document').click(); await page.keyboard.type('---');
  await expect(page.locator('.markdown-rich-document hr')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('.markdown-rich-document hr')).toHaveCount(1);
  expect(await page.evaluate(() => rich.view.state.selection.$from.parent.type.name)).toBe('paragraph');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.markdown-rich-document hr')).toHaveCount(0);
  await expect(page.locator('.markdown-rich-document p')).toHaveText('---');
  await page.keyboard.press('Space');
  await expect(page.locator('.markdown-rich-document hr')).toHaveCount(1);
  await page.keyboard.type('After');
  await expect(page.locator('.markdown-rich-document p')).toHaveText('After');
  expect(await page.evaluate(() => sourceText())).toBe('---\n\nAfter');
  await checkErrors(page);
});

test('日本語に接した数式を入力した区切りで変換し，原稿の Undo と Redo で戻す', async ({ page }) => {
  await openEditor(page, '日本語の後');
  for (const notation of ['$x$', '$`x_1`$', '\\(x^2\\)']) {
    await page.evaluate(() => { openRich('日本語の後'); rich.selectSource(3); rich.focus(); });
    await page.keyboard.type(notation.slice(0, -1));
    await expect(page.locator('.rich-math-inline')).toHaveCount(0);
    const before = await page.evaluate(() => sourceText());
    await page.keyboard.type(notation.slice(-1));
    await expect(page.locator('.rich-math-inline .katex')).toHaveCount(1);
    expect(await page.evaluate(() => sourceText())).toBe(`日本語${notation}の後`);
    await page.keyboard.press('Control+z');
    await expect(page.locator('.rich-math-inline')).toHaveCount(0);
    expect(await page.evaluate(() => sourceText())).toBe(before);
    await page.keyboard.press('Control+Shift+Z');
    await expect(page.locator('.rich-math-inline .katex')).toHaveCount(1);
    expect(await page.evaluate(() => sourceText())).toBe(`日本語${notation}の後`);
    await checkErrors(page);
  }
});

test('日本語に続く装飾を変換し，コードとエスケープした数式を文字として編集する', async ({ page }) => {
  await openEditor(page, '日本語');
  for (const [notation, selector] of [['**太字**', 'strong'], ['*斜体*', 'em'], ['~~取消~~', 's'], ['`コード`', 'code']]) {
    await page.evaluate(() => { openRich('日本語'); rich.selectSource(3); rich.focus(); });
    await page.keyboard.type(notation);
    await expect(page.locator(`.markdown-rich-document ${selector}`)).toHaveCount(1);
    expect(await page.evaluate(() => sourceText())).toBe(`日本語${notation}`);
    await checkErrors(page);
  }
  await page.evaluate(() => { openRich(''); rich.focus(); });
  await page.keyboard.type('`$x$ **bold**`');
  await expect(page.locator('.markdown-rich-document code')).toHaveText('$x$ **bold**');
  await expect(page.locator('.rich-math-inline')).toHaveCount(0);
  await page.evaluate(() => { openRich(''); rich.focus(); });
  await page.keyboard.type('\\$x$');
  await expect(page.locator('.markdown-rich-document p')).toHaveText('\\$x$');
  await expect(page.locator('.rich-math-inline')).toHaveCount(0);
  await checkErrors(page);
});

test('IME の確定後に数式を変換し，ツールバーへ storedMarks と外部状態の変更を通知する', async ({ page }) => {
  await openEditor(page, '');
  await page.locator('.markdown-rich-document').click();
  await page.evaluate(() => {
    rich.view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    rich.view.dispatch(rich.view.state.tr.insertText('日本語$`x`$'));
  });
  await expect(page.locator('.rich-math-inline')).toHaveCount(0);
  await expect(page.locator('.markdown-rich-document p')).toHaveText('日本語$`x`$');
  await page.evaluate(() => rich.view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語$`x`$' })));
  await expect(page.locator('.rich-math-inline .katex')).toHaveCount(1);
  expect(await page.evaluate(() => sourceText())).toBe('日本語$`x`$');
  expect(await page.evaluate(() => {
    openRich('Text');
    const before = richStateChanges; rich.command('bold');
    return richStateChanges > before && rich.view.state.storedMarks?.some(mark => mark.type.name === 'strong');
  })).toBe(true);
  expect(await page.evaluate(() => {
    const before = richStateChanges; rich.setText('External'); rich.selectSource(2); rich.setReadOnly(true);
    return richStateChanges >= before + 3;
  })).toBe(true);
  await checkErrors(page);
});

test('指定した区切りで数式を挿入し，渡された TeX は表示状態で示す', async ({ page }) => {
  await openEditor(page, '');
  for (const [displayMode, delimiter] of [[false, '$`'], [false, '$'], [false, '\\('], [true, '$$'], [true, '\\[']]) {
    await page.evaluate(({ displayMode, delimiter }) => { openRich(''); rich.command('math', { tex: 'x_1', displayMode, delimiter }); }, { displayMode, delimiter });
    await expect(page.locator('.rich-math .katex')).toHaveCount(1);
    await expect(page.locator('.rich-math-input:visible')).toHaveCount(0);
    expect(await page.evaluate(() => rich.view.state.selection.node.attrs.delimiter)).toBe(delimiter);
    await page.locator('.rich-math-preview').click();
    await expect(page.locator('.rich-math-input:visible')).toHaveCount(1);
    await page.evaluate(() => rich.command('math', { tex: 'y^2', displayMode: false, delimiter: '$`' }));
    await expect(page.locator('.rich-math')).toHaveCount(1);
    await expect(page.locator('.rich-math-input:visible')).toHaveCount(0);
    expect(await page.evaluate(() => sourceText())).toBe('$`y^2`$');
    await checkErrors(page);
  }
});
