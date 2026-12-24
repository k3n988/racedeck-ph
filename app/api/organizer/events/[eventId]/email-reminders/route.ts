import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { decodeReminderContent, encodeReminderContent, reminderHtmlToPlainText, sanitizeReminderHtml } from '@/lib/email/reminder-content';
import { isAmazonSesConfigured } from '@/lib/email/amazon-ses.service';
import { MANUAL_REMINDER_RETRY_LIMIT } from '@/lib/email/delivery-policy';
import { eventReminderSubject, reminderDaysBeforeFromLeadTime } from '@/lib/email/event-reminder-template';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const REMINDER_KEY = 'organizer_event_reminder';
const REMINDER_TYPES_TO_DISABLE = ['race_reminder', 'race_tomorrow', 'race_kit_claiming_deadline', 'custom'] as const;
const DELIVERY_PAGE_SIZE = 10;
const DELIVERY_STATUSES = ['queued', 'sending', 'delivered', 'failed', 'bounced', 'suppressed'] as const;
const leadTimeSchema = z.union([z.literal(10080), z.literal(4320), z.literal(1440)]);
const bodySchema = z.object({
  lead_time_minutes: leadTimeSchema,
  reminder_purpose: z.enum(['race_day', 'race_kit_claiming']).default('race_day'),
  enabled: z.boolean(),
  email_subject: z.string().trim().max(200).optional(),
  email_body: z.string().trim().min(1).max(12000),
  email_body_format: z.enum(['text', 'html']),
});

async function authorize(eventId: string) {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) } as const;
  const supabase = await createClient();
  const { data: event } = await supabase.from('events').select('id,organization_id,name,event_date').eq('id', eventId).maybeSingle();
  if (!event) return { response: NextResponse.json({ error: 'Event not found' }, { status: 404 }) } as const;
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership) return { response: NextResponse.json({ error: 'Event not found' }, { status: 404 }) } as const;
  if (!(await hasPermission(membership.organization_id, 'manage_email_reminders', eventId))) {
    return { response: NextResponse.json({ error: 'Email reminder permission required' }, { status: 403 }) } as const;
  }
  return { context, event } as const;
}

