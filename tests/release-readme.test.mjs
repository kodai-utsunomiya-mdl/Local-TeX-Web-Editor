import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const release = 'https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases/download';
for (const file of ['README.md', 'README.ja.md']) {
  test(file + ' links each platform once in the download buttons and offers a separate Windows ZIP', async () => {
    const markdown = await readFile(new URL(file, root), 'utf8');
    const buttons = [...markdown.matchAll(/\]\(docs\/download-([a-z]+)\.svg\)\]\(([^)\s]+)\)/g)];
    const archive = release + '/v' + version + '/local-tex-web-editor-' + version + '-';
    assert.deepEqual(buttons.map(match => match[1]), ['store', 'macos', 'linux']);
    assert.equal(buttons[0][2].split('?')[0], 'https://apps.microsoft.com/detail/9P6QF32N19HG');
    assert.equal(buttons[1][2], archive + 'macos-universal.zip');
    assert.equal(buttons[2][2], archive + 'linux-x64.tar.gz');
    assert.ok(markdown.split(/\r?\n/).some(line => /^\[[^![\]]+\]\(/.test(line) && line.endsWith(']('+archive+'windows-x64.zip)')));
    assert.ok(markdown.split(/\r?\n/).some(line => line.startsWith('**v' + version + '**')));
  });
}
