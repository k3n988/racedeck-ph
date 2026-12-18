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
import { isAmazonSesConfigured, sendAmazonSesEmail } from '@/lib/email/amazon-ses.service';
import { areAutomatedEmailWorkersEnabled } from '@/lib/email/email-worker-toggle';

type EmailRow = Database['public']['Tables']['email_messages']['Row'];

function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character)); }

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch { return null; }
}

function formatEmailAmount(value: unknown, currency: unknown): string | null {
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency.toUpperCase()) ? currency.toUpperCase() : 'PHP';
  try { return new Intl.NumberFormat('en-PH', { style: 'currency', currency: code }).format(amount); }
  catch { return `${code} ${amount.toFixed(2)}`; }
}

function renderBody(message: EmailRow): string {
  const snapshot = message.template_snapshot;
  const content = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
    ? snapshot as { type?: unknown; body?: unknown; body_format?: unknown; event_name?: unknown; event_date?: unknown; download_url?: unknown; participant_name?: unknown; category_name?: unknown; registration_reference?: unknown; payment_reference?: unknown; payment_amount?: unknown; currency?: unknown; registration_status?: unknown; bib_number?: unknown; event_time?: unknown; venue?: unknown; banner_url?: unknown; organizer_email?: unknown; organizer_phone?: unknown }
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
  const confirmationDetails = content.type === 'registration_confirmed' ? (() => {
    const details: Array<[string, unknown]> = [
      ['Participant', content.participant_name], ['Category', content.category_name],
      ['Registration reference', content.registration_reference], ['Payment reference', content.payment_reference],
      ['Amount paid', formatEmailAmount(content.payment_amount, content.currency)],
      ['Registration status', content.registration_status], ['Bib number', content.bib_number],
      ['Assembly time', content.event_time], ['Venue', content.venue],
    ];
    const rows = details.filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([label, value]) => `<tr><td style="padding:5px 12px 5px 0;color:#475569"><strong>${label}</strong></td><td style="padding:5px 0">${escapeHtml(String(value))}</td></tr>`).join('');
    const banner = safeHttpUrl(content.banner_url);
    const organizer = [content.organizer_email, content.organizer_phone].filter((value) => typeof value === 'string' && value.trim());
    return `<h2>Registration details</h2><table role="presentation" style="border-collapse:collapse">${rows}</table>${organizer.length ? `<p>Organizer contact: ${organizer.map((value) => escapeHtml(String(value))).join(' · ')}</p>` : ''}${banner ? `<p><img src="${escapeHtml(banner)}" alt="${escapeHtml(String(content.event_name ?? 'Event'))} banner" style="display:block;width:100%;max-width:600px;height:auto;border:0" /></p>` : ''}`;
  })() : '';
  const bodyMarkup = content.body_format === 'html'
    ? sanitizeReminderHtml(body)
    : `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>`;
  const registrationQr = content.type === 'registration_confirmed' && typeof message.rendered_body_reference === 'string' && message.rendered_body_reference.startsWith('data:image/png;base64,')
    ? '<p><strong>Your registration QR code</strong></p><p><img src="cid:registration-qr" alt="Registration QR code" width="220" height="220" style="display:block;width:220px;height:220px" /></p><p>Show this code to event staff when collecting your race kit.</p><p>Your digital registration ticket and payment acknowledgment are attached as PDF files when available.</p>'
    : '';
  return `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#14233f"><h1>${escapeHtml(message.subject)}</h1><div>${bodyMarkup}</div>${eventDetails}${confirmationDetails}${registrationQr}<p style="color:#666;font-size:12px">RaceDeck PH</p></div>`;
}

