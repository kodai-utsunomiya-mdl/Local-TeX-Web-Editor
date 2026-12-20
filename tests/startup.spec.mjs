import { chromium, expect } from '@playwright/test';
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { frontendBuildOptions } from '../scripts/frontend-build.mjs';
import { test, repository, json, openProject, openEditor, setAutoSave } from './editor-fixtures.mjs';

function smallPDF() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\nendstream',
  ];
  let result = '%PDF-1.7\n'; const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(result)); result += `${index + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(result);
  result += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${result}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

test('PDF の読み込みを待つ間も原稿を開け，必要な時にだけ PDF を表示する', async ({ page, session }) => {
  const errors = [], assets = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/asset') assets.push(request.url()); });
  await writeFile(path.join(session.project, 'paper.pdf'), smallPDF());
  await openProject(session);
  let requested = false, release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route('**/chunks/pdf-runtime-*.js', async route => { requested = true; await wait; await route.continue(); });
  await openEditor(page, session);
  expect(requested).toBe(false);
  await page.getByTestId('file-paper.pdf').click();
  await expect.poll(() => requested).toBe(true);
  await page.getByTestId('file-main.tex').click();
  await expect(page.getByTestId('editor').locator('.cm-content')).toBeVisible();
  const runtimeLoaded = page.waitForResponse(response => /\/chunks\/pdf-runtime-/.test(response.url()));
  release();
  await runtimeLoaded;
  expect(assets).toEqual([]);
  await page.getByTestId('file-paper.pdf').click();
  await expect(page.locator('#asset-pdf-stage canvas')).toBeVisible();
  await expect(page.locator('#asset-preview')).toHaveAttribute('data-state', 'ready');
  expect(errors).toEqual([]);
});

test('TeX を開くときは Markdown の編集機能を読み込まず，読込中に選び直したタブを優先する', async ({ page, session }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await writeFile(path.join(session.project, 'later.md'), '# Markdown\n\n$E=mc^2$\n');
  await openProject(session);
  let requested = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/chunks\/markdown-runtime-[^/]+\.js$/, async route => { requested++; await gate; await route.continue(); });
  try {
    await openEditor(page, session);
    expect(requested).toBe(0);
    await page.getByTestId('file-later.md').click();
    await expect.poll(() => requested).toBe(1);
    await page.getByTestId('file-main.tex').click();
    const loaded = page.waitForResponse(response => /\/chunks\/markdown-runtime-/.test(response.url()));
    release(); await loaded;
    await expect(page.getByTestId('editor')).toHaveAttribute('data-path','main.tex');
    await page.getByTestId('file-later.md').click();
    await expect(page.locator('#markdown-rich-primary .ProseMirror')).toContainText('Markdown');
    expect(requested).toBe(1);
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('2 タブの片方だけ閉じて編集を続け，全体終了の後も再接続で元の原稿を復元する', async ({ page, context, session }) => {
  await openProject(session); await openEditor(page, session);
  await setAutoSave(page,false);
  const other = await context.newPage(); await openEditor(other,session);
  try {
    await page.evaluate(() => { window.close = () => {}; });
    await page.locator('#shutdown-button').click();
    await expect(page.locator('#decision-primary')).toHaveText('このタブだけ閉じる');
    await page.locator('#decision-primary').click();
    await expect(page.locator('#closed-title')).toHaveText('このタブでの編集を終了しました');
    await expect(other.getByTestId('editor').locator('.cm-content')).toBeVisible();
    expect((await json(session,'/api/instance')).otherEditors).toBe(1);
    const quitter=await context.newPage(); await openEditor(quitter,session);
    const input=other.getByTestId('editor').locator('.cm-content');
    await input.click(); await other.keyboard.press('End'); await other.keyboard.insertText('local-unsaved-marker');
    await quitter.locator('#shutdown-button').click();
    await quitter.locator('#decision-secondary').click();
    await session.waitForExit();
    await expect(other.locator('#error-action')).toHaveText('再接続');
    // Browser approval is simulated for this isolated test config; the
    // packaged Windows test also invokes the registered URI through the OS.
    let requested='';
    await other.exposeBinding('startTestEditor',async(_source,uri)=>{requested=uri;await session.restart();});
    await other.locator('#launch-editor').evaluate(link=>link.addEventListener('click',event=>{
      event.preventDefault();window.startTestEditor(link.href);
    }));
    await other.locator('#error-action').click();
    await expect.poll(()=>requested).toBe('localtexeditor://connect');
    await expect(other.locator('#connection-status')).toHaveClass(/connected/);
    await expect(input).toContainText('local-unsaved-marker');
  } finally { if(!other.isClosed())await other.close(); }
});

test('PC 上のアプリを終了した後も，未保存の本文を残ったタブから書き出して閉じられる', async ({page,session})=>{
  await openProject(session);await openEditor(page,session);await setAutoSave(page,false);
  const input=page.getByTestId('editor').locator('.cm-content');await input.click();
  await page.keyboard.press('End');await page.keyboard.insertText('offline-draft-marker');
  await page.evaluate(()=>{window.close=()=>{};});
  await json(session,'/api/shutdown',{method:'POST',data:{}});await session.waitForExit();
  await page.locator('#shutdown-button').click();
  await expect(page.locator('#decision-downloads a')).toHaveText('main.tex');
  const pending=page.waitForEvent('download');await page.locator('#decision-downloads a').click();const download=await pending;
  expect(download.suggestedFilename()).toBe('main.tex');
  expect(await readFile(await download.path(),'utf8')).toContain('offline-draft-marker');
  await page.locator('#decision-primary').click();await expect(page.getByTestId('closed-screen')).toBeVisible();
});

for (const language of ['ja', 'en']) {
  test.describe(`ブラウザの復元 (${language})`, () => {
    test.use({ interfaceLanguage: language, serviceWorkers: 'allow' });
    test('アプリが停止中のタブは接続を待ち，同じアドレスで編集画面へ戻る', async ({ page, session }, testInfo) => {
      await openProject(session); await openEditor(page, session);
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      const original = { url: session.url, token: session.token };
      await page.evaluate(() => sessionStorage.clear());
      await json(session, '/api/shutdown', { method: 'POST', data: {} });
      await session.waitForExit();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('#connection-title')).toHaveText(language === 'ja' ? 'アプリへの接続を待っています' : 'Waiting for the application');
      await expect(page.locator('#connection-launch')).toHaveAttribute('href', 'localtexeditor://connect');
      await expect(page.locator('#connection-retry')).toHaveCount(0);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      expect(page.url()).toBe(original.url);
      const cached = await page.evaluate(async () => {
        const paths = [];
        for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
        return [...new Set(paths)].sort();
      });
      expect(cached).toEqual(['/app-icon.svg', '/offline.css', '/offline.html', '/offline.js']);
      await page.screenshot({ path: testInfo.outputPath(`waiting-for-application-${language}.png`) });
      await session.restart();
      expect(session.url).toBe(original.url); expect(session.token).toBe(original.token);
      await expect(page.getByTestId('editor').locator('.cm-content')).toBeVisible();
      await expect(page.locator('#connection-status')).toHaveClass(/connected/);
      expect(page.url()).toBe(original.url);
      const unauthenticated = await fetch(`${session.url}api/state`);
      expect(unauthenticated.status).toBe(401);
      expect((await json(session, '/api/state')).project.root).toBeTruthy();
    });
  });
}

test('ブラウザを終了して前回のタブを復元すると，アプリの起動後に原稿を再び編集できる', async ({ session }, testInfo) => {
  await openProject(session);
  const profile = path.join(session.temp, 'chromium-profile');
  const options = {
    // Session restore uses the regular Chromium browser, including in headless mode.
    // https://playwright.dev/docs/browsers#chromium-new-headless-mode
    channel: 'chromium', headless: true,
    viewport: { width: 1600, height: 1000 }, locale: 'ja-JP',
    serviceWorkers: 'allow',
  };
  const original = { url: session.url, token: session.token };
  const errors = [];
  let context, page;
  try {
    context = await chromium.launchPersistentContext(profile, options);
    page = context.pages()[0];
    page.on('pageerror', error => errors.push(error.message));
    await openEditor(page, session);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    expect(page.url()).toBe(original.url);

    await json(session, '/api/shutdown', { method: 'POST', data: {} });
    await session.waitForExit();
    // Close the whole browser so Chromium saves its open tabs and profile data.
    await context.close(); context = undefined; page = undefined;

    context = await chromium.launchPersistentContext(profile, {
      ...options, args: ['--restore-last-session'], ignoreDefaultArgs: ['about:blank'],
    });
    // Do not navigate to the editor here: Chromium must restore the saved tab.
    await expect.poll(() => context.pages().map(tab => tab.url()), {
      message: 'Chromium should restore the previous editor tab from its profile.',
    }).toContain(original.url);
    page = context.pages().find(tab => tab.url() === original.url);
    page.on('pageerror', error => errors.push(error.message));
    await page.bringToFront();
    await expect(page.locator('#connection-title')).toHaveText('アプリへの接続を待っています');
    await page.screenshot({ path: testInfo.outputPath('restored-browser-waiting.png') });

    await session.restart();
    expect(session.url).toBe(original.url); expect(session.token).toBe(original.token);
    const editor = page.getByTestId('editor').locator('.cm-content');
    await expect(editor).toBeVisible();
    await expect(page.locator('#connection-status')).toHaveClass(/connected/);
    expect(page.url()).toBe(original.url);
    await editor.click(); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home');
    await page.keyboard.insertText('% Edited after restoring the browser session.\n');
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
    await expect.poll(() => readFile(path.join(session.project, 'main.tex'), 'utf8')).toContain('Edited after restoring the browser session.');
    await page.screenshot({ path: testInfo.outputPath('restored-browser-editor.png') });
    expect(errors).toEqual([]);
  } finally {
    if (page && !page.isClosed()) await page.screenshot({ path: testInfo.outputPath('browser-session-final.png') }).catch(() => {});
    await context?.close();
  }
});

test('更新後も未保存の本文を編集でき，新しいバージョンへ草稿を引き継げる', async ({ page, session }) => {
  await openProject(session); await openEditor(page, session); await setAutoSave(page, false);
  const original = await readFile(path.join(session.project, 'main.tex'), 'utf8');
  const marker = '% Keep this edit while reopening the updated application.\n';
  const editor = page.getByTestId('editor').locator('.cm-content');
  await editor.click(); await page.keyboard.press('Control+Home'); await page.keyboard.insertText(marker);
  const current = await json(session, '/api/state');
  const nextVersion = `${current.version}.update-test`;
  await page.route('**/api/state', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), version: nextVersion } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#tab-reload')).toHaveText('タブを再読み込み');
  await expect(page.locator('#tab-update')).toContainText(nextVersion);
  await page.locator('#tab-reload').click();
  await expect(page.locator('#decision-dialog')).toBeVisible();
  await page.locator('#decision-cancel').click();
  await editor.click(); await page.keyboard.press('Control+Home'); await page.keyboard.insertText('% Still editable.\n');
  await expect(editor).toContainText('Still editable.');
  await page.locator('#tab-reload').click();
  const reloaded = page.waitForNavigation({ waitUntil: 'domcontentloaded' });
  await page.locator('#decision-secondary').click();
  await reloaded;
  await expect(page.locator('#app-version')).toHaveText('v'+nextVersion);
  await expect(page.locator('#tab-update')).toBeHidden();
  await expect(page.locator('#application-reload')).toBeHidden();
  await expect(editor).toBeVisible();
  await page.getByTestId('review-drafts').click();
  await expect(page.locator('#recovery-draft')).toHaveValue(new RegExp('Still editable\\.[\\s\\S]*Keep this edit'));
  expect(await readFile(path.join(session.project, 'main.tex'), 'utf8')).toBe(original);
});

test('初期読み込みの時間と JavaScript の量を記録する', async ({ browser, session }, testInfo) => {
  const options = frontendBuildOptions(repository);
  // Compare the current implementation with the former packaging method:
  // one initial bundle, eager PDF imports and separate require/import KaTeX.
  const eager = await build({ ...options, entryPoints: undefined,
    stdin: { contents: "import './pdf-runtime.js'; import './main.js';", resolveDir: path.join(repository, 'web/src') },
    splitting: false, alias: {}, write: false });
  const eagerScript = Buffer.from(eager.outputFiles.find(file => file.path.endsWith('.js')).contents);
  const currentScript = await readFile(path.join(repository, 'web/dist/app.js'));
  const samples = { eager: [], deferred: [] };
  for (let iteration = 0; iteration < 3; iteration++) {
    for (const mode of iteration % 2 ? ['deferred', 'eager'] : ['eager', 'deferred']) {
      const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'ja-JP', serviceWorkers: 'block' });
      const page = await context.newPage();
      try {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.addInitScript(() => {
          const watch = new MutationObserver(() => {
            if (document.getElementById('app-version')?.textContent && document.getElementById('welcome-open')?.disabled === false) {
              window.startupReadyAt = performance.now(); watch.disconnect();
            }
          });
          watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
        });
        await page.route('**/app.js', route => route.fulfill({ contentType: 'text/javascript', body: mode === 'eager' ? eagerScript : currentScript }));
        await page.goto(`${session.url}#token=${encodeURIComponent(session.token)}`);
        await expect.poll(() => page.evaluate(() => window.startupReadyAt || 0)).toBeGreaterThan(0);
        samples[mode].push(await page.evaluate(() => ({ readyMs: window.startupReadyAt,
          api: performance.getEntriesByType('resource').filter(entry => /\/api\/state(?:\?|$)/.test(entry.name)).map(entry => ({ durationMs: entry.duration })),
          scriptBytes: performance.getEntriesByType('resource').filter(entry => /\/(?:app\.js|chunks\/[^/]+\.js)$/.test(entry.name)).reduce((total, entry) => total + entry.decodedBodySize, 0),
        })));
      } finally { await context.close(); }
    }
  }
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const result = { cpuThrottleRate: 4, scenario: 'Empty home screen; fresh browser context for each sample; same current source with different packaging.',
    samples, medianReadyMs: Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, median(values.map(value => value.readyMs))])) };
  const file = testInfo.outputPath('startup-measurements.json');
  await writeFile(file, JSON.stringify(result, null, 2));
  await testInfo.attach('startup-measurements', { path: file, contentType: 'application/json' });
});

