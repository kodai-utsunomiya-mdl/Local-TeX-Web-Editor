import { missingTeXCommand } from './tex-command-error.js';
import { texDiagnosticHelp } from './tex-diagnostic-help.js';
import { createLogLocationLookup, createLogPathResolver } from './tex-tools.js';

function category(message, error = false) {
  if (/citation|bibliograph|bibtex|biber|database file|Repeated entry|crossref/i.test(message)) return 'citation';
  if (/reference|label.+(?:undefined|multiply)|multiply.defined/i.test(message)) return 'reference';
  if (/(?:Over|Under)full\s+\\[hv]box/i.test(message)) return 'box';
  return error ? 'error' : 'warning';
}

// TeX normally wraps console output at max_print_line (79 columns) even
// inside a command, label or filename. Keep the physical index for raw-log
// navigation while reconstructing the diagnostic text.
function wholeDiagnostic(rows, at, message) {
  let result = message;
  for (let j = at + 1; j < Math.min(rows.length, at + 8); j++) {
    const next = rows[j];
    if (!next || /^l\.\d+|^!|^\s*$|^See the |^Type  H|^This is |^(?:LaTeX|Package \S+) (?:Error|Warning):|^.*\.(?:tex|sty|cls):\d+:|^\(Font\)/.test(next)) break;
    if (rows[j - 1].length < 78 && !/^\s+file needs format/.test(next)) break;
    result += next;
  }
  return result;
}

// TeX shows the input it was processing immediately after a diagnostic. A
// macro expansion may name the offending command before the source-line echo.
function errorContext(rows, at) {
  let expansion = '';
  for (let j = at + 1; j < Math.min(rows.length, at + 12); j++) {
    const row = rows[j];
    if (/^!|^This is |^.*\.(?:tex|sty|cls):\d+:/.test(row)) break;
    const source = /^l\.(\d+)\s*(.*)$/.exec(row);
    if (source) {
      const excerpt = source[2].trim().slice(0, 280);
      const lastCommand = /\\(?:[a-zA-Z@:_]+|[^\s])\s*$/.exec(expansion || source[2]);
      return { sourceLine: Number(source[1]), excerpt, command: lastCommand?.[0].trim() || '' };
    }
    if (/<(?:recently read|argument|inserted text)>|->/.test(row)) expansion = row;
  }
  return {};
}

