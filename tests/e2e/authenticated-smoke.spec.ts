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
  });
});