test('Markdown の読み込みが一度切れても，タブを再読み込みせずに編集できる',async({page,session})=>{
  await writeFile(path.join(session.project,'retry.md'),'# Recovered markdown\n');
  await openProject(session);await openEditor(page,session);
  await setAutoSave(page,false);
  const editor=page.locator('#editor .cm-content');await editor.click();await page.keyboard.insertText('Kept edit');
  const origin=await page.evaluate(()=>performance.timeOrigin);
  let first=true;const requests=[];
  let manifestAttempts = 0;
  await page.route('**/module-entries.json',route=>++manifestAttempts === 1 ? route.abort('connectionreset') : route.continue());
  await page.route(/\/chunks\/markdown-runtime-[A-Z0-9]+\.js(?:\?.*)?$/,route=>{
    requests.push(route.request().url());
    if(first){first=false;return route.abort('connectionreset');}
    return route.continue();
  });
  await page.getByTestId('file-retry.md').click();
  await expect(page.locator('#markdown-rich-primary h1')).toHaveText('Recovered markdown');
  expect(requests.some(url=>new URL(url).searchParams.has('retry'))).toBe(true);
  expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
  await page.getByTestId('file-main.tex').click();await expect(editor).toContainText('Kept edit');
});

test('closing an editor-created tab automatically leaves the original tab connected', async ({page,session}) => {
  await openProject(session);
  await openEditor(page,session);
  await page.locator('#show-project').click();
  const popup = page.waitForEvent('popup');
  await page.locator('#open-project-tab').click();
  const second = await popup;
  await expect(second.locator('#connection-status')).toHaveClass(/connected/);
  await expect(second.locator('#shutdown-button')).toBeEnabled();
  await second.locator('#shutdown-button').click();
  await expect(second.locator('#decision-primary')).toHaveText('このタブだけ閉じる');
  await Promise.all([second.waitForEvent('close'),second.locator('#decision-primary').click()]);
  await expect(page.locator('#connection-status')).toHaveClass(/connected/);
  await expect(page.getByTestId('editor').locator('.cm-content')).toBeVisible();
});

test('an interrupted draft write recovers automatically while the editor stays open', async ({page,session})=>{
  await openProject(session);
  await openEditor(page,session);
  await setAutoSave(page,false);
  let interrupted = false, saved = false;
  await page.route('**/api/storage**',async route=>{
    const req = route.request();
    if (!['PUT','POST'].includes(req.method()) || !req.postData()?.includes('drafts:')) return route.continue();
    if (!interrupted) {
      interrupted = true;
      return route.abort('connectionreset');
    }
    const response = await route.fetch();
    saved ||= response.ok();
    await route.fulfill({response});
  });
  await page.route('**/api/health',route=>interrupted && !saved ? route.abort('connectionrefused') : route.continue());
  const origin = await page.evaluate(()=>performance.timeOrigin);
  const editor = page.getByTestId('editor').locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('recover-without-reload');
  await expect.poll(()=>interrupted && saved).toBe(true);
  await expect(page.locator('#connection-status')).toHaveClass(/\bconnected\b/);
  await expect(page.locator('#app-error')).toBeHidden();
  await expect(editor).toContainText('recover-without-reload');
  expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
});
