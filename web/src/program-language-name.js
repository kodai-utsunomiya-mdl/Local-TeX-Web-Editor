const suffixes = {
  py: 'python', pyw: 'python', pyi: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  json: 'json', ipynb: 'json', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hh: 'cpp', hpp: 'cpp', hxx: 'cpp', java: 'java', cs: 'csharp', kt: 'kotlin', kts: 'kotlin',
  go: 'go', rs: 'rust', sh: 'shell', bash: 'shell', zsh: 'shell', fish: 'shell', ps1: 'powerShell', psm1: 'powerShell', css: 'css', scss: 'sCSS', less: 'less',
  xml: 'xml', html: 'html', htm: 'html', yaml: 'yaml', yml: 'yaml', toml: 'toml', r: 'r', lua: 'lua', sql: 'standardSQL', rb: 'ruby', cmake: 'cmake',
};

export function programLanguageName(path = '') {
  const name = path.replaceAll('\\', '/').split('/').pop().toLowerCase();
  if (name === 'dockerfile') return 'dockerFile';
  if (name === 'cmakelists.txt') return 'cmake';
  return suffixes[name.split('.').pop()] || '';
}
