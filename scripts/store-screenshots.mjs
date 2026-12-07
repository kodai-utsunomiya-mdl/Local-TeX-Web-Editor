// The guides also use the setup sequence. Store visitors see a shorter
// sequence of real writing tasks, with localized views where the UI matters.
const writingViews = ['source-editors', 'pdf-reference', 'project-search', 'compile-guidance', 'edit-history'];

export function storeScreenshots(language) {
  const suffix = language === 'ja-jp' ? 'ja' : 'en';
  return [
    'editor-tex-dark.png',
    'editor-markdown-light.png',
    ...writingViews.map((view) => view + '-' + suffix + '.png'),
    'tex-setup-plan.png',
  ];
}

export const captureFiles = [
  ...new Set([
    ...storeScreenshots('en-us'),
    ...storeScreenshots('ja-jp'),
    'editor-tex-management.png',
    'tex-setup-home.png',
    'tex-setup-location.png',
    'tex-setup-progress.png',
    'tex-setup-complete.png',
    'project-zip-menu-en.png',
    'project-zip-import-en.png',
    'project-zip-menu-ja.png',
    'project-zip-import-ja.png',
  ]),
];
