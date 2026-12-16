import { expect, test } from './fixtures';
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
    await superAdminPage.goto('/admin/platform-settings');
    await expect(superAdminPage.getByRole('heading', { name: 'Financial fee settings' })).toBeVisible();
    await expect(superAdminPage.getByLabel('RaceDeck service fee per paid participant (PHP)')).toHaveValue('30.00');
    await expect(superAdminPage.getByLabel('QR Ph')).not.toBeChecked();
    const versionText = await superAdminPage.getByText(/^Configuration v\d+$/).textContent();
    const nextVersion = Number(versionText?.match(/\d+/)?.[0]) + 1;
    await superAdminPage.getByRole('button', { name: 'Save fee settings' }).click();
    await expect(superAdminPage.getByRole('status')).toContainText(`Settings saved as configuration v${nextVersion}.`);
    await superAdminPage.reload();
    await expect(superAdminPage.getByText(`Configuration v${nextVersion}`)).toBeVisible();
    await expect(superAdminPage.getByLabel('RaceDeck service fee per paid participant (PHP)')).toHaveValue('30.00');
    await expect(superAdminPage.getByLabel('QR Ph')).not.toBeChecked();
  });
  });
});
