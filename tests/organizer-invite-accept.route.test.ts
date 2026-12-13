import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invitation: null as null | Record<string, unknown>,
  user: null as null | { id: string; email: string },
  lookupError: null as null | { message: string },
  rpcResult: null as null | { data: unknown; error: null | { code: string } },
  calls: [] as string[],
  signOut: vi.fn(),
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: mocks.user }, error: null })),
      verifyOtp: mocks.verifyOtp,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      order: vi.fn(() => query),
      limit: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({ data: mocks.invitation, error: mocks.lookupError })),
    };
    return { from: vi.fn(() => query), rpc: mocks.rpc };
  }),
}));

import { POST } from '@/app/api/auth/organizer-invite/accept/route';

function request(email = 'new-organizer@example.test') {
  return new Request('http://localhost/api/auth/organizer-invite/accept', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      token_hash: 'a'.repeat(40),
      type: 'invite',
      password: 'SafePass123',
      confirm_password: 'SafePass123',
    }),
  });
}

describe('organizer invitation acceptance route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls.length = 0;
    mocks.invitation = {
      id: '61c43bd8-9fcb-4e4c-8e04-7b43133ba29c',
      email: 'new-organizer@example.test',
      status: 'pending',
      auth_user_id: 'auth-organizer-id',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    mocks.user = { id: 'auth-organizer-id', email: 'new-organizer@example.test' };
    mocks.lookupError = null;
    mocks.rpcResult = { data: 'organization-id', error: null };
    mocks.updateUser.mockImplementation(async () => {
      mocks.calls.push('password');
      return { data: { user: mocks.user }, error: null };
    });
    mocks.rpc.mockImplementation(async () => {
      mocks.calls.push('accept-rpc');
      return mocks.rpcResult;
    });
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.verifyOtp.mockResolvedValue({ data: { user: mocks.user, session: {} }, error: null });
  });

  it('changes the password before atomic acceptance and only reports success after commit', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.calls).toEqual(['password', 'accept-rpc']);
    expect(mocks.rpc).toHaveBeenCalledWith('accept_organizer_invitation', {
      p_invitation_id: '61c43bd8-9fcb-4e4c-8e04-7b43133ba29c',
      p_auth_user_id: 'auth-organizer-id',
      p_email: 'new-organizer@example.test',
    });
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it('keeps the verified session available when the atomic acceptance fails', async () => {
    mocks.rpcResult = { data: null, error: { code: '40001' } };
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.calls).toEqual(['password', 'accept-rpc']);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('rejects a session for a different email before changing its password', async () => {
    const response = await POST(request('other@example.test'));
    expect(response.status).toBe(403);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
