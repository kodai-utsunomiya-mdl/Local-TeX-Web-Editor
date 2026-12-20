import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { frontendBuildOptions, initialJavaScript } from './frontend-build.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'web/dist');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(path.join(out, '.keep'), '');
const bundle = await build({
  ...frontendBuildOptions(root),
  logLevel: 'info'
});
console.log(`JavaScript loaded at startup: ${initialJavaScript(bundle.metafile).bytes.toLocaleString('en-US')} bytes.`);
// Keep the source styles modular. A cold browser should not have to queue
// dozens of blocking requests before it can paint the project and editor.
const page = await readFile(path.join(root, 'web/src/index.html'), 'utf8');
const styles = [...page.matchAll(/<link rel="stylesheet" href="\/([\w-]+\.css)">/g)]
  .filter(match => match[1] !== 'pdf_viewer.css');
const css = await Promise.all(styles.map(match => readFile(path.join(root, 'web/src', match[1]), 'utf8')));
await writeFile(path.join(out, 'editor.css'), css.join('\n'));
const buildID=createHash('sha256').update(await readFile(path.join(out,'app.js'))).digest('hex').slice(0,20);
const entries={};
for(const [file,record] of Object.entries(bundle.metafile.outputs)){
  if(!record.entryPoint || !file.endsWith('.js'))continue;
  const relative=path.relative(out,path.resolve(file)).split(path.sep).join('/');
  if(relative.startsWith('chunks/'))entries[path.basename(record.entryPoint,'.js')]='/'+relative;
}
const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version;
await writeFile(path.join(out,'module-entries.json'),JSON.stringify({build:buildID,version,entries}));
let html = page.replace('<head>', '<head>\n  <meta name="local-tex-build" content="'+buildID+'">');
for (const [index, match] of styles.entries()) html = html.replace(match[0], index ? '' : '<link rel="stylesheet" href="/editor.css">');
await writeFile(path.join(out, 'index.html'), html);
for (const name of ['offline.html', 'offline.js', 'theme-init.js']) await cp(path.join(root, 'web/src', name), path.join(out, name));
await writeFile(path.join(out, 'service-worker.js'), (await readFile(path.join(root, 'web/src/service-worker.js'), 'utf8')).replaceAll('__APP_VERSION__', version));
await cp(path.join(root, 'internal/branding/app-icon.svg'), path.join(out, 'app-icon.svg'));
for (const file of await readdir(path.join(root, 'web/src'))) {
  if (file.endsWith('.css')) await cp(path.join(root, 'web/src', file), path.join(out, file));
}
await mkdir(path.join(out, 'katex'), { recursive: true });
await cp(path.join(root, 'node_modules/katex/dist/katex.min.css'), path.join(out, 'katex/katex.min.css'));
await cp(path.join(root, 'node_modules/katex/dist/fonts'), path.join(out, 'katex/fonts'), { recursive: true });
await cp(path.join(root, 'web/template-previews'), path.join(out, 'template-previews'), { recursive: true });
const pdf = path.join(root, 'node_modules/pdfjs-dist');
await cp(path.join(pdf, 'build/pdf.worker.min.mjs'), path.join(out, 'pdf.worker.min.mjs'));
await cp(path.join(pdf, 'web/pdf_viewer.css'), path.join(out, 'pdf_viewer.css'));
await cp(path.join(pdf, 'web/images'), path.join(out, 'images'), { recursive: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp(path.join(pdf, folder), path.join(out, folder), { recursive: true });
}
// Keep the third-party license text with the assets embedded in the executable.
let notices = '# Third-party licenses\n\n';
const packages = new Map();
for (const input of Object.keys(bundle.metafile.inputs)) {
  const parts = path.resolve(input).split(path.sep);
  const index = parts.lastIndexOf('node_modules');
  if (index < 0) continue;
  const end = index + (parts[index + 1].startsWith('@') ? 3 : 2);
  const dir = parts.slice(0, end).join(path.sep);
  packages.set(parts.slice(index + 1, end).join('/'), dir);
}
for (const [name, dir] of [...packages].sort(([a], [b]) => a.localeCompare(b))) {
  const metadata = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
  const licenses = (await readdir(dir)).filter(file => /^(licen[sc]e|notice)([.\-]|$)/i.test(file));
  if (!licenses.length) throw new Error(`No license text found for ${name}.`);
  notices += `## ${name} ${metadata.version}\n\n`;
  for (const file of licenses.sort()) notices += `### ${file}\n\n${await readFile(path.join(dir, file), 'utf8')}\n\n`;
}
await writeFile(path.join(out, 'THIRD_PARTY_LICENSES.txt'), notices, 'utf8');
