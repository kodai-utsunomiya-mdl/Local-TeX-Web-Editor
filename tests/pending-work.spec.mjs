import {expect} from '@playwright/test';
import {test,openEditor,openProject} from './editor-fixtures.mjs';

test('a delayed template request shows activity inside the dialog, then the actual filesystem error',async({page,session})=>{
  await openProject(session);await openEditor(page,session);
  let finish;
  const released=new Promise(resolve=>{finish=resolve;});
  await page.route('**/api/templates',async route=>{
    await released;
    await route.fulfill({status:403,json:{error:'Access denied to the template directory.'}});
  });
  await page.locator('#writing-menu > summary').click();await page.locator('#project-templates').click();
  const progress=page.locator('#template-dialog #pending-work');
  try {await expect(progress).toBeVisible();await expect(progress).toContainText(/templates|テンプレート/);}
  finally {finish();}
  await expect(progress).toHaveCount(0);
  await expect(page.locator('#template-dialog .form-error')).toContainText('Access denied');
  await expect(page.locator('#connection-status')).toHaveClass(/(^|\s)connected(\s|$)/);
});
