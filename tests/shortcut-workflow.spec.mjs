import { expect } from '@playwright/test';
import { test } from './editor-fixtures.mjs';

for (const packaged of [false, true]) {
  test(`${packaged ? 'Store' : 'ZIP'} shortcuts are available on first launch and later from Settings`, async ({ page, session }) => {
    let first = true;
    const actions = [];
    await page.route('**/api/state*', async route => {
      const response = await route.fetch();
      const meta = await response.json();
      await route.fulfill({ response, json: { ...meta, platform: 'windows', shortcutsSupported: true,
        packageIdentity: packaged ? {familyName: 'Editor_test', fullName: 'Editor_1_test'} : null,
        showInitialSetup:first } });
    });
    await page.route('**/api/shortcuts', async route => {
      const { destination } = route.request().postDataJSON();
      actions.push(destination);
      await route.fulfill({json: destination === 'desktop'
        ? {shortcut: 'Desktop/Local TeX Web Editor.lnk', executable: packaged ? '' : 'editor.exe', message: 'Desktop shortcut created'}
        : {message: 'Pinning was requested'}});
    });
    await page.route('**/api/initial-setup/dismiss',route=>{first=false;return route.fulfill({json:{dismissed:true}});});
    await page.goto(session.url+'#token='+encodeURIComponent(session.token));
    const modal=page.locator('#initial-setup-dialog');
    await expect(modal.locator('#initial-desktop')).toBeChecked();
    await expect(modal.locator('#initial-pin')).toBeChecked();
    expect(actions).toEqual([]);
    if (!packaged) await modal.locator('#initial-pin').uncheck();
    await modal.locator('#initial-setup-finish').click();
    await expect(modal).toBeHidden();
    expect(actions).toEqual(packaged ? ['desktop','pin-start'] : ['desktop']);
    await page.reload();
    await page.getByTestId('settings-button').click();
  await page.locator('#settings-tab-app').click();
    await expect(page.locator('#shortcut-start-menu')).toBeVisible();
    if (packaged) await expect(page.locator('#shortcut-store-help')).toBeVisible();
    else await expect(page.locator('#shortcut-store-help')).toBeHidden();
    await page.locator('#shortcut-desktop').click();
    await expect(page.locator('#shortcut-path')).toContainText('Local TeX Web Editor.lnk');
    if (packaged) await expect(page.locator('#shortcut-executable')).toBeHidden();
    await page.locator('#shortcut-start-menu').click();
    await expect(page.locator('#shortcut-result')).toHaveText('Pinning was requested');
    await expect(page.locator('#shortcut-paths')).toBeHidden();
    expect(actions).toEqual(['desktop', ...(packaged ? ['pin-start'] : []), 'desktop', 'pin-start']);
    await page.locator('.shortcut-remove-actions summary').click();
    await page.locator('#shortcut-remove-desktop').click();
    await page.locator('#shortcut-unpin').click();
    await expect.poll(()=>actions.slice(-2)).toEqual(['remove-desktop','unpin-start']);
  });
}
