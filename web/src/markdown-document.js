export function isMarkdownPath(path) { return /\.(?:md|markdown)$/i.test(path || ''); }

export function sameMarkdownSelection(current, expected) {
  return !!current && !!expected && current.path === expected.path && current.projectRoot === expected.projectRoot && current.pane === expected.pane && current.content === expected.content && current.anchor === expected.anchor && current.head === expected.head && current.richAnchor === expected.richAnchor && current.richHead === expected.richHead;
}