export function extractLogIssues(log, files = [], projectRoot = '', { main = '', workingDirectory = '', limit = 500 } = {}) {
  const rows = String(log || '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const known = files.map(file => typeof file === 'string' ? file : file.path).filter(Boolean);
  const folder = workingDirectory || compilerWorkingFolder(log, projectRoot);
  const resolve = createLogPathResolver(known, projectRoot, folder);
  const engine = /^This is (?:pdfTeX|XeTeX|LuaHBTeX|LuaTeX|e-?pTeX|e-?upTeX|pTeX|upTeX)/;
  let lastTeX = 0, lastBib = 0;
  for (let i = 0; i < rows.length; i++) {
    if (engine.test(rows[i])) lastTeX = i;
    if (/^This is (?:BibTeX|upBibTeX)|^INFO - This is Biber/.test(rows[i])) lastBib = i;
  }
  const lookup = createLogLocationLookup(known, projectRoot, resolve);
  const stack = [], result = [], seen = new Set();
  const fallback = known.includes(main) ? main : '';
  const currentFile = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i] !== null) return stack[i];
    return fallback;
  };
  const add = (row, message, { path = '', line = 0, severity = 'warning', bib = false } = {}) => {
    if (row < (bib ? lastBib : lastTeX)) return;
    if (severity === 'error') message = wholeDiagnostic(rows, row, message);
    message = message.replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (severity === 'error' && /Fatal error occurred,\s*no output PDF file produced|^!?\s*Emergency stop\.$/i.test(message)) {
      const cause = result.findLast(item => item.severity === 'error');
      if (cause) { cause.stopped = true; return; }
    }
    const type = bib ? 'citation' : category(message, severity === 'error');
    const key = `${type}:${path}:${line}:${message}`;
    if (!message || seen.has(key) || limit < 1) return;
    if (result.length >= limit) {
      if (severity !== 'error') return;
      const lastWarning = result.findLastIndex(item => item.severity !== 'error');
      if (lastWarning < 0) return;
      result.splice(lastWarning, 1);
    }
    const context = severity === 'error' ? errorContext(rows, row) : {};
    const range = /at lines\s+(\d+)--(\d+)/i.exec(message);
    if (range && Number(range[1]) === line && Number(range[2]) > line) context.lineEnd = Number(range[2]);
    seen.add(key); result.push({ category: type, severity, path, line: line || context.sourceLine || 0, message, logLine: row + 1, ...context });
  };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (engine.test(row)) stack.length = 0;
    const location = lookup(row);
    if (location) {
      const bib = /---line\s+\d+\s+of file/.test(row);
      const severity = /warning|(?:Over|Under)full\s+\\[hv]box/i.test(location.message) ? 'warning' : 'error';
      add(i, location.message, { ...location, severity, bib });
    } else if (missingTeXCommand(row)) {
      add(i,row,{severity:'error',bib:['biber','bibtex','upbibtex'].includes(missingTeXCommand(row))});
    } else if (/^.*\.(?:sty|cls|tex|ltx|cfg):\d+:\s+.*(?:Error:|Warning:|Undefined control sequence|Missing |Emergency stop|Fatal error)/i.test(row)) {
      add(i, row, { severity: /Warning:/i.test(row) ? 'warning' : 'error' });
    } else if (/^Runaway argument\?|^pdf(?:TeX|TeX warning|TeX error)|^I couldn't open style file/.test(row) && /Runaway argument|warning|error|couldn't open/i.test(row)) {
      add(i, row, { path: currentFile(), severity: /warning/i.test(row) ? 'warning' : 'error' });
    } else if (/^!\s|^(?:LaTeX|Package\s+\S+|Class\s+\S+)\s+(?:Font\s+)?(?:Warning|Error):|^(?:Over|Under)full\s+\\[hv]box|^.*(?:WARN|ERROR)\s+-\s|^(?:Warning--|I couldn't open (?:database|style) file)/.test(row)) {
      let message = row.trim(), end = i;
      if (/Warning:/.test(row) && !/(?:[.!]|\d)\s*$/.test(row)) {
        while (end + 1 < Math.min(rows.length, i + 6) && /^\s+\S|^\([^)]*\)\s/.test(rows[end + 1])) {
          message += ` ${rows[++end].replace(/^\([^)]*\)\s*/, '').trim()}`;
          if (/[.!]\s*$/.test(rows[end])) break;
        }
      }
      // TeX's terminal line limit can split a word (including "input line").
      // Recover only recognizable continuations, not the next diagnostic.
      while (end + 1 < Math.min(rows.length, i + 6) && /(?:Warning:|Warning--)/i.test(message) && !/[.!]\s*$/.test(message)) {
        const next = rows[end + 1];
        if (!next || /^!|^\(|^This is |Warning:|Error:/.test(next) || /^\S+\.(tex|sty|cls):\d+:/.test(next)) break;
        const joined = message + next;
        if (!/(?:undefined|on input line|on page|substituted|multiply defined)/i.test(joined.slice(Math.max(0, message.length - 20)))) break;
        message = joined; end++;
      }
      let line = Number(/(?:input\s+line|at\s+lines?|on\s+line)\s+(\d+)/i.exec(message)?.[1] || 0);
      const severity = /^!\s|\bError:|\bERROR\s+-|^I couldn't/.test(message) ? 'error' : 'warning';
      if (!line && severity === 'error') {
        for (let next = i + 1; next < Math.min(rows.length, i + 10); next++) {
          const match = /^l\.(\d+)\s/.exec(rows[next]);
          if (match) { line = Number(match[1]); break; }
          if (/^!\s|^This is /.test(rows[next])) break;
        }
      }
      add(i, message, { path: currentFile(), line, severity, bib: /(?:WARN|ERROR)\s+-|^I couldn't|^Warning--/.test(row) });
    }
    // TeX marks opened input files with parentheses. Other balanced pairs
    // occupy a stack entry too, so closing a font or package does not close a
    // project file by mistake.
    for (let at = 0; at < row.length; at++) {
      if (row[at] === '(') {
        const match = /^(?:"([^"\r\n]+\.(?:tex|bib|sty|cls|ltx))"|([^()\r\n]*?\.(?:tex|bib|sty|cls|ltx)))(?=\s|[)]|$)/i.exec(row.slice(at + 1));
        stack.push(match ? resolve(match[1] || match[2]) || '' : null);
        if (match) at += match[0].length;
      } else if (row[at] === ')' && stack.length) stack.pop();
    }
  }
  return result;
}

