import { expect, signInAs, test } from './fixtures';
import { hasConfiguredTestAccount, testBaseUrl } from './test-env';

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p3sAAAAASUVORK5CYII=',
  'base64',
);

function requireLocalQaEndpoints() {
  const configuredBase = new URL(testBaseUrl);
  const supabaseUrl = process.env.E2E_SUPABASE_URL;
  if (!supabaseUrl) throw new Error('Publishing coverage requires the local E2E Supabase URL from .env.playwright.local.');
  const configuredSupabase = new URL(supabaseUrl);
  const loopback = (url: URL) => url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (!loopback(configuredBase) || !loopback(configuredSupabase)) {
    throw new Error('Publishing coverage stopped because the QA app or Supabase endpoint is not loopback.');
  }
  return configuredSupabase.origin;
}

async function removePublishedSyntheticEvent(page: import('@playwright/test').Page, eventId: string) {
  const archive = await page.request.post(`/api/admin/events/${eventId}/archive`);
  if (!archive.ok()) throw new Error(`Synthetic event archive cleanup returned HTTP ${archive.status()}.`);

  const remove = await page.request.delete(`/api/admin/events/${eventId}`);
  if (!remove.ok()) throw new Error(`Synthetic event listing cleanup returned HTTP ${remove.status()}.`);

  const supabaseUrl = requireLocalQaEndpoints();
  const serviceKey = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error('Synthetic event cleanup verification requires the local Supabase service key.');
  const verification = await fetch(
    `${supabaseUrl}/rest/v1/events?select=id,lifecycle_status,admin_removed_at&id=eq.${eventId}`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
  );
  if (!verification.ok) throw new Error(`Synthetic event cleanup verification returned HTTP ${verification.status}.`);
  const rows = await verification.json() as Array<{ id: string; lifecycle_status: string; admin_removed_at: string | null }>;
  if (rows.length !== 1 || rows[0].lifecycle_status !== 'archived' || !rows[0].admin_removed_at) {
    throw new Error('The synthetic event was not archived and hidden from listings after cleanup.');
  }
}