function renderPlainBody(message: EmailRow): string {
  const snapshot = message.template_snapshot;
  const content = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
    ? snapshot as { type?: unknown; body?: unknown; body_format?: unknown; event_name?: unknown; event_date?: unknown; event_time?: unknown; venue?: unknown; participant_name?: unknown; category_name?: unknown; registration_reference?: unknown; payment_reference?: unknown; payment_amount?: unknown; currency?: unknown; registration_status?: unknown; bib_number?: unknown; organizer_email?: unknown; organizer_phone?: unknown }
    : {};
  const body = typeof content.body === 'string' ? content.body : 'This message was sent by RaceDeck.';
  const plainBody = content.body_format === 'html'
    ? body.replace(/<\/(p|div|h[1-6]|li)>/gi, '\n').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    : body;
  const eventDetails = typeof content.event_name === 'string' && typeof content.event_date === 'string'
    ? `\n\nEvent: ${content.event_name}\nDate: ${content.event_date}\nReview your RaceDeck registration for details.`
    : '';
  const confirmationLines = content.type === 'registration_confirmed'
    ? [
        ['Participant', content.participant_name], ['Category', content.category_name], ['Registration reference', content.registration_reference],
        ['Payment reference', content.payment_reference], ['Amount paid', formatEmailAmount(content.payment_amount, content.currency)],
        ['Registration status', content.registration_status], ['Bib number', content.bib_number], ['Assembly time', content.event_time],
        ['Venue', content.venue], ['Organizer email', content.organizer_email], ['Organizer phone', content.organizer_phone],
      ].filter(([, value]) => typeof value === 'string' && value.trim()).map(([label, value]) => `${label}: ${value}`).join('\n')
    : '';
  return `${plainBody}${eventDetails}${confirmationLines ? `\n\n${confirmationLines}` : ''}\n\nRaceDeck PH`;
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
  const [{ data: event }, { data: category }, { data: bib }] = await Promise.all([
    admin.from('events').select('name,event_date,venue,assembly_time,start_time').eq('id', registration.event_id).maybeSingle(),
    admin.from('race_categories').select('name').eq('id', registration.category_id).maybeSingle(),
    admin.from('bibs').select('bib_number,bib_code').eq('registration_id', registration.id).eq('status', 'active').maybeSingle(),
  ]);
  if (!event || !category) return null;
  const qr = await registrationQrDataUrl(registration.id);
  const eventDate = event.event_date ? new Date(event.event_date).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed';
  const pdf = await renderToBuffer(React.createElement(RegistrationTicketTemplate, { data: {
    event: event.name, eventDate, eventTime: event.assembly_time ?? event.start_time ?? undefined, venue: event.venue ?? '',
    participant: `${registration.first_name} ${registration.last_name}`,
    registration: registration.registration_number, category: category.name,
    bibNumber: bib?.bib_code ?? (bib?.bib_number ? String(bib.bib_number) : undefined), qr: qr.dataUrl,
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
  let sesSendStarted = false;
  try {
    const { data: suppressed, error: suppressionError } = await admin.rpc('is_email_suppressed', { p_email: message.recipient_email });
    if (suppressionError) throw suppressionError;
    if (suppressed) {
      const { error } = await admin.from('email_messages').update({ status: 'suppressed', failure_reason: 'Recipient is on the transactional email suppression list', next_attempt_at: null })
        .eq('id', message.id).eq('status', 'sending');
      if (error) throw error;
      return;
    }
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
    await waitForSesSlot(admin);
    sesSendStarted = true;
    const { messageId: providerMessageId } = await sendAmazonSesEmail({
      idempotencyKey: message.id,
      to: message.recipient_email,
      subject: message.subject,
      text: renderPlainBody(message),
      html: renderBody(message),
      attachments,
    });
    const acceptedAt = new Date().toISOString();
    const priorMetadata = typeof message.provider_metadata === 'object' && message.provider_metadata !== null && !Array.isArray(message.provider_metadata)
      ? message.provider_metadata as Record<string, unknown>
      : {};
    const { data: acceptedRow, error: acceptedError } = await admin.from('email_messages').update({
      status: 'accepted',
      provider_message_id: providerMessageId,
      sent_at: acceptedAt,
      next_attempt_at: null,
      provider_metadata: { ...priorMetadata, provider: 'amazon_ses_v2', accepted_at: acceptedAt },
    }).eq('id', message.id).eq('status', 'sending').select('id').maybeSingle();
    if (acceptedError || !acceptedRow) throw new Error('SES accepted the message but its queue status could not be confirmed');
  } catch (error) {
    const nextRetry = message.retry_count + 1;
    const httpStatus = sesHttpStatus(error);
    const definiteRejection = (httpStatus !== null && httpStatus >= 400 && httpStatus < 500) || !sesSendStarted;
    const retryable = definiteRejection && nextRetry < AUTOMATIC_EMAIL_RETRY_LIMIT;
    const safeReason = !sesSendStarted
      ? 'Message preparation or SES rate reservation failed before sending'
      : httpStatus !== null
      ? `Amazon SES rejected the request (HTTP ${httpStatus})`
      : 'Amazon SES send outcome is unknown; automatic retry stopped to prevent duplicate email';
    await admin.from('email_messages').update({
      status: definiteRejection ? 'failed' : 'uncertain',
      retry_count: definiteRejection ? nextRetry : message.retry_count,
      next_attempt_at: retryable ? new Date(Date.now() + retryDelayMs(nextRetry)).toISOString() : null,
      failure_reason: safeReason,
    }).eq('id', message.id).eq('status', 'sending');
  }
}

function sesHttpStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const metadata = (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata;
  return typeof metadata?.httpStatusCode === 'number' ? metadata.httpStatusCode : null;
}

function retryDelayMs(attempt: number): number {
  return Math.min(60 * 60_000, 60_000 * 2 ** Math.max(0, attempt - 1));
}

async function waitForSesSlot(admin: ReturnType<typeof createAdminClient>): Promise<void> {
  const configuredInterval = Number(process.env.SES_MIN_INTERVAL_MS ?? '1100');
  const intervalMs = Number.isFinite(configuredInterval) ? Math.max(100, Math.min(configuredInterval, 60_000)) : 1100;
  const { data: slot, error } = await admin.rpc('reserve_email_delivery_slot', {
    p_provider: 'amazon_ses_v2',
    p_interval_ms: Math.ceil(intervalMs),
  });
  if (error || !slot) throw new Error('Amazon SES delivery rate limit reservation failed');
  const delay = Date.parse(slot) - Date.now();
  if (Number.isFinite(delay) && delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
}

export async function processEmailQueue(limit = 3): Promise<{ claimed: number; accepted: number; failed: number }> {
  if (!areAutomatedEmailWorkersEnabled()) throw new Error('Automated email workers are disabled');
  if (!isAmazonSesConfigured()) throw new Error('Amazon SES configuration is not available');
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const { data, error } = await admin.from('email_messages').select('*')
    .in('status', ['queued', 'failed']).is('provider_message_id', null)
    .lt('retry_count', AUTOMATIC_EMAIL_RETRY_LIMIT)
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${now}`)
    .order('queued_at').limit(Math.max(1, Math.min(limit, 25)));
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
    if (current?.status === 'accepted' || current?.provider_message_id) accepted += 1;
    if (current?.status === 'failed' || current?.status === 'uncertain') failed += 1;
  }
  return { claimed, accepted, failed };
}
