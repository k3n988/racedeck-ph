export type EventReminderDaysBefore = 1 | 3 | 7;

export type EventReminderTemplateInput = {
  subject: string;
  announcement: string;
  participantName: string;
  eventName: string;
  eventDate: string;
  eventTime?: string | null;
  venue?: string | null;
};

export type RenderedEventReminder = {
  subject: string;
  text: string;
  contentType: 'text/plain';
};

/** The shared plain-text template used by scheduled delivery, previews, and test sends. */
export function renderEventReminderEmail(input: EventReminderTemplateInput): RenderedEventReminder {
  const eventName = input.eventName.trim() || 'your event';
  const subject = input.subject.replace(/[\r\n\x00]/g, ' ').trim() || `Reminder: ${eventName}`;
  const participantName = input.participantName.replace(/[\r\n\x00]/g, ' ').trim() || 'Participant';
  const announcement = input.announcement.replace(/\r\n?/g, '\n').trim()
    || `This is a reminder that ${eventName} is coming up. Please review your registration for event details.`;
  const detailLines = [
    `Event: ${eventName}`,
    `Date: ${input.eventDate.trim() || 'To be confirmed'}`,
    ...(input.eventTime?.trim() ? [`Assembly / start time: ${input.eventTime.trim()}`] : []),
    ...(input.venue?.trim() ? [`Venue: ${input.venue.trim()}`] : []),
  ];

  return {
    subject,
    text: [`Dear ${participantName},`, '', announcement, '', ...detailLines].join('\n'),
    contentType: 'text/plain',
  };
}

export function reminderDaysBeforeFromLeadTime(minutes: number): EventReminderDaysBefore {
  if (minutes === 10_080) return 7;
  if (minutes === 4_320) return 3;
  return 1;
}
