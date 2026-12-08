import {expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test, openProject, openEditor} from './editor-fixtures.mjs';

test('cite completion uses databases declared outside and inside the project', async ({page, session}) => {
  await writeFile(path.join(session.temp,'shared.bib'), '@article{sagawa2020,title={Distributionally Robust Neural Networks},author={Sagawa and Koh},year={2020},url={https://example.org/paper}}');
  await writeFile(path.join(session.project,'local.bib'), '@book{localbook,title={Local reference}}');
  await writeFile(path.join(session.project,'main.tex'), String.raw`\documentclass{article}
\begin{document}
\bibliography{../shared,local}
\end{document}`);
  await openProject(session);
  const loaded = page.waitForResponse(r => new URL(r.url()).pathname === '/api/project/bibliographies' && r.ok());
  await openEditor(page,session); await loaded;
  const source = page.locator('#editor .cm-content');await source.click();
  await source.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End'); await source.press('End');await source.press('Enter');
  await page.keyboard.insertText('\\citep{saga'); await source.press('Control+Space');
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('sagawa2020');
  await source.press('Escape'); await source.press('Home'); await source.press('Shift+End');
  await page.keyboard.insertText('\\cite{local'); await source.press('Control+Space');
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('localbook');
});
