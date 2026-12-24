import 'server-only';

import { getRaceDeckLogoDataUri, getRaceDeckLogoEmailAttachment, RACEDECK_LOGO_CONTENT_ID } from '@/lib/branding/racedeck-logo';
import { reminderHtmlToPlainText, sanitizeReminderHtml } from '@/lib/email/reminder-content';
import { EVENT_REMINDER_FROM_EMAIL, renderEventReminderEmail } from '@/lib/email/event-reminder-template';
import { AUTOMATIC_EMAIL_RETRY_LIMIT } from '@/lib/email/delivery-policy';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';
import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { ReceiptTemplate } from '@/lib/invoices/receipt-template';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';
import { CertificateTemplate } from '@/lib/certificates/certificate-template';
import { loadSafeEventBannerDataUrl } from '@/lib/invoices/safe-event-banner';
import { registrationQrDataUrl } from '@/lib/qr/qr.service';
import { isAmazonSesConfigured, sendAmazonSesEmail } from '@/lib/email/amazon-ses.service';
import { areAutomatedEmailWorkersEnabled } from '@/lib/email/email-worker-toggle';
import { EVENT_BANNER_MAX_WIDTH, eventBannerHeightForWidth, resolveBannerFrame } from '@/lib/events/banner-frame';

type EmailRow = Database['public']['Tables']['email_messages']['Row'];
export type EmailRenderContext = Pick<EmailRow, 'subject' | 'template_snapshot' | 'rendered_body_reference'>;

function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character)); }

function isCurrencyAmount(value: unknown): value is string {
  return typeof value === 'string' && /^-?\s*(?:PHP|₱)\s*[\d,]/i.test(value.trim());
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch { return null; }
}

function renderEmailEventBanner(urlValue: unknown, frame: { x?: unknown; y?: unknown; zoom?: unknown }, width = 640): string {
  const url = safeHttpUrl(urlValue);
  if (!url) return '';
  const resolved = resolveBannerFrame({
    x: typeof frame.x === 'number' ? frame.x : 50,
    y: typeof frame.y === 'number' ? frame.y : 50,
    zoom: typeof frame.zoom === 'number' ? frame.zoom : 1,
  });
  const safeWidth = Math.min(EVENT_BANNER_MAX_WIDTH, Math.max(1, Math.round(width)));
  const height = Math.round(eventBannerHeightForWidth(EVENT_BANNER_MAX_WIDTH) * safeWidth / EVENT_BANNER_MAX_WIDTH);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:${safeWidth}px;table-layout:fixed;border-collapse:collapse"><tr><td width="${safeWidth}" height="${height}" style="width:${safeWidth}px;height:${height}px;padding:0;overflow:hidden;line-height:0;font-size:0"><img src="${escapeHtml(url)}" alt="Event banner" width="${safeWidth}" height="${height}" style="display:block;width:100%;max-width:${safeWidth}px;height:${height}px;object-fit:cover;object-position:${resolved.objectPosition};transform-origin:${resolved.transformOrigin};transform:scale(${resolved.scale});border:0" /></td></tr></table>`;
}

function formatEmailAmount(value: unknown, currency: unknown): string | null {
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency.toUpperCase()) ? currency.toUpperCase() : 'PHP';
  try { return new Intl.NumberFormat('en-PH', { style: 'currency', currency: code }).format(amount); }
  catch { return `${code} ${amount.toFixed(2)}`; }
}

function formatEmailAmountWithCode(value: unknown, currency: unknown): string | null {
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency.toUpperCase()) ? currency.toUpperCase() : 'PHP';
  return `${code} ${amount.toFixed(2)}`;
}

