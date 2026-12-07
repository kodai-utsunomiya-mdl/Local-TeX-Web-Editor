import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFailureHint, extractLogIssues, issueGuidance, issueTitle } from '../web/src/log-issues-data.js';

test('the final TeX pass removes reference warnings that a later pass resolves', () => {
  const log = String.raw`This is pdfTeX, Version 1
(./main.tex
LaTeX Warning: Reference \`sec:method' on page 1 undefined on input line 4.
)
This is pdfTeX, Version 1
(./main.tex
(./chapters/method.tex
Overfull \hbox (12.0pt too wide) in paragraph at lines 8--9
LaTeX Warning: Citation \`missing2026' on page 2 undefined on input line 11.
)
LaTeX Warning: Reference \`sec:appendix' on page 2 undefined on input line 25.
)
`;
  const issues = extractLogIssues(log, ['main.tex', 'chapters/method.tex'], '/project');
  assert.deepEqual(issues.map(item => [item.category, item.path, item.line]), [
    ['box', 'chapters/method.tex', 8], ['citation', 'chapters/method.tex', 11], ['reference', 'main.tex', 25],
  ]);
  assert.ok(!issues.some(item => item.message.includes('sec:method')));
});

test('file-line errors, multiline warnings, and bibliography errors keep their locations', () => {
  const log = String.raw`This is upBibTeX
Repeated entry---line 14 of file references.bib
This is LuaHBTeX, Version 1
(./main.tex
C:\研究\chapters\章.tex:17: Undefined control sequence.
LaTeX Warning: Reference \`sec:missing' on page 1 undefined on input
  line 22.
! Missing $ inserted.
<inserted text>
l.28 Text
)
`;
  const issues = extractLogIssues(log, ['main.tex', 'references.bib', 'chapters/章.tex'], 'C:\\研究');
  assert.deepEqual(issues.map(item => [item.category, item.path, item.line]), [
    ['citation', 'references.bib', 14], ['error', 'chapters/章.tex', 17], ['reference', 'main.tex', 22], ['error', 'main.tex', 28],
  ]);
  assert.equal(issues[0].severity, 'error');
});

test('errors from installed packages explain an engine mismatch and preserve the log', () => {
  const log = "C:/texlive/pxchfon.sty:12: LaTeX Error: This\n file needs format \x60pLaTeX2e'";
  assert.match(buildFailureHint(log, 'ja'), /upLaTeX/);
  assert.equal(extractLogIssues(log, ['main.tex'])[0].severity, 'error');
  assert.match(buildFailureHint("! LaTeX Error: File 'myfig.pdf' not found.", 'en'), /myfig\.pdf/);
});

test('the font-size warning from the manuscript offers a PDF check and keeps the original message', () => {
  const message = "LaTeX Font Warning: Font shape \x60U/rsfs/m/n' in size <5.475> not available size <5> substituted on input line 107.";
  const [issue] = extractLogIssues(message, ['main.tex'], '', {main:'main.tex'});
  assert.equal(issue.line, 107);
  assert.equal(issue.message, message);
  assert.match(issueGuidance(issue, 'ja'), /そのままで大丈夫/);
  assert.match(issueTitle(issue, 'ja'), /5\.475 pt.*5 pt/);
  assert.match(issueGuidance({category:'box', message:'Overfull \\vbox'}, 'en'), /bottom/);
  assert.equal(issueGuidance({category:'warning', message:'Unknown warning'}, 'en'), '');
});

test('a nested latexmkrc resolves duplicate filenames against the actual working directory', () => {
  const files = ['main.tex', 'parts/a.tex', 'paper/main.tex', 'paper/parts/a.tex'];
  const log = '[Working folder] C:\\Thesis\\paper\nThis is e-upTeX\n(./main.tex (./parts/a.tex\nLaTeX Warning: Reference missing on input line 9.\n./parts/a.tex:13: Undefined control sequence.\n(C:/texlive/foo.sty\n! Missing $ inserted.\nl.44\n';
  const items = extractLogIssues(log, files, 'C:\\Thesis', { main: 'paper/main.tex' });
  assert.deepEqual(items.slice(0, 2).map(({path,line}) => [path,line]), [['paper/parts/a.tex',9],['paper/parts/a.tex',13]]);
  assert.equal(items.at(-1).path, '');
});

test('one undefined command identifies the command, input, remedy and stopped PDF', () => {
  const log = './main.tex:5: Undefined control sequence.\nl.5 Example \\MethodName\n./main.tex:5:  ==> Fatal error occurred, no output PDF file produced!';
  const issues = extractLogIssues(log, ['main.tex']);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].stopped, true);
  assert.match(buildFailureHint(log, 'ja'), /main\.tex:5.*MethodName/);
  assert.equal(issues[0].excerpt, 'Example \\MethodName');
  assert.match(issueTitle(issues[0], 'ja'), /\\MethodName が定義/);
  assert.match(issueGuidance(issues[0], 'ja'), /\\newcommand/);
  const expanded = extractLogIssues('! Undefined control sequence.\n<recently read> \\Unknown\nl.7 \\KnownMacro', ['main.tex'], '', {main:'main.tex'});
  assert.equal(expanded[0].command, '\\Unknown');
});
