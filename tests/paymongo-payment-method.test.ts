import { describe, expect, it } from 'vitest';
import { parsePayMongoWebhookPayload } from '@/lib/payments/paymongo.provider';

function checkoutWebhook(method: string) {
  return {
    data: {
      id: 'evt_method_test',
      attributes: {
        type: 'checkout_session.payment.paid',
        data: {
          id: 'cs_method_test',
          attributes: {
            payments: [{ id: 'pay_method_test', attributes: { amount: 45000, currency: 'PHP', status: 'paid', source: { type: method } } }],
          },
        },
      },
    },
  };
}

describe('PayMongo verified payment method parsing', () => {
  it.each([
    ['gcash', 'gcash'], ['qrph', 'qrph'], ['paymaya', 'maya'], ['maya', 'maya'], ['card', 'card'],
    ['grab_pay', 'grabpay'], ['shopee_pay', 'shopeepay'], ['dob', 'direct_online_banking'],
  ])('records verified source %s as %s', (method, expected) => {
    expect(parsePayMongoWebhookPayload(checkoutWebhook(method)).paymentMethod).toBe(expected);
  });

  it('does not expose or persist an unknown provider source as a payment method', () => {
    expect(parsePayMongoWebhookPayload(checkoutWebhook('unrecognized_source')).paymentMethod).toBeUndefined();
  });

  it('parses gross, actual fee, net, paid time, transaction reference, and live mode from v2 payment data', () => {
    const payload = checkoutWebhook('grab_pay');
    const attributes = payload.data.attributes.data.attributes.payments[0].attributes;
    Object.assign(attributes, {
      amount: 45_000,
      amount_charged: 46_000,
      fee: 1_000,
      net_amount: 45_000,
      paid_at: '2026-12-16T04:05:06.000Z',
      balance_transaction_id: 'bal_test_1',
      livemode: false,
    });

    expect(parsePayMongoWebhookPayload(payload)).toMatchObject({
      amount: 450,
      grossAmount: 460,
      actualFee: 10,
      netAmount: 450,
      paidAt: '2026-12-16T04:05:06.000Z',
      balanceTransactionId: 'bal_test_1',
      livemode: false,
      paymentMethod: 'grabpay',
      gatewayTransactionId: 'pay_method_test',
    });
  });

  it('uses amount when amount_charged is not present', () => {
    const payload = checkoutWebhook('qrph');
    expect(parsePayMongoWebhookPayload(payload)).toMatchObject({ amount: 450, grossAmount: 450 });
  });

  it('parses the provider currency for server-side payment verification', () => {
    expect(parsePayMongoWebhookPayload(checkoutWebhook('qrph')).currency).toBe('PHP');
  });
});