export function renderBody(message: EmailRenderContext): string {
  const snapshot = message.template_snapshot;
  const content = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
    ? snapshot as { type?: unknown; body?: unknown; body_format?: unknown; event_name?: unknown; event_date?: unknown; download_url?: unknown; participant_name?: unknown; category_name?: unknown; registration_reference?: unknown; payment_reference?: unknown; payment_amount?: unknown; currency?: unknown; registration_status?: unknown; bib_number?: unknown; event_time?: unknown; venue?: unknown; banner_url?: unknown; banner_position_x?: unknown; banner_position_y?: unknown; banner_zoom?: unknown; organizer_email?: unknown; organizer_phone?: unknown; payment_breakdown?: Record<string, unknown>; payment_scope?: unknown; payment_link?: unknown; payment_deadline?: unknown; pickup_location?: unknown; delivery_details?: Record<string, unknown>; delivery_rate?: Record<string, unknown>; payment_details?: Record<string, unknown>; additional_notes?: unknown }
    : {};
  if (content.type === 'certificate_ready' && typeof content.download_url === 'string') {
    try {
      const link = new URL(content.download_url);
      if (link.protocol === 'https:' || link.protocol === 'http:') {
        const eventName = typeof content.event_name === 'string' ? content.event_name : 'your event';
        return emailLayout(message.subject, `<p>Congratulations! Your certificate for <strong>${escapeHtml(eventName)}</strong> is ready. Your personalized PDF certificate is attached, and you can also download it securely below.</p><p><a href="${escapeHtml(link.toString())}" style="display:inline-block;background:#f4510b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:700">Download certificate</a></p>${contentResultDetails(content)}`);
      }
    } catch {
      // A malformed download address is omitted; the remainder of the email stays safe.
    }
  }
  const body = typeof content.body === 'string' ? content.body : 'This message was sent by RaceDeck.';
  const eventDetails = content.type !== 'registration_confirmed' && content.type !== 'registration_pending' && typeof content.event_name === 'string' && typeof content.event_date === 'string'
    ? `<p><strong>Event:</strong> ${escapeHtml(content.event_name)}<br><strong>Date:</strong> ${escapeHtml(content.event_date)}<br>Review your RaceDeck registration for details.</p>`
    : '';
  const bannerFrame = { x: content.banner_position_x, y: content.banner_position_y, zoom: content.banner_zoom };
  const confirmationBanner = content.type === 'registration_confirmed'
    ? renderEmailEventBanner(content.banner_url, bannerFrame)
    : '';
  const pendingBanner = content.type === 'registration_pending'
    ? renderEmailEventBanner(content.banner_url, bannerFrame)
    : '';
  const confirmationSections = content.type === 'registration_confirmed' ? renderConfirmationSections(content) : '';
  const registrationReference = typeof content.registration_reference === 'string' && content.registration_reference.trim()
    ? `<p>Your registration reference is <strong>${escapeHtml(content.registration_reference)}</strong>. Please find your payment summary below.</p>`
    : '<p>Please find your payment summary below.</p>';
  const confirmationIntro = content.type === 'registration_confirmed'
    ? `<p>Dear ${escapeHtml(typeof content.participant_name === 'string' ? content.participant_name : 'Participant')},</p><p>Your registration for <strong>${escapeHtml(typeof content.event_name === 'string' ? content.event_name : 'this event')}</strong> is officially confirmed! Thank you for completing your payment through RaceDeck PH.</p>${registrationReference}<p>Your QR registration ticket is attached to this email. Kindly present it to authorized event staff during race kit claiming.</p>`
    : '';
  const bodyMarkup = content.body_format === 'html'
    ? sanitizeReminderHtml(body)
    : `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>`;
  const pendingDetails = content.type === 'registration_pending' ? (() => {
    const details = [
      ['Participant', content.participant_name], ['Registration reference', content.registration_reference],
      ['Category', content.category_name], ['Event date', content.event_date], ['Assembly / start', content.event_time], ['Venue', content.venue],
      ['Status', 'Pending'],
    ].filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([label, value]) => `<tr><td style="padding:3px 12px 3px 0;line-height:1.4;color:#64748b"><strong>${label}</strong></td><td style="padding:3px 0;line-height:1.4">${escapeHtml(String(value))}</td></tr>`).join('');
    const paymentRows = paymentBreakdownRows(content.payment_breakdown);
    const paymentUrl = safeHttpUrl(content.payment_link);
    const deadline = typeof content.payment_deadline === 'string' ? new Date(content.payment_deadline) : null;
    const deadlineLabel = deadline && Number.isFinite(deadline.getTime()) ? deadline.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) : null;
    const participantName = typeof content.participant_name === 'string' ? content.participant_name : 'Participant';
    const eventName = typeof content.event_name === 'string' ? content.event_name : 'your event';
    const notes = typeof content.additional_notes === 'string' ? content.additional_notes.trim() : '';
    const notesHtml = notes ? sanitizeReminderHtml(cleanConfirmationNotes(notes)) : '';
    const organizerEmail = 'racedecksupport@gmail.com';
    const additionalNotes = `<section style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0"><h2 style="margin:0 0 10px;font-size:16px;line-height:1.4;color:#14233f">ADDITIONAL NOTES</h2><ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;color:#14233f"><li>Race kit claiming will be on:<ul style="margin:2px 0 8px;padding-left:20px"><li>Pre-Race Day: To be announced (Event Venue)</li><li>Race Day: To be announced</li></ul></li><li>For registration inquiries, please email <span style="color:#475569">${organizerEmail}</span>.</li></ul>${notesHtml ? `<div style="margin-top:10px">${notesHtml}</div>` : ''}</section>`;
    return `<p>Dear ${escapeHtml(participantName)},</p><p>Thank you for registering for <strong>${escapeHtml(eventName)}</strong> through RaceDeck PH!</p><p>We have received your registration. To secure your slot, please complete your payment on or before <strong>${deadlineLabel ? escapeHtml(deadlineLabel) : 'the payment deadline shown at checkout'}</strong>. Unpaid registrations may be automatically cancelled after the specified deadline.</p><p>Your registration reference is <strong>${escapeHtml(String(content.registration_reference ?? 'Unavailable'))}</strong>. Please review your order summary and payment details below.</p><h2 style="margin:16px 0 6px;font-size:18px">Registration details</h2><table role="presentation" style="border-collapse:collapse;margin-bottom:12px">${details}</table><h2 style="margin:16px 0 6px;font-size:18px">Payment summary</h2>${paymentRows}<p><strong>Payment status: Pending</strong></p>${deadlineLabel ? `<p>Complete payment by <strong>${escapeHtml(deadlineLabel)}</strong>.</p>` : ''}${paymentUrl ? `<p><a href="${escapeHtml(paymentUrl)}" style="display:inline-block;background:#f4510b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:700">Continue to payment</a></p>` : ''}${additionalNotes}`;
  })() : '';
  const renderedBody = content.type === 'registration_pending' ? pendingDetails : content.type === 'registration_confirmed' ? confirmationIntro : bodyMarkup;
  return emailLayout(message.subject, `${renderedBody}${eventDetails}${content.type === 'registration_confirmed' ? paymentBreakdownRows(content.payment_breakdown, 'Total paid') : ''}${confirmationSections}${typeof content.payment_scope === 'string' ? `<p style="color:#64748b;font-size:14px">${escapeHtml(content.payment_scope)}</p>` : ''}`, confirmationBanner || pendingBanner, content.type === 'registration_pending' || content.type === 'registration_confirmed');
}

