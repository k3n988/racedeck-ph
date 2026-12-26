import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCheckoutClientKey, getTrustedCheckoutClientIp, readJsonRequestBody, REGISTRATION_CHECKOUT_LIMITS } from '@/lib/registrations/checkout-rate-limit';

describe('registration checkout request guards', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('uses the platform supplied client IP in production and ignores client forwarding headers', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(getTrustedCheckoutClientIp(new Request('https://racedeck.test', { headers: { 'x-forwarded-for': 'spoofed' } }))).toBeNull();
    expect(getTrustedCheckoutClientIp(new Request('https://racedeck.test', { headers: { 'x-vercel-forwarded-for': '198.51.100.8' } }))).toBe('198.51.100.8');
  });

  it('hashes client IP values before storing rate-limit keys', () => {
    const key = createCheckoutClientKey('198.51.100.8', 'local-test-secret');
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(key).not.toContain('198.51.100.8');
  });

  it('rejects a declared oversized JSON body without reading it', async () => {
    const body = await readJsonRequestBody(new Request('https://racedeck.test', { method: 'POST', headers: { 'content-length': '1001' }, body: '{}' }), 1000);
    expect(body).toEqual({ value: null, tooLarge: true });
  });

  it('rejects a streamed oversized JSON body and parses valid input', async () => {
    const oversized = await readJsonRequestBody(new Request('https://racedeck.test', { method: 'POST', body: JSON.stringify({ text: 'x'.repeat(100) }) }), 50);
    const valid = await readJsonRequestBody(new Request('https://racedeck.test', { method: 'POST', body: JSON.stringify({ ok: true }) }), 50);
    expect(oversized.tooLarge).toBe(true);
    expect(valid).toEqual({ value: { ok: true }, tooLarge: false });
  });

  it('sets separate per-event and per-client windows', () => {
    expect(REGISTRATION_CHECKOUT_LIMITS.perEvent).toEqual({ requests: 20, windowSeconds: 900 });
    expect(REGISTRATION_CHECKOUT_LIMITS.perClient).toEqual({ requests: 60, windowSeconds: 3600 });
  });
});
