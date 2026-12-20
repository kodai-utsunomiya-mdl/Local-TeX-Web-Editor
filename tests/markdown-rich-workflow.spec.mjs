import { expect } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test as editorTest, json, openProject, openEditor, setAutoSave } from './editor-fixtures.mjs';

const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
const mode = page => page.locator('#markdown-editor-mode');
const rich = (page, secondary = false) => page.locator(`#markdown-rich-${secondary ? 'secondary' : 'primary'} .ProseMirror`);
const source = (page, secondary = false) => page.getByTestId(secondary ? 'editor-secondary' : 'editor').locator('.cm-content');
const sourceText = async (page, secondary = false) => (await source(page, secondary).locator('.cm-line').allTextContents()).join('\n');

const test = editorTest.extend({
  pageErrors: [async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});
test.use({ interfaceLanguage: 'en', projectDirectory: 'Research notes' });

const originalParagraph = 'We compare a regularized linear model with the current baseline.';
const originalMarkdown = [
  '# Research notes',
  '',
  originalParagraph,
  '',
  '## Model',
  '',
  '$$',
  '\\mathcal{L}(w) = \\frac{1}{2n}\\|Xw-y\\|^2 + \\frac{\\lambda}{2}\\|w\\|^2.',
  '$$',
  '',
  '## Experiment plan',
  '',
  '- [x] Prepare the training data',
  '- [x] Record the baseline',
  '- [ ] Compare three values of the regularization parameter',
  '',
  '## Results',
  '',
  '| Model | Validation error | Next step |',
  '| --- | ---: | --- |',
  '| Baseline | 0.142 | Recorded |',
  '| Regularized model | 0.128 | Repeat with three seeds |',
  '',
  '> Keep preprocessing identical for every run.',
  '> Compare residuals on the same validation split.',
  '',
  '<!-- Keep this comment in the source. -->',
  '',
  '~~~python',
  'print("original")',
  '~~~',
  '',
  '[paper]: https://example.org/paper "Original title"',
  '',
].join('\n');

async function openMarkdown(page, session, text = originalMarkdown, name = 'notes.md') {
  const file = path.join(session.project, name);
  await writeFile(file, text);
  await openProject(session);
  await openEditor(page, session);
  await setAutoSave(page, false);
  await page.getByTestId(`file-${name}`).click();
  await expect(mode(page)).toHaveValue('rich');
  await expect(rich(page)).toBeVisible();
  return file;
}

async function appendToParagraph(page, text, addition, secondary = false) {
  const paragraph = rich(page, secondary).locator('p').filter({ hasText: text }).first();
  await paragraph.click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(addition);
  await expect(paragraph).toHaveText(text + addition);
}

async function expectPreview(page, visible) {
  await expect(page.locator('#toggle-preview')).toHaveAttribute('aria-pressed', String(visible));
  if (visible) {
    await expect(page.locator('#app-shell')).not.toHaveClass(/\bpreview-hidden\b/);
    await expect(page.locator('#pdf-pane')).toBeVisible();
  } else {
    await expect(page.locator('#app-shell')).toHaveClass(/\bpreview-hidden\b/);
    await expect(page.locator('#pdf-pane')).toBeHidden();
  }
}

async function saveMarkdown(page, file, text) {
  await page.keyboard.press(`${modifier}+s`);
  await expect.poll(() => readFile(file, 'utf8')).toBe(text);
}

test('Markdown は直接編集で開き，ソースと往復しても元の記法が続く', async ({ page, session }, testInfo) => {
  const file = await openMarkdown(page, session);
  await expect(source(page)).toBeHidden();
  await expectPreview(page, false);
  await expect(rich(page).getByRole('heading', { name: 'Research notes', exact: true })).toBeVisible();
  await expect(rich(page).locator('table')).toBeVisible();
  await expect(rich(page).locator('.katex').first()).toBeVisible();
  await expect(page.locator('#toast')).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('markdown-direct-editing.png') });

  await mode(page).selectOption('source');
  await expect(source(page)).toBeVisible();
  await expect(rich(page)).toBeHidden();
  await expectPreview(page, true);
  await expect(page.getByTestId('markdown-preview')).toBeVisible();
  await expect.poll(() => sourceText(page)).toBe(originalMarkdown);

  await mode(page).selectOption('rich');
  await expect(rich(page)).toBeVisible();
  await expectPreview(page, false);
  await mode(page).selectOption('source');
  await expect.poll(() => sourceText(page)).toBe(originalMarkdown);
  await saveMarkdown(page, file, originalMarkdown);
});

test('段落を直接編集して保存し，再読み込み後も本文と編集していない記法が一致する', async ({ page, session }) => {
  const file = await openMarkdown(page, session);
  const addition = ' The next run will use the same train and validation split.';
  const expected = originalMarkdown.replace(originalParagraph, originalParagraph + addition);
  await appendToParagraph(page, originalParagraph, addition);
  await saveMarkdown(page, file, expected);

  await page.reload();
  await expect(mode(page)).toHaveValue('rich');
  await expect(rich(page)).toBeVisible();
  await expect(rich(page).locator('p').filter({ hasText: originalParagraph }).first()).toHaveText(originalParagraph + addition);
  await expectPreview(page, false);
  await mode(page).selectOption('source');
  await expect.poll(() => sourceText(page)).toBe(expected);
  expect(await readFile(file, 'utf8')).toBe(expected);
});

