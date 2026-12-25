import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), rpc: vi.fn(), createBucket: vi.fn(), upload: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { POST } from '@/app/api/events/[eventId]/registration-uploads/route';

const eventId = '11111111-1111-4111-8111-111111111111';
const fieldId = '22222222-2222-4222-8222-222222222222';
const clientIp = '198.51.100.2';
const serviceSecret = 'local-test-service-secret';
const event = { id: eventId, registration_availability: 'open' };
const field = { id: fieldId, field_type: 'file_upload', section_key: 'additional', is_active: true };

const samples = {
  png: { type: 'image/png', name: 'race-card.png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]) },
  jpeg: { type: 'image/jpeg', name: 'photo.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]) },
  webp: { type: 'image/webp', name: 'art.webp', bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]) },
  pdf: { type: 'application/pdf', name: 'document.pdf', bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1]) },
};

let eventRow: typeof event | null;
let fieldRow: typeof field | null;

function request(file: { type: string; name: string; bytes: Uint8Array }, options: { ip?: string | null; field?: string } = {}) {
  const form = new FormData();
  form.set('field_id', options.field ?? fieldId);
  form.set('file', new Blob([file.bytes.slice().buffer as ArrayBuffer], { type: file.type }), file.name);
  return new Request(`http://localhost/api/events/${eventId}/registration-uploads`, {
    method: 'POST',
    headers: options.ip === null ? {} : { 'x-forwarded-for': `203.0.113.4, ${options.ip ?? clientIp}` },
    body: form,
  });
}

async function post(file: { type: string; name: string; bytes: Uint8Array }, options?: { ip?: string | null; field?: string }) {
  return POST(request(file, options), { params: { eventId } });
}

describe('public registration upload route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', serviceSecret);
    eventRow = event;
    fieldRow = field;
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.createBucket.mockResolvedValue({ data: null, error: { message: 'Bucket already exists' } });
    mocks.upload.mockResolvedValue({ data: { path: 'uploaded' }, error: null });
    mocks.createAdminClient.mockReturnValue({
      from: (table: string) => {
        const filters: Record<string, unknown> = {};
        const chain = {
          select: () => chain,
          eq: (key: string, value: unknown) => { filters[key] = value; return chain; },
          maybeSingle: async () => {
            if (table === 'events') return { data: filters.id === eventId || filters.slug ? eventRow : null, error: null };
            if (table === 'event_registration_fields') return { data: filters.id === fieldId && filters.event_id === eventId ? fieldRow : null, error: null };
            return { data: null, error: null };
          },
        };
        return chain;
      },
      rpc: mocks.rpc,
      storage: {
        createBucket: mocks.createBucket,
        from: () => ({ upload: mocks.upload }),
      },
    });
  });

  it.each([samples.png, samples.jpeg, samples.webp, samples.pdf])('accepts a valid $type upload and consumes quota before storage', async (sample) => {
    const response = await post(sample);
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ name: sample.name, size: sample.bytes.byteLength });
    expect(payload.path).toMatch(new RegExp(`^${eventId}/${fieldId}/`));
    expect(mocks.rpc).toHaveBeenCalledWith('consume_registration_upload_quota', {
      p_client_key: createHmac('sha256', serviceSecret).update(clientIp).digest('hex'),
      p_max_uploads: 30,
      p_window_seconds: 3600,
    });
    expect(mocks.upload).toHaveBeenCalledWith(payload.path, sample.bytes, { contentType: sample.type, upsert: false });
  });

  it.each([
    { label: 'unsupported MIME type', file: { type: 'text/plain', name: 'notes.txt', bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]) } },
    { label: 'MIME/signature mismatch', file: { type: 'image/png', name: 'fake.png', bytes: samples.pdf.bytes } },
    { label: 'unsupported filename extension', file: { type: 'application/pdf', name: 'fake.exe', bytes: samples.pdf.bytes } },
  ])('rejects $label before event, quota, or storage access', async ({ file }) => {
    const response = await post(file);
    expect(response.status).toBe(415);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('rejects a file over 10 MB before database and quota calls', async () => {
    const response = await post({ type: 'application/pdf', name: 'large.pdf', bytes: new Uint8Array(10 * 1024 * 1024 + 1) });
    expect(response.status).toBe(413);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects an unavailable event or a field that does not belong to it before quota use', async () => {
    eventRow = null;
    const unavailableEvent = await post(samples.png);
    expect(unavailableEvent.status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();

    eventRow = event;
    fieldRow = null;
    const unavailableField = await post(samples.png);
    expect(unavailableField.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects inactive or non-file-upload fields before quota use', async () => {
    fieldRow = { ...field, is_active: false };
    const inactive = await post(samples.png);
    expect(inactive.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();

    fieldRow = { ...field, field_type: 'text' };
    const wrongType = await post(samples.png);
    expect(wrongType.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns 429 when the quota RPC rejects the upload and does not access storage', async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    const response = await post(samples.png);
    expect(response.status).toBe(429);
    expect(mocks.createBucket).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('returns a safe 503 if client IP or quota service is unavailable', async () => {
    const missingIp = await post(samples.png, { ip: null });
    expect(missingIp.status).toBe(503);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000' } });
    const failedQuota = await post(samples.png);
    expect(failedQuota.status).toBe(503);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
