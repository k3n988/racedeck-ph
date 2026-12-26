import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { signOut } })),
}));

import { POST } from '@/app/auth/logout/route';

afterEach(() => {
  signOut.mockReset();
  vi.unstubAllEnvs();
});

describe('explicit sign out route', () => {
  it('signs out only the current session after a same-origin POST', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://racedeck.test');
    const request = new NextRequest('http://racedeck.test/auth/logout', {
      method: 'POST',
      headers: { origin: 'http://racedeck.test' },
    });

    const response = await POST(request);

    expect(signOut).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('http://racedeck.test/login');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects missing or cross-origin requests without signing out', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://racedeck.test');
    const missingOrigin = new NextRequest('http://racedeck.test/auth/logout', { method: 'POST' });
    const crossOrigin = new NextRequest('http://racedeck.test/auth/logout', {
      method: 'POST',
      headers: { origin: 'https://attacker.invalid' },
    });

    const missingResponse = await POST(missingOrigin);
    const crossResponse = await POST(crossOrigin);

    expect(missingResponse.status).toBe(403);
    expect(crossResponse.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('accepts a same-origin browser form POST when Origin is omitted but Referer is same-origin', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://racedeck.test');
    const request = new NextRequest('http://racedeck.test/auth/logout', {
      method: 'POST',
      headers: { referer: 'http://racedeck.test/admin/dashboard', 'sec-fetch-site': 'same-origin' },
    });

    const response = await POST(request);

    expect(signOut).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(response.status).toBe(303);
  });

  it('validates the browser Origin against the request Host authority', async () => {
    const request = new NextRequest('http://next-internal:3033/auth/logout', {
      method: 'POST',
      headers: { host: '127.0.0.1:3033', origin: 'http://127.0.0.1:3033' },
    });

    const response = await POST(request);

    expect(signOut).toHaveBeenCalledOnce();
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('http://127.0.0.1:3033/login');
  });

  it('rejects a cross-site fetch even when its Referer appears same-origin', async () => {
    const request = new NextRequest('http://racedeck.test/auth/logout', {
      method: 'POST',
      headers: {
        referer: 'http://racedeck.test/admin/dashboard',
        'sec-fetch-site': 'cross-site',
      },
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });
});
