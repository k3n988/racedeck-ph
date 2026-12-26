import { test, expect } from './fixtures';
import { hasConfiguredTestAccount } from './test-env';

test.describe('unsaved changes navigation', () => {
  test.skip(!hasConfiguredTestAccount('SUPER_ADMIN'), 'Requires a seeded local Super Admin account.');

  const openPlatformSettings = async (page: import('@playwright/test').Page) => {
    const adminNavigation = page.getByRole('navigation', { name: 'Platform admin navigation' });
    const settingsLink = adminNavigation.getByRole('link', { name: 'Platform Settings', exact: true });
    if (!(await settingsLink.isVisible())) await page.getByRole('button', { name: 'Open menu' }).click();
    await settingsLink.click();
    await expect(page).toHaveURL(/\/admin\/platform-settings(?:\/general)?$/);
  };

  const openFeeSettings = async (page: import('@playwright/test').Page) => {
    const settingsSectionNav = page.getByRole('navigation', { name: 'Platform settings sections' });
    if (await settingsSectionNav.isVisible()) {
      await settingsSectionNav.getByRole('link', { name: 'Fees & Payments' }).click();
    } else {
      await page.locator('select').last().selectOption('/admin/platform-settings/payments');
    }
    await expect(page).toHaveURL(/\/admin\/platform-settings\/payments$/);
  };

  const navigateToGeneralSettings = async (page: import('@playwright/test').Page) => {
    await page.getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Platform Settings', exact: true }).click();
  };

  test('Stay, Save and continue, and Discard work for guarded in-app navigation', async ({ superAdminPage: page }) => {
    await openPlatformSettings(page);
    await openFeeSettings(page);
    const qrPh = page.getByLabel('QR Ph');
    const originalState = await qrPh.isChecked();
    const dialog = page.getByRole('alertdialog', { name: 'Unsaved changes' });

    const setQrEnabled = async (enabled: boolean) => {
      if (await qrPh.isChecked() !== enabled) {
        if (enabled) await qrPh.check();
        else await qrPh.uncheck();
      }
    };

    const saveCurrent = async () => {
      page.once('dialog', (nativeDialog) => nativeDialog.accept());
      await page.getByRole('button', { name: 'Save fee settings' }).click();
      await expect(page.getByRole('status')).toContainText('Settings saved as configuration v');
    };

    try {
      await setQrEnabled(!originalState);
      await expect(page.getByRole('button', { name: 'Save fee settings' })).toBeEnabled();
      await navigateToGeneralSettings(page);
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Stay on page' }).click();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/\/admin\/platform-settings\/payments$/);
      await expect(qrPh).toBeChecked({ checked: !originalState });

      await navigateToGeneralSettings(page);
      await expect(dialog).toBeVisible();
      page.once('dialog', (nativeDialog) => nativeDialog.accept());
      await dialog.getByRole('button', { name: 'Save and continue' }).click();
      await expect(page).toHaveURL(/\/admin\/platform-settings\/general$/);

      await openFeeSettings(page);
      await expect(qrPh).toBeChecked({ checked: !originalState });
      await setQrEnabled(originalState);
      await navigateToGeneralSettings(page);
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Discard changes' }).click();
      await expect(page).toHaveURL(/\/admin\/platform-settings\/general$/);
      await openPlatformSettings(page);
      await openFeeSettings(page);
      await expect(qrPh).toBeChecked({ checked: !originalState });
    } finally {
      await page.goto('/admin/platform-settings/payments');
      await expect(qrPh).toBeVisible();
      await setQrEnabled(originalState);
      if (await page.getByRole('button', { name: 'Save fee settings' }).isEnabled()) await saveCurrent();
      await expect(qrPh).toBeChecked({ checked: originalState });
    }
  });

  test('browser Back warns before leaving a dirty payment settings page', async ({ superAdminPage: page }) => {
    await openPlatformSettings(page);
    await openFeeSettings(page);
    const qrPh = page.getByLabel('QR Ph');
    const originalState = await qrPh.isChecked();
    const dialog = page.getByRole('alertdialog', { name: 'Unsaved changes' });

    const setQrEnabled = async (enabled: boolean) => {
      if (await qrPh.isChecked() !== enabled) {
        if (enabled) await qrPh.check();
        else await qrPh.uncheck();
      }
    };

    try {
      await setQrEnabled(!originalState);
      await page.goBack({ waitUntil: 'commit' });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/platform-settings\/payments$/);
      await page.goBack({ waitUntil: 'commit' });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/platform-settings\/payments$/);
      await dialog.getByRole('button', { name: 'Stay on page' }).click();
      await expect(dialog).toBeHidden();
      await expect(qrPh).toBeChecked({ checked: !originalState });

      await page.goBack({ waitUntil: 'commit' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Discard changes' }).click();
      await expect(page).toHaveURL(/\/admin\/platform-settings\/general$/);
    } finally {
      await page.goto('/admin/platform-settings/payments');
      await expect(qrPh).toBeVisible();
      if (await qrPh.isChecked() !== originalState) {
        if (originalState) await qrPh.check();
        else await qrPh.uncheck();
        page.once('dialog', (nativeDialog) => nativeDialog.accept());
        await page.getByRole('button', { name: 'Save fee settings' }).click();
        await expect(page.getByRole('status')).toContainText('Settings saved as configuration v');
      }
    }
  });
});
