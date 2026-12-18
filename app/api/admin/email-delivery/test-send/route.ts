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
import { isSafeCertificateAssetUrl } from '@/lib/certificates/asset-url';
import { readCertificateLayout } from '@/lib/certificates/layout';
import { decodeReminderContent } from '@/lib/email/reminder-content';
import { buildConfirmationAdditionalNotes } from '@/lib/email/confirmation-notes';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const PREVIEW_CONFIRMATION = 'SEND ONE TEST EMAIL';
type PreviewKind = 'registration_pending' | 'registration_confirmed' | 'reminder' | 'certificate_default' | 'certificate_custom';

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
    || !['registration_pending', 'registration_confirmed', 'reminder', 'certificate_default', 'certificate_custom'].includes(String(body.kind))
    || (body.kind === 'reminder' && (typeof body.reminder_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.reminder_id)))) {
    return NextResponse.json({ error: 'Choose a valid event and email preview, then confirm the one-message test send.' }, { status: 400 });
  }

  let stage = 'database_setup';
  try {
    const admin = createAdminClient();
    stage = 'event_lookup';
    const [{ data: event, error: eventError }, { data: category }] = await Promise.all([
      admin.from('events').select('id,organization_id,name,event_date,assembly_time,start_time,venue,logo_url,banner_url,banner_position_x,banner_position_y,banner_zoom,slug').eq('id', body.event_id).maybeSingle(),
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
    let organizerAdditionalNotes = '';
    if (kind === 'reminder') {
      stage = 'reminder_lookup';
      const { data: reminder, error: reminderError } = await admin.from('event_reminder_settings')
        .select('id,event_id,reminder_key,instructions')
        .eq('id', body.reminder_id as string).eq('event_id', event.id).eq('reminder_key', 'organizer_event_reminder').maybeSingle();
      if (reminderError || !reminder) return NextResponse.json({ error: 'The selected organizer reminder could not be loaded for this event.' }, { status: 404 });
      reminderContent = decodeReminderContent(reminder.instructions, event.name);
    }
    if (kind === 'registration_confirmed') {
      const [pagesResult, kitsResult, remindersResult, schedulesResult] = await Promise.all([
        admin.from('event_content_pages').select('page_key,title,content').eq('event_id', event.id),
        admin.from('race_kit_configs').select('race_kit_items(item_name,is_active,details)').eq('event_id', event.id).eq('status', 'active'),
        admin.from('event_reminder_settings').select('reminder_type,custom_schedule_at,instructions').eq('event_id', event.id).eq('enabled', true),
        admin.from('event_schedules').select('label,scheduled_at,notes').eq('event_id', event.id),
      ]);
      const failures = [pagesResult.error, kitsResult.error, remindersResult.error, schedulesResult.error].filter(Boolean);
      if (failures.length) console.warn('Some organizer confirmation note sources could not be loaded for the email test', { codes: failures.map((error) => error?.code) });
      organizerAdditionalNotes = buildConfirmationAdditionalNotes({
        pages: pagesResult.data ?? [], kits: kitsResult.data ?? [],
        reminders: remindersResult.data ?? [], schedules: schedulesResult.data ?? [],
      });
    }
    let certificateRenderData: React.ComponentProps<typeof CertificateTemplate>['data'] | null = null;
    if (kind === 'certificate_default' || kind === 'certificate_custom') {
      stage = 'certificate_settings_lookup';
      const { data: settings, error: settingsError } = await admin.from('event_certificate_settings')
        .select('template_id,certificate_title,event_logo_reference,organizer_logo_reference,signature_image_reference,signatory_name,signatory_position,certificate_message,sponsor_logo_config,certificate_type')
        .eq('event_id', event.id).eq('organization_id', event.organization_id).maybeSingle();
      if (settingsError) {
        console.error('Test certificate settings lookup failed', settingsError);
        return NextResponse.json({ error: 'Certificate settings could not be loaded. Check the certificate migrations and event setup.' }, { status: 503 });
      }
      if (!settings?.template_id) return NextResponse.json({ error: 'Choose and save a certificate template for this event before testing e-certificates.' }, { status: 409 });

      const { data: template, error: templateError } = await admin.from('certificate_templates')
        .select('name,certificate_title,version,background_asset_reference,event_logo_reference,organizer_logo_reference,signature_image_reference,signatory_name,signatory_position,certificate_message')
        .eq('id', settings.template_id).eq('status', 'active')
        .or(`is_system_template.eq.true,organization_id.eq.${event.organization_id}`).maybeSingle();
      if (templateError || !template) {
        console.error('Test certificate template lookup failed', templateError);
        return NextResponse.json({ error: 'The saved certificate template is unavailable for this event.' }, { status: 409 });
      }

      const layout = readCertificateLayout(settings.sponsor_logo_config);
      const customMode = kind === 'certificate_custom';
      if (customMode && !layout.custom_template_reference) {
        return NextResponse.json({ error: 'Upload and save a custom certificate design in this event’s certificate settings before testing it.' }, { status: 409 });
      }
      const backgroundReference = customMode ? layout.custom_template_reference : layout.background_reference ?? template.background_asset_reference;
      const eventLogoReference = customMode ? null : settings.event_logo_reference ?? event.logo_url ?? template.event_logo_reference;
      const organizerLogoReference = customMode ? null : settings.organizer_logo_reference ?? template.organizer_logo_reference;
      const signatories = layout.signatories.length ? layout.signatories : (settings.signatory_name || settings.signatory_position || settings.signature_image_reference || template.signatory_name || template.signatory_position || template.signature_image_reference ? [{
        id: 'primary-signatory',
        name: settings.signatory_name ?? template.signatory_name ?? '',
        position: settings.signatory_position ?? template.signatory_position ?? '',
        signature_image_reference: settings.signature_image_reference ?? template.signature_image_reference,
      }] : []);
      if ([backgroundReference, eventLogoReference, organizerLogoReference, ...signatories.map((item) => item.signature_image_reference)].some((reference) => !isSafeCertificateAssetUrl(reference))) {
        return NextResponse.json({ error: 'The saved certificate contains an image from an unapproved storage location.' }, { status: 409 });
      }
      certificateRenderData = {
        participant: participantName, event: event.name, category: categoryName, date: eventDate,
        venue: event.venue ?? '', bib: 'TEST', finishTime: '', rank: '', reference,
        verification: `TEST-${randomUUID()}`, organizer: 'RaceDeck test preview', signature: settings.signatory_name ?? template.signatory_name ?? '',
        signaturePosition: settings.signatory_position ?? template.signatory_position ?? '',
        title: settings.certificate_title || template.certificate_title || (settings.certificate_type === 'completion' ? 'Certificate of Completion' : 'Certificate of Participation'),
        templateName: template.name, presentation: 'Proudly presented to',
        recognition: settings.certificate_type === 'completion' ? `For successfully completing ${event.name}` : `For participating in ${event.name}`,
        message: settings.certificate_message ?? template.certificate_message ?? '',
        eventLogo: eventLogoReference, organizerLogo: organizerLogoReference,
        signatureImage: signatories[0]?.signature_image_reference ?? null,
        signatories, signatoryPositions: layout.signatory_positions,
        templateMode: customMode ? 'custom' : 'default', backgroundReference,
        participantNamePosition: layout.participant_name_position, elementPositions: layout.element_positions,
        hiddenComponents: layout.hidden_components, contentOverrides: layout.content_overrides,
        elementProperties: layout.element_properties,
      };
    }

    const testSubjectId = randomUUID().slice(0, 8).toUpperCase();
    const subject = kind === 'registration_pending'
      ? `[TEST ${testSubjectId}] Order Confirmation Email for ${event.name}`
      : kind === 'registration_confirmed'
        ? `[TEST ${testSubjectId}] Registration Confirmed – ${event.name}`
        : kind === 'reminder'
          ? `[TEST ${testSubjectId}] ${reminderContent?.subject ?? `Reminder: ${event.name}`}`
          : `[TEST ${testSubjectId}] E-certificate preview – ${event.name}`;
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
          ...(organizerAdditionalNotes ? { additional_notes: organizerAdditionalNotes } : {}),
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
    if (kind === 'certificate_default' || kind === 'certificate_custom') {
      stage = 'sample_certificate_generation';
      if (!certificateRenderData) throw new Error('Test certificate data was not prepared.');
      const certificatePdf = await renderToBuffer(React.createElement(CertificateTemplate, { data: certificateRenderData }) as unknown as React.ReactElement);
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
      certificate_settings_lookup: 'Could not load the event’s saved certificate settings.',
    };
    return NextResponse.json({ error: `${stageMessage[stage] ?? 'The test email could not be prepared.'} (${errorName}${httpStatus ? `, HTTP ${httpStatus}` : ''})` }, { status: 502 });
  }
}
