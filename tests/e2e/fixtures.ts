import { expect, test as base, type Page } from '@playwright/test';
import { hasConfiguredTestAccount, testAccountCredentials, type TestAccountRole } from './test-env';

type TestFixtures = {
  organizerPage: Page;
  organizerStaffPage: Page;
  superAdminPage: Page;
};

export const test = base.extend<TestFixtures>({
  organizerPage: async ({ page }, use) => {
    await signInAs(page, 'ORGANIZER');
    await use(page);
  },
  organizerStaffPage: async ({ page }, use) => {
    await signInAs(page, 'STAFF');
    await use(page);
  },
  superAdminPage: async ({ page }, use) => {
    await signInAs(page, 'SUPER_ADMIN');
    await use(page);
  },
});

export async function signInAs(page: Page, role: TestAccountRole) {
  if (!hasConfiguredTestAccount(role)) {
    throw new Error(`Set TEST_${role}_EMAIL and TEST_${role}_PASSWORD, plus a dedicated loopback E2E_SUPABASE_URL, for this test account.`);
  }
  const { email, password } = testAccountCredentials(role);
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 })
    .toMatch(/^\/(?:organizer|admin)(?:\/|$)/);
}

export { expect };
