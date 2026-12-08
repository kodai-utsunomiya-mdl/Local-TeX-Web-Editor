export function completionInfo({ label, title, detail, location, url }) {
  const document = globalThis.document;
  const content = document.createElement('div');
  content.className = 'tex-completion-description';
  for (const [name, text] of Object.entries({ key: label, title, authors: detail, location })) {
    if (!text) continue;
    const field = document.createElement(name === 'key' ? 'strong' : 'p');
    field.className = `tex-completion-${name}`;
    field.textContent = text;
    content.append(field);
  }
  if (url) {
    const link = document.createElement('a');
    link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = url;
    content.append(link);
  }
  return content;
}
