import {dialog,button,paragraph,label} from './manuscript-actions.js';

export async function manuscriptZIP({api,project,main,save}) {
  const {el,body,actions}=dialog(label('原稿と関連ファイルの ZIP','Export a manuscript as ZIP'));
  const select=document.createElement('select');select.setAttribute('aria-label',label('メイン原稿','Main manuscript'));
  for(const f of project.files.filter(f=>/\.tex$/i.test(f.path)))select.add(new Option(f.path,f.path));
  if(main && [...select.options].some(o=>o.value===main))select.value=main;
  body.append(select);
  function check(text,value){const c=document.createElement('input'),l=document.createElement('label');c.type='checkbox';c.checked=value;l.append(c,text);body.append(l);return c;}
  const strip=check(label('ZIP に含めるコピーから通常の TeX コメントを除く','Strip ordinary TeX comments from the copy'),false);
  const local=check(label('一覧に示す個人・追加の TeX ツリーのパッケージファイルもコピーする','Include the listed package files from your personal or local TeX installation'),false);
  const verify=check(label('ZIP を一時フォルダーに展開してコンパイルする','Compile a freshly extracted copy of the ZIP'),true);
  paragraph(body,label('追加するファイルがあれば，プロジェクトからの相対パスを 1 行ずつ入力してください．','Optional additional files, one project-relative path per line.'));
  const extra=document.createElement('textarea');extra.setAttribute('aria-label',label('追加ファイル','Additional files'));body.append(extra);
  const status=paragraph(body,''), members=document.createElement('pre');members.style.whiteSpace='pre-wrap';body.append(members);
  let plan=null, busy=false;const controller=new AbortController();
  const invalidate=()=>{plan=null;members.textContent='';status.textContent='';refresh();};
  select.onchange=strip.onchange=local.onchange=extra.oninput=invalidate;
  const cancel=button(label('閉じる','Close'),()=>el.close());
  const submit=button('',async()=>{
    if(busy)return;busy=true;refresh();
    const params={main:select.value,stripComments:strip.checked,includeLocalTeX:local.checked,additional:extra.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)};
    const options={method:'POST',projectRoot:project.root,timeout:0,signal:controller.signal};
    try{
      if(!plan){await save();status.textContent=label('入力ファイルを確認しています…','Checking inputs…');
        plan=await api('/api/project/manuscript-zip',{...options,body:params});
        members.textContent=plan.files.map(f=>f.source===f.name?f.name:f.source+' → '+f.name).join('\n');
        status.textContent=label('メイン原稿','Main manuscript')+': '+plan.main+' · '+plan.files.length+label(' ファイル',' files')+
          (plan.localTeX?.length?'\n'+label('個別に導入された TeX ファイル (同梱するには上のチェックを選択)','Personal or local TeX files (select the package checkbox to include them)')+':\n'+plan.localTeX.join('\n'):'')+
          (plan.missing.length?'\n'+label('確認が必要な参照 (プロジェクト外のファイルは，共通の親フォルダーを開いて含めます)','References to check (open a common parent to include files outside the project)')+':\n'+plan.missing.join('\n'):'');
      }else{
        status.textContent=verify.checked?label('ZIP から展開した原稿をコンパイルしています…','Compiling the extracted manuscript…'):label('ZIP を作成しています…','Creating ZIP…');
        const blob=await api('/api/project/manuscript-zip',{...options,responseType:'blob',body:{...params,token:plan.token,verify:verify.checked}});
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=select.value.split('/').at(-1).replace(/\.tex$/i,'-source.zip');a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
        status.textContent=verify.checked?label('検証用の組版に成功し，ZIP を書き出しました．','The extracted copy compiled successfully. ZIP downloaded.'):label('ZIP を書き出しました．','ZIP downloaded.');
      }
    }catch(e){if(!controller.signal.aborted){status.textContent=e.message;if(e.status===409)plan=null;}}
    finally{busy=false;refresh();}
  });
  function refresh(){submit.textContent=plan?label('ZIP を書き出す','Export ZIP'):label('含めるファイルを確認','Review included files');submit.disabled=busy||!select.value;select.disabled=strip.disabled=local.disabled=extra.disabled=verify.disabled=busy;}
  status.style.whiteSpace='pre-wrap';status.setAttribute('role','status');actions.append(cancel,submit);el.onclose=()=>{controller.abort();el.remove();};refresh();el.showModal();
}
