import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { POST } from '@/app/api/events/[eventId]/register/group/route';

const eventId = '11111111-1111-4111-8111-111111111111';
const categoryId = '22222222-2222-4222-8222-222222222222';
const paymentId = '33333333-3333-4333-8333-333333333333';

function fakeAdmin(existing: Record<string, unknown> | null = null) {
  const calls: string[] = [];
  const admin = {
    from(table: string) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        in() { return chain; },
        maybeSingle() {
          calls.push(`lookup:${table}`);
          if (table === 'events') return Promise.resolve({ data: { id: eventId, organization_id: 'org-1', name: 'Test Run', event_date: '2027-02-02', lifecycle_status: 'published', review_status: 'approved', registration_availability: 'open', registration_opens_at: null, registration_closes_at: null, registration_personal_fields: [] }, error: null });
          return Promise.resolve({ data: existing, error: null });
        },
      };
      return chain;
    },
    rpc: mocks.rpc,
  };
  return { admin, calls };
}

function request() {
  return new Request(`https://racedeck.test/api/events/${eventId}/register/group`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      registrants: [{ category_id: categoryId, accept_waiver: true }],
      payment_method: 'qrph',
      idempotency_key: 'registration-idempotency-key-0001',
      accept_platform_terms: true,
      acknowledge_privacy_notice: true,
    }),
  });
}

describe('public group registration checkout rate limit', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'local-test-service-secret');
    mocks.rpc.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('checks idempotency before quota so existing checkout retries do not consume another slot', async () => {
    const fake = fakeAdmin({ id: paymentId, registration_id: 'registration-1', gateway: 'paymongo', checkout_url: 'https://checkout.racedeck.test', status: 'pending', registrations: { user_id: null, event_id: eventId, registration_number: 'REG-2026-123456' } });
    mocks.createAdminClient.mockReturnValue(fake.admin);

    const response = await POST(request(), { params: { eventId } });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ payment_id: paymentId, status: 'pending' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns 429 before category lookups or registration writes when the shared quota is exhausted', async () => {
    const fake = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.rpc.mockResolvedValue({ data: 900, error: null });

    const response = await POST(request(), { params: { eventId } });

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('900');
    expect(fake.calls).toEqual(['lookup:events', 'lookup:payments']);
    expect(mocks.rpc).toHaveBeenCalledWith('consume_registration_checkout_quota', expect.objectContaining({
      p_event_id: eventId,
      p_event_max: 20,
      p_event_window_seconds: 900,
      p_client_max: 60,
      p_client_window_seconds: 3600,
    }));
  });

  it('fails closed when trusted client identity or the shared quota service is unavailable', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const fake = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);
    const response = await POST(request(), { params: { eventId } });
    expect(response.status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();

    vi.stubEnv('NODE_ENV', 'test');
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'quota unavailable' } });
    const failedQuota = await POST(request(), { params: { eventId } });
    expect(failedQuota.status).toBe(503);
  });
});
