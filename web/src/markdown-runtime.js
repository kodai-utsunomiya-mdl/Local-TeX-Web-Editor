export { markdown } from '@codemirror/lang-markdown';
export { MarkdownPreview, extractMarkdownOutline } from './markdown-preview.js';
export { MarkdownRichEditor } from './markdown-rich-editor.js';
export { createMarkdownEditing } from './markdown-editing.js';
export { selectRichContextPosition } from './markdown-context-selection.js';
import {parseMarkdown} from './markdown-rich-document.js';
import {resolveMarkdownReference} from './markdown-preview.js';

export function markdownFileReferences(text,sourcePath) {
  const paths=new Set();
  function include(href,image=false) {
    const ref=resolveMarkdownReference(href,sourcePath);
    if(ref?.kind==='local' && ref.path!==sourcePath && (image || /\.(md|markdown)$/i.test(ref.path))) paths.add(ref.path);
  }
  parseMarkdown(text).descendants(node=>{
    if(node.type.name==='image') include(node.attrs.src,true);
    for(const mark of node.marks) if(mark.type.name==='link') include(mark.attrs.href);
  });
  return paths;
}
