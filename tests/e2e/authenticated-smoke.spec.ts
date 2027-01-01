import { expect, signInAs, test } from './fixtures';
import { hasConfiguredTestAccount } from './test-env';

test.describe('isolated local QA accounts', () => {
  test.describe('Organizer', () => {
    test.skip(!hasConfiguredTestAccount('ORGANIZER'), 'Requires a seeded local Organizer account.');
    test('can open its RaceDeck workspace', async ({ organizerPage }) => {
      await expect(organizerPage).toHaveURL(/\/organizer(\/|$)/);
    });
  });

  test.describe('Organizer Staff', () => {
    test.skip(!hasConfiguredTestAccount('STAFF'), 'Requires a seeded local Organizer Staff account.');
    test('can sign in and reach the organizer area', async ({ organizerStaffPage }) => {
      await expect(organizerStaffPage).toHaveURL(/\/organizer(\/|$)/);
    });
  });

  test.describe('Super Admin', () => {
    test.skip(!hasConfiguredTestAccount('SUPER_ADMIN'), 'Requires a seeded local Super Admin account.');
    test('can open the RaceDeck admin workspace', async ({ superAdminPage }) => {
      await expect(superAdminPage).toHaveURL(/\/admin(\/|$)/);
    });
    test('saves and reloads versioned financial fee settings', async ({ superAdminPage }) => {
      await superAdminPage.goto('/admin/platform-settings/payments');
      await expect.poll(() => new URL(superAdminPage.url()).pathname).toBe('/admin/platform-settings/payments');
      await expect(superAdminPage.getByRole('heading', { name: 'Financial fee settings' })).toBeVisible();
      const feeSettings = superAdminPage.locator('section[aria-labelledby="financial-fees-heading"]');
      await expect(feeSettings.getByText('PHP 30.00', { exact: true })).toBeVisible();
      const qrPh = superAdminPage.getByLabel('QR Ph');
      const qrPhWasEnabled = await qrPh.isChecked();
      const versionText = await superAdminPage.getByText(/^Configuration v\d+$/).textContent();
      const nextVersion = Number(versionText?.match(/\d+/)?.[0]) + 1;
      if (qrPhWasEnabled) await qrPh.uncheck();
      else await qrPh.check();
      superAdminPage.once('dialog', (dialog) => dialog.accept());
      await superAdminPage.getByRole('button', { name: 'Save fee settings' }).click();
      await expect(superAdminPage.getByRole('status')).toContainText(`Settings saved as configuration v${nextVersion}.`);
      await superAdminPage.reload();
      await expect(superAdminPage.getByText(`Configuration v${nextVersion}`)).toBeVisible();
      await expect(feeSettings.getByText('PHP 30.00', { exact: true })).toBeVisible();
      await expect(superAdminPage.getByLabel('QR Ph')).toBeChecked({ checked: !qrPhWasEnabled });
    });

    test('keeps route changes signed in and signs out only after an explicit POST', async ({ page }) => {
      const logoutMethods: string[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/auth/logout') logoutMethods.push(request.method());
      });
      await signInAs(page, 'SUPER_ADMIN');
      await page.waitForLoadState('networkidle');
      expect(logoutMethods).toEqual([]);

      const legacyGet = await page.request.get('/auth/logout');
      expect(legacyGet.status()).toBe(405);
      await page.goto('/admin/platform-settings/payments');
      await expect(page.getByRole('heading', { name: 'Financial fee settings' })).toBeVisible();

      if ((page.viewportSize()?.width ?? 1280) < 1024) {
        await page.getByRole('button', { name: 'Open menu' }).click();
      }
      await Promise.all([
        page.waitForURL((url) => url.pathname === '/login'),
        page.getByRole('button', { name: 'Sign out' }).click(),
      ]);
      expect(logoutMethods).toContain('POST');
      expect(logoutMethods).not.toContain('GET');
    });
  });
});
