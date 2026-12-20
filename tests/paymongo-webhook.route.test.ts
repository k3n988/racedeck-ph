import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VerifiedWebhook } from '@/lib/payments/gateway.interface';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), createPostPaymentArtifacts: vi.fn(), verifyWebhook: vi.fn(), parseRefundWebhook: vi.fn() }));

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/payments/payment.service', () => ({ createPostPaymentArtifacts: mocks.createPostPaymentArtifacts }));
vi.mock('@/lib/payments/paymongo.provider', () => ({ PayMongoProvider: class { verifyWebhook = mocks.verifyWebhook; }, parsePayMongoRefundWebhookPayload: mocks.parseRefundWebhook }));

import { POST } from '@/app/api/webhooks/paymongo/route';

type Operation = { table: string; kind: 'insert' | 'upsert' | 'update' | 'rpc'; value?: unknown };

function webhook(overrides: Partial<VerifiedWebhook> = {}): VerifiedWebhook {
  return { eventId: 'evt-test', eventType: 'checkout_session.payment.paid', paymentId: 'cs-test', status: 'succeeded', amount: 500, currency: 'PHP', gatewayTransactionId: 'pay-test', raw: { data: {} }, ...overrides };
}

function fakeAdmin(options: { existing?: { id: string; status: string } | null; payment?: Record<string, unknown> | null; registration?: Record<string, unknown> | null; confirmed?: boolean; paymentStateBeforeCas?: Record<string, unknown> }) {
  const operations: Operation[] = [];
  let currentPayment = options.payment ? { ...options.payment } : null;
  const admin = {
    from(table: string) {
      let mode = '';
      let updateValue: Record<string, unknown> | null = null;
      let filters: Array<[string, unknown]> = [];
      const chain = {
        select() { if (mode !== 'update' && mode !== 'upsert') mode = 'select'; return chain; },
        eq(column: string, value: unknown) { if (mode === 'update') filters.push([column, value]); return chain; },
        in() { mode = 'select_many'; return chain; },
        insert(value: unknown) { operations.push({ table, kind: 'insert', value }); return Promise.resolve({ error: null }); },
        upsert(value: unknown) { mode = 'upsert'; operations.push({ table, kind: 'upsert', value }); return chain; },
        update(value: unknown) { mode = 'update'; updateValue = value as Record<string, unknown>; filters = []; operations.push({ table, kind: 'update', value }); return chain; },
        maybeSingle: async () => {
          if (table === 'payment_webhook_events') return { data: options.existing ?? null, error: null };
          if (table === 'payments' && mode === 'update') {
            if (options.paymentStateBeforeCas) {
              currentPayment = { ...currentPayment, ...options.paymentStateBeforeCas };
              options.paymentStateBeforeCas = undefined;
            }
            const matches = currentPayment && filters.every(([column, value]) => currentPayment?.[column] === value);
            if (matches && updateValue) { currentPayment = { ...currentPayment, ...updateValue }; return { data: { id: currentPayment.id }, error: null }; }
            return { data: null, error: null };
          }
          if (table === 'payments') return { data: currentPayment, error: null };
          if (table === 'registrations') return { data: options.registration ?? null, error: null };
          return { data: null, error: null };
        },
        single: async () => ({ data: mode === 'upsert' ? { id: 'txn-test' } : null, error: null }),
        then<TResult1 = { data: unknown; error: null }, TResult2 = never>(onfulfilled?: ((value: { data: unknown; error: null }) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) {
          const data = table === 'registrations' && mode === 'select_many' && options.registration ? [options.registration] : null;
          return Promise.resolve({ data, error: null }).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    rpc(name: string, value: unknown) { operations.push({ table: name, kind: 'rpc', value }); return Promise.resolve({ data: name === 'confirm_registration' ? options.confirmed ?? true : null, error: null }); },
  };
  return { admin, operations, get paymentState() { return currentPayment; } };
}

function request() { return new Request('http://localhost/api/webhooks/paymongo', { method: 'POST', headers: { 'Paymongo-Signature': 'signed' }, body: JSON.stringify({ data: {} }) }); }

const payment = { id: 'payment-test', registration_id: 'registration-test', event_id: 'event-test', organization_id: 'organization-test', gateway: 'paymongo', gateway_payment_id: 'cs-test', amount_due: 500, amount_paid: 0, currency: 'PHP', status: 'pending', paid_at: null };
const registration = { id: 'registration-test', event_id: 'event-test' };

describe('PayMongo webhook route', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.createPostPaymentArtifacts.mockResolvedValue(undefined); mocks.parseRefundWebhook.mockReturnValue(null); });

  it('confirms and creates post-payment artifacts exactly once for a verified success', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook());
    const response = await POST(request());
    expect(response.status).toBe(200); expect(mocks.createPostPaymentArtifacts).toHaveBeenCalledTimes(1); expect(mocks.createPostPaymentArtifacts).toHaveBeenCalledWith('payment-test');
    expect(fake.operations.filter(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toHaveLength(1);
    expect(fake.operations.some(operation => operation.table === 'payments' && operation.kind === 'update' && (operation.value as { status: string }).status === 'succeeded')).toBe(true);
  });

  it('persists the payment source only from a verified webhook', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ paymentMethod: 'qrph' }));
    const response = await POST(request());
    const update = fake.operations.find(operation => operation.table === 'payments' && operation.kind === 'update');
    expect(response.status).toBe(200);
    expect((update?.value as { metadata?: { payment_method?: string } })?.metadata?.payment_method).toBe('qrph');
  });

  it('reconciles actual fee and net from a later signed success event without confirming twice', async () => {
    const fake = fakeAdmin({ payment: { ...payment, racedeck_service_fee: 30, fee_configuration_version: 1, metadata: { fee_allocation: 'merchant_absorbs' } }, registration });
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.verifyWebhook
      .mockReturnValueOnce(webhook({ eventId: 'evt-first-success' }))
      .mockReturnValueOnce(webhook({
        eventId: 'evt-fee-reconciled',
        actualFee: 8.25,
        netAmount: 491.75,
        grossAmount: 500,
        paidAt: '2026-12-16T04:05:06.000Z',
        paymentMethod: 'grabpay',
        balanceTransactionId: 'bal_test_1',
        livemode: false,
      }));

    expect((await POST(request())).status).toBe(200);
    expect((await POST(request())).status).toBe(200);

    const updates = fake.operations.filter(operation => operation.table === 'payments' && operation.kind === 'update');
    expect(updates[1]?.value).toMatchObject({
      gross_amount_paid: 500,
      actual_processing_fee: 8.25,
      actual_net_amount: 491.75,
      payment_method: 'grabpay',
      fee_settlement_status: 'reconciled',
      paid_at: '2026-12-16T04:05:06.000Z',
    });
    expect(fake.operations.filter(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toHaveLength(1);
    // A later signed success is allowed to retry idempotent post-payment
    // artifacts while reconciling provider fee details; registration confirm is not repeated.
    expect(mocks.createPostPaymentArtifacts).toHaveBeenCalledTimes(2);
  });

  it('returns safely for a processed duplicate without reconfirming or regenerating artifacts', async () => {
    const fake = fakeAdmin({ existing: { id: 'webhook-test', status: 'processed' } }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook());
    const response = await POST(request());
    expect(response.status).toBe(200); expect(fake.operations).toEqual([]); expect(mocks.createPostPaymentArtifacts).not.toHaveBeenCalled();
  });

  it('keeps a failed payment attempt retryable in the same hosted checkout session', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ eventId: 'evt-failed', eventType: 'payment.failed', status: 'failed', amount: undefined }));
    const response = await POST(request());
    expect(response.status).toBe(200); expect(mocks.createPostPaymentArtifacts).not.toHaveBeenCalled();
    expect(fake.paymentState?.status).toBe('pending');
    expect(fake.operations.some(operation => operation.table === 'payments' && operation.kind === 'update')).toBe(false);
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toBe(false);
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'reverse_promo_redemption')).toBe(false);
  });

  it('records an explicit Checkout Session expiry as terminal', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ eventId: 'evt-session-expired', eventType: 'checkout_session.expired', status: 'expired', amount: undefined }));
    const response = await POST(request());
    const update = fake.operations.find(operation => operation.table === 'payments' && operation.kind === 'update');
    expect(response.status).toBe(200);
    expect((update?.value as { status?: string; metadata?: Record<string, unknown> })?.status).toBe('expired');
    expect((update?.value as { metadata?: Record<string, unknown> })?.metadata).toMatchObject({ gateway_terminal_status: 'expired', gateway_terminal_source: 'webhook' });
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'reverse_promo_redemption')).toBe(true);
  });

  it('rejects a verified success whose gateway amount differs from the pending payment', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ amount: 499 }));
    const response = await POST(request());
    expect(response.status).toBe(400); expect(mocks.createPostPaymentArtifacts).not.toHaveBeenCalled();
    expect(fake.operations.some(operation => operation.table === 'payments' && operation.kind === 'update')).toBe(false);
  });

  it('rejects a verified success with a currency that differs from the payment record', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ currency: 'USD' }));
    const response = await POST(request());
    expect(response.status).toBe(400); expect(mocks.createPostPaymentArtifacts).not.toHaveBeenCalled();
    expect(fake.operations.some(operation => operation.table === 'payments' && operation.kind === 'update')).toBe(false);
  });

  it('does not downgrade an already successful payment when a later failure arrives', async () => {
    const fake = fakeAdmin({ payment: { ...payment, status: 'succeeded', amount_paid: 500 }, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ eventId: 'evt-late-failure', eventType: 'payment.failed', status: 'failed', amount: undefined }));
    const response = await POST(request());
    expect(response.status).toBe(200); expect(mocks.createPostPaymentArtifacts).not.toHaveBeenCalled();
    expect(fake.operations.some(operation => operation.kind === 'rpc')).toBe(false);
    expect(fake.operations.some(operation => operation.table === 'payments' && operation.kind === 'update')).toBe(false);
  });

  it('does not let a failure with a stale pending read overwrite a concurrent success', async () => {
    const fake = fakeAdmin({ payment: { ...payment, status: 'succeeded', amount_paid: 500 }, registration });
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.verifyWebhook.mockReturnValue(webhook({ eventId: 'evt-racing-failure', eventType: 'payment.failed', status: 'failed', amount: undefined }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(fake.paymentState).toMatchObject({ status: 'succeeded', amount_paid: 500 });
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'reverse_promo_redemption')).toBe(false);
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toBe(false);
  });

  it('does not promote a failure that won the race when a stale success retries', async () => {
    const fake = fakeAdmin({ payment, registration, paymentStateBeforeCas: { status: 'failed', failure_message: 'Gateway payment failed' } });
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.verifyWebhook.mockReturnValue(webhook({ eventId: 'evt-racing-success', amount: 500 }));

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(fake.paymentState).toMatchObject({ status: 'failed', amount_paid: 0 });
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toBe(false);
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'reverse_promo_redemption')).toBe(false);
    expect(fake.operations.some(operation => operation.table === 'payment_webhook_events' && operation.kind === 'update' && (operation.value as { status?: string }).status === 'ignored')).toBe(true);
  });

  it.each(['partially_refunded', 'refunded'])('does not rewrite a %s payment when a late success arrives', async status => {
    const fake = fakeAdmin({ payment: { ...payment, status, amount_paid: 500, amount_refunded: status === 'refunded' ? 500 : 100 }, registration });
    mocks.createAdminClient.mockReturnValue(fake.admin);
    mocks.verifyWebhook.mockReturnValue(webhook({ eventId: `evt-late-success-${status}`, amount: 500 }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(fake.paymentState).toMatchObject({ status });
    expect(fake.operations.some(operation => operation.table === 'payments' && operation.kind === 'update')).toBe(false);
    expect(fake.operations.some(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toBe(false);
    expect(mocks.createPostPaymentArtifacts).not.toHaveBeenCalled();
  });

  it('marks a transient artifact failure retryable without confirming twice', async () => {
    const fake = fakeAdmin({ payment, registration }); mocks.createAdminClient.mockReturnValue(fake.admin); mocks.verifyWebhook.mockReturnValue(webhook({ eventId: 'evt-retryable' })); mocks.createPostPaymentArtifacts.mockRejectedValueOnce(new Error('Temporary document service failure'));
    const response = await POST(request());
    expect(response.status).toBe(500); expect(fake.operations.some(operation => operation.table === 'payment_webhook_events' && operation.kind === 'update' && (operation.value as { status?: string }).status === 'failed')).toBe(true);
    expect(fake.operations.filter(operation => operation.kind === 'rpc' && operation.table === 'confirm_registration')).toHaveLength(1);
  });
});
