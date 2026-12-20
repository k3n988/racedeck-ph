import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createPostPaymentArtifacts = vi.hoisted(() => vi.fn());
vi.mock('@/lib/payments/payment.service', () => ({ createPostPaymentArtifacts }));

import { PayMongoProvider } from '@/lib/payments/paymongo.provider';
import { processPayMongoWebhook } from '@/lib/payments/paymongo-webhook.service';
import type { VerifiedWebhook } from '@/lib/payments/gateway.interface';

const testSecret = 'race-deck-webhook-test-secret';

function signedBody(livemode: boolean, topLevelLivemode?: boolean) {
  return JSON.stringify({
    ...(topLevelLivemode === undefined ? {} : { livemode: topLevelLivemode }),
    data: {
      id: `evt-${livemode ? 'live' : 'test'}-envelope`,
      attributes: {
        type: 'checkout_session.payment.paid',
        livemode,
        data: {
          id: `cs-${livemode ? 'live' : 'test'}-envelope`,
          attributes: {
            payments: [{
              id: `pay-${livemode ? 'live' : 'test'}-envelope`,
              attributes: { amount: 109_645, currency: 'PHP', status: 'paid' },
            }],
          },
        },
      },
    },
  });
}

function signature(rawBody: string, timestamp: string) {
  return crypto.createHmac('sha256', testSecret).update(`${timestamp}.${rawBody}`).digest('hex');
}

describe('PayMongo test/live webhook signatures and envelope livemode', () => {
  const previousSecret = process.env.PAYMONGO_WEBHOOK_SECRET;

  beforeEach(() => {
    process.env.PAYMONGO_WEBHOOK_SECRET = testSecret;
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.PAYMONGO_WEBHOOK_SECRET;
    else process.env.PAYMONGO_WEBHOOK_SECRET = previousSecret;
  });

  it.each([
    [false, 'te'],
    [true, 'li'],
  ] as const)('verifies the %s event with the matching %s signature and reads envelope livemode', (livemode, key) => {
    const rawBody = signedBody(livemode, !livemode);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const verified = new PayMongoProvider().verifyWebhook(
      rawBody,
      `t=${timestamp},${key}=${signature(rawBody, timestamp)}`,
    );

    expect(verified.livemode).toBe(livemode);
    expect(verified.status).toBe('succeeded');
    expect(verified.paymentId).toBe(`cs-${livemode ? 'live' : 'test'}-envelope`);
  });

  it.each([
    [false, 'li'],
    [true, 'te'],
  ] as const)('rejects a %s event signed only with the opposite %s key', (livemode, wrongKey) => {
    const rawBody = signedBody(livemode);
    const timestamp = String(Math.floor(Date.now() / 1000));

    expect(() => new PayMongoProvider().verifyWebhook(
      rawBody,
      `t=${timestamp},${wrongKey}=${signature(rawBody, timestamp)}`,
    )).toThrow('Invalid payment webhook signature');
  });
});

type FeePayment = {
  id: string;
  registration_id: string;
  event_id: string;
  organization_id: string;
  gateway: string;
  gateway_payment_id: string;
  amount_due: number;
  amount_paid: number;
  currency: string;
  status: string;
  metadata: Record<string, unknown>;
  racedeck_service_fee: number;
  fee_configuration_version: string;
};

function webhook(paymentAmount: number, grossAmount: number, actualFee: number): VerifiedWebhook {
  return {
    eventId: 'evt-fee-reconcile',
    eventType: 'checkout_session.payment.paid',
    paymentId: 'cs-fee-reconcile',
    status: 'succeeded',
    amount: paymentAmount,
    grossAmount,
    actualFee,
    currency: 'PHP',
    gatewayTransactionId: 'pay-fee-reconcile',
    raw: { id: 'evt-fee-reconcile' },
  };
}

function fakeAdmin(payment: FeePayment) {
  const paymentUpdates: Array<Record<string, unknown>> = [];
  const registration = { id: payment.registration_id, event_id: payment.event_id, user_id: 'user-1', checkout_group_id: null };

  const admin = {
    from(table: string) {
      let mode = '';
      let updateValue: Record<string, unknown> | null = null;
      let upsertValue: Record<string, unknown> | null = null;
      const chain = {
        select() { if (mode !== 'update' && mode !== 'upsert') mode = 'select'; return chain; },
        eq() { return chain; },
        in() { return chain; },
        update(value: Record<string, unknown>) { mode = 'update'; updateValue = value; return chain; },
        upsert(value: Record<string, unknown>) { mode = 'upsert'; upsertValue = value; return chain; },
        maybeSingle() {
          if (table === 'payments' && mode === 'select') return Promise.resolve({ data: payment, error: null });
          if (table === 'payments' && mode === 'update') {
            paymentUpdates.push(updateValue ?? {});
            return Promise.resolve({ data: { id: payment.id }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        single() {
          return Promise.resolve({ data: { id: 'transaction-1', ...(upsertValue ?? {}) }, error: null });
        },
        then(resolve: (value: { data: unknown; error: null }) => unknown, reject?: (reason: unknown) => unknown) {
          const data = table === 'registrations' && mode === 'select' ? [registration] : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return chain;
    },
    rpc() { return Promise.resolve({ data: true, error: null }); },
  };

  return { admin, paymentUpdates };
}

describe('PayMongo webhook fee reconciliation', () => {
  beforeEach(() => createPostPaymentArtifacts.mockResolvedValue(undefined));

  it.each([
    {
      label: 'RaceDeck-included processing fee',
      metadata: { fee_allocation: 'customer_pass_through', processing_fee_included_in_total: true, estimated_processing_fee: 16.45 },
      paymentAmount: 1_096.45,
      grossAmount: 1_096.45,
      expectedOrganizer: 1_050,
      expectedRaceDeckNet: 30,
    },
    {
      label: 'legacy native provider pass-on fee',
      metadata: { fee_allocation: 'merchant_absorbs', pass_on_fees_requested: true, processing_fee_included_in_total: false },
      paymentAmount: 1_080,
      grossAmount: 1_096.45,
      expectedOrganizer: 1_050,
      expectedRaceDeckNet: 30,
    },
  ])('reconciles $label without charging the provider fee twice', async ({ metadata, paymentAmount, grossAmount, expectedOrganizer, expectedRaceDeckNet }) => {
    const payment: FeePayment = {
      id: 'payment-1',
      registration_id: 'registration-1',
      event_id: 'event-1',
      organization_id: 'organization-1',
      gateway: 'paymongo',
      gateway_payment_id: 'cs-fee-reconcile',
      amount_due: paymentAmount,
      amount_paid: 0,
      currency: 'PHP',
      status: 'pending',
      metadata,
      racedeck_service_fee: 30,
      fee_configuration_version: 'test-v1',
    };
    const fake = fakeAdmin(payment);

    await processPayMongoWebhook(fake.admin as never, webhook(paymentAmount, grossAmount, 16.45));

    const snapshot = fake.paymentUpdates[0];
    expect(snapshot).toMatchObject({
      amount_paid: grossAmount,
      gross_amount_paid: grossAmount,
      actual_processing_fee: 16.45,
      organizer_payable_amount: expectedOrganizer,
      racedeck_gross_revenue: 30,
      racedeck_net_revenue: expectedRaceDeckNet,
      fee_settlement_status: 'reconciled',
    });
  });
});
