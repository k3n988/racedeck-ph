import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), send: vi.fn(), isConfigured: vi.fn(), qr: vi.fn(), pdf: vi.fn(),
  banner: vi.fn(), renderHtml: vi.fn(), renderText: vi.fn(),
  from: vi.fn(), auditInsert: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/rbac', () => ({ requireInternalApiRoles: mocks.auth }));
vi.mock('@/lib/email/amazon-ses.service', () => ({ isAmazonSesConfigured: mocks.isConfigured, sendAmazonSesEmail: mocks.send }));
vi.mock('@/lib/email/email.service', () => ({ renderBody: mocks.renderHtml, renderPlainBody: mocks.renderText }));
vi.mock('@/lib/invoices/safe-event-banner', () => ({ loadSafeEventBannerDataUrl: mocks.banner }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mocks.from }) }));
vi.mock('qrcode', () => ({ default: { toDataURL: mocks.qr } }));
vi.mock('@react-pdf/renderer', () => ({ renderToBuffer: mocks.pdf }));
vi.mock('@/lib/invoices/registration-ticket-template', () => ({ RegistrationTicketTemplate: () => null }));
vi.mock('@/lib/certificates/certificate-template', () => ({ CertificateTemplate: () => null }));

import { POST } from '@/app/api/admin/email-delivery/test-send/route';

const event = { id: '123e4567-e89b-42d3-a456-426614174000', name: 'Sample Run', event_date: '2027-03-15', assembly_time: '05:00', start_time: null, venue: 'Bacolod City', banner_url: null, slug: 'sample-run' };

function request(body: Record<string, unknown>) {
  return new Request('http://localhost/api/admin/email-delivery/test-send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

describe('admin SES test-send route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('RACEDECK_SES_TEST_SEND_ENABLED', 'true');
    vi.stubEnv('SES_TEST_RECIPIENT_EMAIL', 'preview@example.test');
    mocks.auth.mockResolvedValue({ context: { user: { id: 'admin-user' }, internalRoles: ['admin'] } });
    mocks.isConfigured.mockReturnValue(true);
    mocks.send.mockResolvedValue({ messageId: 'ses-preview-id' });
    mocks.qr.mockResolvedValue('data:image/png;base64,cXJjb2Rl');
    mocks.pdf.mockResolvedValue(Buffer.from('%PDF test')); 
    mocks.banner.mockResolvedValue(null);
    mocks.renderHtml.mockReturnValue('<html>preview</html>');
    mocks.renderText.mockReturnValue('preview');
    mocks.from.mockImplementation((table: string) => {
      if (table === 'events') {
        const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn().mockResolvedValue({ data: event, error: null }) };
        return query;
      }
      if (table === 'race_categories') {
        const query = { select: vi.fn(() => query), eq: vi.fn(() => query), order: vi.fn(() => query), limit: vi.fn(() => query), maybeSingle: vi.fn().mockResolvedValue({ data: { name: '3K', registration_fee: 300 }, error: null }) };
        return query;
      }
      if (table === 'event_reminder_settings') {
        const query = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn().mockResolvedValue({ data: {
          id: '223e4567-e89b-42d3-a456-426614174000', event_id: event.id,
          reminder_key: 'organizer_event_reminder', instructions: 'Please review the organizer reminder details.',
        }, error: null }) };
        return query;
      }
      if (table === 'audit_logs') return { insert: mocks.auditInsert };
      throw new Error(`Unexpected table ${table}`);
    });
    mocks.auditInsert.mockResolvedValue({ error: null });
  });

  it('sends one confirmed preview only to the configured recipient with a clearly invalid sample ticket PDF', async () => {
    const response = await POST(request({ event_id: event.id, kind: 'registration_confirmed', confirmation: 'SEND ONE TEST EMAIL', to: 'attacker@example.test' }));
    if (!response) throw new Error('Expected the route to return a response');
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.sent).toBe(true);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const sent = mocks.send.mock.calls[0][0];
    expect(sent.to).toBe('preview@example.test');
    expect(sent.subject).toBe(`[TEST] Registration Confirmed – ${event.name}`);
    expect(sent.attachments.some((attachment: { filename: string }) => attachment.filename.includes('TEST-ticket'))).toBe(true);
    expect(sent.attachments.some((attachment: { filename: string }) => attachment.filename === 'registration-qr.png')).toBe(false);
    expect(mocks.auditInsert).toHaveBeenCalledTimes(1);
  });

  it('does not send unless the explicit test-send gate and confirmation are present', async () => {
    vi.stubEnv('RACEDECK_SES_TEST_SEND_ENABLED', 'false');
    const response = await POST(request({ event_id: event.id, kind: 'registration_confirmed', confirmation: 'SEND ONE TEST EMAIL' }));
    if (!response) throw new Error('Expected the route to return a response');
    expect(response.status).toBe(503);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('does not depend on production email-suppression migrations for the dedicated one-off SES test recipient', async () => {
    const response = await POST(request({ event_id: event.id, kind: 'registration_pending', confirmation: 'SEND ONE TEST EMAIL' }));
    if (!response) throw new Error('Expected the route to return a response');
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('sends exactly one preview of the selected organizer reminder to the dedicated test recipient', async () => {
    const response = await POST(request({
      event_id: event.id, kind: 'reminder', reminder_id: '223e4567-e89b-42d3-a456-426614174000',
      confirmation: 'SEND ONE TEST EMAIL',
    }));
    if (!response) throw new Error('Expected the route to return a response');
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0].to).toBe('preview@example.test');
    expect(mocks.send.mock.calls[0][0].subject).toBe(`[TEST] Reminder: ${event.name}`);
    expect(mocks.auditInsert.mock.calls[0][0].new_values.kind).toBe('reminder');
  });

  it('sends an e-certificate preview with a synthetic PDF attachment only', async () => {
    const response = await POST(request({ event_id: event.id, kind: 'certificate', confirmation: 'SEND ONE TEST EMAIL' }));
    if (!response) throw new Error('Expected the route to return a response');
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0].attachments).toHaveLength(1);
    expect(mocks.send.mock.calls[0][0].attachments[0].filename).toContain('TEST-certificate');
    expect(mocks.auditInsert.mock.calls[0][0].new_values.kind).toBe('certificate');
  });
});
