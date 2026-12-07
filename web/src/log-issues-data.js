import { createLogLocationLookup, createLogPathResolver } from './tex-tools.js';

function category(message, error = false) {
  if (/citation|bibliograph|bibtex|biber|database file|Repeated entry|crossref/i.test(message)) return 'citation';
  if (/reference|label.+(?:undefined|multiply)|multiply.defined/i.test(message)) return 'reference';
  if (/(?:Over|Under)full\s+\\[hv]box/i.test(message)) return 'box';
  return error ? 'error' : 'warning';
}

export function extractLogIssues(log, files = [], projectRoot = '', { main = '', workingDirectory = '', limit = 500 } = {}) {
  const rows = String(log || '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const known = files.map(file => typeof file === 'string' ? file : file.path).filter(Boolean);
  const folder = workingDirectory || rows.find(row => /^\[(?:作業フォルダー|Working folder)\] /.test(row))?.replace(/^\[[^\]]+\] /, '').trim() || projectRoot;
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
    message = message.replace(/\s+/g, ' ').trim().slice(0, 1200);
    const type = category(message, severity === 'error');
    const key = `${type}:${path}:${line}:${message}`;
    if (!message || seen.has(key) || limit < 1) return;
    if (result.length >= limit) {
      if (severity !== 'error') return;
      const lastWarning = result.findLastIndex(item => item.severity !== 'error');
      if (lastWarning < 0) return;
      result.splice(lastWarning, 1);
    }
    seen.add(key); result.push({ category: type, severity, path, line, message, logLine: row + 1 });
  };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (engine.test(row)) stack.length = 0;
    const location = lookup(row);
    if (location) {
      const bib = /---line\s+\d+\s+of file/.test(row);
      const severity = /warning|(?:Over|Under)full\s+\\[hv]box/i.test(location.message) ? 'warning' : 'error';
      add(i, location.message, { ...location, severity, bib });
    } else if (/^.*\.(?:sty|cls|tex|ltx|cfg):\d+:\s+.*(?:Error:|Warning:|Undefined control sequence|Missing |Emergency stop|Fatal error)/i.test(row)) {
      add(i, row, { severity: /Warning:/i.test(row) ? 'warning' : 'error' });
    } else if (/^!\s|^(?:LaTeX|Package\s+\S+|Class\s+\S+)\s+(?:Font\s+)?(?:Warning|Error):|^(?:Over|Under)full\s+\\[hv]box|^.*(?:WARN|ERROR)\s+-\s|^I couldn't open (?:database|style) file/.test(row)) {
      let message = row.trim(), end = i;
      if (/Warning:/.test(row) && !/(?:[.!]|\d)\s*$/.test(row)) {
        while (end + 1 < Math.min(rows.length, i + 6) && /^\s+\S|^\([^)]*\)\s/.test(rows[end + 1])) {
          message += ` ${rows[++end].replace(/^\([^)]*\)\s*/, '').trim()}`;
          if (/[.!]\s*$/.test(rows[end])) break;
        }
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
      add(i, message, { path: currentFile(), line, severity, bib: /(?:WARN|ERROR)\s+-|^I couldn't/.test(row) });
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
    return ja ? 'この原稿には日本語用の TeX エンジンが必要です．設定で「upLaTeX + dvipdfmx」を選び，再度コンパイルしてください．' : 'This document needs a Japanese TeX engine. Select upLaTeX + dvipdfmx in Settings and compile again.';
  const missing = /(?:LaTeX Error: File|I can't find file)\s+['"\x60]([^'"\x60\r\n]+)['"]/i.exec(source);
  if (missing) return ja ? '必要なファイル「' + missing[1] + '」が見つかりません．ファイルの場所と TeX パッケージのインストール状況を確認してください．' : 'TeX could not find ' + missing[1] + '. Check its path or install the corresponding TeX package.';
  if (/Undefined control sequence/.test(source))
    return ja ? 'TeX が認識できない命令があります．表示された行の命令名と必要なパッケージを確認してください．' : 'TeX did not recognize a command. Check the command spelling and required packages at the reported line.';
  if (/Missing \$ inserted/.test(source))
    return ja ? '数式モードの区切りを確認してください．本文中の下線やドル記号を文字として表示する場合は，直前にバックスラッシュを付けます．' : 'Check the math delimiters. To print a literal underscore or dollar sign in text, escape it with a backslash.';
  if (/Runaway argument|File ended while scanning use of|Missing } inserted|Too many }|Extra }, or forgotten/.test(source))
    return ja ? '波括弧または環境の開始と終了を確認してください．TeX が停止した行より前で引数が閉じていない場合があります．' : 'Check matching braces and environments. An argument may have been left open before the line where TeX stopped.';
  if (/Misplaced alignment tab character &/.test(source))
    return ja ? '本文の & はバックスラッシュを付けて書きます．表や数式では，列区切りを使用できる環境内にあるか確認してください．' : 'Escape a literal ampersand in text. In a table or formula, check that the column separator is inside an alignment environment.';
  const first = source.match(/^(?:!\s+|.*?\.(?:tex|sty|cls):\d+:\s+)([^\r\n]*(?:Error:|Missing |Runaway argument|Emergency stop)[^\r\n]*)/im);
  return first ? first[0].trim() : '';
}

