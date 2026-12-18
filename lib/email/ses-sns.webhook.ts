import 'server-only';

import crypto from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { AUTOMATIC_EMAIL_RETRY_LIMIT } from '@/lib/email/delivery-policy';
import type { Database, Json } from '@/types/database.types';

type SnsEnvelope = {
  Type?: unknown;
  Subject?: unknown;
  Message?: unknown;
  MessageId?: unknown;
  TopicArn?: unknown;
  Timestamp?: unknown;
  Signature?: unknown;
  SignatureVersion?: unknown;
  SigningCertURL?: unknown;
  SubscribeURL?: unknown;
  Token?: unknown;
};

type SesMessage = {
  eventType?: unknown;
  notificationType?: unknown;
  mail?: { messageId?: unknown; destination?: unknown };
  delivery?: { timestamp?: unknown; recipients?: unknown };
  bounce?: { timestamp?: unknown; bounceType?: unknown; bouncedRecipients?: unknown };
  complaint?: { timestamp?: unknown; complainedRecipients?: unknown };
  [key: string]: unknown;
};

export class SesSnsValidationError extends Error {}

const signingKeyCache = new Map<string, crypto.KeyObject>();

function invalid(message: string): never { throw new SesSnsValidationError(message); }

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('SES feedback notification is not configured');
  return value;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function canonicalString(envelope: SnsEnvelope): string {
  const type = envelope.Type;
  const fields = type === 'Notification'
    ? ['Message', 'MessageId', ...(envelope.Subject === undefined ? [] : ['Subject']), 'Timestamp', 'TopicArn', 'Type']
    : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];
  return fields.map((field) => `${field}\n${String((envelope as Record<string, unknown>)[field] ?? '')}\n`).join('');
}

function validCertificateUrl(value: unknown): URL {
  if (typeof value !== 'string') invalid('Invalid SNS signing certificate URL');
  const url = new URL(value);
  const region = env('AWS_REGION');
  const allowedHosts = new Set([`sns.${region}.amazonaws.com`, ...(region === 'us-east-1' ? ['sns.amazonaws.com'] : [])]);
  if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname) || url.port || url.username || url.password
    || !/^\/SimpleNotificationService-[A-Za-z0-9_-]+\.pem$/.test(url.pathname) || url.search || url.hash) {
    invalid('Invalid SNS signing certificate URL');
  }
  return url;
}

async function verifyEnvelope(envelope: SnsEnvelope): Promise<void> {
  const expectedTopic = env('SES_SNS_TOPIC_ARN');
  if (envelope.TopicArn !== expectedTopic || typeof envelope.Message !== 'string' || typeof envelope.MessageId !== 'string'
    || typeof envelope.Timestamp !== 'string' || !['1', '2'].includes(String(envelope.SignatureVersion))
    || typeof envelope.Signature !== 'string') invalid('Invalid SNS notification envelope');
  const certificateUrl = validCertificateUrl(envelope.SigningCertURL);
  let publicKey = signingKeyCache.get(certificateUrl.href);
  if (!publicKey) {
    const response = await fetch(certificateUrl, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok || Number(response.headers.get('content-length') ?? 0) > 16_384) throw new Error('SNS certificate could not be loaded');
    const certificate = await response.text();
    if (certificate.length > 16_384) invalid('SNS certificate is too large');
    try { publicKey = crypto.createPublicKey(certificate); }
    catch { invalid('SNS signing certificate is invalid'); }
    signingKeyCache.set(certificateUrl.href, publicKey);
    if (signingKeyCache.size > 16) signingKeyCache.delete(signingKeyCache.keys().next().value as string);
  }
  const algorithm = envelope.SignatureVersion === '1' ? 'RSA-SHA1' : 'RSA-SHA256';
  const verifier = crypto.createVerify(algorithm);
  verifier.update(canonicalString(envelope));
  verifier.end();
  let valid = false;
  try { valid = verifier.verify(publicKey, Buffer.from(envelope.Signature, 'base64')); }
  catch { invalid('Invalid SNS notification signature'); }
  if (!valid) invalid('Invalid SNS notification signature');
}

function recipientAddresses(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === 'string') return [entry.trim().toLowerCase()];
    const address = record(entry).emailAddress;
    return typeof address === 'string' ? [address.trim().toLowerCase()] : [];
  }).filter(Boolean);
}

type SesMessageStatus = Extract<Database['public']['Enums']['email_status'], 'accepted' | 'delivered' | 'failed' | 'bounced' | 'suppressed' | 'complained'>;

function statusForEvent(eventType: string): SesMessageStatus | null {
  if (eventType === 'Send') return 'accepted';
  if (eventType === 'Delivery') return 'delivered';
  if (eventType === 'DeliveryDelay') return 'accepted';
  if (eventType === 'Bounce') return 'bounced';
  if (eventType === 'Complaint') return 'complained';
  if (eventType === 'Rendering Failure' || eventType === 'Reject') return 'failed';
  if (eventType === 'Suppressed') return 'suppressed';
  return null;
}

