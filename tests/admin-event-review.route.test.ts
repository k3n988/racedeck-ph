import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ loadAuthContext: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/auth/permissions', () => ({ loadAuthContext: mocks.loadAuthContext }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc: mocks.rpc })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { POST } from '@/app/api/admin/events/[eventId]/review/route';

const eventId = 'f9fbe04b-3f09-4c17-8fe6-b64f61f29ee9';
function request(body: unknown) {
  return new Request('http://localhost/api/admin/events/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('admin event review endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAuthContext.mockResolvedValue({ user: { id: 'admin-user' }, internalRoles: ['super_admin'] });
    mocks.rpc.mockResolvedValue({ data: 'approved', error: null });
  });

  it('rejects unauthenticated requests before the review RPC', async () => {
    mocks.loadAuthContext.mockResolvedValue(null);
    const response = await POST(request({ decision: 'approved' }), { params: { eventId } });
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects malformed event ids before the review RPC', async () => {
    const response = await POST(request({ decision: 'approved' }), { params: { eventId: 'not-a-uuid' } });
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(['needs_changes', 'rejected'])('requires non-whitespace feedback for %s', async (decision) => {
    const response = await POST(request({ decision, feedback: '   ' }), { params: { eventId } });
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('calls the review RPC for an authorized valid decision', async () => {
    const response = await POST(request({ decision: 'approved' }), { params: { eventId } });
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('review_event', {
      p_event_id: eventId,
      p_decision: 'approved',
      p_feedback: undefined,
    });
  });
});
