import {expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test,openEditor,openProject} from './editor-fixtures.mjs';

test('matching lines and files are shown as the query changes',async({page,session})=>{
  await writeFile(path.join(session.project,'main.tex'),Array.from({length:160},(_,i)=>'Section '+i).join('\n')+'\nText with a distant unique phrase.\n');
  await writeFile(path.join(session.project,'notes.txt'),'A second match elsewhere.\n');
  await openProject(session);await openEditor(page,session);
  await page.locator('#find-button').click();
  await page.getByTestId('source-search-input').fill('distant unique');
  await expect(page.locator('.source-search-match')).toContainText('161');
  await expect(page.locator('#editor .cm-searchMatch').first()).toBeInViewport();
  await page.getByTestId('source-search-close').click();
  await page.locator('#project-search-button').click();
  const query=page.getByTestId('project-search-query'), hits=page.getByTestId('project-search-results');
  await query.fill('distant unique');await expect(hits).toContainText('main.tex');
  await query.fill('second match');await expect(hits).toContainText('notes.txt');await expect(hits).not.toContainText('main.tex');
  await query.fill('');await expect(hits).toBeEmpty();
});

test('settings keep the save button on screen and distinguish pending edits',async({page,session})=>{
  await openProject(session);await openEditor(page,session);await page.getByTestId('settings-button').click();
  const save=page.locator('#save-settings'),notice=page.locator('#settings-save-status');
  const choice=page.getByTestId('autosave-setting');
  await expect(save).toBeInViewport();await expect(notice).toHaveAttribute('data-dirty','false');
  const before=await choice.isChecked();await choice.setChecked(!before);
  await expect(notice).toHaveAttribute('data-dirty','true');
  await page.locator('#settings-tab-pdf').click();
  await page.locator('#settings-tab-app').click();
  await expect(save).toBeVisible();
  await page.locator('#settings-form .settings-scroll').evaluate(scroll=>{scroll.scrollTop=scroll.scrollHeight;});
  await expect(save).toBeInViewport();await save.click();
  await expect(page.locator('#settings-dialog')).toBeHidden();
  await page.getByTestId('settings-button').click();
  await expect(notice).toHaveAttribute('data-dirty','false');expect(await choice.isChecked()).toBe(!before);
});