test('直接編集とソースの両方から同じ文書の Undo と Redo を使える', async ({ page, session }) => {
  const initial = '# Notes\n\nFirst paragraph.\n';
  const file = await openMarkdown(page, session, initial);
  const afterParagraph = initial.replace('First paragraph.', 'First paragraph. Edited in the rich view.');
  await appendToParagraph(page, 'First paragraph.', ' Edited in the rich view.');
  await mode(page).selectOption('source');
  await source(page).press(`${modifier}+z`);
  await expect.poll(() => sourceText(page)).toBe(initial);
  await source(page).press(`${modifier}+Shift+Z`);
  await expect.poll(() => sourceText(page)).toBe(afterParagraph);

  await mode(page).selectOption('rich');
  await rich(page).getByRole('heading', { name: 'Notes', exact: true }).click();
  await page.keyboard.press('End');
  await rich(page).press(`${modifier}+z`);
  await expect(rich(page).locator('p')).toHaveText('First paragraph.');
  await expect.poll(() => page.evaluate(() => getSelection()?.anchorNode?.parentElement?.closest('p')?.textContent)).toBe('First paragraph.');
  await rich(page).press(`${modifier}+Shift+Z`);
  await expect(rich(page).locator('p')).toHaveText('First paragraph. Edited in the rich view.');

  await mode(page).selectOption('source');
  await source(page).press(`${modifier}+Home`);
  await page.keyboard.press('End');
  await page.keyboard.insertText(' revised');
  const afterHeading = afterParagraph.replace('# Notes', '# Notes revised');
  await expect.poll(() => sourceText(page)).toBe(afterHeading);
  await mode(page).selectOption('rich');
  await expect(rich(page).getByRole('heading', { name: 'Notes revised', exact: true })).toBeVisible();
  await rich(page).press(`${modifier}+z`);
  await expect(rich(page).getByRole('heading', { name: 'Notes', exact: true })).toBeVisible();
  await mode(page).selectOption('source');
  await source(page).press(`${modifier}+Shift+Z`);
  await expect.poll(() => sourceText(page)).toBe(afterHeading);
  await saveMarkdown(page, file, afterHeading);
});

test('ビジュアル編集に戻るたびにプレビューを閉じ，TeX では最初からプレビューを表示する', async ({ page, session }) => {
  await openMarkdown(page, session, '# Notes\n\nPreview preferences.\n');
  await expectPreview(page, false);
  await page.locator('#toggle-preview').click();
  await expectPreview(page, true);
  await expect(page.locator('#markdown-scroll-sync')).toBeHidden();
  await mode(page).selectOption('source');
  await expectPreview(page, true);
  await expect(page.locator('#markdown-scroll-sync')).toBeVisible();
  await page.locator('#toggle-preview').click();
  await expectPreview(page, false);
  await mode(page).selectOption('rich');
  await expectPreview(page, false);
  await mode(page).selectOption('source');
  await expectPreview(page, false);

  await page.locator('#editor-tabs .tab-select[data-path="main.tex"]').click();
  await expectPreview(page, true);
  await expect(page.locator('#pdf-preview')).toBeVisible();
  await page.locator('#editor-tabs .tab-select[data-path="notes.md"]').click();
  await expect(mode(page)).toHaveValue('source');
  await expectPreview(page, false);
  await expect.poll(async () => (await json(session, '/api/storage?key=preferences')).value).toMatchObject({
    markdownEditorModes: { primary: 'source' }, previewVisibility: { rich: false, markdown: false, source: true },
  });

  await page.reload();
  await expect(mode(page)).toHaveValue('source');
  await expect(source(page)).toBeVisible();
  await expectPreview(page, false);
  await mode(page).selectOption('rich');
  await expect(rich(page)).toBeVisible();
  await expectPreview(page, false);
  await page.locator('#editor-tabs .tab-select[data-path="main.tex"]').click();
  await expectPreview(page, true);
});

