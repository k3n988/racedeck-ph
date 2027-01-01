import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  context: { user: { id: 'owner-1', email: 'owner@example.com' }, memberships: [{ organization_id: 'org-1', role: 'owner' }] as Array<{ organization_id: string; role: string }> },
  member: { id: 'member-1', user_id: 'staff-1', role: 'event_manager', is_active: true } as null | { id: string; user_id: string; role: string; is_active: boolean },
  memberError: null as null | { code: string },
  authUser: { email: 'staff@example.com', invited_at: '2026-12-01T00:00:00.000Z', last_sign_in_at: null } as null | { email: string; invited_at: string | null; last_sign_in_at: string | null },
  signInWithOtp: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('@/lib/auth/permissions', () => ({ loadAuthContext: vi.fn(async () => mocks.context) }));
vi.mock('@/lib/audit/organization-audit', () => ({ tryWriteOrganizationAudit: mocks.audit }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn(() => {
      const query: Record<string, unknown> = {};
      query.select = vi.fn(() => query);
      query.eq = vi.fn(() => query);
      query.maybeSingle = vi.fn(async () => ({ data: mocks.member, error: mocks.memberError }));
      return query;
    }),
    auth: { admin: { getUserById: vi.fn(async () => ({ data: { user: mocks.authUser }, error: null })) } },
  })),
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ auth: { signInWithOtp: mocks.signInWithOtp } })),
}));

import { POST } from '@/app/api/organizer/team-members/[memberId]/resend/route';

function request() {
  return new Request('https://racedeck-ph.vercel.app/api/organizer/team-members/member-1/resend', { method: 'POST' });
}

describe('organizer staff invitation resend route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.context = { user: { id: 'owner-1', email: 'owner@example.com' }, memberships: [{ organization_id: 'org-1', role: 'owner' }] };
    mocks.member = { id: 'member-1', user_id: 'staff-1', role: 'event_manager', is_active: true };
    mocks.memberError = null;
    mocks.authUser = { email: 'staff@example.com', invited_at: '2026-12-01T00:00:00.000Z', last_sign_in_at: null };
    mocks.signInWithOtp.mockResolvedValue({ error: null });
  });

  it('resends a secure setup link only for a pending staff invitation', async () => {
    const response = await POST(request(), { params: { memberId: '11111111-1111-4111-8111-111111111111' } });
    expect(response.status).toBe(200);
    expect(mocks.signInWithOtp).toHaveBeenCalledWith(expect.objectContaining({
      email: 'staff@example.com',
      options: expect.objectContaining({ shouldCreateUser: false, emailRedirectTo: expect.stringContaining('/organizer/staff-invite/accept') }),
    }));
    expect(mocks.audit).toHaveBeenCalledOnce();
  });

  it('does not send another email after the invitation has been accepted', async () => {
    mocks.authUser = { email: 'staff@example.com', invited_at: '2026-12-01T00:00:00.000Z', last_sign_in_at: '2026-12-02T00:00:00.000Z' };
    const response = await POST(request(), { params: { memberId: '11111111-1111-4111-8111-111111111111' } });
    expect(response.status).toBe(409);
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  });

  it('restricts resend to the organizer owner', async () => {
    mocks.context.memberships[0].role = 'event_manager';
    const response = await POST(request(), { params: { memberId: '11111111-1111-4111-8111-111111111111' } });
    expect(response.status).toBe(403);
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  });
});