function renderConfirmationSections(content: Record<string, unknown>): string {
  const section = (title: string, body: string) => `<section style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0"><h2 style="margin:0 0 10px;font-size:16px;line-height:1.4;color:#14233f">${title}</h2>${body}</section>`;
  const rows = (items: Array<[string, unknown]>, labelGap = '14px') => {
    const html = items.filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([label, value]) => {
        const amount = isCurrencyAmount(value);
        return `<tr><td align="left" style="padding:2px ${labelGap} 2px 0;vertical-align:top;color:#475569;white-space:nowrap">${escapeHtml(label)}</td><td${amount ? ' width="150" align="right"' : ' align="left"'} style="${amount ? 'width:150px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;' : 'text-align:left;'}padding:2px 0;vertical-align:top">${escapeHtml(String(value))}</td></tr>`;
      }).join('');
    return html ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:420px;table-layout:fixed;border-collapse:collapse;font-size:14px;line-height:1.5">${html}</table>` : '';
  };
  const pickup = typeof content.pickup_location === 'string' ? content.pickup_location.trim() : '';
  const delivery = content.delivery_details && typeof content.delivery_details === 'object' ? content.delivery_details as Record<string, unknown> : {};
  const deliveryRate = content.delivery_rate && typeof content.delivery_rate === 'object' ? content.delivery_rate as Record<string, unknown> : {};
  const deliveryRows: Array<[string, unknown]> = [
    [pickup.toLocaleLowerCase().includes('delivery') ? 'Selected option' : 'Pickup location', pickup],
    ['Delivery area', delivery.locality], ['Delivery address', delivery.address], ['Contact person', delivery.contactPerson],
    ['Mobile number', delivery.mobileNumber], ['Delivery instructions', delivery.instructions],
    ['Delivery rate', deliveryRate.name], ['Delivery fee', formatEmailAmount(deliveryRate.amount, content.currency)],
  ];
  const claimingRows = pickup ? rows(deliveryRows) : '';

  const payment = content.payment_details && typeof content.payment_details === 'object' ? content.payment_details as Record<string, unknown> : {};
  const paymentRows = rows([
    ['Payment provider', payment.provider],
    ['Payment method', payment.channel],
    ['Payment reference', payment.reference],
    ['Amount paid', formatEmailAmountWithCode(payment.amount ?? content.payment_amount, payment.currency ?? content.currency)],
    ['Payment date', payment.paid_at],
    ['Payment status', 'Paid'],
  ], '6px');
  const notes = typeof content.additional_notes === 'string' ? content.additional_notes.trim() : '';
  const notesHtml = notes ? sanitizeReminderHtml(cleanConfirmationNotes(notes)) : '';
  const organizerEmail = 'racedecksupport@gmail.com';
  const placeholderNotes = `<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;color:#14233f"><li>Race kit claiming will be on:<ul style="margin:2px 0 8px;padding-left:20px"><li>Pre-Race Day: To be announced (Event Venue)</li><li>Race Day: To be announced</li></ul></li><li>For registration inquiries, please email <span style="color:#475569">${organizerEmail}</span>.</li></ul>`;
  const claimingContent = claimingRows ? `<div style="margin-top:10px"><strong style="font-size:14px;color:#14233f">Selected race kit option</strong>${claimingRows}</div>` : '';
  const additionalNotesContent = [placeholderNotes, claimingContent, notesHtml ? `<div style="margin-top:10px">${notesHtml}</div>` : ''].filter(Boolean).join('');
  const paymentSection = paymentRows ? section('PAYMENT DETAILS', paymentRows) : '';
  const additionalNotesSection = additionalNotesContent ? section('ADDITIONAL NOTES', additionalNotesContent) : '';

  return `${paymentSection}${additionalNotesSection}`;
}