// Give actionable context without rewriting the actual TeX output.
export function buildFailureHint(log, language = 'en') {
  const ja = language === 'ja';
  const source = String(log);
  if (/needs format\s+['\x60](?:pLaTeX2e|upLaTeX2e)/i.test(source))
    return ja ? 'この原稿には日本語用の TeX エンジンが必要です。設定で「upLaTeX + dvipdfmx」を選び、再度コンパイルしてください。' : 'This document needs a Japanese TeX engine. Select upLaTeX + dvipdfmx in Settings and compile again.';
  const missing = /(?:LaTeX Error: File|I can't find file)\s+['"\x60]([^'"\x60\r\n]+)['"]/i.exec(source);
  if (missing && /^[A-Z0-9][A-Z0-9._+-]{0,127}\.(sty|cls)$/i.test(missing[1])) return ja ? '「'+missing[1]+'」が見つからず、組版が止まりました。' : 'Compilation stopped because '+missing[1]+' could not be found.';
  if (missing) return ja ? '必要なファイル「' + missing[1] + '」が見つかりません。ファイルの場所と TeX パッケージのインストール状況を確認してください。' : 'TeX could not find ' + missing[1] + '. Check its path or install the corresponding TeX package.';
  if (/Undefined control sequence/.test(source)) {
    const lines = source.split(/\r?\n/);
    const at = lines.findLastIndex(row => /(?:^!|:\d+:)\s*Undefined control sequence/.test(row));
    const context = at >= 0 ? errorContext(lines, at) : {};
    const location = at >= 0 ? /^\s*(.+?\.(?:tex|sty|cls|ltx)):(\d+):/.exec(lines[at]) : null;
    const where = location ? location[1].replace(/^\.\//,'') + ':' + location[2] : '';
    if (context.command) return ja
      ? (where ? where + ' の ' : '') + context.command + ' を TeX が認識できません。該当行を開き、命令名の綴りと定義を確認してください。'
      : 'TeX did not recognize ' + context.command + (where ? ' at ' + where : '') + '. Open the reported line and check its spelling and definition.';
    return ja ? 'TeX が認識できない命令があります。表示された行の命令名と必要なパッケージを確認してください。' : 'TeX did not recognize a command. Check the command spelling and required packages at the reported line.';
  }
  const errorRows = source.split(/\r?\n/);
  for (let at = 0; at < errorRows.length; at++) {
    if (!/^!|^.*\.(?:tex|sty|cls|cfg):\d+:\s|^I couldn't|ERROR\s+-/.test(errorRows[at])) continue;
    const known = texDiagnosticHelp(wholeDiagnostic(errorRows, at, errorRows[at]), language);
    if (known) return known.title + (ja ? '。' : '. ') + known.help;
  }
  if (/Missing \$ inserted/.test(source))
    return ja ? '数式モードの区切りを確認してください。本文中の下線やドル記号を文字として表示する場合は、直前にバックスラッシュを付けます。' : 'Check the math delimiters. To print a literal underscore or dollar sign in text, escape it with a backslash.';
  if (/Runaway argument|File ended while scanning use of|Missing } inserted|Too many }|Extra }, or forgotten/.test(source))
    return ja ? '波括弧または環境の開始と終了を確認してください。TeX が停止した行より前で引数が閉じていない場合があります。' : 'Check matching braces and environments. An argument may have been left open before the line where TeX stopped.';
  if (/Misplaced alignment tab character &/.test(source))
    return ja ? '本文の & はバックスラッシュを付けて書きます。表や数式では、列区切りを使用できる環境内にあるか確認してください。' : 'Escape a literal ampersand in text. In a table or formula, check that the column separator is inside an alignment environment.';
  const first = source.match(/^(?:!\s+|.*?\.(?:tex|sty|cls):\d+:\s+)([^\r\n]*(?:Error:|Missing |Runaway argument|Emergency stop)[^\r\n]*)/im);
  return first ? first[0].trim() : '';
}

export function issueTitle(issue, language = 'en') {
  const ja = language === 'ja', msg = issue.message;
  const program = missingTeXCommand(msg);
  if (program) return ja ? program+' が見つかりません' : program+' was not found';
  const detail = texDiagnosticHelp(msg, language);
  if (detail) return detail.title;
  if (/Undefined control sequence/.test(msg)) return issue.command
    ? (ja ? '命令 ' + issue.command + ' が定義されていません' : 'Unknown command: ' + issue.command)
    : (ja ? 'TeX が認識できない命令があります' : 'TeX encountered an unknown command');
  const font = /Font shape\s+['\x60]([^']+)'\s+in size\s*<([\d.]+)>\s*not available\s+size\s*<([\d.]+)>\s*substituted/i.exec(msg);
  if (font) return ja
    ? 'フォント ' + font[1] + ' の ' + font[2] + ' pt がなく、' + font[3] + ' pt で組版しました'
    : 'Font ' + font[1] + ' is unavailable at ' + font[2] + ' pt; TeX used ' + font[3] + ' pt';
  const ref = /(?:Reference|Citation)\s+['\x60]([^']+)'[^\r\n]*undefined/i.exec(msg);
  if (ref) return issue.category === 'citation'
    ? (ja ? '文献キー「' + ref[1] + '」に対応する文献が見つかりません' : 'No bibliography entry for ' + ref[1])
    : (ja ? '「' + ref[1] + '」を参照していますが、参照先が見つかりません' : 'No target for the reference ' + ref[1]);
  return '';
}

