import { describe, expect, it } from 'vitest';
import { renderBody, renderCertificateReadyPlainBody, renderPlainBody } from '@/lib/email/email.service';

function email(type: string, snapshot: Record<string, unknown>, renderedBodyReference: string | null = null) {
  return {
    id: 'email-test', recipient_email: 'runner@example.test', recipient_user_id: null,
    organization_id: null, event_id: null, registration_id: null, payment_id: null,
    receipt_id: null, invoice_id: null, announcement_id: null, reminder_setting_id: null,
    email_type: type, template_id: null, template_version: 1, template_snapshot: snapshot,
    subject: 'RaceDeck test email', rendered_body_reference: renderedBodyReference, provider_message_id: null,
    queued_at: new Date().toISOString(), sent_at: null, delivered_at: null, status: 'queued',
    failure_reason: null, retry_count: 0, idempotency_key: 'email-test-key', provider_metadata: {},
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(), next_attempt_at: null,
  } as Parameters<typeof renderBody>[0];
}

describe('transactional email templates', () => {
  it('renders certificate mail as a personalized plain-text attachment message', () => {
    const message = email('certificate_ready', {
      type: 'certificate_ready', participant_name: 'Alex Runner', event_name: 'City Run',
      download_url: 'https://example.test/certificates/token', category_name: '5K',
    });
    const text = renderPlainBody(message);

    expect(text).toBe(renderCertificateReadyPlainBody('Alex Runner', 'City Run'));
    expect(text).toContain('Hi Alex Runner,');
    expect(text).toContain('Your certificate for City Run is ready. Your certificate is attached to this email.');
    expect(text).not.toContain('https://');
    expect(text).not.toContain('Category:');
  });

  it('uses safe defaults when certificate recipient or event details are missing', () => {
    expect(renderCertificateReadyPlainBody(null, '')).toContain('Hi Participant,');
    expect(renderCertificateReadyPlainBody(null, '')).toContain('certificate for your event');
  });

  it('keeps event reminders in the shared plain-text rendering without HTML decoration', () => {
    const reminder = 'Dear Alex Runner,\n\nPlease review your event details.\n\nEvent: City Run\nDate: March 15, 2027';
    const message = email('race_reminder', { type: 'event_reminder', rendered_text: reminder });
    expect(renderPlainBody(message)).toBe(reminder);
  });

  it('renders a pending registration summary with a payment link but no QR ticket', () => {
    const message = email('registration_pending_payment', {
      type: 'registration_pending', body: 'Registration received.', participant_name: 'Alex Runner',
      registration_reference: 'REG-2026-123456', category_name: '5K', event_name: 'City Run',
      event_date: 'March 15, 2027', registration_status: 'Pending', payment_link: 'https://checkout.example.test/session',
      payment_deadline: '2027-03-01T08:00:00.000Z',
      payment_breakdown: { registration_fee: 'PHP 500.00', administration_fee: 'PHP 30.00', total: 'PHP 530.00' },
    });
    const html = renderBody(message);
    const text = renderPlainBody(message);
    expect(html).toContain('<img src="cid:racedeck-logo"');
    expect(html).not.toContain('>R</span>');
    expect(html).toContain('Dear Alex Runner,');
    expect(html).toContain('Thank you for registering for');
    expect(html).toContain('Unpaid registrations may be automatically cancelled after the specified deadline.');
    expect(html).toContain('Payment status: Pending');
    expect(html).toContain('RaceDeck administration fee');
    expect(html).toContain('Total payable');
    expect(html).not.toContain('Total paid');
    expect(html).toContain('Continue to payment');
    expect(html).not.toContain('cid:registration-qr');
    expect(text).toContain('REG-2026-123456');
    expect(text).toContain('Dear Alex Runner,');
    expect(text).toContain('Unpaid registrations may be automatically cancelled after the specified deadline.');
    expect(text).toContain('https://checkout.example.test/session');
  });

  it('renders confirmation details and payment breakdown in both formats', () => {
    const message = email('registration_confirmed', {
      type: 'registration_confirmed', body: 'Your registration is confirmed.', participant_name: 'Alex Runner',
      registration_reference: 'REG-2026-654321', category_name: '10K', registration_status: 'Confirmed',
      event_name: 'City Run', banner_url: 'https://assets.example.test/city-run-banner.jpg',
      banner_position_x: 82, banner_position_y: 34, banner_zoom: 1.2,
      payment_breakdown: { registration_fee: 'PHP 900.00', administration_fee: 'PHP 30.00', total: 'PHP 930.00' },
    }, 'data:image/png;base64,AAAA');
    const html = renderBody(message);
    expect(html).toContain('<img src="cid:racedeck-logo"');
    expect(html).not.toContain('>R</span>');
    expect(html).toContain('RaceDeck administration fee');
    expect(html).toContain('Total paid');
    expect(html).toContain('table-layout:fixed;border-collapse:collapse');
    expect(html).toContain('<colgroup><col /><col width="150" /></colgroup>');
    expect(html).toContain('width="150" align="right" style="width:150px;padding:3px 0;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">PHP 900.00');
    expect(html).toContain('width="150" align="right" style="width:150px;padding:3px 0;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">PHP 30.00');
    expect(html).toContain('align="left" style="padding:3px 12px 3px 0;color:#64748b;text-align:left">RaceDeck administration fee');
    expect(html).not.toContain('border-collapse:collapse;border-top:1px solid #e2e8f0');
    expect(html).not.toContain('cid:registration-qr');
    expect(html).not.toContain('Your registration QR code');
    expect(html).toContain('Dear Alex Runner,');
    expect(html).toContain('Your registration for <strong>City Run</strong> is officially confirmed!');
    expect(html).toContain('Your QR registration ticket is attached to this email.');
    expect(html).not.toContain('Hello RaceDeck Email Preview');
    expect(html).not.toContain('<h2>Registration details</h2>');
    expect(html).not.toContain('Review your RaceDeck registration for details.');
    expect(renderPlainBody(message)).not.toContain('Event: City Run');
    expect(html.indexOf('https://assets.example.test/city-run-banner.jpg')).toBeLessThan(html.indexOf('<h1'));
    expect(html).toContain('<td width="640" height="122" style="width:640px;height:122px;padding:0;overflow:hidden');
    expect(html).toContain('width="640" height="122" style="display:block;width:100%;max-width:640px;height:122px;object-fit:cover;object-position:82% 34%');
    expect(html).toContain('object-fit:cover;object-position:82% 34%;transform-origin:82% 34%;transform:scale(1.2768)');
    expect(renderPlainBody(message)).toContain('Alex Runner');
    expect(renderPlainBody(message)).toContain('Your QR registration ticket is attached to this email.');
    expect(renderPlainBody(message)).toContain('PHP 930.00');
  });

  it('renders organizer pickup, payment, and notes without a not-allowed section', () => {
    const message = email('registration_confirmed', {
      type: 'registration_confirmed', body: 'Your registration is confirmed.', participant_name: 'Alex Runner',
      pickup_location: 'Bacolod City Government Center',
      payment_details: {
        provider: 'PayMongo', channel: 'GCash', reference: 'PAY-XXXXXXXX', amount: 330, currency: 'PHP',
        paid_at: 'December 18, 2026',
      },
      additional_notes: '<ul><li>Race kit claiming opens one day before race day.</li></ul>',
      not_allowed: '<ul><li>Category changes are not allowed.</li></ul>',
    });
    const html = renderBody(message);
    const text = renderPlainBody(message);

    expect(html).toContain('ADDITIONAL NOTES');
    expect(html).toContain('Pickup location');
    expect(html).toContain('Bacolod City Government Center');
    expect(html).toContain('PAYMENT DETAILS');
    expect(html).toContain('Payment provider');
    expect(html).toContain('PayMongo');
    expect(html).toContain('Payment method');
    expect(html).toContain('GCash');
    expect(html).toContain('Payment reference');
    expect(html).toContain('PAY-XXXXXXXX');
    expect(html).toContain('Amount paid');
    expect(html).toContain('PHP 330.00');
    expect(html).toContain('Payment date');
    expect(html).toContain('December 18, 2026');
    expect(html).toContain('Payment status');
    expect(html).toContain('Paid');
    expect(html).toContain('ADDITIONAL NOTES');
    expect(html).toContain('Race kit claiming opens one day before race day.');
    expect(html.indexOf('PAYMENT DETAILS')).toBeLessThan(html.indexOf('ADDITIONAL NOTES'));
    expect(html.match(/mailto:racedecksupport@gmail\.com/g)).toHaveLength(1);
    expect(html).not.toContain('NOT ALLOWED');
    expect(html).not.toContain('Category changes are not allowed.');
    expect(html).toContain('This is an automatically generated email. Please do not reply.');
    expect(html).not.toContain('PICKUP LOCATION</h2>');
    expect(text).toContain('ADDITIONAL NOTES');
    expect(text).toContain('Pickup location: Bacolod City Government Center');
    expect(text).toContain('PAYMENT DETAILS');
    expect(text).toContain('Payment provider: PayMongo');
    expect(text).toContain('Payment method: GCash');
    expect(text).toContain('Payment reference: PAY-XXXXXXXX');
    expect(text).toContain('Amount paid: PHP 330.00');
    expect(text).toContain('Payment date: December 18, 2026');
    expect(text).toContain('Payment status: Paid');
    expect(html).toContain('Amount paid');
    expect(text).toContain('Amount paid: PHP 330.00');
    expect(text).toContain('ADDITIONAL NOTES');
    expect(text.indexOf('PAYMENT DETAILS')).toBeLessThan(text.indexOf('ADDITIONAL NOTES'));
    expect(text.match(/racedecksupport@gmail\.com/g)).toHaveLength(1);
    expect(text).not.toContain('NOT ALLOWED');
    expect(text).not.toContain('Category changes are not allowed.');
    expect(text).toContain('This is an automatically generated email. Please do not reply.');
  });

  it('does not invent claiming instructions or policies when the organizer has not configured them', () => {
    const message = email('registration_confirmed', { type: 'registration_confirmed', body: 'Confirmed.' });
    const html = renderBody(message);
    const text = renderPlainBody(message);
    expect(html).not.toContain('RACE KIT CLAIMING');
    expect(html).not.toContain('NOT ALLOWED');
    expect(html).not.toContain('Registration refunds');
    expect(html).toContain('racedecksupport@gmail.com');
    expect(html).toContain('This is an automatically generated email. Please do not reply.');
    expect(text).not.toContain('RACE KIT CLAIMING');
    expect(text).not.toContain('NOT ALLOWED');
    expect(text.match(/racedecksupport@gmail\.com/g)).toHaveLength(1);
    expect(html).not.toContain('Unavailable');
    expect(text).not.toContain('Unavailable');
  });

  it('places the event banner at the top without a duplicate RaceDeck logo row', () => {
    const message = email('registration_confirmed', {
      type: 'registration_confirmed', body: 'Your registration is confirmed.', event_name: 'City Run',
      banner_url: 'https://assets.example.test/city-run-banner.jpg',
    });
    const html = renderBody(message);
    const bannerPosition = html.indexOf('https://assets.example.test/city-run-banner.jpg');
    const subjectPosition = html.indexOf('<h1');

    expect(bannerPosition).toBeGreaterThan(-1);
    expect(bannerPosition).toBeLessThan(subjectPosition);
    expect(html).not.toContain('RACEDECK <span style="font-size:11px;color:#f4510b">PH</span>');
    expect(html).toContain('width="640"');
    expect(html).toContain('object-fit:cover');
  });

  it('escapes participant-controlled markup in email content', () => {
    const message = email('registration_pending_payment', {
      type: 'registration_pending', body: '<img src=x onerror=alert(1)>', participant_name: '<script>alert(1)</script>',
    });
    const html = renderBody(message);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('mailto:racedecksupport@gmail.com');
  });
});
