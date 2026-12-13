import 'server-only';

import { sanitizeReminderHtml } from '@/lib/email/reminder-content';
import { AUTOMATIC_EMAIL_RETRY_LIMIT } from '@/lib/email/delivery-policy';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';

type EmailRow = Database['public']['Tables']['email_messages']['Row'];

function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character)); }

/**
 * Deliver a one-time organizer invite resend through the already-configured
 * Resend provider without persisting its bearer token in email_messages.
 */
export async function sendOrganizerInvitationEmail(recipientEmail: string, invitationUrl: string, idempotencyKey: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return { ok: false as const, reason: 'not_configured' as const };
  let destination: URL;
  let site: URL;
  try {
    destination = new URL(invitationUrl);
    site = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? '');
  } catch {
    return { ok: false as const, reason: 'invalid_url' as const };
  }
  const secure = destination.protocol === 'https:';
  const localDev = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(destination.hostname);
  if (destination.origin !== site.origin || (!secure && !localDev) || destination.pathname !== '/organizer-invite/accept') {
    return { ok: false as const, reason: 'invalid_url' as const };
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [recipientEmail],
        subject: "You're invited to join RaceDeck PH",
        html: `<div style="margin:0;background:#f7f8fb;padding:32px 16px;font-family:Arial,sans-serif;color:#0b2348"><div style="max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;background:#fff;padding:32px"><p style="margin:0 0 8px;color:#ea580c;font-size:13px;font-weight:700;letter-spacing:2px;text-transform:uppercase">RaceDeck PH</p><h1 style="margin:0 0 18px;font-size:24px;line-height:1.25">You're invited to join RaceDeck PH</h1><p style="margin:0 0 16px;color:#475569;line-height:1.6">You have been invited to create an organizer account on RaceDeck PH.</p><p style="margin:0 0 24px;color:#475569;line-height:1.6">Accept your invitation, create your password, and complete your organizer profile to start managing your race events.</p><a href="${escapeHtml(destination.toString())}" style="display:inline-block;border-radius:9px;background:#ea580c;padding:13px 20px;color:#fff;font-size:15px;font-weight:700;text-decoration:none">Accept Invitation</a><p style="margin:24px 0 0;border-top:1px solid #e2e8f0;padding-top:18px;color:#64748b;font-size:13px;line-height:1.6">If you weren't expecting this invitation, you can ignore this email. Do not forward the invitation link; it is private to your email address and expires.</p></div></div>`,
      }),
    });
    if (!response.ok) return { ok: false as const, reason: 'delivery_failed' as const };
    return { ok: true as const };
  } catch {
    return { ok: false as const, reason: 'delivery_failed' as const };
  }
}

function renderBody(message: EmailRow): string {
  const snapshot = message.template_snapshot;
  const content = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
    ? snapshot as { type?: unknown; body?: unknown; body_format?: unknown; event_name?: unknown; event_date?: unknown; download_url?: unknown }
    : {};
  if (content.type === 'certificate_ready' && typeof content.download_url === 'string') {
    try {
      const link = new URL(content.download_url);
      if (link.protocol === 'https:' || link.protocol === 'http:') {
        const eventName = typeof content.event_name === 'string' ? content.event_name : 'your event';
        return `<div style="font-family:Arial,sans-serif;line-height:1.5"><h1>${escapeHtml(message.subject)}</h1><p>Your certificate for ${escapeHtml(eventName)} is ready.</p><p><a href="${escapeHtml(link.toString())}" style="display:inline-block;background:#f4510b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px">Download certificate</a></p><p style="color:#666;font-size:12px">RaceDeck PH</p></div>`;
      }
    } catch {
      // A malformed download address is omitted; the remainder of the email stays safe.
    }
  }
  const body = typeof content.body === 'string' ? content.body : 'This message was sent by RaceDeck.';
  const eventDetails = typeof content.event_name === 'string' && typeof content.event_date === 'string'
    ? `<p><strong>Event:</strong> ${escapeHtml(content.event_name)}<br><strong>Date:</strong> ${escapeHtml(content.event_date)}<br>Review your RaceDeck registration for details.</p>`
    : '';
  const bodyMarkup = content.body_format === 'html'
    ? sanitizeReminderHtml(body)
    : `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>`;
  const registrationQr = content.type === 'registration_confirmed' && typeof message.rendered_body_reference === 'string' && message.rendered_body_reference.startsWith('data:image/png;base64,')
    ? '<p><strong>Your registration QR code</strong></p><p><img src="cid:registration-qr" alt="Registration QR code" width="220" height="220" style="display:block;width:220px;height:220px" /></p><p>Show this code to event staff when collecting your race kit.</p>'
    : '';
  return `<div style="font-family:Arial,sans-serif;line-height:1.5"><h1>${escapeHtml(message.subject)}</h1><div>${bodyMarkup}</div>${eventDetails}${registrationQr}<p style="color:#666;font-size:12px">RaceDeck PH</p></div>`;
}
async function claim(message: EmailRow): Promise<EmailRow | null> {
  const admin = createAdminClient();
  const { data } = await admin.from('email_messages').update({ status: 'sending', failure_reason: null })
    .eq('id', message.id).eq('status', message.status).is('provider_message_id', null).select('*').maybeSingle();
  return data;
}

