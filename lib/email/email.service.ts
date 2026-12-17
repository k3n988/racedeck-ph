import 'server-only';

import { sanitizeReminderHtml } from '@/lib/email/reminder-content';
import { AUTOMATIC_EMAIL_RETRY_LIMIT } from '@/lib/email/delivery-policy';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';
import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { ReceiptTemplate } from '@/lib/invoices/receipt-template';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';
import { registrationQrDataUrl } from '@/lib/qr/qr.service';

type EmailRow = Database['public']['Tables']['email_messages']['Row'];

function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character)); }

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
    ? '<p><strong>Your registration QR code</strong></p><p><img src="cid:registration-qr" alt="Registration QR code" width="220" height="220" style="display:block;width:220px;height:220px" /></p><p>Show this code to event staff when collecting your race kit.</p><p>Your digital registration ticket and payment acknowledgment are attached as PDF files when available.</p>'
    : '';
  return `<div style="font-family:Arial,sans-serif;line-height:1.5"><h1>${escapeHtml(message.subject)}</h1><div>${bodyMarkup}</div>${eventDetails}${registrationQr}<p style="color:#666;font-size:12px">RaceDeck PH</p></div>`;
}
async function claim(message: EmailRow): Promise<EmailRow | null> {
  const admin = createAdminClient();
  const { data } = await admin.from('email_messages').update({ status: 'sending', failure_reason: null })
    .eq('id', message.id).eq('status', message.status).is('provider_message_id', null).select('*').maybeSingle();
  return data;
}

async function registrationTicketAttachment(message: EmailRow): Promise<{ filename: string; content: string } | null> {
  if (!message.registration_id) return null;
  const admin = createAdminClient();
  const { data: registration } = await admin.from('registrations').select('id,registration_number,status,first_name,last_name,event_id,category_id').eq('id', message.registration_id).maybeSingle();
  if (!registration || registration.status !== 'confirmed') return null;
  const [{ data: event }, { data: category }] = await Promise.all([
    admin.from('events').select('name,event_date,venue').eq('id', registration.event_id).maybeSingle(),
    admin.from('race_categories').select('name').eq('id', registration.category_id).maybeSingle(),
  ]);
  if (!event || !category) return null;
  const qr = await registrationQrDataUrl(registration.id);
  const eventDate = event.event_date ? new Date(event.event_date).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed';
  const pdf = await renderToBuffer(React.createElement(RegistrationTicketTemplate, { data: {
    event: event.name, eventDate, venue: event.venue ?? '',
    participant: `${registration.first_name} ${registration.last_name}`,
    registration: registration.registration_number, category: category.name, qr: qr.dataUrl,
  } }) as unknown as React.ReactElement);
  return { filename: `RaceDeck-ticket-${registration.registration_number.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`, content: Buffer.from(pdf).toString('base64') };
}

async function receiptAttachment(message: EmailRow): Promise<{ filename: string; content: string } | null> {
  if (!message.receipt_id || !message.payment_id) return null;
  const admin = createAdminClient();
  const { data: receipt } = await admin.from('payment_receipts').select('*').eq('id', message.receipt_id).eq('payment_id', message.payment_id).maybeSingle();
  if (!receipt || receipt.payment_status !== 'succeeded') return null;
  const organizationResult = message.organization_id
    ? await admin.from('organizations').select('address').eq('id', message.organization_id).maybeSingle()
    : { data: null };
  const organization = organizationResult.data;
  const money = (value: number) => `${receipt.currency} ${Number(value).toFixed(2)}`;
  const pdf = await renderToBuffer(React.createElement(ReceiptTemplate, { data: {
    reference: receipt.receipt_reference, date: receipt.payment_date, status: receipt.payment_status,
    organizer: receipt.organization_name, issuer_address: organization?.address ?? '', event: receipt.event_name,
    category: receipt.race_category_name, registration: receipt.registration_number,
    participant: receipt.participant_name, registration_amount: money(receipt.registration_amount),
    processing_fee: money(receipt.processing_fee), platform_fee: money(receipt.platform_fee),
    discount: money(receipt.discount_amount), total: money(receipt.total_paid),
    method: receipt.payment_method ?? 'Not provided', transaction: receipt.gateway_transaction_reference ?? 'Not provided',
  } }) as unknown as React.ReactElement);
  return { filename: `RaceDeck-acknowledgment-${String(receipt.receipt_reference || 'payment').replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`, content: Buffer.from(pdf).toString('base64') };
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
    const attachments: Array<{ filename: string; content: string; content_id?: string }> = [];
    if (qrData) attachments.push({ filename: 'registration-qr.png', content: qrData, content_id: 'registration-qr' });
    if (content.type === 'registration_confirmed') {
      const [ticket, receipt] = await Promise.allSettled([registrationTicketAttachment(message), receiptAttachment(message)]);
      if (ticket.status === 'fulfilled' && ticket.value) attachments.push(ticket.value);
      if (receipt.status === 'fulfilled' && receipt.value) attachments.push(receipt.value);
    }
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
        ...(attachments.length ? { attachments } : {}),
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
