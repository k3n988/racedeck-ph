import { describe, expect, it } from 'vitest';
import { renderBody, renderPlainBody } from '@/lib/email/email.service';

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
    expect(html).toContain('Payment status: Pending');
    expect(html).toContain('RaceDeck administration fee');
    expect(html).toContain('Continue to payment');
    expect(html).not.toContain('cid:registration-qr');
    expect(text).toContain('REG-2026-123456');
    expect(text).toContain('https://checkout.example.test/session');
  });

  it('renders confirmation details and payment breakdown in both formats', () => {
    const message = email('registration_confirmed', {
      type: 'registration_confirmed', body: 'Your registration is confirmed.', participant_name: 'Alex Runner',
      registration_reference: 'REG-2026-654321', category_name: '10K', registration_status: 'Confirmed',
      payment_breakdown: { registration_fee: 'PHP 900.00', administration_fee: 'PHP 30.00', total: 'PHP 930.00' },
    }, 'data:image/png;base64,AAAA');
    expect(renderBody(message)).toContain('RaceDeck administration fee');
    expect(renderBody(message)).toContain('cid:registration-qr');
    expect(renderPlainBody(message)).toContain('Alex Runner');
    expect(renderPlainBody(message)).toContain('PHP 930.00');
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
