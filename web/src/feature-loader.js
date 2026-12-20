import {t} from './i18n.js';

let retry=0;
const transferFailure = error => error instanceof TypeError && /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|failed to load module script/i.test(error.message);

async function readManifest() {
  for (const delay of [0,250,750,1500]) {
    if (delay) await new Promise(resolve => setTimeout(resolve,delay));
    try {
      const response = await fetch('/module-entries.json',{cache:'no-store',signal:AbortSignal.timeout(2000)});
      if (response.ok) return await response.json();
      if (response.status < 500) break;
    } catch (error) {
      if (error instanceof SyntaxError) throw error;
    }
  }
  return null;
}

export async function loadFeature(name,load){
  try { return await load(); } catch(error) {
    if (!transferFailure(error))throw error;
    let cause=error;
    let changedBuild = false, appVersion = '';
    try {
      const manifest = await readManifest();
      if (!manifest) throw error;
      const build = document.querySelector('meta[name="local-tex-build"]')?.content;
      // A tab that survived an update still requests its original chunk
      // names. Never combine modules from different editor builds.
      changedBuild = Boolean(build && manifest.build && manifest.build !== build);
      if (changedBuild && typeof manifest.version === 'string') appVersion = manifest.version;
      const path=manifest.entries?.[name];
      if(!build || manifest.build!==build || typeof path!=='string' || !/^\/chunks\/[A-Za-z0-9_-]+-[A-Z0-9]{8}\.js$/.test(path))throw error;
      // Some browsers remember a rejected module fetch for the entire tab.
      // Retry the same build's entry. Its successful shared imports keep their original URLs.
      for(const wait of [150,500]){
        await new Promise(resolve=>setTimeout(resolve,wait));
        try {return await import(path+'?retry='+ (++retry));}
        catch(next){if(!transferFailure(next))throw next;cause=next;}
      }
    }catch(next){cause=next;}
    const failure=new Error(t('編集機能の読み込みが中断されました。接続が戻った後に、編集画面を読み込み直してください。'),{cause});
    failure.featureLoad = true;
    failure.changedBuild = changedBuild;
    failure.appVersion = appVersion;
    throw failure;
  }
}