async function deliver(message: EmailRow): Promise<void> {
  const admin = createAdminClient();
  try {
    const snapshot = message.template_snapshot;
    const content = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
      ? snapshot as { type?: unknown }
      : {};
    const qrData = content.type === 'registration_confirmed' && typeof message.rendered_body_reference === 'string'
      ? message.rendered_body_reference.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/)?.[1]
      : undefined;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': message.idempotency_key,
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [message.recipient_email],
        subject: message.subject,
        html: renderBody(message),
        ...(qrData ? { attachments: [{ filename: 'registration-qr.png', content: qrData, content_id: 'registration-qr' }] } : {}),
      }),
    });
    const payload = await response.json().catch(() => ({})) as { id?: unknown; message?: unknown };
    if (!response.ok || typeof payload.id !== 'string') throw new Error(typeof payload.message === 'string' ? payload.message : `Email provider returned ${response.status}`);
    const acceptedAt = new Date().toISOString();
    const priorMetadata = typeof message.provider_metadata === 'object' && message.provider_metadata !== null && !Array.isArray(message.provider_metadata)
      ? message.provider_metadata as Record<string, unknown>
      : {};
    await admin.from('email_messages').update({
      provider_message_id: payload.id,
      sent_at: acceptedAt,
      provider_metadata: { ...priorMetadata, provider: 'resend', accepted_at: acceptedAt },
    }).eq('id', message.id).eq('status', 'sending');
  } catch (error) {
    const nextRetry = message.retry_count + 1;
    await admin.from('email_messages').update({
      status: 'failed',
      retry_count: nextRetry,
      failure_reason: error instanceof Error ? error.message.slice(0, 1000) : 'Email provider request failed',
    }).eq('id', message.id).eq('status', 'sending');
  }
}

export async function processEmailQueue(limit = 25): Promise<{ claimed: number; accepted: number; failed: number }> {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) throw new Error('Email provider is not configured');
  const admin = createAdminClient();
  const { data, error } = await admin.from('email_messages').select('*')
    .in('status', ['queued', 'failed']).is('provider_message_id', null)
    .lt('retry_count', AUTOMATIC_EMAIL_RETRY_LIMIT).order('queued_at').limit(Math.max(1, Math.min(limit, 100)));
  if (error) throw error;
  const certificateMessages = (data ?? []).filter((message) => {
    const snapshot = message.template_snapshot;
    return typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot) && (snapshot as { type?: unknown }).type === 'certificate_ready';
  });
  const certificateEventIds = Array.from(new Set(certificateMessages.map((message) => message.event_id).filter((id): id is string => Boolean(id))));
  const enabledCertificateEvents = new Set<string>();
  if (certificateEventIds.length) {
    const { data: enabledRows } = await admin.from('event_certificate_settings').select('event_id').in('event_id', certificateEventIds).eq('enabled', true);
    (enabledRows ?? []).forEach((row) => enabledCertificateEvents.add(row.event_id));
  }
  let claimed = 0;
  let accepted = 0;
  let failed = 0;
  for (const message of data ?? []) {
    const snapshot = message.template_snapshot;
    const isCertificate = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot) && (snapshot as { type?: unknown }).type === 'certificate_ready';
    if (isCertificate && (!message.event_id || !enabledCertificateEvents.has(message.event_id))) continue;
    const owned = await claim(message);
    if (!owned) continue;
    claimed += 1;
    await deliver(owned);
    const { data: current } = await admin.from('email_messages').select('status,provider_message_id').eq('id', owned.id).maybeSingle();
    if (current?.provider_message_id) accepted += 1;
    if (current?.status === 'failed') failed += 1;
  }
  return { claimed, accepted, failed };
}
