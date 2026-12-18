import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import React from 'react';
import QRCode from 'qrcode';
import { renderToBuffer } from '@react-pdf/renderer';
import { requireInternalApiRoles } from '@/lib/auth/rbac';
import { isAmazonSesConfigured, sendAmazonSesEmail } from '@/lib/email/amazon-ses.service';
import { renderBody, renderPlainBody } from '@/lib/email/email.service';
import { RegistrationTicketTemplate } from '@/lib/invoices/registration-ticket-template';
import { loadSafeEventBannerDataUrl } from '@/lib/invoices/safe-event-banner';
import { CertificateTemplate } from '@/lib/certificates/certificate-template';
import { decodeReminderContent } from '@/lib/email/reminder-content';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const PREVIEW_CONFIRMATION = 'SEND ONE TEST EMAIL';
type PreviewKind = 'registration_pending' | 'registration_confirmed' | 'reminder' | 'certificate';

export async function POST(request: Request) {
  const access = await requireInternalApiRoles(['admin', 'super_admin']);
  if ('response' in access) return access.response;

  if (process.env.RACEDECK_SES_TEST_SEND_ENABLED !== 'true') {
    return NextResponse.json({ error: 'SES test sends are disabled for this environment.' }, { status: 503 });
  }
  const recipient = process.env.SES_TEST_RECIPIENT_EMAIL?.trim().toLowerCase();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return NextResponse.json({ error: 'Configure a dedicated SES test recipient before sending.' }, { status: 503 });
  }
  if (!isAmazonSesConfigured()) return NextResponse.json({ error: 'Amazon SES is not configured.' }, { status: 503 });

  const body = await request.json().catch(() => null) as { event_id?: unknown; kind?: unknown; reminder_id?: unknown; confirmation?: unknown } | null;
  if (!body || typeof body.confirmation !== 'string' || body.confirmation.trim() !== PREVIEW_CONFIRMATION || typeof body.event_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.event_id)
    || !['registration_pending', 'registration_confirmed', 'reminder', 'certificate'].includes(String(body.kind))
    || (body.kind === 'reminder' && (typeof body.reminder_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.reminder_id)))) {
    return NextResponse.json({ error: 'Choose a valid event and email preview, then confirm the one-message test send.' }, { status: 400 });
  }

  let stage = 'database_setup';
  try {
    const admin = createAdminClient();
    stage = 'event_lookup';
    const [{ data: event, error: eventError }, { data: category }] = await Promise.all([
      admin.from('events').select('id,name,event_date,assembly_time,start_time,venue,banner_url,banner_position_x,banner_position_y,banner_zoom,slug').eq('id', body.event_id).maybeSingle(),
      admin.from('race_categories').select('name,registration_fee').eq('event_id', body.event_id).order('registration_fee').limit(1).maybeSingle(),
    ]);
    if (eventError || !event) return NextResponse.json({ error: 'The selected event could not be loaded.' }, { status: 404 });

    const kind = body.kind as PreviewKind;
    const reference = `TEST-${randomUUID().slice(0, 8).toUpperCase()}`;
    const participantName = 'RaceDeck Email Preview';
    const categoryName = category?.name ?? 'Sample category';
    const registrationFee = Number(category?.registration_fee ?? 300);
    const adminFee = 30;
    const amount = Number.isFinite(registrationFee) && registrationFee >= 0 ? registrationFee : 300;
    const eventDate = event.event_date ? new Date(event.event_date).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed';
    const eventTime = event.assembly_time ?? event.start_time ?? 'To be confirmed';
    stage = 'event_banner_load';
    const bannerData = await loadSafeEventBannerDataUrl(event.banner_url);
    const bannerUrl = typeof event.banner_url === 'string' ? event.banner_url : null;
    const confirmationScope = 'TEST PREVIEW ONLY — no real registration, payment, or race-kit claim was created.';
    const paymentBreakdown = {
      registration_fee: `PHP ${amount.toFixed(2)}`,
      administration_fee: `PHP ${adminFee.toFixed(2)}`,
      total: `PHP ${(amount + adminFee).toFixed(2)}`,
    };

    let reminderContent: ReturnType<typeof decodeReminderContent> | null = null;
    if (kind === 'reminder') {
      stage = 'reminder_lookup';
      const { data: reminder, error: reminderError } = await admin.from('event_reminder_settings')
        .select('id,event_id,reminder_key,instructions')
        .eq('id', body.reminder_id as string).eq('event_id', event.id).eq('reminder_key', 'organizer_event_reminder').maybeSingle();
      if (reminderError || !reminder) return NextResponse.json({ error: 'The selected organizer reminder could not be loaded for this event.' }, { status: 404 });
      reminderContent = decodeReminderContent(reminder.instructions, event.name);
    }
    const subject = kind === 'registration_pending'
      ? `[TEST] Registration pending — ${event.name}`
      : kind === 'registration_confirmed'
        ? `[TEST] Registration Confirmed – ${event.name}`
        : kind === 'reminder'
          ? `[TEST] ${reminderContent?.subject ?? `Reminder: ${event.name}`}`
          : `[TEST] E-certificate preview – ${event.name}`;
    const snapshot = kind === 'registration_pending'
      ? {
          type: kind, body: 'This is an administrator-requested email preview. Do not make a payment from this sample.',
          event_name: event.name, event_date: eventDate, event_time: eventTime, venue: event.venue ?? '', banner_url: bannerUrl,
          banner_position_x: event.banner_position_x, banner_position_y: event.banner_position_y, banner_zoom: event.banner_zoom,
          participant_name: participantName, registration_reference: reference, category_name: categoryName,
          payment_breakdown: paymentBreakdown, payment_scope: confirmationScope,
        }
      : kind === 'registration_confirmed' ? {
          type: kind, body: `Dear ${participantName}, your registration for ${event.name} is officially confirmed. Thank you for completing your payment through RaceDeck PH.`,
          event_name: event.name, event_date: eventDate, event_time: eventTime, venue: event.venue ?? '', banner_url: bannerUrl,
          banner_position_x: event.banner_position_x, banner_position_y: event.banner_position_y, banner_zoom: event.banner_zoom,
          participant_name: participantName, registration_reference: reference, category_name: categoryName,
          payment_reference: 'TEST-PAYMENT-NOT-REAL', payment_amount: amount + adminFee, currency: 'PHP',
          registration_status: 'TEST PREVIEW - NOT VALID', bib_number: 'TEST', payment_breakdown: paymentBreakdown,
          payment_details: { provider: 'PayMongo', channel: 'GCash', reference: 'TEST-PAYMENT-NOT-REAL', amount: amount + adminFee, currency: 'PHP', paid_at: new Date().toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) },
          payment_scope: confirmationScope,
        }
        : kind === 'reminder' ? {
          type: 'event_reminder', body: reminderContent?.body ?? `Reminder: ${event.name}`,
          body_format: reminderContent?.body_format ?? 'text', event_name: event.name,
          event_date: eventDate, event_time: eventTime, venue: event.venue ?? '', banner_url: bannerUrl,
          banner_position_x: event.banner_position_x, banner_position_y: event.banner_position_y, banner_zoom: event.banner_zoom,
          payment_scope: 'TEST PREVIEW ONLY — this organizer-configured reminder was sent once to the dedicated test recipient only.',
        }
          : {
            type: 'certificate_ready', body: `Congratulations! This is a RaceDeck e-certificate preview for ${event.name}. The attached sample certificate is for testing only.`,
            event_name: event.name, event_date: eventDate, venue: event.venue ?? '', participant_name: participantName,
            category_name: categoryName, registration_reference: reference, bib_number: 'TEST',
            finish_time: '', rank: '', download_url: '',
          };
    const message = {
      subject,
      template_snapshot: snapshot,
      rendered_body_reference: null as string | null,
    } as Parameters<typeof renderBody>[0];
    const attachments: Array<{ filename: string; content: string; content_id?: string }> = [];

    if (kind === 'registration_confirmed') {
      stage = 'sample_ticket_generation';
      const testQr = await QRCode.toDataURL(`RACEDECK-TEST-TICKET:${randomUUID()}`);
      attachments.push({ filename: `RaceDeck-TEST-ticket-${reference}.pdf`, content: Buffer.from(await renderToBuffer(React.createElement(RegistrationTicketTemplate, { data: {
        event: event.name, eventDate, eventTime, venue: event.venue ?? '', participant: participantName,
        registration: reference, category: categoryName, bibNumber: 'TEST', qr: testQr, banner: bannerData ?? undefined,
        bannerPositionX: event.banner_position_x, bannerPositionY: event.banner_position_y, bannerZoom: event.banner_zoom,
        status: 'TEST PREVIEW - NOT VALID',
      } }) as unknown as React.ReactElement)).toString('base64') });
    }
    if (kind === 'certificate') {
      stage = 'sample_certificate_generation';
      const sampleCertificate = {
        participant: participantName, event: event.name, category: categoryName, date: eventDate,
        venue: event.venue ?? '', bib: 'TEST', finishTime: '', rank: '', reference,
        verification: `TEST-${randomUUID()}`, organizer: 'RaceDeck test preview', signature: '',
        title: 'Certificate of Participation', presentation: 'Proudly presented to',
        recognition: `For participating in ${event.name}`,
        message: 'TEST PREVIEW ONLY — this sample is not an issued certificate.',
      };
      const certificatePdf = await renderToBuffer(React.createElement(CertificateTemplate, { data: sampleCertificate }) as unknown as React.ReactElement);
      attachments.push({ filename: `RaceDeck-TEST-certificate-${reference}.pdf`, content: Buffer.from(certificatePdf).toString('base64') });
    }

    stage = 'ses_send';
    const { messageId } = await sendAmazonSesEmail({
      idempotencyKey: `test-${randomUUID()}`,
      to: recipient,
      subject,
      text: renderPlainBody(message),
      html: renderBody(message),
      attachments,
    });

    const { error: auditError } = await admin.from('audit_logs').insert({
      actor_user_id: access.context.user.id,
      actor_role_context: access.context.internalRoles[0] ?? 'admin',
      action: 'ses_test_email_sent',
      resource_type: 'communication',
      resource_id: event.id,
      event_id: event.id,
      new_values: { kind, provider: 'amazon_ses_v2', provider_message_id: messageId, test_only: true },
    });
    if (auditError) console.error('SES test-send audit record failed', auditError);
    return NextResponse.json({ sent: true, kind, recipient, message_id: messageId, note: 'This was one test message. It did not enter or process the participant email queue.' });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown_error';
    const status = error && typeof error === 'object' && '$metadata' in error
      ? (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata?.httpStatusCode
      : undefined;
    const httpStatus = typeof status === 'number' ? status : null;
    const requestId = error && typeof error === 'object' && '$metadata' in error
      ? (error as { $metadata?: { requestId?: unknown } }).$metadata?.requestId
      : undefined;
    const providerMessage = error instanceof Error
      ? error.message.slice(0, 600).replace(/(AKIA|ASIA)[A-Z0-9]{16}/g, '[redacted-access-key]')
      : undefined;
    const deniedPrincipal = providerMessage?.match(/\bUser ['"]([^'"]+)['"]/i)?.[1] ?? null;
    const deniedAction = providerMessage?.match(/not authorized to perform ['"]([^'"]+)['"]/i)?.[1] ?? null;
    const deniedResource = providerMessage?.match(/on resource ['"]([^'"]+)['"]/i)?.[1] ?? null;
    const awsRequestId = typeof requestId === 'string' ? requestId : null;
    const diagnostic = errorName === 'AccessDeniedException'
      ? {
          awsRequestId,
          principal: deniedPrincipal,
          action: deniedAction,
          resource: deniedResource,
          runtimeRegion: process.env.AWS_REGION?.trim() || null,
          runtimeSender: process.env.SES_FROM_EMAIL?.trim() || null,
          runtimeConfigurationSet: process.env.SES_CONFIGURATION_SET?.trim() || null,
          runtimeCredentialSource: process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY ? 'environment credentials' : 'AWS SDK default provider chain',
        }
      : null;
    console.error('SES test email failed', { stage, errorName, httpStatus, ...diagnostic, providerMessage });
    if (stage === 'ses_send' && httpStatus === null) {
      return NextResponse.json({ error: 'SES did not return a definite result. Check the Gmail inbox and SES event logs before retrying to avoid a duplicate test email.' }, { status: 502 });
    }
    if (stage === 'ses_send') {
      return NextResponse.json({ error: `SES rejected the test email (${errorName}${httpStatus ? `, HTTP ${httpStatus}` : ''}). Check the SES sending permission and verified identities.`, diagnostic }, { status: 502 });
    }
    const stageMessage: Record<string, string> = {
      database_setup: 'The local Supabase admin connection is not configured.',
      event_lookup: 'Could not load the selected event from the connected Supabase database.',
      reminder_lookup: 'Could not load the selected organizer reminder.',
      event_banner_load: 'Could not prepare the selected event banner for the test ticket.',
      sample_ticket_generation: 'Could not generate the sample PDF ticket. Check the local PDF renderer setup.',
      sample_certificate_generation: 'Could not generate the sample e-certificate. Check the local PDF renderer setup.',
    };
    return NextResponse.json({ error: `${stageMessage[stage] ?? 'The test email could not be prepared.'} (${errorName}${httpStatus ? `, HTTP ${httpStatus}` : ''})` }, { status: 502 });
  }
}
