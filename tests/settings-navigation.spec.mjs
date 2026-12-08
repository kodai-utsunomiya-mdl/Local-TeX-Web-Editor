import { expect } from '@playwright/test';
import { test, openEditor, openProject } from './editor-fixtures.mjs';

test('settings follow the current entry point and preserve edits across categories', async({page,session})=>{
  await openProject(session);await openEditor(page,session);
  const dialog=page.locator('#settings-dialog');
  await page.locator('#settings-button').click();
  const editor=page.locator('#settings-tab-editor'), pdf=page.locator('#settings-tab-pdf');
  await expect(editor).toHaveAttribute('aria-selected','true');
  await editor.press('ArrowDown');
  await expect(pdf).toBeFocused();await expect(page.locator('#settings-panel-pdf')).toBeVisible();
  const check=dialog.locator('[data-pdf-link-preview="equation"]');
  const prior=await check.isChecked();
  await check.setChecked(!prior);
  await page.locator('#settings-tab-app').click();
  await expect(dialog.locator('#settings-save-status')).toHaveAttribute('data-dirty','true');
  await expect(dialog.locator('#save-settings')).toBeVisible();
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
  await page.locator('#main-document').click();
  await expect(page.locator('#settings-tab-tex')).toHaveAttribute('aria-selected','true');
  await expect(dialog.locator('#main-field')).toBeVisible();
  await pdf.click();expect(await check.isChecked()).toBe(prior);
  await page.locator('#settings-tab-app').click();
  await expect(dialog.locator('#save-settings')).toBeHidden();
  await page.keyboard.press('Escape');await page.locator('#go-home').click();await page.locator('#settings-button').click();
  await page.locator('#settings-tab-tex').click();
  await expect(dialog.locator('#settings-project-options')).toBeHidden();
  await expect(dialog.locator('#tex-bin')).toBeVisible();
});
