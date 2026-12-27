import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  context: { user: { id: 'admin-1' }, internalRoles: ['admin'] as string[] },
  rpc: vi.fn(),
  inviteUserByEmail: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({ requireInternalRoleManagement: vi.fn(async () => mocks.context) }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({ rpc: mocks.rpc, auth: { admin: { inviteUserByEmail: mocks.inviteUserByEmail } } })),
}));

import { POST } from '@/app/api/admin/roles-permissions/assignments/route';

function request(body: unknown) {
  return new Request('https://racedeck-ph.vercel.app/api/admin/roles-permissions/assignments', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

describe('admin role assignment route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.context = { user: { id: 'admin-1' }, internalRoles: ['admin'] };
    mocks.rpc.mockImplementation(async (name: string) => name === 'lookup_internal_user_id_by_email'
      ? { data: 'staff-1', error: null }
      : { data: null, error: null });
    mocks.inviteUserByEmail.mockResolvedValue({ data: { user: { id: 'invited-1' } }, error: null });
  });

  it('looks up an existing account directly and grants requested roles', async () => {
    const response = await POST(request({ email: 'Staff@Example.com', roles: ['finance'] }));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'lookup_internal_user_id_by_email', { p_email: 'staff@example.com' });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'grant_internal_user_roles', {
      p_user_id: 'staff-1', p_roles: ['finance'], p_actor_user_id: 'admin-1',
    });
    expect(mocks.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('requires super admin authorization before granting the super admin role', async () => {
    const response = await POST(request({ email: 'Staff@example.com', roles: ['super_admin'] }));
    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('invites only when the direct email lookup finds no account', async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === 'lookup_internal_user_id_by_email'
      ? { data: null, error: null }
      : { data: null, error: null });
    const response = await POST(request({ email: 'NewStaff@example.com', roles: ['support'] }));
    expect(response.status).toBe(201);
    expect(mocks.inviteUserByEmail).toHaveBeenCalledWith('newstaff@example.com', expect.objectContaining({ redirectTo: expect.stringContaining('/auth/callback') }));
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'grant_internal_user_roles', {
      p_user_id: 'invited-1', p_roles: ['support'], p_actor_user_id: 'admin-1',
    });
  });

  it('does not invite or grant roles when lookup fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error('lookup unavailable') });
    const response = await POST(request({ email: 'Staff@example.com', roles: ['finance'] }));
    expect(response.status).toBe(503);
    expect(mocks.inviteUserByEmail).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});