function paymentBreakdownRows(value: unknown, totalLabel = 'Total payable'): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const breakdown = value as Record<string, unknown>;
  const labels: Array<[string, string]> = [['registration_fee', 'Registration fee'], ['administration_fee', 'RaceDeck administration fee'], ['processing_fee', 'Payment processing fee'], ['merchandise', 'Merchandise'], ['delivery', 'Delivery'], ['discount', 'Discount']];
  const rows = labels.filter(([key]) => typeof breakdown[key] === 'string' && breakdown[key])
    .map(([key, label]) => `<tr><td align="left" style="padding:3px 12px 3px 0;color:#64748b;text-align:left">${label}</td><td width="150" align="right" style="width:150px;padding:3px 0;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${escapeHtml(String(breakdown[key]))}</td></tr>`).join('');
  const total = typeof breakdown.total === 'string' ? breakdown.total : null;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:420px;table-layout:fixed;border-collapse:collapse;font-size:14px;line-height:1.5"><colgroup><col /><col width="150" /></colgroup><tbody>${rows}${total ? `<tr><td align="left" style="padding:8px 12px 0 0;border-top:1px solid #e2e8f0;font-weight:700;text-align:left">${escapeHtml(totalLabel)}</td><td width="150" align="right" style="width:150px;padding:8px 0 0;border-top:1px solid #e2e8f0;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:700">${escapeHtml(total)}</td></tr>` : ''}</tbody></table>`;
}

function contentResultDetails(content: Record<string, unknown>): string {
  const values = [['Participant', content.participant_name], ['Category', content.category_name], ['Registration reference', content.registration_reference], ['Bib number', content.bib_number], ['Finish time', content.finish_time], ['Rank', content.rank]]
    .filter(([, value]) => typeof value === 'string' && value.trim());
  return values.length ? `<table role="presentation" style="border-collapse:collapse;margin-top:18px">${values.map(([label, value]) => `<tr><td style="padding:5px 12px 5px 0;color:#64748b"><strong>${label}</strong></td><td style="padding:5px 0">${escapeHtml(String(value))}</td></tr>`).join('')}</table>` : '';
}

function emailLayout(subject: string, content: string, topBanner = '', includeRaceDeckLogo = false): string {
  const brand = includeRaceDeckLogo
    ? `<img src="cid:${RACEDECK_LOGO_CONTENT_ID}" width="128" alt="RaceDeck PH" style="display:block;width:128px;max-width:128px;height:auto;border:0;outline:none;text-decoration:none" />`
    : '<span style="display:inline-block;width:34px;height:34px;line-height:34px;text-align:center;border-bottom:4px solid #f4510b;border-radius:8px;background:#102b5c;color:#fff;font-size:20px;font-weight:700">R</span>';
  const brandCellWidth = includeRaceDeckLogo ? 146 : 48;
  return `<div style="margin:0;background:#f5f7fa;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#14233f"><div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">${topBanner}<div style="padding:24px"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#102b5c">${escapeHtml(subject)}</h1>${content}</div><div style="padding:16px 24px;background:#f8fafc;color:#64748b;font-size:12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td width="${brandCellWidth}" valign="middle" style="width:${brandCellWidth}px;padding-right:14px">${brand}</td><td valign="middle">Need help? Contact <a href="mailto:racedecksupport@gmail.com" style="color:#b83b0a">racedecksupport@gmail.com</a>.<br><br>This is an automatically generated email. Please do not reply.</td></tr></table></div></div></div>`;
}

