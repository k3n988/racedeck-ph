import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { isAmazonSesConfigured } from '@/lib/email/amazon-ses.service';
import { MANUAL_REMINDER_RETRY_LIMIT } from '@/lib/email/delivery-policy';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const bodySchema = z.object({ message_id: z.string().uuid() });

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: event } = await supabase.from('events').select('id,organization_id').eq('id', params.eventId).maybeSingle();
  if (!event) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership) return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  if (!(await hasPermission(membership.organization_id, 'manage_email_reminders', params.eventId))) {
    return NextResponse.json({ error: 'Email reminder permission required' }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'A valid reminder message is required.' }, { status: 400 });
  const admin = createAdminClient();
  const { data: message, error: messageError } = await admin.from('email_messages')
    .select('id,organization_id,event_id,registration_id,reminder_setting_id,email_type,status,provider_message_id,recipient_email,provider_metadata')
    .eq('id', parsed.data.message_id).eq('event_id', params.eventId)
    .eq('organization_id', membership.organization_id).eq('email_type', 'race_reminder').maybeSingle();
  if (messageError) {
    console.error('Unable to load reminder retry target', messageError);
    return NextResponse.json({ error: 'Reminder delivery could not be checked.' }, { status: 500 });
  }
  if (!message || !message.reminder_setting_id) return NextResponse.json({ error: 'Reminder message not found.' }, { status: 404 });
  const { data: reminderSetting, error: settingError } = await admin.from('event_reminder_settings').select('id')
    .eq('id', message.reminder_setting_id).eq('event_id', params.eventId)
    .eq('organization_id', membership.organization_id).eq('reminder_key', 'organizer_event_reminder').maybeSingle();
  if (settingError) return NextResponse.json({ error: 'Reminder ownership could not be checked.' }, { status: 500 });
  if (!reminderSetting) return NextResponse.json({ error: 'Reminder message not found.' }, { status: 404 });
  if (message.status !== 'failed' || !message.provider_message_id) {
    return NextResponse.json({ error: 'Only provider-confirmed failed reminders can be retried. Bounced, suppressed, and unconfirmed messages cannot be resent here.' }, { status: 409 });
  }
  if (!isAmazonSesConfigured()) {
    return NextResponse.json({ error: 'Email delivery is not configured. Contact RaceDeck support.' }, { status: 503 });
  }

  const { data: registration, error: registrationError } = message.registration_id
    ? await admin.from('registrations').select('email,status').eq('id', message.registration_id)
      .eq('event_id', params.eventId).maybeSingle()
    : { data: null, error: null };
  if (registrationError) {
    console.error('Unable to verify reminder registration before retry', registrationError);
    return NextResponse.json({ error: 'Participant eligibility could not be checked.' }, { status: 500 });
  }
  if (!registration || registration.status !== 'confirmed' || !registration.email?.trim()) {
    return NextResponse.json({ error: 'This participant is no longer confirmed or has no valid email address. The reminder was not retried.' }, { status: 409 });
  }

  const metadata = typeof message.provider_metadata === 'object' && message.provider_metadata !== null && !Array.isArray(message.provider_metadata)
    ? message.provider_metadata as Record<string, unknown>
    : {};
  const manualRetryCount = typeof metadata.manual_retry_count === 'number' ? metadata.manual_retry_count : 0;
  if (manualRetryCount >= MANUAL_REMINDER_RETRY_LIMIT) {
    return NextResponse.json({ error: 'The manual retry limit has been reached. Contact RaceDeck support for help.' }, { status: 409 });
  }

  const { data: queued, error: updateError } = await admin.from('email_messages').update({
    recipient_email: registration.email.trim(),
    status: 'queued',
    retry_count: 0,
    next_attempt_at: null,
    provider_message_id: null,
    sent_at: null,
    delivered_at: null,
    failure_reason: null,
    queued_at: new Date().toISOString(),
    idempotency_key: `organizer-reminder-retry:${message.id}:${randomUUID()}`,
    provider_metadata: {
      ...metadata,
      manual_retry_count: manualRetryCount + 1,
      last_manual_retry_at: new Date().toISOString(),
      previous_provider_message_id: message.provider_message_id,
    },
  }).eq('id', message.id).eq('status', 'failed').eq('provider_message_id', message.provider_message_id)
    .select('id').maybeSingle();
  if (updateError) {
    console.error('Unable to queue reminder retry', updateError);
    return NextResponse.json({ error: 'The reminder could not be queued for retry.' }, { status: 500 });
  }
  if (!queued) return NextResponse.json({ error: 'This reminder changed while you were retrying. Refresh the delivery list.' }, { status: 409 });
  return NextResponse.json({ queued: true, message_id: queued.id }, { status: 202 });
}
