import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayMongoProvider } from '@/lib/payments/paymongo.provider';

const sessionId = 'cs_sessionCreatedThroughV2';
const previousSecret = process.env.PAYMONGO_SECRET_KEY;

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function session(status: string, payments: Array<{ status: string }> = []) {
  return {
    data: {
      id: sessionId,
      attributes: {
        status,
        payments: payments.map((payment, index) => ({
          id: `pay_${index + 1}`,
          attributes: payment,
        })),
      },
    },
  };
}

describe('PayMongo hosted checkout session expiry', () => {
  beforeEach(() => {
    process.env.PAYMONGO_SECRET_KEY = 'synthetic-test-secret';
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (previousSecret === undefined) delete process.env.PAYMONGO_SECRET_KEY;
    else process.env.PAYMONGO_SECRET_KEY = previousSecret;
  });

  it('creates a v2 Hosted Checkout session and expires that session using the documented v1 endpoint', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { data: { id: sessionId, attributes: { checkout_url: 'https://checkout.example.test/session' } } }))
      .mockResolvedValueOnce(jsonResponse(200, session('expired')));

    const provider = new PayMongoProvider();
    const created = await provider.createCheckout({
      amount: 100,
      currency: 'PHP',
      description: 'Synthetic test checkout',
      reference: 'test-reference',
      successUrl: 'https://racedeck.example.test/success',
      cancelUrl: 'https://racedeck.example.test/cancel',
      paymentMethod: 'qrph',
    });
    const expiryState = await provider.expireCheckoutSession(created.gatewayPaymentId);

    expect(created.gatewayPaymentId).toBe(sessionId);
    expect(expiryState).toBe('expired');
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://api.paymongo.com/v2/checkout_sessions', expect.objectContaining({ method: 'POST' }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, `https://api.paymongo.com/v1/checkout_sessions/${sessionId}/expire`, expect.objectContaining({ method: 'POST' }));
  });

  it.each([
    ['expired session', session('expired')],
    ['paid session', session('active', [{ status: 'paid' }])],
    ['processing session', session('active', [{ status: 'pending' }])],
    ['active session', session('active')],
  ])('uses GET after a 400 expiry response to determine the %s state', async (_label, responseBody) => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(jsonResponse(200, responseBody));

    const state = await new PayMongoProvider().expireCheckoutSession(sessionId);

    expect(state).toBe(_label.split(' ')[0]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, `https://api.paymongo.com/v1/checkout_sessions/${sessionId}/expire`, expect.objectContaining({ method: 'POST' }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, `https://api.paymongo.com/v1/checkout_sessions/${sessionId}`, expect.objectContaining({ method: 'GET' }));
  });

  it.each([401, 500])('returns unavailable on a non-400 expiry response (%i) without probing session state', async (status) => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));

    await expect(new PayMongoProvider().expireCheckoutSession(sessionId)).resolves.toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns unavailable when the 400 follow-up GET fails', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));

    await expect(new PayMongoProvider().expireCheckoutSession(sessionId)).resolves.toBe('unavailable');
  });

  it('returns unavailable on network errors without making a live request', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockRejectedValueOnce(new Error('synthetic network failure'));

    await expect(new PayMongoProvider().expireCheckoutSession(sessionId)).resolves.toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
