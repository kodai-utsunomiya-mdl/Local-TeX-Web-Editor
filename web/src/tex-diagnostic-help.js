// Patterns use the engine's words, and interpolate names only when the log
// supplies them. Rendering uses textContent so TeX source stays literal.
export function texDiagnosticHelp(message, language = 'en') {
  const ja = language === 'ja';
  const answer = (titleJa, helpJa, titleEn, helpEn) => ja ? { title: titleJa, help: helpJa } : { title: titleEn, help: helpEn };
  let m;
  if ((m = /(?:LaTeX Error:\s*File|I can't find file)\s+['"\x60]([^'"\x60]+)['"]/i.exec(message)) ||
      (m = /(?:Package .*? Error: File)\s+['"\x60]([^'"\x60]+)['"]\s+not found/i.exec(message))) {
    const name = m[1];
    if (/^[A-Z0-9][A-Z0-9._+-]{0,127}\.(sty|cls)$/i.test(name)) return answer(name + ' を読み込めません',
      '下のボタンから ' + name + ' を含む TeX パッケージを追加できます。自作の書式なら、そのファイルを原稿のフォルダーに置いてください。',
      'Missing LaTeX package or class file: ' + name, 'Use the button below to install the TeX package that provides ' + name + '. For a custom style, place the supplied file in the manuscript folder.');
    return answer('ファイル「' + name + '」が見つかりません',
      '指定したファイルがあるか、フォルダー名・拡張子・大文字小文字が一致するかを確認してください。相対パスの基準は元のログの「作業フォルダー」で確認できます。',
      'File not found: ' + name, 'Check the folder, extension and capitalization. For a relative path, see the working folder in the raw log.');
  }
  if ((m = /\\begin\{([^}]+)\}(?: on input line (\d+))?\s+ended by \\end\{([^}]+)\}/i.exec(message)))
    return answer('環境 ' + m[1] + ' を開始し、' + m[3] + ' で閉じています',
      (m[2] ? m[2] + ' 行目の ' : '') + '\\begin{' + m[1] + '} から終了位置までを確認してください。入れ子の環境は内側から閉じ、対応する \\begin と \\end の名前をそろえてください。',
      'Environment ' + m[1] + ' ended by ' + m[3], 'Match each opening and closing environment name. Close nested environments from the inside out' + (m[2] ? ', starting with the opening on line ' + m[2] : '') + '.');
  if ((m = /Environment\s+([^\s]+)\s+undefined/i.exec(message)))
    return answer('環境「' + m[1] + '」が定義されていません', '\\begin と \\end の環境名を確認してください。追加パッケージの環境なら説明に従って読み込み、自作なら本文より前で定義してください。',
      'Unknown environment: ' + m[1], 'Check the environment name in both begin and end. Load its package or define your own environment before using it.');
  if ((m = /Option clash for package\s+([^\s.]+)/i.exec(message)))
    return answer('パッケージ ' + m[1] + ' の読み込みオプションが競合しています',
      '原稿とプリアンブルでこのパッケージの指定を探し、必要なオプションを最初の読み込みにまとめてください。文書クラスが先に読み込む場合は、その前に \\PassOptionsToPackage を使えます。',
      'Conflicting options for ' + m[1], 'Find where this package is first loaded and combine its options there. If the class loads it, pass its options before loading the class.');
  if ((m = /Command\s+(\\\S+?)\s+already defined/i.exec(message)))
    return answer('命令 ' + m[1] + ' はすでに定義されています', '同名の定義が原稿・読み込むファイル・パッケージにないか確認してください。別の用途なら新しい命令名を使ってください。',
      'Command already defined: ' + m[1], 'Look for another definition in the manuscript, included files or packages. Give a different command its own name.');
  if ((m = /(?:I couldn't open database file|Cannot find(?: data source)?|Data source .*? not found:?)\s+['"\x60]?([^'"\x60\s]+\.bib)/i.exec(message)))
    return answer('文献データベース「' + m[1] + '」が見つかりません','原稿の \\bibliography または \\addbibresource に指定したフォルダーとファイル名を確認してください。ファイルを移した場合はパスを更新して再度コンパイルしてください。',
      'Bibliography database not found: ' + m[1], 'Check the path in bibliography or addbibresource. If the file was moved, update the path and compile again.');
  if ((m = /I couldn't open style file\s+(\S+\.bst)/i.exec(message)))
    return answer('文献スタイル「' + m[1] + '」が見つかりません','\\bibliographystyle の名前を確認してください。独自の .bst は原稿から読み込める場所に置き、配布スタイルなら対応する TeX パッケージを追加してください。',
      'Bibliography style not found: ' + m[1], 'Check the bibliography style name. Put a custom .bst in the project or install the package providing that style.');
  if (/I was expecting a|You.re missing a field name|Illegal end of database file|syntax error.*(?:expected|found)/i.test(message))
    return answer('文献データを読み取れない箇所があります','示された .bib の行と、その直前の項目を確認してください。著者名や題名を囲む波括弧または引用符の閉じ忘れ、項目間のカンマ抜けがよくある原因です。',
      'The bibliography entry could not be parsed', 'Check this .bib line and the preceding field for unmatched braces or quotes and missing commas.');
  if ((m = /(?:I didn't find a database entry for|could not find (?:an? )?(?:entry|database entry) for)\s+['"\x60]([^'"\x60]+)['"]/i.exec(message)))
    return answer('文献キー「' + m[1] + '」に対応する項目がありません','本文の引用キーが .bib の項目名と同じかを確認してください。別の .bib にある文献なら、そのファイルを文献一覧に追加して再度コンパイルしてください。',
      'Bibliography key not found: ' + m[1], 'Match the citation key to an entry in the .bib file. If the entry lives in another database, include that file and compile again.');
  if ((m = /Warning--empty (\w+) in (.+)$/i.exec(message)))
    return answer('文献「' + m[2] + '」の ' + m[1] + ' が空です','文献データベースでこのキーの項目を開き、書誌情報を確認して該当欄に記入してください。',
      'Empty ' + m[1] + ' field in ' + m[2], 'Open this entry in the bibliography and fill in the missing field from the publication.');
  if (/Please \(re\)run Biber|Please rerun (?:Biber|BibTeX)/i.test(message))
    return answer('文献一覧に最新の引用が反映されていません','コンパイル終了後もこの警告が残る場合は、元のログで文献処理が実行されたか確認してください。原稿に指定した Biber または BibTeX の導入と latexmkrc の設定を確認し、再度コンパイルしてください。',
      'The bibliography needs another pass', 'If this remains after compilation, check in the raw log whether Biber or BibTeX ran. Verify the selected backend and project configuration, then compile again.');
  if ((m = /Overfull\s+\\([hv])box\s+\(([\d.]+)pt too (?:wide|high)\)/i.exec(message)))
    return answer(m[1] === 'h' ? '行が本文幅を ' + m[2] + ' pt 超えています' : '内容が縦方向に ' + m[2] + ' pt はみ出しています',
      m[1] === 'h' ? 'PDF の右端を確認してください。文字や図表がはみ出していれば、長い数式の改行や図表の横幅を調整してください。' : 'PDF のページや枠の下端を確認してください。内容がはみ出していれば、図表の高さや改ページ位置を調整してください。',
      'Content overflows ' + (m[1] === 'h' ? 'horizontally' : 'vertically') + ' by ' + m[2] + ' pt',
      m[1] === 'h' ? 'Check the right margin. Adjust line breaks in long formulas or reduce the width of tables or figures.' : 'Check the bottom of the page or frame. Adjust figure heights or page breaks if the content extends past it.');
  if (/Missing \$ inserted/.test(message))
    return answer('数式と本文の切り替えを TeX が解釈できません','数式の開始と終了が対応しているか確認してください。本文で下線やドル記号そのものを書く場合は \\_ や \\$ と書きます。',
      'TeX could not parse the math delimiters', 'Check the start and end of the formula. To print a literal underscore or dollar sign in text, use \\_ or \\$.');
  if (/Extra alignment tab|Misplaced alignment tab character/.test(message))
    return answer('列を区切る & の位置または数が合いません','表なら列数と各行の & の数を確認してください。本文に記号として書く場合は \\& と書きます。',
      'Unexpected column separator (&)', 'In a table, check the declared columns and separators in this row. For a literal ampersand in text, use \\&.');
  if (/Runaway argument|File ended while scanning use of|Missing } inserted|Too many }|Extra }, or forgotten/.test(message))
    return answer('引数の終わり、または波括弧の対応を読み取れません','表示行とその前の命令を確認してください。{ と } の対応をたどり、引数を閉じ忘れた箇所や余分な } を修正してください。',
      'An argument or brace is unbalanced', 'Check this line and the command preceding it for an unclosed argument or an extra closing brace.');
  if ((m = /Unicode character\s+(.+?)\s+\((U\+[\dA-F]+)\)/i.exec(message)))
    return answer('文字「' + m[1] + '」(' + m[2] + ') をこの設定で組版できません',
      '意図した文字か確認してください。その文字を使う場合は、対応する TeX の表記に直すか、原稿に合ったエンジンとフォントを選んでください。',
      'Unsupported character ' + m[1] + ' (' + m[2] + ')', 'Check whether this is the intended character. Use its TeX notation or an engine and font that support it.');
  if (/Missing \\begin\{document\}/.test(message)) return answer('本文の開始前に処理できない文字があります',
    '本文が \\begin{document} の後にあるか、コンパイルするファイルが章ファイルではなく文書クラスを宣言したメイン原稿か確認してください。',
    'Text was found before the document began', 'Check that the text follows \\begin{document} and that the main document is being compiled.');
  if (/There's no line here to end/i.test(message)) return answer('改行したい位置に本文の行がありません',
    '段落の直後や見出しの前の余分な \\\\ を確認してください。新しい段落を始める場合は、本文に空行を入れます。',
    'There is no text line to break here', 'Check for an extra \\\\ after a paragraph or before a heading. Use a blank line to start a paragraph.');
  if (/Token not allowed in a PDF string/i.test(message)) return answer('見出しの一部を PDF のしおりに使えません',
    'PDF のしおりで文字が抜けていないか確認してください。数式などが抜ける場合は \\texorpdfstring{本文用}{しおり用} でしおりの表記を指定できます。',
    'A heading contains material omitted from PDF bookmarks', 'Check the bookmark text. Use \\texorpdfstring{typeset text}{bookmark text} if a formula or command needs a plain-text alternative.');
  if (/destination with the same identifier|duplicate destination/i.test(message)) return answer('PDF 内のリンク先の名前が重複しています',
    'しおりや参照が意図したページに移るか確認してください。ページ番号の振り直しや、同じリンク先名の定義がないかを調べてください。',
    'Duplicate PDF link destination', 'Check that links open the intended page. Look for a page-number reset or a repeated destination name.');
  if (/float specifier changed|Too many unprocessed floats|Float too large for page/i.test(message)) return answer('図表を指定した位置や大きさで配置できません',
    'PDF の図表の位置と大きさを確認してください。位置が意図と異なる場合は配置指定を広げ、大きすぎる場合は図表の寸法を調整してください。',
    'TeX could not place a figure or table as specified', 'Check its placement and size in the PDF. Allow additional positions or reduce its dimensions as appropriate.');
  if (/There were undefined (?:references|citations)|There were multiply-defined labels/i.test(message)) return answer('未解決または重複している参照があります',
    '一覧の相互参照または文献で、ラベル名や引用キーを含む個別の項目を開いてください。そこに示された原稿の行から確認できます。',
    'The document has unresolved or duplicate references', 'Look under References or Citations for the individual label or key, then open its reported source line.');
  return null;
}
