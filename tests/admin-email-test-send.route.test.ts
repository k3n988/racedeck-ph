import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), send: vi.fn(), isConfigured: vi.fn(), qr: vi.fn(), pdf: vi.fn(),
  banner: vi.fn(), renderHtml: vi.fn(), renderText: vi.fn(), reminderPreview: vi.fn(),
  from: vi.fn(), auditInsert: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/rbac', () => ({ requireInternalApiRoles: mocks.auth }));
vi.mock('@/lib/email/amazon-ses.service', () => ({ isAmazonSesConfigured: mocks.isConfigured, sendAmazonSesEmail: mocks.send }));
vi.mock('@/lib/email/email.service', () => ({
  renderBody: mocks.renderHtml,
  renderPlainBody: mocks.renderText,
  renderCertificateReadyPlainBody: (participantName: unknown, eventName: unknown) => `Hi ${String(participantName)},\n\nCongratulations! Your certificate for ${String(eventName)} is ready. Your certificate is attached to this email.\n\nThank you for being part of the event.\n\nBest regards,\nRaceDeck PH`,
}));
vi.mock('@/lib/email/admin-event-reminder-preview', () => ({ loadAdminEventReminderPreview: mocks.reminderPreview }));
vi.mock('@/lib/invoices/safe-event-banner', () => ({ loadSafeEventBannerDataUrl: mocks.banner }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mocks.from }) }));
vi.mock('qrcode', () => ({ default: { toDataURL: mocks.qr } }));
vi.mock('@react-pdf/renderer', () => ({ renderToBuffer: mocks.pdf }));
vi.mock('@/lib/invoices/registration-ticket-template', () => ({ RegistrationTicketTemplate: () => null }));
vi.mock('@/lib/certificates/certificate-template', () => ({ CertificateTemplate: () => null }));

import { POST } from '@/app/api/admin/email-delivery/test-send/route';

const event = {
  id: '123e4567-e89b-42d3-a456-426614174000', organization_id: '223e4567-e89b-42d3-a456-426614174000',
  name: 'Sample Run', event_date: '2027-03-15', assembly_time: '05:00', start_time: null,
  venue: 'Bacolod City', banner_url: null, slug: 'sample-run', logo_url: null,
  banner_position_x: 50, banner_position_y: 50, banner_zoom: 1,
};
const templateId = '323e4567-e89b-42d3-a456-426614174000';
const sampleCustomArt = 'https://supabase.example.test/storage/v1/object/public/certificates/sample.png';
const savedTemplate = {
  name: 'Organizer Certificate', certificate_title: 'Finisher Certificate', version: 2,
  background_asset_reference: 'https://supabase.example.test/storage/v1/object/public/certificates/default.png',
  event_logo_reference: null, organizer_logo_reference: null, signature_image_reference: null,
  signatory_name: null, signatory_position: null, certificate_message: null,
};

let certificateSettings: Record<string, unknown> | null;
let certificateTemplate: typeof savedTemplate | null;
let recentTestCount: number;

function query(result: { data: unknown; error: unknown; count?: number | null }) {
  const promise = Promise.resolve(result);
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order', 'limit', 'in', 'or', 'range']) {
    builder[method] = vi.fn(() => builder);
  }
  builder.maybeSingle = vi.fn(() => Promise.resolve(result));
  builder.single = vi.fn(() => Promise.resolve(result));
  builder.insert = vi.fn(() => builder);
  builder.gte = vi.fn(() => builder);
  builder.then = promise.then.bind(promise);
  return builder;
}

