import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { testBaseUrl } from './test-env';

function localServiceConfig() {
  const url = process.env.E2E_SUPABASE_URL;
  const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('This E2E requires local Supabase service credentials from .env.playwright.local.');
  const parsed = new URL(url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) throw new Error('Synthetic registration records may only be created in loopback Supabase.');
  return { url: parsed.origin, key };
}

async function rest(table: string, query: URLSearchParams, init: RequestInit = {}) {
  const { url, key } = localServiceConfig();
  const response = await fetch(`${url}/rest/v1/${table}?${query.toString()}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Local synthetic QA ${init.method ?? 'GET'} on ${table} returned HTTP ${response.status}.`);
  return body ? JSON.parse(body) as unknown : null;
}

test.describe('participant registration and checkout', () => {
  test('keeps checkout setup-blocked and persists no data when the UI offers an unapproved method', async ({ page }) => {
    const { url: supabaseUrl } = localServiceConfig();
    const app = new URL(testBaseUrl);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(app.hostname)) throw new Error('Registration E2E must target the isolated loopback RaceDeck app.');
    const suffix = randomUUID();
    const eventId = randomUUID();
    const categoryId = randomUUID();
    const eventSlug = `qa-registration-${suffix}`;
    const participantEmail = `qa-participant-${suffix}@example.test`;
    let selectedMethod = '';
    const now = new Date();
    const eventDate = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
    const registrationClose = new Date(eventDate.getTime() - 24 * 60 * 60 * 1000);
    const isoDay = (date: Date) => date.toISOString().slice(0, 10);
    const paymentRequestBodies: string[] = [];
    let seededEvent = false;

    const organizationRows = await rest('organizations', new URLSearchParams({ select: 'id,created_by', slug: 'eq.racedeck-local-qa-club', limit: '1' })) as Array<{ id: string; created_by: string }>;
    if (!organizationRows[0]) throw new Error('The local QA organizer fixture was not found.');

    try {
      await rest('events', new URLSearchParams({ select: 'id' }), {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          id: eventId,
          organization_id: organizationRows[0].id,
          created_by: organizationRows[0].created_by,
          name: `QA Registration ${suffix.slice(0, 8)}`,
          slug: eventSlug,
          description: 'Synthetic local-only event for participant registration E2E.',
          event_date: isoDay(eventDate),
          venue: 'QA Community Park',
          address: 'Bacolod City, Negros Occidental',
          lifecycle_status: 'published',
          review_status: 'approved',
          registration_availability: 'open',
          registration_opens_at: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
          registration_closes_at: `${isoDay(registrationClose)}T23:59:00+08:00`,
          overall_capacity: 10,
        }),
      });
      seededEvent = true;
      await rest('race_categories', new URLSearchParams({ select: 'id' }), {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          id: categoryId,
          event_id: eventId,
          name: '3K',
          distance_km: 3,
          registration_fee: 350,
          max_slots: 10,
          confirmed_count: 0,
          registration_availability: 'open',
        }),
      });

      await page.route(`**/api/events/${eventId}/registration-info`, async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        body.event.registration_availability = 'open';
        body.categories = body.categories.map((category: Record<string, unknown>) => ({
          ...category,
          registration_availability: 'open',
          availability_reason: '',
        }));
        // QA has no PayMongo credentials. Expose the seeded QA method in the
        // browser so the real registration API can save its pending_setup row.
        const previewMethods = Array.isArray(body.payment_method_preview) ? body.payment_method_preview as string[] : [];
        selectedMethod = previewMethods[0] ?? 'qrph';
        body.available_payment_methods = [selectedMethod];
        await route.fulfill({ response, json: body });
      });
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === `/api/events/${eventId}/register/group`) {
          paymentRequestBodies.push(request.postData() ?? '');
        }
      });

      await page.goto(`/events/${eventId}/register`);
      await expect(page.getByRole('heading', { name: `QA Registration ${suffix.slice(0, 8)}` })).toBeVisible();
      const category = page.locator('input[type="radio"][name="category-registrant-1"]');
      await expect(category).toHaveCount(1);
      await expect(category).toBeChecked();
      await page.getByLabel(/First Name/).fill('Taylor');
      await page.getByLabel(/Last Name/).fill('Runner');
      await page.getByLabel(/Birthdate/).fill('1995-06-15');
      await page.getByLabel(/Gender/).selectOption('prefer_not_to_say');
      await page.getByLabel(/Email/).fill(participantEmail);
      await page.getByLabel(/Contact Number/).fill('09171234567');
      await page.getByLabel(/^Address/).fill('Bacolod City');
      await page.getByLabel(/Emergency contact person/).fill('Alex Runner');
      await page.getByLabel(/Emergency contact phone/).fill('09179876543');
      await page.getByLabel(/Relationship to participant/).selectOption({ label: 'Parent / guardian' });
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      await expect(page.getByRole('progressbar', { name: 'Registration progress' })).toHaveAttribute('aria-valuenow', '2');
      await page.getByLabel(/I have read and understood the terms/).check();
      await page.getByLabel(/I agree to RaceDeck/).check();
      await page.getByRole('button', { name: /Review Registration/ }).click();
      await expect(page.getByRole('heading', { name: 'Review your registration' })).toBeVisible();
      await page.getByRole('button', { name: /Continue to Payment/ }).click();
      await expect(page.getByRole('heading', { name: 'Choose a payment method' })).toBeVisible();
      await expect(page.getByText('₱380.00', { exact: true })).toBeVisible();
      const methodLabel: Record<string, string> = { qrph: 'QR Ph', gcash: 'GCash', maya: 'Maya', paymaya: 'Maya', shopeepay: 'ShopeePay', card: 'Debit / Credit' };
      if (selectedMethod !== 'qrph') await page.getByRole('radio', { name: new RegExp(methodLabel[selectedMethod] ?? selectedMethod, 'i') }).check({ force: true });
      const submitResponsePromise = page.waitForResponse((response) => response.url().includes(`/api/events/${eventId}/register/group`) && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Checkout' }).last().click();
      const submitResponse = await submitResponsePromise;
      const submitBody = await submitResponse.json().catch(() => ({}));
      expect(submitResponse.status(), `Registration API response: ${JSON.stringify(submitBody)}`).toBe(409);
      expect(submitBody).toMatchObject({ error: 'That payment method is currently unavailable. Please choose another method.' });
      await expect(page.getByText(/currently unavailable/)).toBeVisible();

      const registeredRows = await rest('registrations', new URLSearchParams({ select: 'id,registration_number,status,email,event_id', event_id: `eq.${eventId}`, email: `eq.${participantEmail}` })) as Array<{ id: string; registration_number: string; status: string; email: string; event_id: string }>;
      expect(registeredRows).toHaveLength(0);
      const payments = await rest('payments', new URLSearchParams({ select: 'gateway,status,amount_due,registration_subtotal,racedeck_service_fee,estimated_processing_fee', event_id: `eq.${eventId}`, limit: '1' })) as Array<{ gateway: string; status: string; amount_due: number; registration_subtotal: number; racedeck_service_fee: number; estimated_processing_fee: number }>;
      expect(payments).toHaveLength(0);
      expect(paymentRequestBodies).toHaveLength(1);
      expect(JSON.parse(paymentRequestBodies[0])).toMatchObject({ payment_method: selectedMethod });
      expect(supabaseUrl).toMatch(/^http:\/\/127\.0\.0\.1(?::\d+)?$/);
    } finally {
      if (seededEvent) {
        await rest('payments', new URLSearchParams({ event_id: `eq.${eventId}` }), { method: 'DELETE' });
        await rest('registrations', new URLSearchParams({ event_id: `eq.${eventId}` }), { method: 'DELETE' });
        await rest('registration_holds', new URLSearchParams({ event_id: `eq.${eventId}` }), { method: 'DELETE' });
        await rest('events', new URLSearchParams({ id: `eq.${eventId}` }), { method: 'DELETE' });
      }
    }
  });
});
