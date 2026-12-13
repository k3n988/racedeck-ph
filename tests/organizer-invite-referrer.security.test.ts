import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { scrubInvitationTokenFromAddressBar } from '@/app/(auth)/organizer-invite/accept/accept-organizer-invitation-form';
import { middleware } from '@/middleware';

describe('organizer invitation token URL protection', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window');
  });

  it('removes the bearer token and invite type while preserving the email query', () => {
    const replaceState = vi.fn();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { href: 'https://racedeck.test/organizer-invite/accept?token_hash=secret-token&type=invite&email=runner%40example.test#setup' },
        history: { state: { key: 'history-entry' }, replaceState },
      },
    });

    expect(scrubInvitationTokenFromAddressBar()).toBe('secret-token');
    expect(replaceState).toHaveBeenCalledWith(
      { key: 'history-entry' },
      '',
      '/organizer-invite/accept?email=runner%40example.test#setup',
    );
  });

  it('sends no-referrer and no-store headers for the invitation page', async () => {
    const response = await middleware(new NextRequest('https://racedeck.test/organizer-invite/accept?token_hash=secret-token&type=invite'));
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
