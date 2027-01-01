import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  updateUserById: vi.fn(),
  membership: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mocks.getUser,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn(() => {
      const query: Record<string, unknown> = {};
      query.select = vi.fn(() => query);
      query.eq = vi.fn(() => query);
      query.neq = vi.fn(() => query);
      query.limit = vi.fn(() => query);
      query.maybeSingle = mocks.membership;
      return query;
    }),
    auth: { admin: { updateUserById: mocks.updateUserById } },
  })),
}));

import { POST } from '@/app/api/auth/staff-invite/setup/route';

function request(body: unknown, origin = 'https://racedeck-ph.vercel.app') {
  return new Request('https://racedeck-ph.vercel.app/api/auth/staff-invite/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(body),
  });
}

describe('staff invite account setup route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'staff-1', email: 'staff@example.com', app_metadata: { password_enabled: false } } }, error: null });
    mocks.membership.mockResolvedValue({ data: { id: 'membership-1' }, error: null });
    mocks.updateUser.mockResolvedValue({ data: { user: { id: 'staff-1', app_metadata: { password_enabled: false } } }, error: null });
    mocks.updateUserById.mockResolvedValue({ error: null });
    mocks.signOut.mockResolvedValue({ error: null });
  });

  it('rejects cross-origin password setup requests', async () => {
    const response = await POST(request({ password: 'RaceDeck123!', confirm_password: 'RaceDeck123!' }, 'https://attacker.example'));
    expect(response.status).toBe(403);
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it('requires matching strong passwords', async () => {
    const response = await POST(request({ password: 'RaceDeck123!', confirm_password: 'different123!' }));
    expect(response.status).toBe(400);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('saves the password, marks setup complete, and signs the invite session out', async () => {
    const response = await POST(request({ password: 'RaceDeck123!', confirm_password: 'RaceDeck123!' }));
    expect(response.status).toBe(200);
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'RaceDeck123!' });
    expect(mocks.updateUserById).toHaveBeenCalledWith('staff-1', { app_metadata: { password_enabled: true } });
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
});
