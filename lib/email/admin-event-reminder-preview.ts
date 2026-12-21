import 'server-only';

import { decodeReminderContent, reminderHtmlToPlainText } from '@/lib/email/reminder-content';
import { renderEventReminderEmail, type EventReminderDaysBefore } from '@/lib/email/event-reminder-template';
import { createAdminClient } from '@/lib/supabase/admin';

export async function loadAdminEventReminderPreview(input: {
  eventId: string;
  daysBefore: EventReminderDaysBefore;
  participantName: string;
}) {
  const admin = createAdminClient();
  const { data: event, error: eventError } = await admin.from('events')
    .select('id,name,event_date,assembly_time,start_time,venue')
    .eq('id', input.eventId).maybeSingle();
  if (eventError || !event) throw new Error('The selected event could not be loaded.');

  const { data: setting, error: settingError } = await admin.from('event_reminder_settings')
    .select('instructions')
    .eq('event_id', input.eventId)
    .eq('reminder_key', 'organizer_event_reminder')
    .maybeSingle();
  if (settingError) throw new Error('The event reminder content could not be loaded.');

  const content = decodeReminderContent(setting?.instructions ?? null, event.name);
  const announcement = content.body_format === 'html' ? reminderHtmlToPlainText(content.body) : content.body;
  const eventDate = event.event_date
    ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }).format(new Date(`${event.event_date}T12:00:00+08:00`))
    : 'To be confirmed';
  const rendered = renderEventReminderEmail({
    subject: content.subject,
    announcement,
    participantName: input.participantName,
    eventName: event.name,
    eventDate,
    eventTime: event.assembly_time ?? event.start_time,
    venue: event.venue,
  });

  return {
    eventId: event.id,
    eventName: event.name,
    eventDate,
    daysBefore: input.daysBefore,
    participantName: input.participantName,
    ...rendered,
  };
}
