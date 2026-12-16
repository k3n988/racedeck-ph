import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  context: null as null | { user: { id: string } },
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock('@/lib/auth/permissions', () => ({ loadAuthContext: vi.fn(async () => mocks.context) }));
vi.mock('@/lib/auth/organizer-onboarding', () => ({ syncOrganizerOnboardingStatus: vi.fn(async () => true) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ from: vi.fn(() => ({ update: mocks.update })) })),
}));

import { PATCH } from '@/app/api/organizer/account/profile/route';

function request(body: unknown) {
  return new Request('http://localhost/api/organizer/account/profile', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('organizer account profile route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.context = { user: { id: 'signed-in-user' } };
    mocks.maybeSingle.mockResolvedValue({ data: { first_name: 'Ava', last_name: 'Runner', mobile: '+639171234567' }, error: null });
    mocks.select.mockReturnValue({ maybeSingle: mocks.maybeSingle });
    mocks.eq.mockReturnValue({ select: mocks.select });
    mocks.update.mockReturnValue({ eq: mocks.eq });
  });

  it('requires an authenticated user', async () => {
    mocks.context = null;
    const response = await PATCH(request({ first_name: 'Ava', last_name: 'Runner' }));
    expect(response.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('updates only the signed-in profile and returns the saved fields', async () => {
    const response = await PATCH(request({ first_name: ' Ava ', last_name: 'Runner', mobile: '+639171234567' }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Ava', last_name: 'Runner', mobile: '+639171234567' }));
    expect(mocks.eq).toHaveBeenCalledWith('id', 'signed-in-user');
  });

  it('rejects attempts to update identifiers or access fields', async () => {
    const response = await PATCH(request({ first_name: 'Ava', last_name: 'Runner', id: 'other-user', role: 'owner' }));
    expect(response.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('rejects malformed phone numbers before the database write', async () => {
    const response = await PATCH(request({ first_name: 'Ava', last_name: 'Runner', mobile: 'not a phone' }));
    expect(response.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