export async function processSesSnsWebhook(rawBody: string): Promise<{ duplicate: boolean; updated: boolean; subscriptionConfirmed?: boolean }> {
  let envelope: SnsEnvelope;
  try { envelope = JSON.parse(rawBody) as SnsEnvelope; }
  catch { invalid('Invalid SNS request body'); }
  await verifyEnvelope(envelope);
  if (envelope.Type === 'SubscriptionConfirmation') {
    if (typeof envelope.SubscribeURL !== 'string') invalid('Invalid SNS subscription confirmation');
    const subscribeUrl = new URL(envelope.SubscribeURL);
    const region = env('AWS_REGION');
    const allowedHosts = new Set([`sns.${region}.amazonaws.com`, ...(region === 'us-east-1' ? ['sns.amazonaws.com'] : [])]);
    if (subscribeUrl.protocol !== 'https:' || !allowedHosts.has(subscribeUrl.hostname) || subscribeUrl.port || subscribeUrl.username || subscribeUrl.password) {
      invalid('Invalid SNS subscription confirmation URL');
    }
    const confirmed = await fetch(subscribeUrl, { method: 'GET', signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!confirmed.ok) throw new Error('SNS subscription confirmation failed');
    return { duplicate: false, updated: false, subscriptionConfirmed: true };
  }
  if (envelope.Type !== 'Notification' || typeof envelope.Message !== 'string' || typeof envelope.MessageId !== 'string') {
    return { duplicate: false, updated: false };
  }

  let messageData: SesMessage;
  try { messageData = JSON.parse(envelope.Message) as SesMessage; }
  catch { invalid('Invalid SES feedback payload'); }
  const eventType = String(messageData.eventType ?? messageData.notificationType ?? '');
  const bounceType = typeof messageData.bounce?.bounceType === 'string' ? messageData.bounce.bounceType : undefined;
  const status = statusForEvent(eventType);
  const providerMessageId = messageData.mail?.messageId;
  const occurredValue = messageData.delivery?.timestamp ?? messageData.bounce?.timestamp ?? messageData.complaint?.timestamp;
  const occurredAt = typeof occurredValue === 'string' && Number.isFinite(Date.parse(occurredValue)) ? new Date(occurredValue).toISOString() : new Date().toISOString();
  if (!status || typeof providerMessageId !== 'string') return { duplicate: false, updated: false };

  const targets = eventType === 'Bounce'
    ? recipientAddresses(messageData.bounce?.bouncedRecipients)
    : eventType === 'Complaint'
      ? recipientAddresses(messageData.complaint?.complainedRecipients)
      : recipientAddresses(messageData.delivery?.recipients ?? messageData.mail?.destination);
  const admin = createAdminClient();
  const { data: email } = await admin.from('email_messages').select('id,status,provider_message_id,recipient_email,sent_at,delivered_at')
    .eq('provider_message_id', providerMessageId).maybeSingle();
  if (!email || (targets.length && !targets.includes(email.recipient_email.toLowerCase()))) return { duplicate: false, updated: false };

  const logEventType: Database['public']['Enums']['email_delivery_event_type'] = eventType === 'DeliveryDelay'
    ? 'delivery_delay'
    : status === 'accepted' ? 'accepted' : status;
  const { error: logError } = await admin.from('email_delivery_logs').insert({
    email_message_id: email.id,
    provider_event_id: envelope.MessageId,
    provider_message_id: providerMessageId,
    event_type: logEventType,
    occurred_at: occurredAt,
    provider_response: {
      provider: 'amazon_ses_v2',
      event_type: eventType,
      event_time: occurredAt,
      provider_message_id: providerMessageId,
      ...(bounceType ? { bounce_type: bounceType } : {}),
    } as Json,
    failure_reason: status === 'failed' || status === 'bounced' ? `SES event: ${eventType}${bounceType ? ` (${bounceType})` : ''}` : null,
  });
  const duplicate = logError?.code === '23505';
  if (logError && !duplicate) throw logError;

  if ((status === 'bounced' && bounceType === 'Permanent') || status === 'complained') {
    const reason = status === 'complained' ? 'complaint' : 'permanent_bounce';
    const { error } = await admin.rpc('suppress_email_address', {
      p_email: email.recipient_email,
      p_reason: reason,
      p_provider_event_id: envelope.MessageId,
    });
    if (error) throw error;
  }
  if (email.status === 'delivered' || email.status === 'bounced' || email.status === 'complained' || email.status === 'suppressed') {
    return { duplicate, updated: false };
  }
  if (status === 'failed' && email.status !== 'accepted') return { duplicate, updated: false };
  const update = eventType === 'DeliveryDelay'
    ? null
    : status === 'delivered'
    ? { status, sent_at: email.sent_at ?? occurredAt, delivered_at: occurredAt, failure_reason: null, next_attempt_at: null }
    : status === 'accepted'
      ? { status, sent_at: email.sent_at ?? occurredAt, failure_reason: null, next_attempt_at: null }
      : {
          status,
          failure_reason: `SES event: ${eventType}${bounceType ? ` (${bounceType})` : ''}`,
          next_attempt_at: null,
          ...(status === 'failed' ? { retry_count: AUTOMATIC_EMAIL_RETRY_LIMIT } : {}),
        };
  if (!update) return { duplicate, updated: false };
  const { error: updateError } = await admin.from('email_messages').update(update).eq('id', email.id);
  if (updateError) throw updateError;
  return { duplicate, updated: true };
}
