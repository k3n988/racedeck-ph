import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireOrganizerPermission: vi.fn() }));
vi.mock('@/lib/auth/organizer-access', () => ({
  requireOrganizerPermission: mocks.requireOrganizerPermission,
  errorResponse: vi.fn(() => Response.json({ error: 'Unexpected storage access' }, { status: 500 })),
}));

import { POST } from '@/app/api/organizer/events/[eventId]/assets/route';

const params = { params: { eventId: 'event-1' } };
function uploadRequest(url: string, kind: string) {
  const form = new FormData();
  form.set('kind', kind);
  form.set('file', new Blob(['synthetic image bytes'], { type: 'image/png' }), 'logo.png');
  return new Request(url, { method: 'POST', body: form });
}

describe('organizer event asset upload permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOrganizerPermission.mockResolvedValue({
      response: Response.json({ error: 'Permission required' }, { status: 403 }),
    });
  });

  it('rejects a missing upload kind without parsing the multipart body or checking permissions', async () => {
    const request = uploadRequest('http://localhost/api/organizer/events/event-1/assets', 'certificate_original');
    const parseBody = vi.spyOn(request, 'formData');
    const response = await POST(request, params);

    expect(response!.status).toBe(400);
    expect(parseBody).not.toHaveBeenCalled();
    expect(mocks.requireOrganizerPermission).not.toHaveBeenCalled();
  });

  it('blocks unauthorized certificate uploads before parsing the multipart body', async () => {
    const request = uploadRequest('http://localhost/api/organizer/events/event-1/assets?kind=certificate_original', 'certificate_original');
    const parseBody = vi.spyOn(request, 'formData');
    const response = await POST(request, params);

    expect(response!.status).toBe(403);
    expect(parseBody).not.toHaveBeenCalled();
    expect(mocks.requireOrganizerPermission).toHaveBeenCalledWith('manage_certificates', 'event-1');
  });

  it('rejects a multipart kind that differs from the authorized query kind before database or storage access', async () => {
    mocks.requireOrganizerPermission.mockResolvedValue({ context: {} });
    const response = await POST(uploadRequest('http://localhost/api/organizer/events/event-1/assets?kind=logo', 'certificate_original'), params);

    expect(response!.status).toBe(400);
    expect(mocks.requireOrganizerPermission).toHaveBeenCalledWith('edit_events', 'event-1');
  });
});
