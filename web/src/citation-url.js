export function referenceURL(entry) {
  for (const value of [entry.url, entry.doi && (/^https?:\/\//i.test(entry.doi) ? entry.doi : 'https://doi.org/' + entry.doi)]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (['https:', 'http:'].includes(url.protocol)) return url.href;
    } catch { /* A malformed URL need not hide the rest of the citation. */ }
  }
  return '';
}