export async function GET(request: Request, { params }: { params: { eventId: string } }) {
  const result = await authorize(params.eventId);
  if ('response' in result) return result.response;
  const admin = createAdminClient();
  const requestedPage = Number.parseInt(new URL(request.url).searchParams.get('page') ?? '1', 10);
  const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
  const [{ data: settings, error }, { count: recipientCount, error: recipientError }] = await Promise.all([
    admin.from('event_reminder_settings')
      .select('id,event_id,reminder_key,reminder_type,lead_time_minutes,enabled,instructions,custom_schedule_at,created_at,updated_at')
      .eq('event_id', params.eventId).eq('organization_id', result.event.organization_id)
      .eq('reminder_key', REMINDER_KEY).limit(1),
    admin.from('registrations').select('id', { count: 'exact', head: true })
      .eq('event_id', params.eventId).eq('status', 'confirmed').not('email', 'is', null).neq('email', ''),
  ]);
  if (error || recipientError) {
    console.error('Unable to load reminder settings', error ?? recipientError);
    return NextResponse.json({ error: 'Reminder settings could not be loaded. Check the Supabase reminder and email migrations.' }, { status: 500 });
  }

  const saved = settings?.[0] ?? null;
  const { data: priorEmail, error: emailError } = saved
    ? await admin.from('email_messages').select('created_at').eq('event_id', params.eventId)
      .eq('reminder_setting_id', saved.id).eq('email_type', 'race_reminder').limit(1).maybeSingle()
    : { data: null, error: null };
  if (emailError) {
    console.error('Unable to load reminder delivery state', emailError);
    return NextResponse.json({ error: 'Reminder delivery status could not be loaded.' }, { status: 500 });
  }
  const content = decodeReminderContent(saved?.instructions ?? null, result.event.name);
  const dispatchedAt = content.dispatched_at ?? priorEmail?.created_at ?? null;
  const emptyCounts = { queued: 0, sending: 0, accepted: 0, delivered: 0, failed: 0, bounced: 0, suppressed: 0 };
  let delivery = { items: [] as Array<Record<string, unknown>>, page, page_size: DELIVERY_PAGE_SIZE, total: 0, counts: emptyCounts };
  if (saved) {
    const scope = () => admin.from('email_messages').select('id', { count: 'exact', head: true })
      .eq('event_id', params.eventId).eq('organization_id', result.event.organization_id)
      .eq('reminder_setting_id', saved.id).eq('email_type', 'race_reminder');
    const [pageResult, ...countResults] = await Promise.all([
      admin.from('email_messages')
        .select('id,recipient_email,registration_id,status,retry_count,provider_message_id,failure_reason,queued_at,sent_at,delivered_at,updated_at,provider_metadata,registrations(registration_number,first_name,last_name)', { count: 'exact' })
        .eq('event_id', params.eventId).eq('organization_id', result.event.organization_id)
        .eq('reminder_setting_id', saved.id).eq('email_type', 'race_reminder')
        .order('queued_at', { ascending: false }).range((page - 1) * DELIVERY_PAGE_SIZE, page * DELIVERY_PAGE_SIZE - 1),
      ...DELIVERY_STATUSES.map((status) => scope().eq('status', status)),
      scope().eq('status', 'sending').not('provider_message_id', 'is', null),
    ]);
    if (pageResult.error || countResults.some((item) => item.error)) {
      console.error('Unable to load reminder delivery records', pageResult.error ?? countResults.find((item) => item.error)?.error);
      return NextResponse.json({ error: 'Reminder delivery records could not be loaded.' }, { status: 500 });
    }
    const counts = {
      queued: countResults[0].count ?? 0,
      sending: Math.max(0, (countResults[1].count ?? 0) - (countResults[6].count ?? 0)),
      delivered: countResults[2].count ?? 0,
      failed: countResults[3].count ?? 0,
      bounced: countResults[4].count ?? 0,
      suppressed: countResults[5].count ?? 0,
      accepted: countResults[6].count ?? 0,
    };
    delivery = {
      items: (pageResult.data ?? []).map((item) => {
        const metadata = typeof item.provider_metadata === 'object' && item.provider_metadata !== null && !Array.isArray(item.provider_metadata)
          ? item.provider_metadata as Record<string, unknown>
          : {};
        const retries = typeof metadata.manual_retry_count === 'number' ? metadata.manual_retry_count : 0;
        return { ...item, retryable: item.status === 'failed' && Boolean(item.provider_message_id) && retries < MANUAL_REMINDER_RETRY_LIMIT, retry_limit_reached: retries >= MANUAL_REMINDER_RETRY_LIMIT };
      }),
      page,
      page_size: DELIVERY_PAGE_SIZE,
      total: pageResult.count ?? 0,
      counts,
    };
  }
  return NextResponse.json({
    event_date: result.event.event_date,
    event_name: result.event.name,
    recipient_count: recipientCount ?? 0,
    delivery,
    setting: saved ? {
      id: saved.id,
      reminder_key: saved.reminder_key,
      lead_time_minutes: saved.lead_time_minutes,
      reminder_purpose: saved.reminder_type === 'race_kit_claiming_deadline' ? 'race_kit_claiming' : 'race_day',
      enabled: saved.enabled,
      email_subject: eventReminderSubject(reminderDaysBeforeFromLeadTime(saved.lead_time_minutes), result.event.name),
      email_body: content.body,
      email_body_format: content.body_format,
      dispatched_at: dispatchedAt,
    } : null,
  });
}

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const result = await authorize(params.eventId);
  if ('response' in result) return result.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid reminder date and enter an announcement.' }, { status: 400 });

  const admin = createAdminClient();
  const { data: existingSetting, error: settingError } = await admin.from('event_reminder_settings').select('id')
    .eq('event_id', params.eventId).eq('organization_id', result.event.organization_id).eq('reminder_key', REMINDER_KEY).maybeSingle();
  if (settingError) return NextResponse.json({ error: 'Reminder settings could not be checked.' }, { status: 500 });
  const { data: priorEmail, error: emailError } = existingSetting
    ? await admin.from('email_messages').select('id').eq('event_id', params.eventId)
      .eq('reminder_setting_id', existingSetting.id).eq('email_type', 'race_reminder').limit(1).maybeSingle()
    : { data: null, error: null };
  if (emailError) {
    console.error('Unable to check reminder delivery', emailError);
    return NextResponse.json({ error: 'Reminder delivery status could not be checked' }, { status: 500 });
  }
  if (priorEmail) return NextResponse.json({ error: 'This event reminder has already been queued and cannot be changed.' }, { status: 409 });

  if (parsed.data.enabled) {
    if (!isAmazonSesConfigured()) {
      return NextResponse.json({ error: 'Email delivery is not configured yet. Contact RaceDeck support before scheduling reminders.' }, { status: 503 });
    }
    const { count, error: recipientError } = await admin.from('registrations').select('id', { count: 'exact', head: true })
      .eq('event_id', params.eventId).eq('status', 'confirmed').not('email', 'is', null).neq('email', '');
    if (recipientError) {
      console.error('Unable to verify reminder recipients', recipientError);
      return NextResponse.json({ error: 'Eligible participants could not be checked.' }, { status: 500 });
    }
    if (!count) return NextResponse.json({ error: 'There are no confirmed participants with an email address to receive this reminder.' }, { status: 409 });
  }

  const scheduledAt = new Date(`${result.event.event_date}T00:00:00+08:00`).getTime() - parsed.data.lead_time_minutes * 60_000;
  if (parsed.data.enabled && scheduledAt <= Date.now()) {
    return NextResponse.json({ error: 'That reminder time has already passed. Choose a later reminder time.' }, { status: 400 });
  }

  const sanitizedBody = parsed.data.email_body_format === 'html' ? sanitizeReminderHtml(parsed.data.email_body) : parsed.data.email_body;
  const plainBody = parsed.data.email_body_format === 'html' ? reminderHtmlToPlainText(sanitizedBody) : sanitizedBody;
  if (!plainBody.trim() || plainBody.length > 4000) {
    return NextResponse.json({ error: 'The announcement must contain 1 to 4,000 characters.' }, { status: 400 });
  }

  const { error: disableError } = await admin.from('event_reminder_settings').update({ enabled: false })
    .eq('event_id', params.eventId).eq('organization_id', result.event.organization_id)
    .in('reminder_type', REMINDER_TYPES_TO_DISABLE).neq('reminder_key', REMINDER_KEY);
  if (disableError) {
    console.error('Unable to disable older event reminders', disableError);
    return NextResponse.json({ error: 'Existing reminders could not be replaced' }, { status: 500 });
  }
  const instructions = encodeReminderContent({
    subject: eventReminderSubject(reminderDaysBeforeFromLeadTime(parsed.data.lead_time_minutes), result.event.name),
    body: sanitizedBody,
    body_format: parsed.data.email_body_format,
    dispatched_at: null,
  });
  const { data, error } = await admin.from('event_reminder_settings').upsert({
    reminder_key: REMINDER_KEY,
    reminder_type: parsed.data.reminder_purpose === 'race_kit_claiming'
      ? 'race_kit_claiming_deadline'
      : parsed.data.lead_time_minutes === 1440 ? 'race_tomorrow' : 'race_reminder',
    lead_time_minutes: parsed.data.lead_time_minutes,
    enabled: parsed.data.enabled,
    instructions,
    custom_schedule_at: null,
    organization_id: result.event.organization_id,
    event_id: params.eventId,
  }, { onConflict: 'event_id,reminder_key' }).select('id,reminder_key,reminder_type,lead_time_minutes,enabled,instructions').single();
  if (error) {
    console.error('Unable to save reminder settings', error);
    return NextResponse.json({ error: 'Reminder settings could not be saved' }, { status: 500 });
  }

  return NextResponse.json({ setting: {
    id: data.id,
    reminder_key: data.reminder_key,
    lead_time_minutes: data.lead_time_minutes,
    reminder_purpose: data.reminder_type === 'race_kit_claiming_deadline' ? 'race_kit_claiming' : 'race_day',
    enabled: data.enabled,
    email_subject: eventReminderSubject(reminderDaysBeforeFromLeadTime(data.lead_time_minutes), result.event.name),
    email_body: sanitizedBody,
    email_body_format: parsed.data.email_body_format,
    dispatched_at: null,
  } });
}
