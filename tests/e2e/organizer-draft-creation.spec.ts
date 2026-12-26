import { expect, test } from './fixtures';

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p3sAAAAASUVORK5CYII=',
  'base64',
);

function localServiceConfig() {
  const url = process.env.E2E_SUPABASE_URL;
  const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Draft cleanup requires local Supabase service credentials from .env.playwright.local.');
  const parsed = new URL(url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) throw new Error('Synthetic draft cleanup may only target loopback Supabase.');
  return { url: parsed.origin, key };
}

async function cleanupDraftWithLocalRpc(eventId: string) {
  const { url, key } = localServiceConfig();
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const lookup = await fetch(`${url}/rest/v1/events?select=id,organization_id&id=eq.${eventId}`, { headers });
  if (!lookup.ok) throw new Error(`Local draft cleanup lookup returned HTTP ${lookup.status}.`);
  const rows = await lookup.json() as Array<{ id: string; organization_id: string }>;
  if (rows[0]) {
    const deletion = await fetch(`${url}/rest/v1/rpc/delete_organizer_draft_event`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_event_id: eventId, p_organization_id: rows[0].organization_id }),
    });
    if (!deletion.ok) throw new Error(`Local draft deletion RPC returned HTTP ${deletion.status}.`);
  }
  const verification = await fetch(`${url}/rest/v1/events?select=id&id=eq.${eventId}`, { headers });
  if (!verification.ok) throw new Error(`Local draft cleanup verification returned HTTP ${verification.status}.`);
  const remaining = await verification.json() as Array<{ id: string }>;
  if (remaining.length) throw new Error('The synthetic draft remained in local Supabase after cleanup.');
}

test.describe('organizer event creation', () => {
  test('creates and saves a synthetic draft event from the event wizard', async ({ organizerPage }) => {
    const page = organizerPage;
    const suffix = `${Date.now()}-${test.info().workerIndex}`;
    const eventName = `QA Draft ${suffix}`;
    const slug = `qa-draft-${suffix}`;
    let createdEventId: string | null = null;

    try {
      await page.goto('/organizer/events/create');
      await expect(page.getByRole('heading', { name: 'Event Profile' })).toBeVisible();
      await page.getByLabel('Event name').fill(eventName);
      await page.getByLabel('Event URL slug').fill(slug);
      await page.getByLabel('Facebook link').fill('https://www.facebook.com/racedeck.qa');
      await page.getByLabel('Event logo / thumbnail').setInputFiles({ name: 'qa-logo.png', mimeType: 'image/png', buffer: tinyPng });
      await page.getByLabel('Banner image').setInputFiles({ name: 'qa-banner.png', mimeType: 'image/png', buffer: tinyPng });
      await page.getByRole('button', { name: 'Next →' }).click();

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
      await page.getByRole('button', { name: 'Next →' }).click();

      await expect(page.getByRole('heading', { name: 'Categories, Pricing & Race Kit' })).toBeVisible();
      await page.getByRole('radio', { name: 'Distances only' }).check();
      await page.getByRole('button', { name: /Add first distance/i }).click();
      await page.getByLabel('Distance (km)').fill('3');
      await page.getByLabel('Registration Fee (PHP)').fill('350');
      await page.getByLabel('Inclusion name').fill('QA finisher medal');
      await page.getByRole('button', { name: '+ Add inclusion' }).click();
      await page.getByRole('button', { name: 'Next →' }).click();

      await expect(page.getByRole('heading', { name: 'Content & Media' })).toBeVisible();
      const editor = page.locator('[contenteditable="true"]').first();
      if (await editor.count()) await editor.fill('Synthetic local QA event details.');
      await page.getByLabel('Event posters').setInputFiles({ name: 'qa-poster.png', mimeType: 'image/png', buffer: tinyPng });
      await page.getByRole('button', { name: 'Next →' }).click();
      await expect(page.getByRole('heading', { name: 'Registration Setup' })).toBeVisible();
      await page.getByRole('button', { name: 'Next →' }).click();
      await expect(page.getByRole('heading', { name: 'Event Waiver', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Next →' }).click();
      await expect(page.getByRole('heading', { name: 'Sponsors & Review' })).toBeVisible();

      const previewResponse = page.waitForURL(/\/organizer\/events\/[0-9a-f-]+\/preview$/i, { timeout: 45_000 });
      await page.getByRole('button', { name: 'Create Draft Event' }).click();
      await previewResponse;
      createdEventId = new URL(page.url()).pathname.match(/\/organizer\/events\/([^/]+)\/preview$/)?.[1] ?? null;
      await expect(page.getByRole('heading', { name: eventName })).toBeVisible();
      // The preview keeps this badge in the DOM but hides it in the compact
      // mobile shell, so verify the label exists without requiring visibility.
      await expect(page.getByText('Draft Event', { exact: true })).toHaveCount(1);
      expect(createdEventId).toBeTruthy();
    } finally {
      if (createdEventId) {
        const cleanup = await page.request.delete(`/api/organizer/events/${createdEventId}`);
        if (cleanup.status() !== 204) {
          test.info().annotations.push({ type: 'Organizer draft DELETE', description: `The app cleanup endpoint returned HTTP ${cleanup.status()}; a loopback-only cleanup RPC removed and verified the synthetic draft.` });
          await cleanupDraftWithLocalRpc(createdEventId);
        }
      }
    }
  });
});
