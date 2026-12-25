import 'server-only';

import { decodeReminderContent } from '@/lib/email/reminder-content';
import {
  EVENT_REMINDER_FROM_EMAIL,
  EVENT_REMINDER_FROM_NAME,
  formatEventReminderDate,
  formatEventReminderTime,
  publicEventDetailsUrl,
  renderConfiguredEventReminder,
  renderEventReminderEmail,
  type EventReminderDaysBefore,
} from '@/lib/email/event-reminder-template';
import { createAdminClient } from '@/lib/supabase/admin';

export async function loadAdminEventReminderPreview(input: {
  eventId: string;
  daysBefore: EventReminderDaysBefore;
  participantName: string;
}) {
  const admin = createAdminClient();
  const { data: event, error: eventError } = await admin.from('events')
    .select('id,organization_id,slug,name,event_date,assembly_time,gun_start_time,venue')
    .eq('id', input.eventId).maybeSingle();
  if (eventError || !event) throw new Error('The selected event could not be loaded.');

  const [{ data: setting, error: settingError }, { data: organizer, error: organizerError }, { data: categories, error: categoryError }] = await Promise.all([
    admin.from('event_reminder_settings').select('instructions').eq('event_id', input.eventId).eq('reminder_key', 'organizer_event_reminder').maybeSingle(),
    admin.from('organizations').select('name').eq('id', event.organization_id).maybeSingle(),
    admin.from('race_categories').select('id,name,gun_start_time').eq('event_id', input.eventId).order('name'),
  ]);
  if (settingError) throw new Error('The saved reminder subject and message could not be loaded.');
  if (organizerError) throw new Error('The event organizer could not be loaded.');
  if (categoryError) throw new Error('The event race categories could not be loaded.');

  const category = categories?.[0] ?? null;
  const eventDate = formatEventReminderDate(event.event_date);
  const values = {
    daysBefore: input.daysBefore,
    participantName: input.participantName,
    eventName: event.name,
    eventDate,
    eventUrl: publicEventDetailsUrl(event.slug),
    venue: event.venue,
    categoryName: category?.name,
    gunStartTime: formatEventReminderTime(category?.gun_start_time ?? null)
      ?? formatEventReminderTime(event.gun_start_time),
    assemblyTime: formatEventReminderTime(event.assembly_time),
    organizerName: organizer?.name,
  };
  const rendered = renderEventReminderEmail(values);
  const content = decodeReminderContent(setting?.instructions ?? null, event.name);
  const email = renderConfiguredEventReminder({ subject: setting ? content.subject : rendered.subject, message: setting ? content.body : null, values });

  return {
    eventId: event.id,
    eventName: event.name,
    eventDate,
    daysBefore: input.daysBefore,
    participantName: input.participantName,
    from: `${EVENT_REMINDER_FROM_NAME} <${EVENT_REMINDER_FROM_EMAIL}>`,
    ...rendered,
    subject: email.subject,
    text: email.text,
  };
}