function cleanConfirmationNotes(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote\s*>/gi, '')
    .replace(/<(div|section|table|p|span)\b(?=[^>]*(?:\bhidden\b|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all|gmail_quote|gmail_attr|gmail_extra|yahoo_quoted|moz-cite-prefix|quoted-message))[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<div\b[^>]*class\s*=\s*["'][^"']*(?:gmail_quote|gmail_attr|gmail_extra|yahoo_quoted|quoted-message)[^"']*["'][^>]*>[\s\S]*?<\/div\s*>/gi, '')
    .replace(/<([a-z][\w:-]*)\b(?=[^>]*(?:\bhidden\b|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all))[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/(?:^|<br\s*\/?>|<p[^>]*>)(?:On\s+.{1,180}?\s+wrote:|[- ]{2,}\s*Original Message\s*[- ]{2,})[\s\S]*$/i, '')
    .trim();
}

export function renderPlainBody(message: EmailRenderContext): string {
  const snapshot = message.template_snapshot;
  const content = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
    ? snapshot as { type?: unknown; body?: unknown; body_format?: unknown; event_name?: unknown; event_date?: unknown; event_url?: unknown; event_time?: unknown; gun_start_time?: unknown; assembly_time?: unknown; venue?: unknown; participant_name?: unknown; days_before?: unknown; organizer_name?: unknown; category_name?: unknown; registration_reference?: unknown; payment_reference?: unknown; payment_amount?: unknown; currency?: unknown; registration_status?: unknown; bib_number?: unknown; organizer_email?: unknown; organizer_phone?: unknown; payment_breakdown?: Record<string, unknown>; payment_scope?: unknown; payment_link?: unknown; payment_deadline?: unknown; additional_notes?: unknown; download_url?: unknown }
    : {};
  if (content.type === 'event_reminder' || content.type === 'race_reminder') {
    if (typeof (content as { rendered_text?: unknown }).rendered_text === 'string') return (content as { rendered_text: string }).rendered_text;
    const daysBefore = content.days_before === 7 || content.days_before === 3 || content.days_before === 1
      ? content.days_before : /one week|7 days/i.test(message.subject) ? 7 : /3 days/i.test(message.subject) ? 3 : 1;
    return renderEventReminderEmail({
      daysBefore,
      participantName: typeof content.participant_name === 'string' ? content.participant_name : '',
      eventName: typeof content.event_name === 'string' ? content.event_name : '',
      eventDate: typeof content.event_date === 'string' ? content.event_date : '',
      eventUrl: typeof content.event_url === 'string' ? content.event_url : null,
      gunStartTime: typeof content.gun_start_time === 'string' ? content.gun_start_time : null,
      assemblyTime: typeof content.assembly_time === 'string' ? content.assembly_time : null,
      venue: typeof content.venue === 'string' ? content.venue : null,
      categoryName: typeof content.category_name === 'string' ? content.category_name : null,
      organizerName: typeof content.organizer_name === 'string' ? content.organizer_name : null,
      instructions: typeof content.body === 'string' ? content.body_format === 'html' ? reminderHtmlToPlainText(content.body) : content.body : '',
    }).text;
  }
  const body = typeof content.body === 'string' ? content.body : 'This message was sent by RaceDeck.';
  const plainBody = content.type === 'registration_confirmed' ? '' : content.body_format === 'html'
    ? body.replace(/<\/(p|div|h[1-6]|li)>/gi, '\n').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    : body;
  const eventDetails = content.type !== 'registration_confirmed' && typeof content.event_name === 'string' && typeof content.event_date === 'string'
    ? `\n\nEvent: ${content.event_name}\nDate: ${content.event_date}\nReview your RaceDeck registration for details.`
    : '';
  const breakdownLines = content.type === 'registration_confirmed' && content.payment_breakdown
    ? Object.entries(content.payment_breakdown).filter(([, value]) => typeof value === 'string' && value).map(([key, value]) => `${key === 'total' ? 'Total paid' : key.replace(/_/g, ' ')}: ${value}`).join('\n')
    : '';
  if (content.type === 'registration_pending') {
    const breakdown = content.payment_breakdown && typeof content.payment_breakdown === 'object'
      ? Object.entries(content.payment_breakdown).filter(([, value]) => typeof value === 'string' && value).map(([key, value]) => `${key.replace(/_/g, ' ')}: ${value}`).join('\n')
      : '';
    const link = safeHttpUrl(content.payment_link);
    const deadlineDate = typeof content.payment_deadline === 'string' ? new Date(content.payment_deadline) : null;
    const deadlineLabel = deadlineDate && Number.isFinite(deadlineDate.getTime()) ? deadlineDate.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) : null;
    const participantName = String(content.participant_name ?? 'Participant');
    const eventName = String(content.event_name ?? 'your event');
    const additionalNotes = `ADDITIONAL NOTES\n• Race kit claiming will be on:\n  - Pre-Race Day: To be announced (Event Venue)\n  - Race Day: To be announced\n• For registration inquiries, please email racedecksupport@gmail.com.${typeof content.additional_notes === 'string' && content.additional_notes.trim() ? `\n\n${reminderHtmlToPlainText(cleanConfirmationNotes(content.additional_notes))}` : ''}`;
    return `Dear ${participantName},\n\nThank you for registering for ${eventName} through RaceDeck PH!\n\nWe have received your registration. To secure your slot, please complete your payment on or before ${deadlineLabel ?? 'the payment deadline shown at checkout'}. Unpaid registrations may be automatically cancelled after the specified deadline.\n\nYour registration reference is ${String(content.registration_reference ?? 'Unavailable')}. Please review your order summary and payment details below.\n\nCategory: ${String(content.category_name ?? '')}\nEvent date: ${String(content.event_date ?? '')}\nVenue: ${String(content.venue ?? '')}\nPayment status: Pending${breakdown ? `\n\nPayment summary\n${breakdown}` : ''}${typeof content.payment_scope === 'string' ? `\n${content.payment_scope}` : ''}${deadlineLabel ? `\nPayment deadline: ${deadlineLabel}` : ''}${link ? `\n\nContinue to payment: ${link}` : ''}\n\n${additionalNotes}\n\nNeed help? Contact racedecksupport@gmail.com.\n\nThis is an automatically generated email. Please do not reply.`;
  }
  if (content.type === 'certificate_ready') return `Congratulations! Your certificate for ${String(content.event_name ?? 'your event')} is ready.\n\nYour personalized PDF certificate is attached. Download: ${String(content.download_url ?? '')}${contentResultPlainText(content)}\n\nNeed help? Contact racedecksupport@gmail.com.\n\nThis is an automatically generated email. Please do not reply.`;
  const confirmationSections = content.type === 'registration_confirmed'
    ? (() => {
        const payment = (content as { payment_details?: Record<string, unknown> }).payment_details ?? {};
        const amountPaid = formatEmailAmountWithCode(payment.amount ?? content.payment_amount, payment.currency ?? content.currency);
        const paymentRows: Array<[string, unknown]> = [
          ['Payment provider', payment.provider], ['Payment method', payment.channel], ['Payment reference', payment.reference],
          ['Amount paid', amountPaid], ['Payment date', payment.paid_at], ['Payment status', 'Paid'],
        ];
        const availablePaymentRows = paymentRows.filter(([, value]) => typeof value === 'string' && value.trim());
        const notes = typeof (content as { additional_notes?: unknown }).additional_notes === 'string'
          ? reminderHtmlToPlainText(cleanConfirmationNotes((content as { additional_notes: string }).additional_notes))
          : '';
        const placeholderNotes = `• Race kit claiming will be on:\n  - Pre-Race Day: To be announced (Event Venue)\n  - Race Day: To be announced\n• For registration inquiries, please email racedecksupport@gmail.com.`;
        const organizerPhone = typeof content.organizer_phone === 'string' && content.organizer_phone.trim()
          ? `Organizer phone: ${content.organizer_phone.trim()}` : '';
        const pickup = typeof (content as { pickup_location?: unknown }).pickup_location === 'string' ? (content as { pickup_location: string }).pickup_location.trim() : '';
        const delivery = (content as { delivery_details?: Record<string, unknown> }).delivery_details ?? {};
        const deliveryRate = (content as { delivery_rate?: Record<string, unknown> }).delivery_rate ?? {};
        const claimingDetails = [
          pickup ? `Pickup location: ${pickup}` : '',
          ...[
            ['Delivery area', delivery.locality], ['Delivery address', delivery.address], ['Contact person', delivery.contactPerson],
            ['Mobile number', delivery.mobileNumber], ['Delivery instructions', delivery.instructions],
            ['Delivery rate', deliveryRate.name], ['Delivery fee', formatEmailAmount(deliveryRate.amount, content.currency)],
          ].filter(([, value]) => typeof value === 'string' && value.trim()).map(([label, value]) => `${label}: ${value}`),
        ].filter(Boolean);
        const paymentSection = availablePaymentRows.length
          ? `PAYMENT DETAILS\n${availablePaymentRows.map(([label, value]) => `${label}: ${value}`).join('\n')}`
          : '';
        const notesContent = [placeholderNotes, claimingDetails.length ? `Selected race kit option\n${claimingDetails.join('\n')}` : '', notes, organizerPhone].filter(Boolean).join('\n\n');
        const additionalNotesSection = `ADDITIONAL NOTES\n${notesContent}`;
        return [paymentSection, additionalNotesSection].filter(Boolean).join('\n\n');
      })()
    : '';
  const registrationReference = typeof content.registration_reference === 'string' && content.registration_reference.trim()
    ? `Your registration reference is ${content.registration_reference}. Please find your payment summary below.`
    : 'Please find your payment summary below.';
  const confirmationIntro = content.type === 'registration_confirmed'
    ? `Dear ${String(content.participant_name ?? 'Participant')},\n\nYour registration for ${String(content.event_name ?? 'this event')} is officially confirmed! Thank you for completing your payment through RaceDeck PH.\n\n${registrationReference}\n\nYour QR registration ticket is attached to this email. Kindly present it to authorized event staff during race kit claiming.`
    : plainBody;
  return `${confirmationIntro}${eventDetails}${breakdownLines ? `\n\nPayment summary\n${breakdownLines}` : ''}${confirmationSections ? `\n\n${confirmationSections}` : ''}${typeof content.payment_scope === 'string' ? `\n${content.payment_scope}` : ''}\n\nNeed help? Contact racedecksupport@gmail.com.\n\nThis is an automatically generated email. Please do not reply.`;
}

function contentResultPlainText(content: Record<string, unknown>): string {
  const fields: Array<[string, unknown]> = [['Participant', content.participant_name], ['Category', content.category_name], ['Registration reference', content.registration_reference], ['Bib number', content.bib_number], ['Finish time', content.finish_time], ['Rank', content.rank]];
  const lines = fields.filter(([, value]) => typeof value === 'string' && value.trim()).map(([label, value]) => `${label}: ${value}`);
  return lines.length ? `\n\n${lines.join('\n')}` : '';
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
    admin.from('events').select('name,event_date,venue,assembly_time,start_time,banner_url,banner_position_x,banner_position_y,banner_zoom').eq('id', registration.event_id).maybeSingle(),
    admin.from('race_categories').select('name').eq('id', registration.category_id).maybeSingle(),
    admin.from('bibs').select('bib_number,bib_code').eq('registration_id', registration.id).eq('status', 'active').maybeSingle(),
  ]);
  if (!event || !category) return null;
  const qr = await registrationQrDataUrl(registration.id);
  const eventDate = event.event_date ? new Date(event.event_date).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed';
  const banner = await loadSafeEventBannerDataUrl(event.banner_url);
  const pdf = await renderToBuffer(React.createElement(RegistrationTicketTemplate, { data: {
    event: event.name, eventDate, eventTime: event.assembly_time ?? event.start_time ?? undefined, venue: event.venue ?? '',
    participant: `${registration.first_name} ${registration.last_name}`,
    registration: registration.registration_number, category: category.name,
    bibNumber: bib?.bib_code ?? (bib?.bib_number ? String(bib.bib_number) : undefined), qr: qr.dataUrl, banner,
    racedeckLogo: getRaceDeckLogoDataUri(),
    bannerPositionX: event.banner_position_x, bannerPositionY: event.banner_position_y, bannerZoom: event.banner_zoom, status: 'CONFIRMED',
  } }) as unknown as React.ReactElement);
  return { filename: `RaceDeck-ticket-${registration.registration_number.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`, content: Buffer.from(pdf).toString('base64') };
}

