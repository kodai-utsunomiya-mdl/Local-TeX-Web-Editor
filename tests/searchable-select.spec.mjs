import {test,expect} from '@playwright/test';
import {build} from 'esbuild';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
const root=path.resolve(import.meta.dirname,'..');

test('search and selection are spaced and aligned; short lists have no empty row',async({page})=>{
  const js=await build({stdin:{contents:"import {choiceFilter} from './choice-filter.js';window.makeFilter=choiceFilter;",resolveDir:path.join(root,'web/src')},bundle:true,write:false,format:'iife'});
  await page.setContent('<dialog class="dialog" open><label for="main-file">Main document</label><select id="main-file"></select></dialog>');
  await page.addStyleTag({content:await readFile(path.join(root,'web/src/style.css'),'utf8')});
  await page.addScriptTag({content:js.outputFiles[0].text});
  await page.evaluate(()=>{
    const select=document.getElementById('main-file');
    select.add(new Option('main.tex','main.tex')); window.filter=window.makeFilter(select);
  });
  const search=page.locator('.choice-filter'), select=page.locator('#main-file');
  await expect(search).toBeHidden();
  await page.evaluate(()=>{
    const select=document.getElementById('main-file');
    for(let i=0;i<20;i++)select.add(new Option('chapter'+i+'.tex'));
    window.filter.reset();
  });
  for(const width of [1200,390]){
    await page.setViewportSize({width,height:820});
    const a=await search.boundingBox(),b=await select.boundingBox();
    expect(b.y-a.y-a.height).toBeGreaterThanOrEqual(8);
    expect(Math.abs(a.width-b.width)).toBeLessThanOrEqual(1);
  }
  await search.fill('chapter1');
  await expect(page.getByRole('listbox').getByRole('option',{name:'chapter19.tex'})).toBeVisible();
  await expect(select).toHaveValue('main.tex');
  await page.getByRole('listbox').getByRole('option',{name:'chapter19.tex'}).click();
  await expect(select).toHaveValue('chapter19.tex');
  await search.fill('absent');await expect(page.getByRole('listbox').getByRole('status')).toBeVisible();
  await search.fill('chapter3');
  await search.dispatchEvent('keydown',{key:'Enter',isComposing:true});
  await expect(select).toHaveValue('chapter19.tex');
  await search.press('ArrowDown');await search.press('Enter');await expect(select).toHaveValue('chapter3.tex');
});
