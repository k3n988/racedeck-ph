import 'server-only';

import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const runtimeConfig = z.object({
  AWS_REGION: z.string().trim().min(1),
  SES_FROM_EMAIL: z.string().trim().email(),
});

type SesAttachment = {
  filename: string;
  content: string;
  content_id?: string;
  content_type?: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
};
export type SesEmailInput = {
  idempotencyKey: string;
  to: string;
  fromEmail?: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: SesAttachment[];
};

let sesClient: SESv2Client | null = null;
let clientRegion: string | null = null;

function config() {
  const parsed = runtimeConfig.safeParse({ AWS_REGION: process.env.AWS_REGION, SES_FROM_EMAIL: process.env.SES_FROM_EMAIL });
  if (!parsed.success) throw new Error('Amazon SES configuration is incomplete or invalid');
  return parsed.data;
}

function getClient(region: string): SESv2Client {
  if (!sesClient || clientRegion !== region) {
    sesClient?.destroy();
    // SES SendEmail has no idempotency token. Avoid a transparent SDK retry
    // after a network timeout that could duplicate a message already accepted.
    sesClient = new SESv2Client({ region, maxAttempts: 1 });
    clientRegion = region;
  }
  return sesClient;
}

function safeHeader(value: string): string {
  return value.replace(/[\r\n\x00]/g, '').replace(/["\\]/g, '').trim();
}

function base64Lines(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '';
}

function wrapEncoded(value: string): string {
  return value.match(/.{1,76}/g)?.join('\r\n') ?? '';
}

function textPart(contentType: string, value: string): string {
  return [`Content-Type: ${contentType}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', base64Lines(value)].join('\r\n');
}

function mimePart(contentType: string, body: string, encoded: boolean): string {
  return [`Content-Type: ${contentType}`, ...(encoded ? ['Content-Transfer-Encoding: base64'] : []), '', body].join('\r\n');
}

function buildRawMime(input: SesEmailInput, sender: string): Uint8Array {
  const messageBoundary = `rd_${randomUUID().replace(/-/g, '')}`;
  const alternativeBoundary = `${messageBoundary}_alt`;
  const relatedBoundary = `${messageBoundary}_rel`;
  const mixedBoundary = `${messageBoundary}_mix`;
  const inlineAttachments = (input.attachments ?? []).filter((attachment) => attachment.content_id);
  const fileAttachments = (input.attachments ?? []).filter((attachment) => !attachment.content_id);

  const hasHtml = typeof input.html === 'string';
  let contentType = hasHtml ? `multipart/alternative; boundary="${alternativeBoundary}"` : 'text/plain; charset=UTF-8';
  let body = hasHtml ? [
    `--${alternativeBoundary}`, textPart('text/plain', input.text),
    `--${alternativeBoundary}`, textPart('text/html', input.html as string),
    `--${alternativeBoundary}--`,
  ].join('\r\n') : base64Lines(input.text);

  if (inlineAttachments.length) {
    body = [
      `--${relatedBoundary}`, mimePart(contentType, body, !hasHtml),
      ...inlineAttachments.flatMap((attachment) => [
        `--${relatedBoundary}`,
        `Content-Type: image/png; name="${safeHeader(attachment.filename)}"`,
        'Content-Transfer-Encoding: base64',
        `Content-ID: <${safeHeader(attachment.content_id ?? '')}>`,
        `Content-Disposition: inline; filename="${safeHeader(attachment.filename)}"`,
        '',
        wrapEncoded(attachment.content),
      ]),
      `--${relatedBoundary}--`,
    ].join('\r\n');
    contentType = `multipart/related; boundary="${relatedBoundary}"`;
  }

  if (fileAttachments.length) {
    body = [
      `--${mixedBoundary}`, mimePart(contentType, body, !hasHtml),
      ...fileAttachments.flatMap((attachment) => [
        `--${mixedBoundary}`,
        `Content-Type: ${attachment.content_type ?? 'application/pdf'}; name="${safeHeader(attachment.filename)}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${safeHeader(attachment.filename)}"`,
        '',
        wrapEncoded(attachment.content),
      ]),
      `--${mixedBoundary}--`,
    ].join('\r\n');
    contentType = `multipart/mixed; boundary="${mixedBoundary}"`;
  }

  const encodedSubject = Buffer.from(safeHeader(input.subject), 'utf8').toString('base64');
  const messageId = /^[a-f0-9-]{36}$/i.test(input.idempotencyKey) ? input.idempotencyKey : randomUUID();
  const raw = [
    `From: RaceDeck PH <${safeHeader(sender)}>`,
    `To: ${safeHeader(input.to)}`,
    `Subject: =?UTF-8?B?${encodedSubject}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${messageId}@racedeck.e-ternalsolutions.com>`,
    'MIME-Version: 1.0',
    `Content-Type: ${contentType}`,
    ...(!hasHtml && !inlineAttachments.length && !fileAttachments.length ? ['Content-Transfer-Encoding: base64'] : []),
    '',
    body,
  ].join('\r\n');
  return new Uint8Array(Buffer.from(raw, 'utf8'));
}

export function isAmazonSesConfigured(): boolean {
  return runtimeConfig.safeParse({ AWS_REGION: process.env.AWS_REGION, SES_FROM_EMAIL: process.env.SES_FROM_EMAIL }).success
    && Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

export async function sendAmazonSesEmail(input: SesEmailInput): Promise<{ messageId: string }> {
  const settings = config();
  const destination = z.string().trim().email().safeParse(input.to);
  const sender = z.string().trim().email().safeParse(input.fromEmail ?? settings.SES_FROM_EMAIL);
  if (!destination.success) throw new Error('Email recipient address is invalid');
  if (!sender.success) throw new Error('Email sender address is invalid');
  if (!input.subject.trim() || input.subject.length > 998) throw new Error('Email subject is invalid');
  const result = await getClient(settings.AWS_REGION).send(new SendEmailCommand({
    // Keep this the bare verified address so an IAM ses:FromAddress condition
    // can match it. The MIME From header supplies the display name.
    FromEmailAddress: sender.data,
    ...(process.env.SES_CONFIGURATION_SET ? { ConfigurationSetName: process.env.SES_CONFIGURATION_SET } : {}),
    Destination: { ToAddresses: [destination.data] },
    Content: { Raw: { Data: buildRawMime(input, sender.data) } },
  }));
  if (!result.MessageId) throw new Error('Amazon SES did not return a message identifier');
  return { messageId: result.MessageId };
}
