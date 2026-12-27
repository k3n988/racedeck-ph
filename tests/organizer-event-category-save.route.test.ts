import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireOrganizerPermission: vi.fn(),
  createClient: vi.fn(),
  categoryInsert: vi.fn(),
}));

vi.mock('@/lib/auth/organizer-access', () => ({ requireOrganizerPermission: mocks.requireOrganizerPermission }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));

import { POST } from '@/app/api/organizer/events/[eventId]/categories/route';

describe('organizer event category persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOrganizerPermission.mockResolvedValue({ membership: { organization_id: 'org-1' } });
    mocks.categoryInsert.mockImplementation((input: Record<string, unknown>) => ({
      select: () => ({ single: async () => ({ data: { id: 'category-1', ...input }, error: null }) }),
    }));
    mocks.createClient.mockResolvedValue({
      from: (table: string) => table === 'events'
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { event_date: '2027-02-02', registration_opens_at: null, registration_closes_at: null }, error: null }) }) }) }
        : {
            select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
            insert: mocks.categoryInsert,
          },
    });
  });

  it('persists general registration price and capacity with no distance', async () => {
    const response = await POST(new Request('http://localhost/api/organizer/events/event-1/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'General registration',
        category_group_name: null,
        distance_km: null,
        registration_fee: 450,
        early_bird_fee: null,
        early_bird_deadline: null,
        registration_opens_at: null,
        registration_closes_at: null,
        max_slots: 75,
        gun_start_time: null,
        cutoff_time: null,
        registration_availability: 'not_yet_open',
      }),
    }), { params: { eventId: 'event-1' } });

    expect(response).toBeDefined();
    if (!response) throw new Error('Category route did not return a response.');
    expect(response.status).toBe(201);
    expect(mocks.categoryInsert).toHaveBeenCalledWith(expect.objectContaining({
      event_id: 'event-1',
      name: 'General registration',
      distance_km: null,
      registration_fee: 450,
      max_slots: 75,
    }));
    await expect(response.json()).resolves.toEqual(expect.objectContaining({
      id: 'category-1',
      distance_km: null,
      registration_fee: 450,
      max_slots: 75,
    }));
  });
});
