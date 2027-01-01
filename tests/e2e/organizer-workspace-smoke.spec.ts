import { expect, test } from './fixtures';
import { hasConfiguredTestAccount } from './test-env';

const workspaceRoutes = [
  '/organizer/dashboard',
  '/organizer/events',
  '/organizer/registrations',
  '/organizer/payments',
  '/organizer/reports',
  '/organizer/settings',
  '/organizer/organization',
  '/organizer/team-members',
  '/organizer/account',
];

test.describe('Organizer Portal and Event Workspace route smoke', () => {
  // The route loop intentionally visits every workspace page in both viewport projects.
  // A cold Next.js dev server compiles many pages and can exceed Playwright's 30s default.
  test.setTimeout(90_000);
  test.skip(!hasConfiguredTestAccount('ORGANIZER'), 'Requires a seeded local Organizer account.');

  test('loads core organizer pages and available event operation routes without lingering loaders', async ({ organizerPage }) => {
    const page = organizerPage;
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 500) failedResponses.push(`${response.status()} ${new URL(response.url()).pathname}`);
    });

    for (const route of workspaceRoutes) {
      const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${route} should return a page response`).toBeLessThan(400);
      await expect(page.locator('main').first(), `${route} should render its main workspace`).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/Loading (?:events|registrations|payments|reports|event overview)/i, { timeout: 20_000 });
      const expectedPath = route === '/organizer/settings' ? '/organizer/organization' : route;
      expect(new URL(page.url()).pathname).toBe(expectedPath);
    }

    await page.goto('/organizer/events', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('tbody .animate-pulse')).toHaveCount(0, { timeout: 20_000 });
    const eventAction = page.getByRole('button', { name: /^Actions for / }).first();
    if (await eventAction.count() === 0) {
      test.skip(true, 'The seeded Organizer has no existing event to open in Event Workspace.');
    }

    await eventAction.click();
    const manageEventLink = page.getByRole('menuitem', { name: 'Manage' });
    const manageHref = await manageEventLink.getAttribute('href');
    expect(manageHref).toMatch(/^\/organizer\/events\/[0-9a-f-]+$/i);
    await manageEventLink.click();
    await expect(page.getByRole('region', { name: 'Event performance overview' })).toBeVisible({ timeout: 20_000 });
    expect(new URL(page.url()).pathname).toBe(manageHref);

    const eventId = manageHref?.split('/').at(-1);
    expect(eventId).toBeTruthy();
    const eventWorkspaceRoutes = [
      '',
      'registrations',
      'reports',
      'results',
      'settings',
      'bib-management',
      'race-kit-claiming',
      'promo-codes',
      'setup/details',
      'setup/categories-pricing',
      'setup/registration-form',
      'setup/waiver',
      'setup/merchandise',
      'setup/race-kit-config',
      'setup/certificate-settings',
      'setup/email-reminders',
    ];
    for (const route of eventWorkspaceRoutes) {
      const path = `/organizer/events/${eventId}/${route}`;
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), `${path} should return a page response`).toBeLessThan(400);
      await expect(page.getByRole('navigation', { name: 'Event workspace sections' })).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('main').first()).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/Loading (?:event overview|registrations|results|report)/i, { timeout: 20_000 });
    }

    const previewResponse = await page.goto(`/organizer/events/${eventId}/preview`, { waitUntil: 'domcontentloaded' });
    expect(previewResponse?.status(), 'Event preview should return a page response').toBeLessThan(400);
    await expect(page.getByRole('region', { name: 'Event preview workspace' })).toBeVisible({ timeout: 20_000 });

    expect(pageErrors, 'Browser page errors').toEqual([]);
    expect(failedResponses, 'HTTP 5xx responses').toEqual([]);
  });
});
