import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

const meanBlock = '\\begin{equation}\n  \\bar{x} = (x_1+x_2+x_3)/3\n\\end{equation}';
const manuscript = String.raw`\documentclass[11pt,a5paper]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage[margin=16mm]{geometry}
\usepackage{amsmath}
\usepackage[dvipdfmx,colorlinks=true,linkcolor=blue,citecolor=blue]{hyperref}
\begin{document}
\begin{center}
  {\LARGE\bfseries Repeated measurements\par}
\end{center}
\section{Estimating the mean}
Suppose that three independent measurements are taken under the same
conditions. Their sample mean gives each observation equal weight.
MEAN_BLOCK
\subsection{Sampling variability}
If the individual measurements have variance $\sigma^2$, averaging
three independent readings reduces the variance to $\sigma^2/3$.
For background on estimating uncertainty, see \cite{isl}.
\bibliographystyle{plain}
\bibliography{references}
\end{document}`.replace('MEAN_BLOCK', meanBlock);

async function createExample(folder) {
  await mkdir(folder, { recursive: true });
  const documents = {
    latexmkrc:
      "$pdf_mode=3;\n$latex='uplatex -kanji=utf8 %O %S';\n$bibtex='upbibtex %O %B';\n$dvipdf='dvipdfmx %O -o %D %S';\n",
    'main.tex': manuscript,
    'appendix.tex': '\\section{Checking the estimator}\n' + meanBlock + '\n',
    'references.bib':
      '@book{isl, author={James, Gareth and Witten, Daniela and Hastie, Trevor and Tibshirani, Robert}, title={An Introduction to Statistical Learning}, publisher={Springer}, year={2013}}\n',
    'summarize.py':
      'from statistics import mean, stdev\n\nreadings = [2.4, 2.7, 2.5]\ncenter = mean(readings)\nspread = stdev(readings)\n\nprint(f"Mean: {center:.2f}")\nprint(f"Sample standard deviation: {spread:.2f}")\n',
    'observations.txt':
      'Observations\n\nCalibration\nThe first reading was 2.4.\n\nAnalysis\nReport the range of the readings.\n',
    'revision.tex': String.raw`\documentclass[uplatex,dvipdfmx]{jsarticle}
\usepackage{amsmath}
\begin{document}
\section{Revised estimator}
\[
  \bar{x}=\fracc{1}{n}\sum_{i=1}^{n} x_i.
\]
\end{document}`,
  };
  for (const [name, content] of Object.entries(documents)) await writeFile(path.join(folder, name), content);
}

export async function captureWritingScreens({ page, temporary, output, setLanguage, originalProject }) {
  const folder = path.join(temporary, 'Measurement study');
  await createExample(folder);
  const openProject = async (target) => {
    await page.locator('#show-project').click();
    await page.locator('#project-path').fill(target);
    await page.locator('#open-project').click();
    await expect(page.locator('#project-name')).toContainText(path.basename(target));
    await expect(page.locator('#project-dialog')).toBeHidden();
  };
  const openFile = (name) => page.getByTestId('file-' + name).click();
  const history = page.getByTestId('edit-history-dialog');
  const openHistory = async () => {
    await page.locator('#writing-menu > summary').click();
    await page.locator('#document-history').click();
    await expect(history).toBeVisible();
  };
  const capture = async (name, language) => {
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    if (name === 'compile-guidance') {
      const location = page.getByTestId('log-locations').locator('button[data-path="revision.tex"]').first();
      await location.click();
      await expect(page.getByTestId('editor')).toHaveAttribute('data-path', 'revision.tex');
    } else {
      await expect(page.locator('#app-error')).toBeHidden();
    }
    await expect(page.locator('#toast')).toBeHidden();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(output, name + '-' + language + '.png'), animations: 'disabled' });
  };
  const compile = async (expected) => {
    const started = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/build' && r.request().method() === 'POST',
    );
    await page.getByTestId('compile-button').click();
    expect((await started).ok()).toBe(true);
    await expect(page.getByTestId('build-status')).toHaveAttribute('data-status', expected, { timeout: 120000 });
    if (expected === 'success')
      await expect(page.getByTestId('pdf-canvas')).toHaveAttribute('data-ready', 'true', { timeout: 30000 });
  };
  await openProject(folder);
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') await page.getByTestId('theme-toggle').click();
  await openFile('observations.txt');
  await openHistory();
  await page.getByTestId('history-label').fill('Before analysis');
  await page.getByTestId('record-history').click();
  await expect(history.locator('.history-entry').filter({ hasText: 'Before analysis' })).toBeVisible();
  await page.keyboard.press('Escape');
  const source = page.getByTestId('editor').locator('.cm-content');
  await source.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(
    'Observations\n\nCalibration\nThe three readings were 2.4, 2.7 and 2.5.\n\nAnalysis\nReport the mean and sample standard deviation.\n',
  );
  await page.keyboard.press('Control+s');
  await openFile('main.tex');
  await compile('success');
  await setLanguage('en');
  await openFile('main.tex');
  await source.click();
  await page.keyboard.press('Control+Home');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#toast')).toBeHidden();
  await expect(page.locator('.pdf-pane .textLayer').first()).toContainText('Repeated measurements');
  await page.screenshot({ path: path.join(output, 'editor-tex-dark.png') });
  for (const language of ['en', 'ja']) {
    await setLanguage(language);
    await openFile('main.tex');
    const cite = page.locator('.pdf-pane .annotationLayer a[href*="cite.isl"]').first();
    await cite.hover({ timeout: 30000 });
    await expect(page.locator('.pdf-citation-tooltip:visible')).toContainText(
      'An Introduction to Statistical Learning',
      { timeout: 20000 },
    );
    await capture('pdf-reference', language);
    await page.keyboard.press('Escape');
    await page.mouse.move(5, 5);
    await openFile('summarize.py');
    await page.locator('#split-editors').click();
    await page.locator('#secondary-document').selectOption('main.tex');
    await expect(page.getByTestId('editor-secondary')).toHaveAttribute('data-path', 'main.tex');
    await expect(page.getByTestId('editor')).toHaveAttribute('data-path', 'summarize.py');
    await capture('source-editors', language);
    await page.locator('#close-second-editor').click();

    await page.locator('#project-search-button').click();
    await page.getByTestId('project-search-query').fill(meanBlock);
    await page
      .getByTestId('project-search-replacement')
      .fill('\\begin{equation}\n  \\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i\n\\end{equation}');
    await page.getByTestId('run-project-search').click();
    const matches = page.locator('input[data-match]');
    await expect(matches).toHaveCount(2);
    await matches.first().check();
    await capture('project-search', language);
    await page.getByTestId('close-project-search').click();

    await openFile('observations.txt');
    await openHistory();
    await history.locator('.history-entry').filter({ hasText: 'Before analysis' }).click();
    const hunks = history.locator('input[data-hunk]');
    await expect(hunks.first()).toBeVisible();
    await hunks.first().check();
    await capture('edit-history', language);
    await page.keyboard.press('Escape');
  }
  await openFile('revision.tex');
  await compile('failed');
  for (const language of ['ja', 'en']) {
    await setLanguage(language);
    await expect(page.getByTestId('log-locations').locator('button[data-path="revision.tex"]').first()).toBeVisible();
    await capture('compile-guidance', language);
  }
  await page.locator('#close-log').click();
  await openProject(originalProject);
}
