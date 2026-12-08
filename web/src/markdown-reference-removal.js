import {t} from './i18n.js';

// Parse Markdown only after an edit that could remove a reference. Delay until
// typing pauses, and compare the original and final documents for that edit.
export function referenceRemoval({getDocument,getProject,loadMarkdown,save,deleteFile,onError}) {
  const notice=document.getElementById('removed-reference');
  const select=document.getElementById('removed-reference-file');
  function render() {
    const doc=getDocument(), paths=[...(doc?.removedReferences || [])];
    notice.hidden=!paths.length;
    if (notice.hidden) return;
    if (select.options.length!==paths.length || paths.some((p,i)=>select.options[i]?.value!==p)) {
      const previous=select.value;
      select.replaceChildren(...paths.map(p=>new Option(p,p)));
      if (paths.includes(previous)) select.value=previous;
    }
  }
  function changed(doc,before,changes) {
    if (!/\.(md|markdown)$/i.test(doc.path)) return;
    let relevant=false;
    changes.iterChangedRanges((from,to)=>{
      if (relevant || from===to) return;
      const start=before.lineAt(from).from,end=before.lineAt(to).to;
      relevant=/!\[|\]\s*[(\[]|^\s*\[[^\]]+\]:/m.test(before.sliceString(start,end));
    });
    if (!relevant && !doc.removedReferences?.size && !doc.referenceStart) return;
    doc.referenceStart ||= before;
    clearTimeout(doc.referenceTimer);
    const version=doc.referenceVersion=(doc.referenceVersion || 0)+1,root=getProject()?.root;
    doc.referenceTimer=setTimeout(async()=>{
      try {
        const runtime=await loadMarkdown();
        if (version!==doc.referenceVersion || getProject()?.root!==root) return;
        const was=runtime.markdownFileReferences(doc.referenceStart.toString(),doc.path);
        const now=runtime.markdownFileReferences(doc.state.doc.toString(),doc.path);
        doc.removedReferences ||= new Set();
        const files=new Set((getProject()?.files || []).map(f=>f.path));
        for (const path of was) if (!now.has(path) && files.has(path)) doc.removedReferences.add(path);
        for (const path of doc.removedReferences) if (now.has(path) || !files.has(path)) doc.removedReferences.delete(path);
        render();
      } catch(error) { if (getDocument()===doc) onError(error); }
      finally {if (version===doc.referenceVersion) doc.referenceStart=null;}
    },160);
  }
  document.getElementById('keep-reference-file').onclick=()=>{
    getDocument()?.removedReferences?.delete(select.value);render();
  };
  document.getElementById('delete-reference-file').onclick=async()=>{
    const doc=getDocument(),path=select.value,root=getProject()?.root;
    if (!doc?.removedReferences?.has(path) || !root) return;
    try {
      await deleteFile(path,{
        note:t('本文を保存し、このファイルをプロジェクトから削除します。他の原稿からもこのファイルを開けなくなります。'),
        beforeDelete:async()=>{
          const runtime=await loadMarkdown();
          if (root!==getProject()?.root || getDocument()!==doc || runtime.markdownFileReferences(doc.state.doc.toString(),doc.path).has(path))
            throw new Error(t('参照が変わりました。原稿を確認してください。'));
          if (!await save(doc)) throw new Error(t('原稿を保存できませんでした。'));
        },
        onDeleted:()=>{doc.removedReferences.delete(path);render();},
      });
    } catch(error) {onError(error);}
  };
  return {changed,render};
}
