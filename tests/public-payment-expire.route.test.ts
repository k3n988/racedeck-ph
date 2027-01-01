import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), expireCheckoutSession: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/payments/paymongo.provider', () => ({
  PayMongoProvider: class { expireCheckoutSession = mocks.expireCheckoutSession; },
}));

import { POST } from '@/app/api/public/payments/[paymentId]/expire/route';

const paymentId = '11111111-1111-4111-8111-111111111111';
const eventId = '22222222-2222-4222-8222-222222222222';
const paymentTemplate = {
  id: paymentId,
  event_id: eventId,
  registration_id: 'registration-1',
  status: 'pending',
  gateway: 'paymongo',
  gateway_payment_id: 'cs_expire_test1',
  metadata: { registration_ids: ['registration-1', 'registration-2'] },
};

function request(origin = 'https://racedeck.test') {
  return new Request(`https://racedeck.test/api/public/payments/${paymentId}/expire`, {
    method: 'POST',
    headers: origin ? { origin } : {},
  });
}

function fakeAdmin(retryAfterSeconds: number | null = 0) {
  const payment = structuredClone(paymentTemplate);
  const registrations = [
    { id: 'registration-1', event_id: eventId, status: 'pending_payment', hold_id: 'hold-1' },
    { id: 'registration-2', event_id: eventId, status: 'pending_payment', hold_id: 'hold-2' },
  ];
  const holds = [
    { id: 'hold-1', status: 'active' },
    { id: 'hold-2', status: 'active' },
  ];
  const calls: Array<{ table: string; kind: string; value?: unknown; filters: Array<[string, unknown]>; ids?: unknown[] }> = [];

  const admin = {
    from(table: string) {
      let mode = 'select';
      let value: Record<string, unknown> | null = null;
      const filters: Array<[string, unknown]> = [];
      let ids: unknown[] | undefined;
      const chain = {
        select() { if (mode !== 'update') mode = 'select'; return chain; },
        eq(column: string, expected: unknown) { filters.push([column, expected]); return chain; },
        in(column: string, expected: unknown[]) { filters.push([column, expected]); ids = expected; return chain; },
        update(nextValue: Record<string, unknown>) { mode = 'update'; value = nextValue; return chain; },
        maybeSingle() {
          if (table === 'payments' && mode === 'select') return Promise.resolve({ data: payment, error: null });
          if (table === 'payments' && mode === 'update') {
            calls.push({ table, kind: mode, value, filters });
            const status = payment.status;
            const matches = filters.every(([key, expected]) => key === 'status'
              ? (Array.isArray(expected) ? expected.includes(status) : payment.status === expected)
              : key === 'id' ? payment.id === expected : true);
            if (!matches || !value) return Promise.resolve({ data: null, error: null });
            Object.assign(payment, value);
            return Promise.resolve({ data: { id: payment.id }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve: (result: { data: unknown; error: null }) => unknown, reject?: (reason: unknown) => unknown) {
          if (table !== 'registrations' || mode !== 'select') {
            calls.push({ table, kind: mode, value, filters, ids });
            if (table === 'registrations' && mode === 'update') {
              for (const row of registrations) {
                const idMatches = !ids || ids.includes(row.id);
                if (idMatches && row.status === 'pending_payment') Object.assign(row, value);
              }
            }
            if (table === 'registration_holds' && mode === 'update') {
              for (const row of holds) if (ids?.includes(row.id) && row.status === 'active') Object.assign(row, value);
            }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject);
          }
          const rows = registrations.filter((row) => {
            const eventMatch = filters.find(([key]) => key === 'event_id')?.[1] === row.event_id;
            const statusMatch = filters.find(([key]) => key === 'status')?.[1] === row.status;
            return eventMatch && statusMatch && (!ids || ids.includes(row.id));
          });
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return chain;
    },
    rpc(name: string, args: Record<string, unknown>) {
      calls.push({ table: name, kind: 'rpc', value: args, filters: [] });
      if (name === 'consume_registration_checkout_quota') return Promise.resolve({ data: retryAfterSeconds, error: retryAfterSeconds === null ? { message: 'quota unavailable' } : null });
      return Promise.resolve({ data: null, error: null });
    },
  };

  return { admin, payment, registrations, holds, calls };
}

describe('public payment expiry route', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://racedeck.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test-service-secret';
    mocks.createAdminClient.mockReset();
    mocks.expireCheckoutSession.mockReset();
  });

  it('rejects requests that do not come from the configured same origin', async () => {
    const fake = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);

    const wrongOrigin = await POST(request('https://attacker.test'), { params: { paymentId } });
    const missingOrigin = await POST(request(''), { params: { paymentId } });

    expect(wrongOrigin.status).toBe(403);
    expect(missingOrigin.status).toBe(403);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it.each([
    ['active', 'active', 409],
    ['processing', 'processing', 409],
    ['paid', 'paid', 409],
    ['unavailable', 'unavailable', 503],
  ] as const)('does not expire local state when PayMongo reports %s', async (_name, providerState, expectedStatus) => {
    const fake = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.expireCheckoutSession.mockResolvedValue(providerState);

    const response = await POST(request(), { params: { paymentId } });

    expect(response.status).toBe(expectedStatus);
    expect(fake.payment.status).toBe('pending');
    expect(fake.registrations.map((row) => row.status)).toEqual(['pending_payment', 'pending_payment']);
    expect(fake.holds.map((row) => row.status)).toEqual(['active', 'active']);
    expect(fake.calls.filter((call) => call.kind === 'update')).toEqual([]);
    expect(fake.calls.filter((call) => call.kind === 'rpc').map((call) => call.table)).toEqual(['consume_registration_checkout_quota']);
  });

  it('rate limits checkout changes before calling PayMongo', async () => {
    const fake = fakeAdmin(900);
    mocks.createAdminClient.mockReturnValue(fake.admin);

    const response = await POST(request(), { params: { paymentId } });

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('900');
    expect(mocks.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('fails closed when the shared checkout quota cannot be checked', async () => {
    const fake = fakeAdmin(null);
    mocks.createAdminClient.mockReturnValue(fake.admin);

    const response = await POST(request(), { params: { paymentId } });

    expect(response.status).toBe(503);
    expect(mocks.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('expires the payment, grouped pending registrations, active holds, and reverses the promo after provider confirmation', async () => {
    const fake = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.expireCheckoutSession.mockResolvedValue('expired');

    const response = await POST(request(), { params: { paymentId } });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: 'expired', event_id: eventId });
    expect(mocks.expireCheckoutSession).toHaveBeenCalledWith('cs_expire_test1');
    expect(fake.payment).toMatchObject({
      status: 'expired',
      failure_message: 'Checkout expired at participant request',
      metadata: { gateway_terminal_status: 'expired', gateway_terminal_source: 'participant_change' },
    });
    expect(fake.registrations.map((row) => row.status)).toEqual(['expired', 'expired']);
    expect(fake.holds.map((row) => row.status)).toEqual(['expired', 'expired']);
    expect(fake.calls.some((call) => call.table === 'reverse_promo_redemption' && call.kind === 'rpc')).toBe(true);
  });

  it('makes a duplicate retry safe without calling the provider again or re-expiring registrations and holds', async () => {
    const fake = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.expireCheckoutSession.mockResolvedValue('expired');

    const first = await POST(request(), { params: { paymentId } });
    const second = await POST(request(), { params: { paymentId } });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(mocks.expireCheckoutSession).toHaveBeenCalledTimes(1);
    expect(fake.payment.status).toBe('expired');
    expect(fake.registrations.map((row) => row.status)).toEqual(['expired', 'expired']);
    expect(fake.holds.map((row) => row.status)).toEqual(['expired', 'expired']);
    expect(fake.calls.filter((call) => call.table === 'payments' && call.kind === 'update')).toHaveLength(1);
    expect(fake.calls.filter((call) => call.table === 'reverse_promo_redemption' && call.kind === 'rpc')).toHaveLength(2);
  });
});
