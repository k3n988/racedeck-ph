import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  context: null as null | { user: { id: string }; memberships: Array<{ organization_id: string; is_active: boolean }> },
  rpc: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  gte: vi.fn(),
}));

vi.mock('@/lib/auth/permissions', () => ({ loadAuthContext: vi.fn(async () => mocks.context) }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    rpc: mocks.rpc,
    from: vi.fn(() => ({ select: mocks.select })),
  })),
}));

import { GET, POST } from '@/app/api/organizer/team-presence/route';

const url = 'http://localhost/api/organizer/team-presence?organization_id=org-1';

describe('organizer team presence route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.context = { user: { id: 'user-1' }, memberships: [{ organization_id: 'org-1', is_active: true }] };
    mocks.rpc.mockResolvedValue({ error: null });
    mocks.gte.mockResolvedValue({ data: [{ user_id: 'user-1' }, { user_id: 'user-2' }], error: null });
    mocks.eq.mockReturnValue({ gte: mocks.gte });
    mocks.select.mockReturnValue({ eq: mocks.eq });
  });

  it('requires authentication before writing a heartbeat', async () => {
    mocks.context = null;
    const response = await POST(new Request(url, { method: 'POST' }));
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects cross-organization membership before reading presence', async () => {
    mocks.context = { user: { id: 'user-1' }, memberships: [{ organization_id: 'org-other', is_active: true }] };
    const response = await GET(new Request(url));
    expect(response.status).toBe(403);
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it('rejects inactive membership before reading presence', async () => {
    mocks.context = { user: { id: 'user-1' }, memberships: [{ organization_id: 'org-1', is_active: false }] };
    const response = await GET(new Request(url));
    expect(response.status).toBe(403);
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it('records only the authenticated user in their active organization', async () => {
    const response = await POST(new Request(url, { method: 'POST' }));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('heartbeat_organization_member_presence', {
      p_organization_id: 'org-1',
      p_user_id: 'user-1',
    });
  });

  it('returns only users whose heartbeat is inside the online window for the active organization', async () => {
    const response = await GET(new Request(url));
    expect(response.status).toBe(200);
    expect(mocks.eq).toHaveBeenCalledWith('organization_id', 'org-1');
    expect(mocks.gte).toHaveBeenCalledWith('last_seen_at', expect.any(String));
    await expect(response.json()).resolves.toEqual({ onlineUserIds: ['user-1', 'user-2'] });
  });
});
