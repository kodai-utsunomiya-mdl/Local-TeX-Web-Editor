const known = new Set(['latexmk','synctex','pdflatex','lualatex','xelatex','xdvipdfmx','uplatex','platex','dvipdfmx','upbibtex','bibtex','biber']);

export function missingTeXCommand(line) {
  if (!/not found|no such file|not recognized|内部コマンド|not available|could not find/i.test(line)) return '';
  const match =
    /(?:^|:)\s*(?:\d+:\s*)?['"]?([a-z][\w-]*)(?:\.exe)?['"]?:\s*(?:command )?not found\b/i.exec(line) ||
    /['"]([^'"\r\n]+)['"]\s*(?:is not recognized as|は、?\s*内部コマンド)/i.exec(line) ||
    /(?:can't (?:exec|spawn)|cannot execute|failed to execute)\s+['"]([^'"\r\n]+)['"][^\n]*(?:no such file|not found)/i.exec(line) ||
    /(?:Latexmk|Warning):\s*(?:the\s+)?['"]?(biber|bibtex|upbibtex)['"]?(?:\s+(?:command|program))?\s+is not available\b/i.exec(line);
  const name=match?.[1].split(/[\\/]/).at(-1).replace(/\.exe$/i,'').toLowerCase();
  return known.has(name) ? name : '';
}