export function issueGuidance(issue, language = 'en') {
  const message = issue.message;
  if (missingTeXCommand(message)) return language==='ja'?'この原稿の処理に必要なプログラムを、選択中の TeX 環境で確認してください。':'Check this program in the TeX installation used for this document.';
  const detail = texDiagnosticHelp(message, language);
  if (detail) return detail.help;
  const localized = (ja, en) => language === 'ja' ? ja : en;
  if (/Undefined control sequence/.test(message)) {
    const name = issue.command || (language === 'ja' ? '該当の命令' : 'the command');
    return localized('該当行を開き、' + name + ' の綴りを確認してください。追加パッケージの命令なら、その説明にある \\usepackage を \\begin{document} の前に書きます。自作の命令なら、使用前に \\newcommand などで定義してください。',
      'Open the reported line and check the spelling of ' + name + '. For a package command, add its documented \\usepackage before \\begin{document}. For your own command, define it before use, for example with \\newcommand.');
  }
  if (issue.severity === 'error') {
    const hint = buildFailureHint(message, language);
    return hint && hint !== message ? hint : '';
  }
  if (/Font Warning:.*size .*not available.*size .*substituted/i.test(message))
    return localized('PDF で添字や数式の大きさを確認してください。意図した見た目なら、そのままで大丈夫です。大きさが気になる場合は、該当箇所の数式サイズを調整するか、そのサイズに対応するフォントを選んでください。',
      'Check the size of subscripts and formulas in the PDF. If it looks as intended, you can leave it as it is. Otherwise, adjust the math size there or choose a font that supports the requested size.');
  if (/Font Warning:.*Font shape .*undefined|Some font shapes were not available/i.test(message))
    return localized('指定した太さや書体の代わりに別の字形を使いました。PDF の強調や斜体を確認し、必要なら対応するフォントを選んでください。',
      'TeX used a fallback font shape. Check bold or italic text in the PDF and choose a font with the requested shape if needed.');
  if (/multiply.defined|Repeated entry|duplicate entry/i.test(message))
    return issue.category === 'citation'
      ? localized('同じ文献キーが複数あります。文献データベースの該当項目を確認し、別の文献であればキーと引用箇所を変更してください。','A bibliography key occurs more than once. Check the entries and give different works distinct keys in both the bibliography and citations.')
      : localized('同じラベル名が複数箇所で定義されています。それぞれに別の名前を付け、対応する参照も変更してください。','A label is defined more than once. Give each target a distinct label and update the matching references.');
  if (issue.category === 'citation' && /undefined|not found|database entry/i.test(message))
    return localized('引用キーと文献データベースの項目名が一致するか、その .bib ファイルを原稿が読み込んでいるかを確認し、再度コンパイルしてください。','Check the citation key against the entry in the .bib file and confirm that the document loads that bibliography, then compile again.');
  if (issue.category === 'reference' && /undefined/i.test(message))
    return localized('参照先のラベルが見つかりません。参照と定義の綴り、定義を含むファイルの読み込みを確認して再度コンパイルしてください。','The reference has no matching label. Check the spelling and that the file defining the label is included, then compile again.');
  if (/Rerun to get cross-references right|Label\(s\) may have changed/i.test(message))
    return localized('ラベルの番号が変わりました。コンパイル終了後にもこの警告が残る場合は、再度コンパイルしてください。','Label numbers changed. If this remains after the final pass, compile again.');
  if (/Overfull\s+\\hbox/i.test(message))
    return localized('行の内容が本文幅を超えています。PDF の右端を確認し、長い数式・URL・表などの改行や幅を調整してください。','A line extends beyond the text width. Check the right margin and adjust the breaks or width of long formulas, URLs or tables.');
  if (/Overfull\s+\\vbox/i.test(message))
    return localized('内容が縦方向の余白を超えています。PDF でページや枠の下端を確認し、図表の高さや改ページ位置を調整してください。','Content extends below its box. Check the bottom of the page or frame and adjust figure heights or page breaks.');
  if (/Underfull\s+\\[hv]box/i.test(message))
    return localized('文字間や縦方向の空きが大きくなった箇所です。PDF で不自然な空きがあれば、強制改行や段落・図表の配置を見直してください。','TeX had to stretch the spacing. If the gap looks distracting in the PDF, review forced breaks or the placement of paragraphs, tables and figures.');
  return '';
}

