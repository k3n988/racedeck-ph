import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { isAmazonSesConfigured } from '@/lib/email/amazon-ses.service';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const bodySchema = z.object({ message_id: z.string().uuid() });
const MANUAL_RETRY_LIMIT = 3;

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: event } = await supabase.from('events').select('id,organization_id').eq('id', params.eventId).maybeSingle();
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  if (!(await hasPermission(membership.organization_id, 'manage_certificates', params.eventId))) {
    return NextResponse.json({ error: 'Certificate permission required' }, { status: 403 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'A valid certificate email is required.' }, { status: 400 });
  if (!isAmazonSesConfigured()) {
    return NextResponse.json({ error: 'Email delivery is not configured. Contact RaceDeck support.' }, { status: 503 });
  }

  const admin = createAdminClient();
  const { data: certificateSettings, error: certificateSettingsError } = await admin.from('event_certificate_settings')
    .select('enabled').eq('event_id', params.eventId).eq('organization_id', event.organization_id).maybeSingle();
  if (certificateSettingsError) return NextResponse.json({ error: 'Certificate settings could not be checked.' }, { status: 500 });
  if (!certificateSettings?.enabled) return NextResponse.json({ error: 'E-certificates are disabled for this event.' }, { status: 409 });
  const { data: message, error: messageError } = await admin.from('email_messages')
    .select('id,organization_id,event_id,registration_id,recipient_user_id,email_type,status,provider_message_id,recipient_email,provider_metadata,idempotency_key,template_version,template_snapshot,subject')
    .eq('id', parsed.data.message_id).eq('event_id', params.eventId).eq('organization_id', event.organization_id)
    .eq('email_type', 'e_certificate_available').maybeSingle();
  if (messageError) {
    console.error('Certificate delivery retry target could not be loaded', messageError);
    return NextResponse.json({ error: 'Certificate delivery could not be checked.' }, { status: 500 });
  }
  if (!message?.registration_id) return NextResponse.json({ error: 'Certificate email not found.' }, { status: 404 });
  if (message.status !== 'failed' || !message.provider_message_id) {
    return NextResponse.json({ error: 'Only emails confirmed as failed by the delivery provider can be retried. Bounced or suppressed emails cannot be resent here.' }, { status: 409 });
  }

  const certificateKey = message.idempotency_key?.match(/^(?:certificate:([0-9a-f-]{36}):email|certificate-email-retry:([0-9a-f-]{36}):\d+)$/i);
  const certificateId = certificateKey?.[1] ?? certificateKey?.[2] ?? '';
  const [{ data: certificate, error: certificateError }, { data: registration, error: registrationError }] = await Promise.all([
    admin.from('certificates').select('id,status').eq('id', certificateId).eq('event_id', params.eventId)
      .eq('organization_id', event.organization_id).eq('registration_id', message.registration_id).maybeSingle(),
    admin.from('registrations').select('email,status').eq('id', message.registration_id).eq('event_id', params.eventId).maybeSingle(),
  ]);
  if (certificateError || registrationError) {
    console.error('Certificate retry eligibility could not be checked', certificateError ?? registrationError);
    return NextResponse.json({ error: 'Certificate and participant eligibility could not be checked.' }, { status: 500 });
  }
  if (!certificate || certificate.status !== 'issued') return NextResponse.json({ error: 'This certificate is no longer active.' }, { status: 409 });
  const validEmail = z.string().trim().email().safeParse(registration?.email ?? '');
  if (!registration || registration.status !== 'confirmed' || !validEmail.success) {
    return NextResponse.json({ error: 'This participant is no longer confirmed or has no valid email address.' }, { status: 409 });
  }

  const metadata = typeof message.provider_metadata === 'object' && message.provider_metadata !== null && !Array.isArray(message.provider_metadata)
    ? message.provider_metadata as Record<string, unknown>
    : {};
  const retryCount = typeof metadata.manual_retry_count === 'number' ? metadata.manual_retry_count : 0;
  if (retryCount >= MANUAL_RETRY_LIMIT) return NextResponse.json({ error: 'The manual retry limit has been reached.' }, { status: 409 });
  const now = new Date().toISOString();
  const { data: queued, error: queueError } = await admin.from('email_messages').insert({
    recipient_email: validEmail.data, recipient_user_id: message.recipient_user_id,
    organization_id: event.organization_id, event_id: params.eventId, registration_id: message.registration_id,
    email_type: 'e_certificate_available', template_version: message.template_version,
    template_snapshot: message.template_snapshot, subject: message.subject, status: 'queued', queued_at: now,
    idempotency_key: `certificate-email-retry:${certificate.id}:${retryCount + 1}`,
    provider_metadata: { ...metadata, manual_retry_count: retryCount + 1, last_manual_retry_at: now, previous_provider_message_id: message.provider_message_id },
  }).select('id').maybeSingle();
  if (queueError) {
    console.error('Certificate email retry could not be queued', queueError);
    if (queueError.code === '23505') return NextResponse.json({ error: 'This certificate email retry has already been queued.' }, { status: 409 });
    return NextResponse.json({ error: 'The certificate email could not be queued for retry.' }, { status: 500 });
  }
  if (!queued) return NextResponse.json({ error: 'The certificate email could not be queued for retry.' }, { status: 500 });
  return NextResponse.json({ queued: true, message_id: queued.id }, { status: 202 });
}