async function certificateAttachment(message: EmailRow): Promise<{ filename: string; content: string } | null> {
  const snapshot = message.template_snapshot;
  const content = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot as Record<string, unknown> : {};
  const certificateId = typeof content.certificate_id === 'string' ? content.certificate_id : null;
  if (!certificateId || !message.registration_id || !message.event_id) return null;
  const admin = createAdminClient();
  const { data: certificate } = await admin.from('certificates')
    .select('certificate_reference,template_snapshot,status,revoked_at')
    .eq('id', certificateId).eq('registration_id', message.registration_id).eq('event_id', message.event_id)
    .eq('status', 'issued').is('revoked_at', null).maybeSingle();
  if (!certificate || !certificate.template_snapshot || typeof certificate.template_snapshot !== 'object' || Array.isArray(certificate.template_snapshot)) return null;
  const data = certificate.template_snapshot as unknown as Parameters<typeof CertificateTemplate>[0]['data'];
  const pdf = await renderToBuffer(React.createElement(CertificateTemplate, { data }) as unknown as React.ReactElement);
  const filename = `${String(certificate.certificate_reference || 'RaceDeck-certificate').replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
  return { filename, content: Buffer.from(pdf).toString('base64') };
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
    if (content.type === 'registration_pending') {
      if (!message.payment_id) {
        const { error } = await admin.from('email_messages').update({
          status: 'suppressed', failure_reason: 'Pending registration email has no linked payment', next_attempt_at: null,
        }).eq('id', message.id).eq('status', 'sending');
        if (error) throw error;
        return;
      }
      const { data: pendingPayment, error: paymentLookupError } = await admin.from('payments')
        .select('status,expires_at').eq('id', message.payment_id).maybeSingle();
      if (paymentLookupError) throw paymentLookupError;
      const expired = pendingPayment?.expires_at ? Date.parse(pendingPayment.expires_at) <= Date.now() : false;
      if (!pendingPayment || pendingPayment.status !== 'pending' || expired) {
        const { error: ineligibleError } = await admin.from('email_messages').update({
          status: 'suppressed', failure_reason: 'Registration is no longer awaiting an eligible payment', next_attempt_at: null,
        }).eq('id', message.id).eq('status', 'sending');
        if (ineligibleError) throw ineligibleError;
        return;
      }
    }
    if (content.type === 'registration_confirmed') {
      if (!message.payment_id || !message.registration_id) {
        const { error } = await admin.from('email_messages').update({
          status: 'suppressed', failure_reason: 'Confirmed registration email requires linked payment and registration records', next_attempt_at: null,
        }).eq('id', message.id).eq('status', 'sending');
        if (error) throw error;
        return;
      }
      const [{ data: paidPayment, error: paymentLookupError }, { data: confirmedRegistration, error: registrationLookupError }] = await Promise.all([
        admin.from('payments').select('status').eq('id', message.payment_id).maybeSingle(),
        admin.from('registrations').select('status').eq('id', message.registration_id).maybeSingle(),
      ]);
      if (paymentLookupError) throw paymentLookupError;
      if (registrationLookupError) throw registrationLookupError;
      if (paidPayment?.status !== 'succeeded' || confirmedRegistration?.status !== 'confirmed') {
        const { error } = await admin.from('email_messages').update({
          status: 'suppressed', failure_reason: 'Confirmation email requires verified successful payment and confirmed registration', next_attempt_at: null,
        }).eq('id', message.id).eq('status', 'sending');
        if (error) throw error;
        return;
      }
    }
    const attachments: Array<{ filename: string; content: string; content_id?: string }> = [];
    if (content.type === 'registration_pending' || content.type === 'registration_confirmed') {
      attachments.push(getRaceDeckLogoEmailAttachment());
    }
    if (content.type === 'registration_confirmed') {
      const [ticket, receipt] = await Promise.allSettled([registrationTicketAttachment(message), receiptAttachment(message)]);
      if (ticket.status === 'rejected' || !ticket.value) throw new Error('Confirmed registration ticket could not be generated');
      attachments.push(ticket.value);
      if (receipt.status === 'fulfilled' && receipt.value) attachments.push(receipt.value);
    }
    if (content.type === 'certificate_ready') {
      const certificate = await certificateAttachment(message);
      if (!certificate) throw new Error('Issued certificate PDF is not available for this registration');
      attachments.push(certificate);
    }
    await waitForSesSlot(admin);
    sesSendStarted = true;
    const { messageId: providerMessageId } = await sendAmazonSesEmail({
      idempotencyKey: message.id,
      to: message.recipient_email,
      ...(content.type === 'event_reminder' || content.type === 'race_reminder' ? { fromEmail: EVENT_REMINDER_FROM_EMAIL } : {}),
      subject: message.subject,
      text: renderPlainBody(message),
      html: content.type === 'event_reminder' || content.type === 'race_reminder' ? undefined : renderBody(message),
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