function request(body: Record<string, unknown>) {
  return new Request('http://localhost/api/admin/email-delivery/test-send', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

async function post(body: Record<string, unknown>) {
  const response = await POST(request({ event_id: event.id, sample_participant_name: 'Alex Runner', confirmation: 'SEND ONE TEST EMAIL', ...body }));
  if (!response) throw new Error('Expected the route to return a response');
  return { response, body: await response.json() };
}

describe('admin SES test-send route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://supabase.example.test');
    vi.stubEnv('RACEDECK_SES_TEST_SEND_ENABLED', 'true');
    vi.stubEnv('SES_TEST_RECIPIENT_EMAIL', 'preview@example.test');
    certificateSettings = null;
    certificateTemplate = savedTemplate;
    recentTestCount = 0;
    mocks.auth.mockResolvedValue({ context: { user: { id: 'admin-user' }, internalRoles: ['admin'] } });
    mocks.isConfigured.mockReturnValue(true);
    mocks.send.mockResolvedValue({ messageId: 'ses-preview-id' });
    mocks.qr.mockResolvedValue('data:image/png;base64,cXJjb2Rl');
    mocks.pdf.mockResolvedValue(Buffer.from('%PDF test'));
    mocks.banner.mockResolvedValue(null);
    mocks.renderHtml.mockReturnValue('<html>preview</html>');
    mocks.renderText.mockReturnValue('preview');
    mocks.reminderPreview.mockImplementation(({ daysBefore }: { daysBefore: number }) => Promise.resolve({
      from: 'RaceDeck PH <notifications@racedeck.e-ternalsolutions.com>',
      subject: daysBefore === 7 ? '7 Days to Go! Sample Run' : daysBefore === 3 ? '3 Days to Go! Sample Run' : 'Race Day Is Tomorrow! Sample Run',
      text: `Dear Alex Runner,\n\n${daysBefore === 7 ? 'Only 7 days to go until Sample Run! We hope you are ready.' : daysBefore === 3 ? 'Race day is just 3 days away! Review your event details and finalize your plans.' : 'Race day is tomorrow! Please review your event details before heading out.'}\n\nEvent: Sample Run\nDate: March 15, 2027\nVenue: Bacolod City\nRace Category: 3K\nGun Start: 5:30 AM\n\nEvent Details:\nhttps://racedeck.ph/events/sample-run\n\nBest regards,\n\nRaceDeck PH\nOn behalf of Sample Organizer`,
      contentType: 'text/plain', participantName: 'Alex Runner', eventDate: 'March 15, 2027',
    }));
    mocks.auditInsert.mockResolvedValue({ error: null });
    mocks.from.mockImplementation((table: string) => {
      if (table === 'events') return query({ data: event, error: null });
      if (table === 'race_categories') return query({ data: { name: '3K', registration_fee: 300 }, error: null });
      if (table === 'organizations') return query({ data: { name: 'Sample Organizer', contact_email: null, contact_phone: null }, error: null });
      if (table === 'event_content_pages' || table === 'race_kit_configs' || table === 'event_reminder_settings' || table === 'event_schedules') return query({ data: [], error: null });
      if (table === 'event_certificate_settings') return query({ data: certificateSettings, error: null });
      if (table === 'certificate_templates') return query({ data: certificateTemplate, error: null });
      if (table === 'audit_logs') {
        const builder = query({ data: null, error: null, count: recentTestCount });
        builder.insert = mocks.auditInsert;
        return builder;
      }
      if (table === 'email_messages') return query({ data: { id: '423e4567-e89b-42d3-a456-426614174000' }, error: null });
      throw new Error(`Unexpected table ${table}`);
    });
  });

  it('sends a confirmed preview only to the configured recipient with an invalid sample ticket PDF', async () => {
    const { response, body } = await post({ kind: 'registration_confirmed', to: 'attacker@example.test' });
    expect(response.status).toBe(200);
    expect(body.sent).toBe(true);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const sent = mocks.send.mock.calls[0][0];
    expect(sent.to).toBe('preview@example.test');
    expect(sent.subject).toMatch(new RegExp(`^\\[TEST [A-F0-9]{8}\\] Registration Confirmed .*${event.name}$`));
    expect(sent.attachments.some((attachment: { filename: string; content_id?: string }) => attachment.filename === 'racedecklogo.png' && attachment.content_id === 'racedeck-logo')).toBe(true);
    expect(sent.attachments.some((attachment: { filename: string }) => attachment.filename.includes('TEST-ticket'))).toBe(true);
    expect(sent.attachments.some((attachment: { filename: string }) => attachment.filename === 'registration-qr.png')).toBe(false);
    expect(mocks.auditInsert).toHaveBeenCalledTimes(2);
    expect(mocks.auditInsert.mock.calls[0][0].action).toBe('ses_test_email_attempted');
    expect(mocks.auditInsert.mock.calls[1][0].action).toBe('ses_test_email_sent');
  });

  it('blocks sends unless the explicit test-send gate is enabled', async () => {
    vi.stubEnv('RACEDECK_SES_TEST_SEND_ENABLED', 'false');
    const { response } = await post({ kind: 'registration_confirmed' });
    expect(response.status).toBe(503);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('uses only the server-configured test inbox and refuses sends beyond the hourly limit', async () => {
    const configuredRecipient = await post({ kind: 'registration_confirmed', test_recipient_email: 'attacker@example.test' });
    expect(configuredRecipient.response.status).toBe(200);
    expect(mocks.send.mock.calls[0][0].to).toBe('preview@example.test');

    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ context: { user: { id: 'admin-user' }, internalRoles: ['admin'] } });
    mocks.isConfigured.mockReturnValue(true);
    vi.stubEnv('SES_TEST_RECIPIENT_EMAIL', '');
    const noConfiguredInbox = await post({ kind: 'reminder', reminder_days_before: 7 });
    expect(noConfiguredInbox.response.status).toBe(503);
    expect(mocks.send).not.toHaveBeenCalled();

    vi.stubEnv('SES_TEST_RECIPIENT_EMAIL', 'preview@example.test');
    mocks.from.mockImplementation((table: string) => {
      if (table === 'events') return query({ data: event, error: null });
      if (table === 'race_categories') return query({ data: { name: '3K', registration_fee: 300 }, error: null });
      if (table === 'audit_logs') return query({ data: null, error: null, count: recentTestCount });
      throw new Error(`Unexpected table ${table}`);
    });
    recentTestCount = 5;
    const limited = await post({ kind: 'reminder', reminder_days_before: 7 });
    expect(limited.response.status).toBe(429);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each([7, 3, 1])('sends the %s-day reminder with the shared sender and renderer only to the configured test inbox', async (daysBefore) => {
    const { response } = await post({ kind: 'reminder', reminder_days_before: daysBefore });
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.reminderPreview).toHaveBeenCalledWith({ eventId: event.id, daysBefore, participantName: 'Alex Runner' });
    expect(mocks.send.mock.calls[0][0]).toMatchObject({
      to: 'preview@example.test', fromEmail: 'notifications@racedeck.e-ternalsolutions.com',
      subject: daysBefore === 7 ? '7 Days to Go! Sample Run' : daysBefore === 3 ? '3 Days to Go! Sample Run' : 'Race Day Is Tomorrow! Sample Run',
      text: expect.stringContaining(daysBefore === 7 ? 'Only 7 days' : daysBefore === 3 ? 'just 3 days' : 'Race day is tomorrow'),
      html: undefined,
    });
    expect(mocks.send.mock.calls[0][0].subject).not.toContain('[TEST');
    expect(mocks.from).toHaveBeenCalledWith('email_messages');
    expect(mocks.auditInsert.mock.calls[0][0].new_values.kind).toBe('reminder');
  });

  it('includes the official inline logo in the pending payment preview email', async () => {
    const { response } = await post({ kind: 'registration_pending' });
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0].attachments.some((attachment: { filename: string; content_id?: string }) => attachment.filename === 'racedecklogo.png' && attachment.content_id === 'racedeck-logo')).toBe(true);
  });

  it('sends the public certificate sample image with the plain default message without issuing a certificate', async () => {
    const { response } = await post({ kind: 'certificate_default' });
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const sent = mocks.send.mock.calls[0][0];
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0]).toMatchObject({ filename: 'RaceDeck-TEST-certificate.png', content_type: 'image/png' });
    expect(sent.attachments[0].content).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(sent.attachments[0].content.length).toBeGreaterThan(100);
    expect(sent.text).toBe('Hi RaceDeck Email Preview,\n\nCongratulations! Your certificate for Sample Run is ready. Your certificate is attached to this email.\n\nThank you for being part of the event.\n\nBest regards,\nRaceDeck PH');
    expect(Buffer.from(sent.attachments[0].content, 'base64')).toEqual(readFileSync('public/Test_certificate.png'));
    expect(sent.html).toBeUndefined();
    expect(mocks.pdf).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalledWith('certificates');
    expect(mocks.auditInsert.mock.calls[0][0].new_values.kind).toBe('certificate_default');
  });

  it('keeps the public sample image and plain body with a saved default template', async () => {
    certificateSettings = {
      template_id: templateId, certificate_title: 'Race Finisher', certificate_type: 'completion',
      event_logo_reference: null, organizer_logo_reference: null, signature_image_reference: null,
      signatory_name: null, signatory_position: null, certificate_message: null,
      sponsor_logo_config: [{ key: 'racedeck_certificate_layout', template_mode: 'default' }],
    };
    const { response } = await post({ kind: 'certificate_default' });
    expect(response.status).toBe(200);
    const sent = mocks.send.mock.calls[0][0];
    expect(sent.text).toContain('Hi RaceDeck Email Preview,');
    expect(sent.html).toBeUndefined();
    expect(sent.attachments[0].filename).toBe('RaceDeck-TEST-certificate.png');
  });

  it('uses the same plain message and public sample image for a custom certificate preview', async () => {
    certificateSettings = {
      template_id: templateId, certificate_title: null, certificate_type: 'participation',
      event_logo_reference: null, organizer_logo_reference: null, signature_image_reference: null,
      signatory_name: null, signatory_position: null, certificate_message: null,
      sponsor_logo_config: [{ key: 'racedeck_certificate_layout', template_mode: 'custom', custom_template_reference: sampleCustomArt }],
    };
    const { response } = await post({ kind: 'certificate_custom' });
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0].attachments).toHaveLength(1);
    expect(mocks.send.mock.calls[0][0].attachments[0]).toMatchObject({
      filename: 'RaceDeck-TEST-certificate.png', content_type: 'image/png',
    });
    expect(mocks.send.mock.calls[0][0].html).toBeUndefined();
    expect(mocks.auditInsert.mock.calls[0][0].new_values.kind).toBe('certificate_custom');
    expect(mocks.from).not.toHaveBeenCalledWith('certificates');
  });

  it('requires the saved production mode and custom artwork before sending a custom preview', async () => {
    certificateSettings = {
      template_id: templateId,
      sponsor_logo_config: [{ key: 'racedeck_certificate_layout', template_mode: 'custom' }],
    };
    const { response } = await post({ kind: 'certificate_custom' });
    expect(response.status).toBe(409);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('does not preview the default template while the saved production certificate is in custom mode', async () => {
    certificateSettings = {
      template_id: templateId,
      sponsor_logo_config: [{ key: 'racedeck_certificate_layout', template_mode: 'custom', custom_template_reference: sampleCustomArt }],
    };
    const { response } = await post({ kind: 'certificate_default' });
    expect(response.status).toBe(409);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
