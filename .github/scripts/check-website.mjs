import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const playwrightPath = process.env.RUNNER_TEMP
  ? path.join(process.env.RUNNER_TEMP, 'website-browser/node_modules/playwright')
  : 'playwright';
const { chromium } = require(playwrightPath);
const releaseTag = process.env.WEBSITE_RELEASE_TAG;
const root = process.cwd();
const sitePath = '/Local-TeX-Web-Editor/';
const output = path.join(root, 'website-checks');
await mkdir(output, { recursive: true });
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
const server = http.createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (!pathname.startsWith(sitePath)) {
      response.writeHead(404).end();
      return;
    }
    let file = path.resolve(root, pathname.slice(sitePath.length) || '.');
    if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const baseURL = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const results = [];
try {
  const routes = ['en', 'ja'].flatMap(language => {
    const home = language === 'ja' ? 'ja/' : '';
    return ['', 'guide/start/', 'guide/writing/', 'guide/projects/', 'guide/help/', 'privacy/'].map(part => ({
      language, path: home + part, name: language + (part ? '-' + part.split('/').filter(Boolean).at(-1) : ''),
    }));
  });
  const anchors = new Map();
  const internalLinks = new Set();
  for (const route of routes) {
    const { language } = route;
    const sizes = [{name: 'desktop', width: 1440, height: 1000}, {name: 'mobile', width: 390, height: 844}];
    if (route.name === language) {
      sizes.push({name: 'small-phone', width: 320, height: 740}, {name: 'tablet', width: 820, height: 1000});
    }
    for (const size of sizes) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (response.url().startsWith(baseURL) && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
      });
      await page.goto(`${baseURL}${sitePath}${route.path}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      for (const picture of await page.locator('img').all()) {
        await picture.evaluate(image => { image.loading = "eager"; });
        await picture.evaluate(image => image.decode());
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      const layout = await page.evaluate(() => ({
        language: document.documentElement.lang,
        pageWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        unloadedImages: Array.from(document.images).filter(image => !image.complete || image.naturalWidth === 0).map(image => image.getAttribute('src')),
        missingAnchors: Array.from(document.querySelectorAll('a[href^="#"]')).map(link => link.getAttribute('href').slice(1)).filter(id => id && !document.getElementById(decodeURIComponent(id))),
        title: document.title,
      }));
      if (layout.language !== language) errors.push(`Expected ${language}, got ${layout.language}`);
      if (layout.pageWidth > layout.viewportWidth + 1) errors.push(`Horizontal overflow: ${layout.pageWidth}/${layout.viewportWidth}`);
      if (layout.unloadedImages.length) errors.push(`Images did not load: ${layout.unloadedImages.join(', ')}`);
      if (layout.missingAnchors.length) errors.push(`Missing sections: ${layout.missingAnchors.join(', ')}`);
      if (!layout.title.includes('Local TeX Web Editor')) errors.push('The page title does not identify the app.');
      await page.screenshot({ path: path.join(output, `${route.name}-${size.name}.png`), fullPage: true });
      const sectionScreenshots = [];
      if (route.name === 'en' || route.name === 'ja') {
        const mobile = size.width <= 720;
        if (mobile) {
          const menu = page.locator('#site-menu-toggle');
          await menu.click();
          if (!await page.locator('#site-nav .nav-download').isVisible()) errors.push('Download link missing from the mobile menu.');
          await page.keyboard.press('Escape');
          if (await page.locator('#site-nav').isVisible()) errors.push('Mobile navigation did not close.');
          const download = page.locator('details.download-choices');
          if (await download.evaluate(node => node.open)) errors.push('Download targets occupy the initial mobile view.');
          await download.locator('summary').click();
        }
        const displayed = (await page.locator('.version-badge').innerText()).trim();
        const tag = releaseTag || displayed;
        if (!/^v\d+\.\d+\.\d+$/.test(tag) || displayed !== tag) errors.push(`Expected release ${tag}, found ${displayed}.`);
        const releases = 'https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases';
        const releaseLink = await page.locator('.release-note a[href*="/releases/tag/"]').getAttribute('href');
        if (releaseLink !== `${releases}/tag/${tag}`) errors.push(`Unexpected release link: ${releaseLink}`);
        const buttons = page.locator('a.download[href*="/releases/download/"]');
        const actual = await buttons.evaluateAll(links => links.map(link => [link.href, link.textContent]));
        for (const platform of ['windows-x64', 'macos-universal', 'linux-x64']) {
          const url = `${releases}/download/${tag}/local-tex-web-editor-${tag.slice(1)}-${platform}.${platform === 'linux-x64' ? 'tar.gz' : 'zip'}`;
          if (!actual.some(([href, label]) => href === url && Boolean(label?.trim()))) errors.push(`Missing download for ${tag}: ${platform}`);
        }
        if (mobile) await page.locator('details.download-choices summary').click();
        const select = page.locator('#example-select');
        const zipLink = page.locator('.secondary-download a');
        if (await zipLink.count() !== 1 || await zipLink.locator('*').count() || !/x64/i.test(await zipLink.textContent())) errors.push('Expected one plain-text ZIP link including its architecture.');
        const options = await select.locator('option').evaluateAll(items => items.map(item => ({url: item.value, caption: item.dataset.caption})));
        const expectedViews = ['editor-tex-dark.png', 'editor-markdown-dark.png',
          ...['source-editors', 'pdf-reference', 'project-search', 'compile-guidance', 'edit-history'].map(name => name + '-' + language + '.png'),
          'tex-setup-plan.png'];
        if (options.length !== expectedViews.length || options.some((view, index) => !view.url.endsWith('/' + expectedViews[index]))) {
          errors.push('The gallery does not contain the published writing views in order.');
        }
        for (const [index, example] of options.entries()) {
          await select.selectOption({index});
          await page.locator('#example-image').evaluate(image => image.decode());
          if (await page.locator('#example-caption').textContent() !== example.caption ||
              await page.locator('.demo-panel .image-link').getAttribute('href') !== example.url) errors.push('Incorrect screenshot or caption: ' + example.url);
        }
        await page.locator('#example-next').click();
        if (await select.inputValue() !== options[0].url) errors.push('Next did not wrap to the first screenshot.');
        await page.locator('#example-previous').click();
        if (await select.inputValue() !== options.at(-1).url) errors.push('Previous did not return to the last screenshot.');
        await select.selectOption({index: 0});
        const examples = {
          features: ['tex-setup-plan.png'],
          'editing-workflow': ['equation-preview-' + language + '.png', 'compile-guidance-' + language + '.png'],
          'project-edits': ['project-search-' + language + '.png', 'edit-history-' + language + '.png'],
          'notes-and-files': ['editor-markdown-dark.png', 'source-editors-' + language + '.png'],
          archives: ['manuscript-archive-' + language + '.png'],
        };
        for (const [id, images] of Object.entries(examples)) {
          const section = page.locator('#' + id);
          for (const image of images) {
            const figure = section.locator('figure').filter({has: page.locator('img[src$="/' + image + '"]')});
            if (await figure.count() !== 1 || !await figure.isVisible()) errors.push('Missing inline example: ' + image);
          }
          if (language === 'ja' && size.name === 'desktop') {
            await section.screenshot({path: path.join(output, 'example-' + id + '.png')});
          }
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(() => document.activeElement?.blur());
        const file = route.name + '-' + size.name + '-hero.png';
        await page.screenshot({path: path.join(output, file)});
        sectionScreenshots.push(file);
      }
      if (route.path.includes('guide/')) {
        for (const detail of await page.locator('details.screen').all()) {
          await detail.locator('summary').click();
          if (!await detail.locator('img').isVisible()) errors.push('A guide screenshot failed to expand.');
          await detail.locator('summary').click();
        }
      }
      if (size.name === 'desktop') {
        anchors.set(new URL(page.url()).pathname, new Set(await page.locator('[id]').evaluateAll(nodes => nodes.map(n => n.id))));
        for (const url of await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => n.href))) {
          if (url.startsWith(baseURL + sitePath)) internalLinks.add(url);
        }
      }
      layout.height = await page.evaluate(() => document.documentElement.scrollHeight);
      results.push({ page: route.name, language, viewport: size.name, ...layout, sectionScreenshots, errors });
      await context.close();
    }
  }
  for (const link of internalLinks) {
    const url = new URL(link);
    if (anchors.has(url.pathname)) {
      if (url.hash && !anchors.get(url.pathname).has(decodeURIComponent(url.hash.slice(1)))) throw new Error('Broken section link: ' + url.pathname + url.hash);
    } else {
      const response = await fetch(link);
      if (!response.ok) throw new Error('Broken internal link: ' + url.pathname);
      await response.arrayBuffer();
    }
  }
  for (const language of ['en', 'ja']) {
    const prefix = language === 'ja' ? 'ja/' : '';
    const themeContext = await browser.newContext({viewport: {width: 390, height: 844}});
    const themed = await themeContext.newPage();
    await themed.goto(baseURL + sitePath + prefix);
    const toggle = themed.locator('#site-theme');
    if (await toggle.getAttribute('aria-pressed') !== 'false') throw new Error('The site should initially open in light mode.');
    await toggle.focus(); await themed.keyboard.press('Enter');
    await themed.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    const screenshotPath = await themed.locator('#example-image').getAttribute('src');
    await themed.evaluate(() => document.activeElement?.blur());
    await themed.screenshot({path:path.join(output,language + '-mobile-dark.png')});
    await themed.locator('.guide-topic h3 a').first().click();
    await themed.waitForLoadState('load');
    if (await toggle.getAttribute('aria-pressed') !== 'true') throw new Error('The guide did not preserve the dark theme.');
    await themed.locator('#site-menu-toggle').click();
    await themed.locator('.locale a:not([aria-current])').click();
    if (await toggle.getAttribute('aria-pressed') !== 'true') throw new Error('Changing language lost the theme.');
    await themed.locator('.brand').first().click();
    await themed.reload();
    if (await themed.locator('#example-image').getAttribute('src') !== screenshotPath) throw new Error('Changing the theme replaced the application screenshot.');
    await toggle.click(); await themed.reload();
    if (await toggle.getAttribute('aria-pressed') !== 'false') throw new Error('Light mode did not persist.');
    await themeContext.close();
  }
  const bookmark = await browser.newPage();
  await bookmark.goto(baseURL + sitePath + 'ja/#tex-install');
  await bookmark.waitForURL('**/ja/guide/start/#tex-install');
  await bookmark.close();
  await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  if (results.some(result => result.errors.length)) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
