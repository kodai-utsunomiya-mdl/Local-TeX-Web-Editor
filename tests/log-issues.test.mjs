import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFailureHint, diagnosticActions, extractLogIssues, issueGuidance, issueTitle } from '../web/src/log-issues-data.js';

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

test('common diagnostics explain the reported values and a concrete next action', () => {
  const cases = [
    ['LaTeX Error: Environment align undefined.', 'align', /パッケージ/],
    ['LaTeX Error: \\begin{itemize} on input line 8 ended by \\end{enumerate}.', 'enumerate', /8 行目/],
    ['LaTeX Error: Option clash for package geometry.', 'geometry', /オプション/],
    ["LaTeX Error: File 'diagram.pdf' not found.", 'diagram.pdf', /フォルダー/],
    ["LaTeX Error: File 'custom.sty' not found.", 'custom.sty', /パッケージ/],
    ["I couldn't open database file myrefs.bib", 'myrefs.bib', /addbibresource/],
    ['Warning--empty year in smith2020', 'smith2020', /書誌情報/],
    ['Warning--I didn\'t find a database entry for "smith2020"', 'smith2020', /\.bib/],
    ['Misplaced alignment tab character &.', '&', /列数/],
    ['Overfull \\hbox (11.2pt too wide) in paragraph at lines 7--9', '11.2 pt', /改行/],
    ['Package hyperref Warning: Token not allowed in a PDF string', 'しおり', /texorpdfstring/],
  ];
  for (const [message, name, help] of cases) {
    const issue = { message, severity: 'error' };
    assert.ok(issueTitle(issue,'ja').includes(name), message);
    assert.match(issueGuidance(issue,'ja'), help);
    assert.ok(issueTitle(issue,'en') && issueGuidance(issue,'en'));
  }
  const [box] = extractLogIssues(cases[9][0], ['main.tex'], '', {main:'main.tex'});
  assert.equal(box.line,7); assert.equal(box.lineEnd,9);
  const [wrapped] = extractLogIssues("Package natbib Warning: Citation 'alpha' on page 1 undefin\ned on input line 42.", ['main.tex'], '', {main:'main.tex'});
  assert.equal(wrapped.line,42);
});

test('the compiler can wrap the name of the closing environment across terminal lines', () => {
  const log='./wrong-end.tex:4: LaTeX Error: \\begin{itemize} on input line 4 ended by \\end{e\nnumerate}.\n\nl.4 \\end{enumerate}';
  const [issue]=extractLogIssues(log,['wrong-end.tex']);
  assert.match(issueTitle(issue,'ja'), /enumerate/);
  assert.match(buildFailureHint(log,'ja'), /itemize.*enumerate/);
});

test('a missing file suggests existing project paths relative to the compiler', () => {
  const error = { severity:'error', message:"LaTeX Error: File 'figure.pdf' not found." };
  assert.deepEqual(diagnosticActions(error,['figures/figure.pdf','chapters/art/figure.pdf'],'C:/Thesis','C:/Thesis/chapters'),[
    {kind:'path',path:'../figures/figure.pdf'}, {kind:'path',path:'art/figure.pdf'}
  ]);
  const missing = {severity:'error',message:"LaTeX Error: File 'localstyle.sty' not found."};
  assert.deepEqual(diagnosticActions(missing,[],'/p'),[{kind:'package',file:'localstyle.sty'}]);
});

test('a missing bibliography or Japanese command has its own install action; missing input files keep file guidance',()=>{
  for(const [line,name] of [["/bin/sh: 1: biber: not found","biber"],["'uplatex' is not recognized as an internal or external command","uplatex"],["'upbibtex' は、内部コマンドまたは外部コマンドとして認識されていません。","upbibtex"]]){
    const issue=extractLogIssues(line,[], '', {main:'main.tex'})[0];
    assert.equal(issue.severity,'error');
    assert.deepEqual(diagnosticActions(issue,[],''),[{kind:'program',program:name}]);
    assert.match(issueTitle(issue,'ja'),new RegExp(name));
  }
  const [issue]=extractLogIssues("! LaTeX Error: File 'ltjsarticle.cls' not found.",['main.tex']);
  assert.deepEqual(diagnosticActions(issue,['main.tex'],''),[{kind:'package',file:'ltjsarticle.cls'}]);
  assert.equal(diagnosticActions({severity:'error',message:"ERROR - Cannot find 'my.bib'"},[],'').some(item=>item.kind==='program'),false);
});
