import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invitation: null as null | Record<string, unknown>,
  user: null as null | { id: string; email: string; app_metadata?: Record<string, unknown> },
  lookupError: null as null | { message: string },
  rpcResult: null as null | { data: unknown; error: null | { code: string } },
  calls: [] as string[],
  signOut: vi.fn(),
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  rpc: vi.fn(),
  getUserById: vi.fn(),
  updateUserById: vi.fn(),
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
    return {
      from: vi.fn(() => query),
      rpc: mocks.rpc,
      auth: { admin: { getUserById: mocks.getUserById, updateUserById: mocks.updateUserById } },
    };
  }),
}));

import { POST } from '@/app/api/auth/organizer-invite/accept/route';
import { RACEDECK_TERMS_VERSION } from '@/lib/legal/document-versions';

function request(email = 'new-organizer@example.test', acceptTerms: boolean | null = true) {
  const body = {
    email,
    token_hash: 'a'.repeat(40),
    type: 'invite',
    password: 'SafePass!123',
    confirm_password: 'SafePass!123',
    ...(acceptTerms === null ? {} : { accept_terms_of_service: acceptTerms }),
  };
  return new Request('http://localhost/api/auth/organizer-invite/accept', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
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
    mocks.user = { id: 'auth-organizer-id', email: 'new-organizer@example.test', app_metadata: { provider: 'email' } };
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
    mocks.getUserById.mockImplementation(async () => ({ data: { user: mocks.user }, error: null }));
    mocks.updateUserById.mockImplementation(async (_userId, attributes) => {
      mocks.calls.push('record-terms');
      mocks.user = { ...mocks.user!, app_metadata: attributes.app_metadata };
      return { data: { user: mocks.user }, error: null };
    });
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.verifyOtp.mockResolvedValue({ data: { user: mocks.user, session: {} }, error: null });
  });

  it('changes the password before atomic acceptance and only reports success after commit', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.calls).toEqual(['password', 'record-terms', 'accept-rpc']);
    expect(mocks.rpc).toHaveBeenCalledWith('accept_organizer_invitation', {
      p_invitation_id: '61c43bd8-9fcb-4e4c-8e04-7b43133ba29c',
      p_auth_user_id: 'auth-organizer-id',
      p_email: 'new-organizer@example.test',
    });
    const savedAcceptances = mocks.user?.app_metadata?.racedeck_legal_acceptances as Array<Record<string, unknown>>;
    expect(savedAcceptances).toHaveLength(1);
    expect(savedAcceptances[0]).toMatchObject({
      document: 'terms_of_service',
      version: RACEDECK_TERMS_VERSION,
      source: 'organizer_invitation_setup',
      invitation_id: '61c43bd8-9fcb-4e4c-8e04-7b43133ba29c',
    });
    expect(Date.parse(String(savedAcceptances[0].accepted_at))).not.toBeNaN();
    expect(savedAcceptances[0]).not.toHaveProperty('privacy_notice');
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it('keeps the verified session available when the atomic acceptance fails', async () => {
    mocks.rpcResult = { data: null, error: { code: '40001' } };
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.calls).toEqual(['password', 'record-terms', 'accept-rpc']);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('does not accept the invitation when Terms metadata cannot be persisted', async () => {
    mocks.updateUserById.mockImplementationOnce(async () => {
      mocks.calls.push('record-terms');
      return { data: { user: null }, error: { message: 'metadata write failed' } };
    });

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(mocks.calls).toEqual(['password', 'record-terms']);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('rejects a session for a different email before changing its password', async () => {
    const response = await POST(request('other@example.test'));
    expect(response.status).toBe(403);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([null, false])('requires separate affirmative Terms acceptance (%s)', async (accepted) => {
    const response = await POST(request('new-organizer@example.test', accepted));
    expect(response.status).toBe(400);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it('does not append a duplicate Terms record when retrying an accepted invitation', async () => {
    const priorAcceptance = {
      document: 'terms_of_service',
      version: RACEDECK_TERMS_VERSION,
      accepted_at: '2026-12-16T00:00:00.000Z',
      source: 'organizer_invitation_setup',
      invitation_id: '61c43bd8-9fcb-4e4c-8e04-7b43133ba29c',
    };
    mocks.invitation = {
      ...mocks.invitation,
      status: 'accepted',
      accepted_at: '2026-12-16T00:00:00.000Z',
    };
    mocks.user = {
      ...mocks.user!,
      app_metadata: { provider: 'email', racedeck_legal_acceptances: [priorAcceptance] },
    };

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.user?.app_metadata?.racedeck_legal_acceptances).toEqual([priorAcceptance]);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
});