export function issueGuidance(issue, language = 'en') {
  const message = issue.message;
  const localized = (ja, en) => language === 'ja' ? ja : en;
  if (issue.severity === 'error') {
    const hint = buildFailureHint(message, language);
    return hint && hint !== message ? hint : '';
  }
  if (/Font Warning:.*size .*not available.*size .*substituted/i.test(message))
    return localized('指定サイズの字形がなく，TeX が別のサイズを使いました．PDF で添字や数式の大きさを確認してください．見た目に問題があれば，そのサイズに対応するフォントか数式サイズに変更します．',
      'TeX substituted another size for the requested font. Check subscripts and formulas in the PDF. If they look wrong, choose a font that supports this size or adjust the math size.');
  if (/Font Warning:.*Font shape .*undefined|Some font shapes were not available/i.test(message))
    return localized('指定した太さや書体の代わりに別の字形を使いました．PDF の強調や斜体を確認し，必要なら対応するフォントを選んでください．',
      'TeX used a fallback font shape. Check bold or italic text in the PDF and choose a font with the requested shape if needed.');
  if (/multiply.defined|Repeated entry|duplicate entry/i.test(message))
    return issue.category === 'citation'
      ? localized('同じ文献キーが複数あります．文献データベースの該当項目を確認し，別の文献であればキーと引用箇所を変更してください．','A bibliography key occurs more than once. Check the entries and give different works distinct keys in both the bibliography and citations.')
      : localized('同じラベル名が複数箇所で定義されています．それぞれに別の名前を付け，対応する参照も変更してください．','A label is defined more than once. Give each target a distinct label and update the matching references.');
  if (issue.category === 'citation' && /undefined|not found|database entry/i.test(message))
    return localized('引用キーと文献データベースの項目名が一致するか，その .bib ファイルを原稿が読み込んでいるかを確認し，再度コンパイルしてください．','Check the citation key against the entry in the .bib file and confirm that the document loads that bibliography, then compile again.');
  if (issue.category === 'reference' && /undefined/i.test(message))
    return localized('参照先のラベルが見つかりません．参照と定義の綴り，定義を含むファイルの読み込みを確認して再度コンパイルしてください．','The reference has no matching label. Check the spelling and that the file defining the label is included, then compile again.');
  if (/Rerun to get cross-references right|Label\(s\) may have changed/i.test(message))
    return localized('ラベルの番号が変わりました．コンパイル終了後にもこの警告が残る場合は，再度コンパイルしてください．','Label numbers changed. If this remains after the final pass, compile again.');
  if (/Overfull\s+\\hbox/i.test(message))
    return localized('行の内容が本文幅を超えています．PDF の右端を確認し，長い数式・URL・表などの改行や幅を調整してください．','A line extends beyond the text width. Check the right margin and adjust the breaks or width of long formulas, URLs or tables.');
  if (/Overfull\s+\\vbox/i.test(message))
    return localized('内容が縦方向の余白を超えています．PDF でページや枠の下端を確認し，図表の高さや改ページ位置を調整してください．','Content extends below its box. Check the bottom of the page or frame and adjust figure heights or page breaks.');
  if (/Underfull\s+\\[hv]box/i.test(message))
    return localized('文字間や縦方向の空きが大きくなった箇所です．PDF で不自然な空きがあれば，強制改行や段落・図表の配置を見直してください．','TeX had to stretch the spacing. If the gap looks distracting in the PDF, review forced breaks or the placement of paragraphs, tables and figures.');
  return '';
}