test('同じ Markdown を 2 つのペインでソースと直接編集にし，両方の変更を反映する', async ({ page, session }, testInfo) => {
  const initial = '# Shared notes\n\nText shared between panes.\n';
  const file = await openMarkdown(page, session, initial);
  await mode(page).selectOption('source');
  await page.locator('#split-editors').click();
  await page.locator('#primary-document').selectOption('notes.md');
  await page.locator('#secondary-document').selectOption('notes.md');
  await expect(mode(page)).toHaveValue('rich');
  await expect(source(page)).toBeVisible();
  await expect(rich(page, true)).toBeVisible();
  await expect(source(page, true)).toBeHidden();
  await expect(rich(page)).toBeHidden();

  const changedSource = '# Shared notes\n\nChanged in the source pane.\n';
  await source(page).click();
  await expect(mode(page)).toHaveValue('source');
  await page.keyboard.press(`${modifier}+a`);
  await page.keyboard.insertText(changedSource);
  await expect(rich(page, true).locator('p')).toHaveText('Changed in the source pane.');
  await appendToParagraph(page, 'Changed in the source pane.', ' Edited in the rich pane.', true);
  await expect(mode(page)).toHaveValue('rich');
  const expected = changedSource.replace('Changed in the source pane.', 'Changed in the source pane. Edited in the rich pane.');
  await expect.poll(() => sourceText(page)).toBe(expected);
  await saveMarkdown(page, file, expected);
  await page.screenshot({ path: testInfo.outputPath('markdown-two-editors.png') });
});

test('長い Markdown で表示を切り替え，ホームで再読み込みしても編集位置へ戻る', async ({ page, session }) => {
  const text = '# Long notes\n\n' + Array.from({ length: 100 }, (_, index) => `Paragraph ${index + 1} in the long document.\n\n`).join('');
  await openMarkdown(page, session, text);
  await mode(page).selectOption('source');
  await source(page).click();
  await page.keyboard.press(`${modifier}+End`);
  await mode(page).selectOption('rich');
  const lastParagraph = rich(page).locator('p').filter({ hasText: 'Paragraph 100 ' });
  await expect(lastParagraph).toBeInViewport();
  await page.keyboard.press(`${modifier}+Home`);
  await mode(page).selectOption('source');
  await expect(source(page).locator('.cm-line').filter({ hasText: '# Long notes' })).toBeInViewport();
  await page.keyboard.press(`${modifier}+End`);
  await mode(page).selectOption('rich');
  await expect(lastParagraph).toBeInViewport();
  await expect.poll(() => page.locator('#markdown-rich-primary').evaluate(element => element.scrollTop)).toBeGreaterThan(1000);

  await page.locator('#go-home').click();
  await expect(page.locator('#welcome')).toBeVisible();
  const meta = await json(session, '/api/state');
  const savedPosition = async () => (await json(session, `/api/storage?${new URLSearchParams({ key: `session:${meta.project.root}` })}`)).value?.workspace?.primary?.richScrollTop || 0;
  await expect.poll(savedPosition).toBeGreaterThan(1000);
  await page.reload();
  await expect(page.locator('#welcome')).toBeVisible();
  await page.locator('.project-home-card [data-action="open"]').first().click();
  await expect(rich(page)).toBeVisible();
  await expect(lastParagraph).toBeInViewport();
  expect(await savedPosition()).toBeGreaterThan(1000);
});