test.describe('organizer event publishing', () => {
  test.skip(!hasConfiguredTestAccount('ORGANIZER'), 'Requires the seeded local Organizer account.');
  test.skip(!hasConfiguredTestAccount('SUPER_ADMIN'), 'Requires the seeded local Super Admin account for review.');

  test('creates, submits, approves, and publishes an isolated synthetic event', async ({ organizerPage, browser }) => {
    requireLocalQaEndpoints();
    const adminPage = await browser.newPage();
    await signInAs(adminPage, 'SUPER_ADMIN');

    const page = organizerPage;
    const suffix = `${Date.now()}-${test.info().workerIndex}`;
    const eventName = `QA Publish Flow ${suffix}`;
    const slug = `qa-publish-flow-${suffix}`;
    let createdEventId: string | null = null;

    try {
      await page.goto('/organizer/events/create');
      await expect(page.getByRole('heading', { name: 'Event Profile' })).toBeVisible();
      await page.getByLabel('Event name').fill(eventName);
      await page.getByLabel('Event URL slug').fill(slug);
      await page.getByLabel('Facebook link').fill('https://www.facebook.com/racedeck.qa');
      await page.getByLabel('Event logo / thumbnail').setInputFiles({ name: 'qa-logo.png', mimeType: 'image/png', buffer: tinyPng });
      await page.getByLabel('Banner image').setInputFiles({ name: 'qa-banner.png', mimeType: 'image/png', buffer: tinyPng });
      await page.getByRole('button', { name: /Next/ }).click();

      await expect(page.getByRole('heading', { name: 'Dates & Location' })).toBeVisible();
      const eventDate = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000);
      const openDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const closeDate = new Date(eventDate.getTime() - 24 * 60 * 60 * 1000);
      const dateValue = (date: Date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      };
      await page.getByLabel('Event date').fill(dateValue(eventDate));
      await page.getByLabel('Registration open').fill(dateValue(openDate));
      await page.getByLabel('Registration close').fill(dateValue(closeDate));
      await page.getByLabel('Venue name').fill('QA Community Park');
      await page.getByLabel('Complete address').fill('Bacolod City, Negros Occidental');
      await page.getByRole('button', { name: /Next/ }).click();

      await expect(page.getByRole('heading', { name: 'Categories, Pricing & Race Kit' })).toBeVisible();
      await page.getByRole('radio', { name: 'Distances only' }).check();
      await page.getByRole('button', { name: /Add first distance/i }).click();
      await page.getByLabel('Distance (km)').fill('3');
      await page.getByLabel('Registration Fee (PHP)').fill('350');
      await page.getByLabel('Inclusion name').fill('QA finisher medal');
      await page.getByRole('button', { name: '+ Add inclusion' }).click();
      await page.getByRole('button', { name: /Next/ }).click();

      await expect(page.getByRole('heading', { name: 'Content & Media' })).toBeVisible();
      const editor = page.locator('[contenteditable="true"]').first();
      if (await editor.count()) await editor.fill('Synthetic local QA event details.');
      await page.getByLabel('Event posters').setInputFiles({ name: 'qa-poster.png', mimeType: 'image/png', buffer: tinyPng });
      await page.getByRole('button', { name: /Next/ }).click();
      await expect(page.getByRole('heading', { name: 'Registration Setup' })).toBeVisible();
      await page.getByRole('button', { name: /Next/ }).click();
      await expect(page.getByRole('heading', { name: 'Event Waiver', exact: true })).toBeVisible();
      await page.getByRole('button', { name: /Next/ }).click();
      await expect(page.getByRole('heading', { name: 'Sponsors & Review' })).toBeVisible();

      const createResponse = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === '/api/organizer/events' && response.request().method() === 'POST';
      });
      await page.getByRole('button', { name: 'Create Draft Event' }).click();
      const created = await createResponse;
      expect(created.ok(), 'Synthetic event creation should succeed').toBeTruthy();
      const createdPayload = await created.json() as { event?: { id?: string } };
      createdEventId = createdPayload.event?.id ?? null;
      expect(createdEventId, 'Creation response should return the synthetic event ID').toMatch(/^[0-9a-f-]{36}$/i);
      await page.waitForURL(new RegExp(`/organizer/events/${createdEventId}/preview$`, 'i'));

      await page.goto(`/organizer/events/${createdEventId}`);
      await expect(page.getByRole('button', { name: 'Submit for review' })).toBeEnabled({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Submit for review' }).click();
      await expect(page.getByText('Event submitted for RaceDeck review.')).toBeVisible({ timeout: 20_000 });

      await adminPage.goto(`/admin/events/${createdEventId}`);
      await expect(adminPage.getByRole('heading', { name: eventName })).toBeVisible();
      await expect(adminPage.getByRole('region', { name: 'Automatic approval validation' })).toContainText('7/7 complete');
      await adminPage.getByRole('button', { name: 'Approve event' }).click();
      await adminPage.getByRole('button', { name: 'Confirm decision' }).click();
      await expect(adminPage.getByText('Approved. The organizer can now publish this event; approval alone does not make it public.')).toBeVisible();

      await page.goto(`/organizer/events/${createdEventId}`);
      await expect(page.getByRole('button', { name: 'Publish event' })).toBeEnabled({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Publish event' }).click();
      await expect(page.getByText('Event published successfully.')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Published · Approved')).toBeVisible();

      const publicEvent = await page.request.get(`/events/${createdEventId}`);
      expect(publicEvent.ok(), 'Published synthetic event should be available on its public event route').toBeTruthy();
    } finally {
      if (createdEventId) await removePublishedSyntheticEvent(adminPage, createdEventId);
      await adminPage.close();
    }
  });
});
