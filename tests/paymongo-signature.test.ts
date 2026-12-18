import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PayMongoProvider } from '@/lib/payments/paymongo.provider';

const secret = 'test-paymongo-webhook-secret';
const body = JSON.stringify({ data: { id: 'evt-signature-test', attributes: { type: 'checkout_session.payment.failed', data: { id: 'cs-signature-test', attributes: { status: 'failed' } } } } });

function signature(timestamp: number, raw = body) {
  const digest = crypto.createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex');
  return `t=${timestamp},te=${digest},li=${digest},v1=${digest}`;
}

describe('PayMongo webhook signature freshness', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('accepts an authentic recent signed payload', () => {
    vi.stubEnv('PAYMONGO_WEBHOOK_SECRET', secret);
    const now = Math.floor(Date.now() / 1000);
    expect(new PayMongoProvider().verifyWebhook(body, signature(now)).eventId).toBe('evt-signature-test');
  });

  it('rejects a replayed timestamp outside the five minute window', () => {
    vi.stubEnv('PAYMONGO_WEBHOOK_SECRET', secret);
    const old = Math.floor(Date.now() / 1000) - 301;
    expect(() => new PayMongoProvider().verifyWebhook(body, signature(old))).toThrow('Expired payment webhook signature');
  });

  it('rejects an invalid signature', () => {
    vi.stubEnv('PAYMONGO_WEBHOOK_SECRET', secret);
    const now = Math.floor(Date.now() / 1000);
    expect(() => new PayMongoProvider().verifyWebhook(body, `t=${now},v1=${'0'.repeat(64)}`)).toThrow('Invalid payment webhook signature');
  });
});