test('ビジュアル編集の書式をコピーし，編集画面とプレビューを全画面で開く', async ({page, session}) => {
  await openMarkdown(page, session, '# Notes\n\nSome **bold** words.\n');
  await page.locator('#editor-fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('editor-pane');
  const strong = rich(page).locator('strong');
  await strong.evaluate(el => {
    el.closest('[contenteditable]').focus();
    const range = document.createRange(); range.selectNodeContents(el);
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await expect.poll(() => strong.evaluate(el => el.ownerDocument.getSelection().toString())).toBe('bold');
  await expect.poll(() => strong.evaluate(el => {
    const data = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent('copy', {bubbles:true,cancelable:true,clipboardData:data}));
    return data.getData('text/plain');
  })).toBe('**bold**');
  await page.getByRole('button',{name:'Text color & highlight'}).click();
  const palette=page.locator('.markdown-color-palette:popover-open');
  await palette.locator('[data-markdown-paint="color"][data-value="#cc5252"]').click();
  await expect(rich(page).locator('[data-md-color="#cc5252"]')).toHaveText('bold');
  await page.getByRole('button',{name:'Text color & highlight'}).click();
  await expect(palette.locator('[data-markdown-paint="color"][data-value="#cc5252"]')).toHaveAttribute('aria-pressed','true');
  await expect(palette.locator('[data-markdown-paint="highlight"][data-value=""]')).toHaveAttribute('aria-pressed','true');
  await palette.locator('[data-markdown-paint="highlight"][data-value="#f4cd4e77"]').click();
  await expect(rich(page).locator('mark[data-md-highlight="#f4cd4e77"]')).toHaveText('bold');
  await page.locator('#editor-fullscreen').click();
  await mode(page).selectOption('source');
  await page.locator('#markdown-fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('markdown-preview-panel');
  await expect(page.locator('#markdown-preview-container span[style*="color"]')).toContainText('bold');
  await expect(page.locator('#markdown-preview-container mark')).toHaveText('bold');
  await page.locator('#markdown-fullscreen').click();
});

test('commits slash-command math with Enter and continues typing after it', async ({page, session}) => {
  await openMarkdown(page, session, '# Notes\n\nStart here.\n');
  await rich(page).getByText('Start here.').click();
  await page.keyboard.press('End');
  for (const name of ['Inline math','Display math']) {
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('/');
    await page.locator('.markdown-block-menu').getByRole('option',{name,exact:true}).click();
    const field = rich(page).locator('.rich-math-input:visible').last();
    await expect(field).toBeFocused();
    await field.fill('x');
    await field.dispatchEvent('keydown',{key:'Enter',isComposing:true});
    await expect(field).toBeFocused();
    if (name === 'Display math') {
      await field.press('End');
      await field.press('Shift+Enter');
      await page.keyboard.insertText('+y');
      await expect(field).toHaveValue('x\n+y');
    }
    await field.press('Enter');
    await page.keyboard.insertText('After the formula.');
    await expect(rich(page).locator('.rich-math-editor:visible')).toHaveCount(0);
    await expect(rich(page)).toContainText('After the formula.');
  }
  await expect(rich(page).locator('.rich-math')).toHaveCount(2);
  await expect(rich(page).locator('p').last()).toHaveText('After the formula.');
});

test('uses full-width Japanese quotations and preserves tight and loose list spacing', async ({page, session}) => {
  await openMarkdown(page,session,'# 測定の記録\n\n本文「引用」と測定。\n\n- 親項目\n  - 子項目の測定条件と結果をまとめて記録し、本文が二行に折り返されたときの間隔を確認する。\n- 次の項目\n\n## 考察\n\n1. 最初の段落\n\n2. 次の段落\n');
  async function measure(body) {
    return body.evaluate(el => {
      const p=[...el.querySelectorAll('p')].find(n=>n.textContent.includes('「'));
      const r=document.createRange();r.setStart(p.firstChild,2);r.setEnd(p.firstChild,3);
      const fontSize=parseFloat(getComputedStyle(p).fontSize);
      const ul=el.querySelector('ul'), nested=ul.querySelector('ul'), next=ul.children[1];
      const top=n=>n.getBoundingClientRect().top;
      return {quote:r.getBoundingClientRect().width/fontSize,
        indent:parseFloat(getComputedStyle(nested).paddingInlineStart)/fontSize,
        child:(top(nested)-top(ul))/fontSize,
        lines:nested.getBoundingClientRect().height/parseFloat(getComputedStyle(p).lineHeight),
        followingGap:(top(next)-nested.getBoundingClientRect().bottom)/fontSize,
        loose:parseFloat(getComputedStyle(el.querySelector('ol li p')).marginBottom)/fontSize};
    });
  }
  const check=async body=>{
    const m=await measure(body);
    await test.info().attach('markdown-layout.json',{body:JSON.stringify(m),contentType:'application/json'});
    expect(m.quote).toBeCloseTo(1,1);
    expect(m.indent).toBeCloseTo(2,1);
    expect(m.child-1.5).toBeCloseTo(.25,2);
    expect(m.followingGap).toBeCloseTo(.575,2);
    expect(m.loose).toBeLessThanOrEqual(.26);
    await body.evaluate(el=>{ el.style.maxWidth='300px'; });
    const wrapped=await measure(body);
    expect(wrapped.lines).toBeGreaterThan(1);
    expect(wrapped.child-1.5).toBeCloseTo(.25,2);
    expect(wrapped.followingGap).toBeCloseTo(.575,2);
    await body.evaluate(el=>{ el.style.removeProperty('max-width'); });
  };
  await check(rich(page));
  await test.info().attach('markdown-layout.png',{body:await rich(page).screenshot(),contentType:'image/png'});
  await mode(page).selectOption('source');
  if (!(await page.locator('#markdown-preview-container').isVisible())) await page.locator('#toggle-preview').click();
  await check(page.locator('#markdown-preview-container .markdown-body'));
});

test('a folder containing only plain text opens without a compile action', async ({page,session}) => {
  const folder=await mkdtemp(path.join(session.temp,'text-notes-'));
  await writeFile(path.join(folder,'note.txt'),'Plain text.');
  await json(session,'/api/project/open',{method:'POST',data:{path:folder}});
  await openEditor(page,session);await page.getByTestId('file-note.txt').click();
  const builds=[];page.on('request',r=>{if(new URL(r.url()).pathname==='/api/build' && r.method()==='POST') builds.push(r);});
  await expect(page.locator('#compile-bar')).toBeHidden();
  await source(page).press(modifier+'+Enter');await page.keyboard.insertText('x');
  await expect(source(page)).toContainText('x');await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(builds).toHaveLength(0);
});

test('a text tab cannot compile an unrelated TeX document and Markdown opens its own preview', async ({page,session}) => {
  await writeFile(path.join(session.project,'memo.txt'),'A plain text note.');
  await openMarkdown(page,session,'# Work log\n\nWorking notes.\n');
  const builds=[];
  page.on('request',r=>{if(r.method()==='POST' && new URL(r.url()).pathname==='/api/build') builds.push(r);});
  const action=page.getByTestId('compile-button'), preview=page.getByTestId('markdown-preview');
  await expect(preview).toBeHidden();
  await action.click(); await expect(preview.getByRole('heading',{name:'Work log'})).toBeVisible();
  await action.click(); await expect(preview).toBeHidden();
  await page.getByTestId('file-memo.txt').click();
  await expect(action).toBeHidden(); await expect(page.locator('#main-document')).toBeHidden();
  await source(page).press(modifier+'+Enter');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('#app-error')).toBeHidden();
  await page.getByTestId('file-main.tex').click(); await expect(action).toHaveText(/Compile/);
  await page.getByTestId('file-notes.md').click();
  await mode(page).selectOption('source');
  const picker=page.locator('[data-preview-choice]:visible').first();
  await picker.selectOption('pdf');
  await action.click();await expect(preview.getByRole('heading',{name:'Work log'})).toBeVisible();
  expect(builds).toHaveLength(0);
});

test('最近使ったフォルダーを開いた応答が途切れても，開いた原稿に戻る', async ({page,session}) => {
  const sibling = await mkdtemp(path.join(session.temp, 'resume-open-'));
  await writeFile(path.join(sibling, 'target.txt'), 'Target document');
  await json(session, '/api/project/open', { method:'POST',data:{path:sibling} });
  await openProject(session);
  await openEditor(page,session);
  await page.locator('#go-home').click();
  await page.route('**/api/project/open', async route => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  const card = page.getByRole('article').filter({ has:page.getByRole('heading',{ name:path.basename(sibling) }) });
  await card.getByRole('button',{name:'Open',exact:true}).click();
  await expect(page.getByTestId('file-target.txt')).toBeVisible();
});

test('狭いファイル一覧でタブと操作ボタンを押せて，選択した本文には配色の選択色を使う', async ({page,session}) => {
  await openProject(session); await openEditor(page,session);
  const pane = page.locator('#file-pane');
  await page.locator('#file-count').evaluate(el => { el.textContent = '1593'; });
  for (const width of [280,240,190]) {
    await pane.evaluate((el,w) => { el.style.width = w+'px'; },width);
    const overlap = await pane.evaluate(el => {
      const tab = el.querySelector('#outline-tab').getBoundingClientRect();
      return [...el.querySelectorAll('.title-actions button')].some(button => {
        const r = button.getBoundingClientRect();
        return r.width && tab.left < r.right && r.left < tab.right && tab.top < r.bottom && r.top < tab.bottom;
      });
    });
    expect(overlap).toBe(false);
  }
  const editor = source(page); await editor.click(); await editor.press(modifier+'+a');
  const selected = page.locator('#editor .cm-selectionBackground').first();
  await expect(selected).toBeVisible();
  const usesPalette = () => selected.evaluate(el => {
    const swatch = document.createElement('span'); swatch.style.backgroundColor='var(--selection)';
    el.parentNode.append(swatch);
    const color=getComputedStyle(swatch).backgroundColor; swatch.remove();
    return color === getComputedStyle(el).backgroundColor;
  });
  await expect.poll(usesPalette).toBe(true);
  await page.locator('#theme-toggle').click(); await editor.focus();
  await expect.poll(usesPalette).toBe(true);
});

test('起動直後に一度切断しても手動の再読み込みなしで原稿を開く', async ({page,session}) => {
  await openProject(session);
  let attempts = 0;
  await page.route('**/api/state', route => ++attempts === 1 ? route.abort('connectionreset') : route.continue());
  await openEditor(page,session);
  await expect(page.locator('#editor .cm-content')).toBeVisible();
  expect(attempts).toBeGreaterThan(1);
});

test('空の段落から見出しを挿入し，段落の移動を元に戻せる', async ({page,session}) => {
  const file=await openMarkdown(page,session,'# Notes\n\nFirst paragraph.\n\nSecond paragraph.\n');
  const editor=rich(page);
  await editor.getByText('Second paragraph.',{exact:true}).click();
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.insertText('/h2');
  await expect(page.getByRole('listbox',{name:'Insert a block'})).toBeVisible();
  await page.keyboard.press('Enter'); await page.keyboard.insertText('Results');
  await expect(editor.locator('h2')).toHaveText('Results');
  await page.keyboard.press('Alt+Shift+ArrowUp');
  await expect(editor.locator('h2 + p')).toHaveText('Second paragraph.');
  await page.keyboard.press(modifier+'+z'); await expect(editor.locator('p + h2')).toHaveText('Results');
  await page.keyboard.press(modifier+'+s'); await expect.poll(()=>readFile(file,'utf8')).toContain('Second paragraph.\n\n## Results');
  await editor.locator('h2').click(); await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.insertText('/table');
  await page.getByRole('option',{name:'Table options…',exact:true}).click();
  const dialog=page.locator('#insert-table-dialog');
  await expect(dialog).toBeVisible();
  await page.locator('#insert-table-rows').fill('3');
  await page.locator('#insert-table-columns').fill('3');
  await page.locator('#insert-table-header').uncheck();
  await dialog.locator('#insert-table-confirm').click();
  const table=editor.locator('table');
  await expect(table.locator('tr')).toHaveCount(3);
  await expect(table.locator('th')).toHaveCount(0);
  await expect(table.locator('td')).toHaveCount(9);
  expect((await table.innerText()).trim()).toBe('');
  await table.locator('tr').nth(1).locator('td').nth(1).click();
  await page.keyboard.insertText('Sample');
  const alignment=page.locator('.rich-column-align select:visible');
  await alignment.selectOption('center');
  const cells=table.locator('tr > td:nth-child(2)');
  for (const cell of await cells.all()) await expect(cell).toHaveCSS('text-align','center');
  await page.locator('[data-rich-command=addRowAfter]:visible').click();
  await expect(cells).toHaveCount(4);
  for (const cell of await cells.all()) await expect(cell).toHaveCSS('text-align','center');
  await mode(page).selectOption('source');
  await expect(source(page)).toContainText('<td align="center">');
  expect((await sourceText(page)).split('\n')).not.toContain('/table');
  await page.getByTestId('save-button').click();
  await expect(page.locator('#save-status')).toHaveText('Saved');
  await page.reload();
  await page.getByTestId('file-notes.md').click();
  await mode(page).selectOption('rich');
  await expect(table.locator('tr')).toHaveCount(4);
  await expect(table.locator('th')).toHaveCount(0);
  await expect(cells.filter({hasText:'Sample'})).toHaveCSS('text-align','center');

});

test('the slash table dialog can be cancelled or insert row headers and alignment', async ({page,session},testInfo) => {
  const file=await openMarkdown(page,session,'# Results\n\nMeasurements.\n');
  const editor=rich(page);
  await editor.locator('p').last().click();await page.keyboard.press('End');await page.keyboard.press('Enter');
  await page.keyboard.insertText('/table');
  await page.getByRole('option',{name:'Table options…',exact:true}).click();
  const dialog=page.locator('#insert-table-dialog');
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(editor.locator('table')).toHaveCount(0);
  await expect(editor.locator('p').last()).toHaveText('/table');
  await editor.locator('p').last().click();await page.keyboard.press('End');await page.keyboard.press('Backspace');
  await page.getByRole('option',{name:'Table options…',exact:true}).click();
  await page.locator('#insert-table-header').uncheck();
  await page.locator('#insert-table-header-column').check();
  const preview=dialog.locator('table');
  await expect(preview.locator('th[scope=row]')).toHaveCount(3);
  await preview.locator('tr').first().locator('textarea').nth(0).fill('Trial 1');
  await preview.locator('tr').first().locator('textarea').nth(1).fill('4.2');
  await page.locator('#insert-table-confirm').click();
  const table=editor.locator('table');
  await expect(table.locator('th[scope=row]')).toHaveCount(3);
  await table.locator('td').first().click();
  await page.locator('.rich-column-align select:visible').selectOption('right');
  await page.getByTestId('save-button').click();
  await expect.poll(()=>readFile(file,'utf8')).toContain('<th scope="row">');
  expect(await readFile(file,'utf8')).toContain('<td align="right">');
  await mode(page).selectOption('source');
  const rendered=page.locator('#markdown-preview-container table');
  await expect(rendered.locator('th[scope=row]')).toHaveCount(3);
  await expect(rendered.locator('td').first()).toHaveCSS('text-align','right');
});
test('表と列の幅をドラッグして保存し，末尾の表から本文へ書き続ける', async ({page,session}) => {
  const file=await openMarkdown(page,session,'| Alpha | Beta |\n| --- | --- |\n| One | Two |\n');
  const editor=rich(page), table=editor.locator('table');
  const header=table.locator('th').first(), column=await header.boundingBox();
  await page.mouse.move(column.x+column.width-2,column.y+column.height/2);
  await page.mouse.down(); await page.mouse.move(column.x+column.width-52,column.y+column.height/2,{steps:7});await page.mouse.up();
  await expect.poll(()=>header.evaluate(el=>el.getBoundingClientRect().width)).toBeLessThan(column.width-25);
  const grip=editor.locator('.rich-table-size-grip');
  const point=await grip.boundingBox(), width=(await table.boundingBox()).width;
  await page.mouse.move(point.x+point.width/2,point.y+point.height/2);await page.mouse.down();
  await page.mouse.move(point.x+point.width/2-85,point.y+point.height/2,{steps:6});await page.mouse.up();
  await expect.poll(async()=>(await table.boundingBox()).width).toBeLessThan(width-60);
  const resized=(await table.boundingBox()).width;
  await page.keyboard.press(modifier+'+s');await expect.poll(()=>readFile(file,'utf8')).toContain('<!-- column-widths:');
  await mode(page).selectOption('source');await expect(page.locator('#markdown-preview-container .markdown-sized-table table')).toBeVisible();
  await page.reload();await expect(source(page)).toBeVisible();await mode(page).selectOption('rich');await expect(table).toBeVisible();
  await expect.poll(async()=>Math.abs((await table.boundingBox()).width-resized)).toBeLessThan(3);
  const box=await table.boundingBox();await page.mouse.click(box.x+40,box.y+box.height+6);await page.keyboard.insertText('After the table.');
  await expect(editor.locator('p').last()).toHaveText('After the table.');
  await table.locator('td').last().click();await page.keyboard.press(modifier+'+Enter');
  await page.keyboard.insertText('Next: ');await expect(editor.locator('p').last()).toHaveText('Next: After the table.');
});

test('最近使ったフォルダーを開いた応答が遅れても，応答を待たずに原稿を開く', async ({page,session}) => {
  const sibling = await mkdtemp(path.join(session.temp, 'resume-open-'));
  await writeFile(path.join(sibling, 'target.txt'), 'Target document');
  await json(session, '/api/project/open', { method:'POST',data:{path:sibling} });
  await openProject(session);
  await openEditor(page,session);
  await page.locator('#go-home').click();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/project/open', async route => {
    await route.fetch();
    await held;
    await route.abort().catch(()=>{});
  });
  const card = page.getByRole('article').filter({ has:page.getByRole('heading',{ name:path.basename(sibling) }) });
  await card.getByRole('button',{name:'Open',exact:true}).click();
  try { await expect(page.getByTestId('file-target.txt')).toBeVisible({timeout:8000}); } finally { release(); }
});

test('visual find searches the displayed text across marks and replaces in place',async ({page,session})=>{
  const file = await openMarkdown(page,session,'# Notes\n\nBlue **Lake** and Blue Lake.\n');
  await rich(page).locator('p').first().click();
  await page.keyboard.press(modifier+'+f');
  const panel = page.locator('.rich-find');
  const search = panel.getByTestId('source-search-input');
  await search.fill('Blue Lake');
  await expect(panel.getByTestId('source-search-count')).toContainText('2');
  await expect(rich(page).locator('.rich-find-hit').first()).toBeVisible();
  await search.press('Enter');
  await expect(rich(page).locator('.rich-find-hit.current').first()).toBeVisible();
  await search.fill('Lake');
  await panel.getByTestId('source-replace-input').fill('Sea');
  await panel.getByTestId('source-search-replace-all').click();
  await expect(rich(page).locator('strong')).toHaveText('Sea');
  await search.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(mode(page)).toHaveValue('rich');
  await page.keyboard.press(modifier+'+s');
  await expect.poll(()=>readFile(file,'utf8')).toContain('Blue **Sea** and Blue Sea.');
});

test('visual find scrolls the document and results without losing search focus',async ({page,session})=>{
  await page.setViewportSize({width:1150,height:700});
  const text = '# Notes\n\n' + Array.from({length:15},(_,i) =>
    'Paragraph.\n\n'.repeat(10) + '- **md** entry ' + (i+1) + '\n\n').join('');
  const file = await openMarkdown(page,session,text);
  await page.locator('#find-button').click();
  const panel = page.locator('.rich-find'), field = panel.getByTestId('source-search-input');
  await field.fill('md');
  const hits = rich(page).locator('.rich-find-hit');
  await expect(hits).toHaveCount(15);
  await expect(panel.locator('.cm-scroller')).toBeHidden();
  await expect(hits.first()).toBeInViewport();
  async function check(n) {
    await expect(panel.getByTestId('source-search-count')).toHaveText(n+' / 15');
    await expect(hits.nth(n-1)).toHaveClass(/current/);
    await expect(hits.nth(n-1)).toBeInViewport({ratio:0.99});
    await expect(panel.locator('.source-search-match[aria-current=true]')).toBeInViewport({ratio:0.95});
    await expect(field).toBeFocused();
  }
  for (let i=0;i<6;i++) await field.press('Enter');
  await check(6);
  await field.press('Shift+Enter');
  await check(5);
  await panel.getByTestId('source-search-next').click();
  await check(6);
  await panel.locator('.source-search-match').first().click();
  await check(1);
  await panel.getByTestId('source-search-previous').click();
  await check(15);
  await field.press('Enter');
  await check(1);
  await field.press('Escape');
  await expect(mode(page)).toHaveValue('rich');
  await expect(hits).toHaveCount(0);
  expect(await readFile(file,'utf8')).toBe(text);
});

test('a quick table supports headers, selection, color, reordering and Markdown copy',async ({page,session,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const file = await openMarkdown(page,session,'# Results\n\nNotes\n');
  const editor=rich(page);
  await editor.locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('/');
  await page.keyboard.press('Enter');
  const rows=editor.locator('tr');
  await expect(rows).toHaveCount(3);
  await expect(rows.first().locator('th')).toHaveCount(3);
  const button=page.locator('.rich-table-menu-trigger'), menu=page.locator('.rich-table-menu');
  await rows.nth(1).locator('td').first().click();
  await page.keyboard.insertText('alpha');
  await button.click();
  await menu.locator('input').first().uncheck();
  await menu.locator('input').last().check();
  await expect(editor.locator('th[scope=row]')).toHaveCount(3);
  await menu.getByText('Move row down').click();
  await expect(rows.last().locator('th')).toHaveText('alpha');
  await rows.last().locator('td').first().click();
  await button.click();
  await menu.getByText('Select column').click();
  await expect(editor.locator('.selectedCell')).toHaveCount(3);
  await button.click();
  await menu.locator('.rich-cell-colors button').nth(1).click();
  await expect(editor.locator('td[data-background]')).toHaveCount(3);
  await button.click();
  await menu.getByText('Copy table').click();
  await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain('alpha');
  await page.keyboard.press(modifier+'+s');
  await expect.poll(()=>readFile(file,'utf8')).toContain('background-color:');
  await page.reload();
  await expect(rich(page).locator('td[data-background]')).toHaveCount(3);
  await expect(rich(page).locator('th').last()).toHaveText('alpha');
});

test('width, alt text and link survive copying and reopening a Markdown image',async ({page,session,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const img='![test](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2+l1sAAAAASUVORK5CYII=)';
  const file=await openMarkdown(page,session,'# Test\n\n'+img+'<!-- image-width: 170 -->\n');
  const image=rich(page).locator('.rich-image img');
  await expect(image).toHaveCSS('width','170px');
  await image.click();
  await rich(page).locator('.rich-image-grip').press('ArrowRight');
  await expect(image).toHaveCSS('width','178px');
  await rich(page).getByRole('button',{name:'Copy image'}).click();
  await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain('image-width: 178');
  await page.keyboard.press(modifier+'+s');
  await expect.poll(()=>readFile(file,'utf8')).toContain('image-width: 178');
  await page.reload();
  await expect(rich(page).locator('.rich-image img')).toHaveCSS('width','178px');
});

test('Japanese middle dot starts a compact list at the start of a paragraph',async ({page,session})=>{
  const file=await openMarkdown(page,session,'Testing\n');
  await rich(page).locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('・');
  await page.keyboard.insertText('one');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('two');
  await expect(rich(page).locator('li')).toHaveCount(2);
  await expect(rich(page).locator('li p').first()).toHaveCSS('margin-bottom','0px');
  await page.keyboard.press(modifier+'+s');
  await expect.poll(()=>readFile(file,'utf8')).toContain('- one\n- two');
});

test('a quote inside a braced BibTeX name does not color subsequent entries as a string',async ({page,session})=>{
  await writeFile(path.join(session.project,'names.bib'),'@article{first, author={J{"o}rn}, year={2021}}\n@article{second, author="A {\\"o} B", title={A paper}}');
  await openProject(session); await openEditor(page,session);
  await page.getByTestId('file-names.bib').click();
  const entries=source(page).locator('.cm-line');
  for (const row of [0,1]) await expect(entries.nth(row).getByText('@article',{exact:true})).toHaveCSS('color',await entries.first().getByText('@article',{exact:true}).evaluate(el=>getComputedStyle(el).color));
  await expect(entries.last().getByText('title',{exact:true})).toBeVisible();
});

test('background timeouts retry without reloading or leaving a stale error above the document', async ({page,session})=>{
  const file = await openMarkdown(page,session,'# Notebook\n\noriginal\n');
  let attempts = 0;
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/state*',async route=>{
    if (route.request().headers()['x-editor-background'] !== '1') return route.continue();
    attempts++;
    if (attempts <= 2) return route.fulfill({status:408,json:{error:'Timed out'}});
    await held;
    await route.continue();
  });
  const start = await page.evaluate(()=>performance.timeOrigin);
  const error = page.locator('#app-error');
  try {
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(error).toContainText('Retrying automatically');
    await expect(page.locator('#connection-status')).toHaveClass(/connected/);
    await writeFile(file,'# Notebook\n\nupdated externally\n');
  } finally { release(); }
  await expect(rich(page)).toContainText('updated externally');
  await expect(error).toBeHidden();
  expect(await page.evaluate(()=>performance.timeOrigin)).toBe(start);
  expect(attempts).toBeGreaterThanOrEqual(3);
});

test('the visual editor shows extra lines before headings and at the end without accumulating new ones',async ({page,session})=>{
  const initial='- One\n- Two\n\n\n\n## Next\n\nBody\n\n\n';
  const file=await openMarkdown(page,session,initial);
  const editor=rich(page);
  const blanks=editor.locator(':scope > p').filter({hasText:/^$/});
  await expect(blanks).toHaveCount(4);
  await blanks.first().click();
  await page.keyboard.press('Backspace');
  await expect(blanks).toHaveCount(3);
  await blanks.last().click();
  await page.keyboard.press('Backspace');
  await expect(blanks).toHaveCount(2);
  const saved='- One\n- Two\n\n\n## Next\n\nBody\n\n';
  await page.keyboard.press(modifier+'+s');
  await expect.poll(()=>readFile(file,'utf8')).toBe(saved);
  await page.reload();
  await expect(blanks).toHaveCount(2);
  await editor.locator('li p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('Three');
  await page.keyboard.press(modifier+'+s');
  await expect.poll(()=>readFile(file,'utf8')).toBe(saved.replace('- Two','- Two\n- Three'));
});