export function diagnosticActions(issue, files, root, workingDirectory = root) {
  const program = missingTeXCommand(issue.message);
  if (program && issue.severity === 'error') return [{kind:'program',program}];
  if (/needs format\s+['\x60](?:pLaTeX2e|upLaTeX2e)/i.test(issue.message)) return [{ kind: 'compiler' }];
  const missing = /(?:File|I can't find file)\s+['"\x60]([^'"\x60]+)['"](?:\s+not found)?/i.exec(issue.message);
  if (issue.severity !== 'error' || !missing) return [];
  const base = missing[1].replaceAll('\\', '/').split('/').at(-1);
  if (!base) return [];
  const result = [];
  if (missing[1] === base && /^[a-z0-9][a-z0-9._+-]{0,127}\.(sty|cls)$/i.test(base)) result.push({kind:'package', file:base});
  const normalize = value => value.replaceAll('\\','/').replace(/\/+$/,'');
  const windows = /^[A-Za-z]:[\\/]|^[\\/]{2}/.test(root);
  const match = value => windows ? value.toLowerCase() : value;
  const project = normalize(root), cwd = normalize(workingDirectory || root);
  if (match(cwd) !== match(project) && !match(cwd).startsWith(match(project) + '/')) return result;
  const here = cwd.slice(project.length).split('/').filter(Boolean);
  for (const file of files) {
    const path = typeof file === 'string' ? file : file.path;
    const parts = path.split('/');
    if (match(parts.at(-1)) !== match(base)) continue;
    let common = 0;
    while (common < here.length && common < parts.length && match(here[common]) === match(parts[common])) common++;
    const relative = [...here.slice(common).map(() => '..'), ...parts.slice(common)].join('/');
    if (relative !== missing[1].replace(/^\.\//,'')) result.push({kind:'path', path:relative});
    if (result.filter(item => item.kind === 'path').length >= 3) break;
  }
  return result;
}
export function compilerWorkingFolder(log, root) {
  return /^\[(?:作業フォルダー|Working folder)\] (.+)$/m.exec(log)?.[1]?.trim() || root;
}
