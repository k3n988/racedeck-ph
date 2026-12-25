export type EventReminderDaysBefore = 1 | 3 | 7;

export const EVENT_REMINDER_FROM_NAME = 'RaceDeck PH';
export const EVENT_REMINDER_FROM_EMAIL = 'notifications@racedeck.e-ternalsolutions.com';

export type EventReminderTemplateInput = {
  daysBefore: EventReminderDaysBefore;
  participantName: string;
  eventName: string;
  eventDate: string;
  eventUrl?: string | null;
  venue?: string | null;
  categoryName?: string | null;
  gunStartTime?: string | null;
  assemblyTime?: string | null;
  organizerName?: string | null;
  instructions?: string | null;
};

export type RenderedEventReminder = {
  fromName: typeof EVENT_REMINDER_FROM_NAME;
  fromEmail: typeof EVENT_REMINDER_FROM_EMAIL;
  subject: string;
  text: string;
  contentType: 'text/plain';
};

function cleanLine(value: string | null | undefined): string {
  return value?.replace(/[\r\n\x00]/g, ' ').replace(/\s+/g, ' ').trim() ?? '';
}

function intro(daysBefore: EventReminderDaysBefore, eventName: string): string {
  if (daysBefore === 7) return eventName
    ? `Only 7 days to go until ${eventName}! We hope you're getting ready for race day.`
    : "Only 7 days to go! We hope you're getting ready for race day.";
  if (daysBefore === 3) return 'Race day is just 3 days away! Review your event details and finalize your plans.';
  return 'Race day is tomorrow! Please review your event details before heading out.';
}

function preparation(daysBefore: EventReminderDaysBefore): string {
  if (daysBefore === 7) return 'Please review the event details and prepare your race essentials ahead of the event.';
  if (daysBefore === 3) return 'Please check the event instructions and get your race essentials ready.';
  return 'Please check the event instructions and have your race essentials ready for tomorrow.';
}

function closing(daysBefore: EventReminderDaysBefore): string {
  if (daysBefore === 7) return "We look forward to seeing you at the starting line!";
  if (daysBefore === 3) return "We look forward to seeing you soon at the starting line!";
  return "We look forward to seeing you tomorrow!";
}

export function eventReminderSubject(daysBefore: EventReminderDaysBefore, rawEventName: string): string {
  const eventName = cleanLine(rawEventName);
  const milestone = daysBefore === 7 ? '7 Days to Go!' : daysBefore === 3 ? '3 Days to Go!' : 'Race Day Is Tomorrow!';
  return `${milestone}${eventName ? ` ${eventName}` : ''}`;
}

export function defaultEventReminderMessage(input: Omit<EventReminderTemplateInput, 'participantName'>): string {
  return renderEventReminderEmail({
    ...input,
    participantName: '{{PARTICIPANT_NAME}}',
  }).text;
}

export function hasUnsupportedReminderTemplateTokens(value: string): boolean {
  return /\{\{(?!PARTICIPANT_NAME\}\})[^{}]+\}\}/.test(value);
}

export function renderReminderMessageTemplate(template: string, values: EventReminderTemplateInput): string {
  const replacements: Record<string, string> = {
    PARTICIPANT_NAME: cleanLine(values.participantName),
    EVENT_NAME: cleanLine(values.eventName),
    EVENT_DATE: cleanLine(values.eventDate),
    VENUE: cleanLine(values.venue),
    RACE_CATEGORY: cleanLine(values.categoryName),
    GUN_START_TIME: cleanLine(values.gunStartTime),
    ASSEMBLY_TIME: cleanLine(values.assemblyTime),
    EVENT_URL: cleanLine(values.eventUrl),
    ORGANIZER_NAME: cleanLine(values.organizerName),
  };
  return template
    .replace(/\{\{([A-Z_]+)\}\}/g, (token, key: string) => replacements[key] ?? token)
    .split('\n')
    .filter((line) => !/^(Event|Date|Venue|Race Category|Gun Start|Assembly Time):\s*$/.test(line) && line !== '{{EVENT_URL}}' && line !== 'On behalf of')
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Render the organizer's saved reminder exactly as the queue and test preview should send it. */
export function renderConfiguredEventReminder(input: {
  subject?: string | null;
  message?: string | null;
  values: EventReminderTemplateInput;
}): { subject: string; text: string } {
  const defaultMessage = defaultEventReminderMessage(input.values);
  const messageTemplate = input.message?.includes('{{PARTICIPANT_NAME}}')
    && !hasUnsupportedReminderTemplateTokens(input.message)
    ? input.message
    : defaultMessage;
  return {
    subject: renderReminderMessageTemplate(input.subject?.trim() || eventReminderSubject(input.values.daysBefore, input.values.eventName), input.values),
    text: renderReminderMessageTemplate(messageTemplate, input.values),
  };
}

/** Shared text/plain reminder renderer for scheduled delivery, Admin preview, and test sends. */
export function renderEventReminderEmail(input: EventReminderTemplateInput): RenderedEventReminder {
  const eventName = cleanLine(input.eventName);
  const participantName = cleanLine(input.participantName);
  const organizerName = cleanLine(input.organizerName);
  const subject = eventReminderSubject(input.daysBefore, eventName);

  const detailLines = [
    ...(eventName ? [`Event: ${eventName}`] : []),
    ...(cleanLine(input.eventDate) ? [`Date: ${cleanLine(input.eventDate)}`] : []),
    ...(cleanLine(input.venue) ? [`Venue: ${cleanLine(input.venue)}`] : []),
    ...(cleanLine(input.categoryName) ? [`Race Category: ${cleanLine(input.categoryName)}`] : []),
    ...(cleanLine(input.gunStartTime) ? [`Gun Start: ${cleanLine(input.gunStartTime)}`] : []),
    ...(cleanLine(input.assemblyTime) ? [`Assembly Time: ${cleanLine(input.assemblyTime)}`] : []),
  ];
  const instructions = input.instructions?.replace(/\r\n?/g, '\n').trim() ?? '';
  const eventUrl = cleanLine(input.eventUrl);
  const text = [
    participantName ? `Dear ${participantName},` : 'Hello,',
    '',
    intro(input.daysBefore, eventName),
    '',
    'Here are your event details:',
    '',
    ...detailLines,
    '',
    ...(instructions ? ['Organizer instructions:', instructions, ''] : []),
    preparation(input.daysBefore),
    ...(eventUrl ? ['', 'Event Details:', eventUrl] : []),
    '',
    closing(input.daysBefore),
    '',
    'Best regards,',
    '',
    EVENT_REMINDER_FROM_NAME,
    ...(organizerName ? [`On behalf of ${organizerName}`] : []),
  ].join('\n');

  return {
    fromName: EVENT_REMINDER_FROM_NAME,
    fromEmail: EVENT_REMINDER_FROM_EMAIL,
    subject,
    text,
    contentType: 'text/plain',
  };
}

export function reminderDaysBeforeFromLeadTime(minutes: number): EventReminderDaysBefore {
  if (minutes === 10_080) return 7;
  if (minutes === 4_320) return 3;
  return 1;
}

export function publicEventDetailsUrl(slug: string, siteUrl = process.env.NEXT_PUBLIC_SITE_URL): string | null {
  const cleanSlug = slug.trim();
  if (!cleanSlug || !siteUrl?.trim()) return null;
  try {
    return new URL(`/events/${encodeURIComponent(cleanSlug)}`, `${siteUrl.trim().replace(/\/+$/, '')}/`).toString();
  } catch {
    return null;
  }
}

export function formatEventReminderTime(value: string | null | undefined): string | null {
  const match = value?.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  const suffix = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatEventReminderDate(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const [year, month, day] = value.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (utcDate.getUTCFullYear() !== year || utcDate.getUTCMonth() !== month - 1 || utcDate.getUTCDate() !== day) return '';
  const date = new Date(`${value}T12:00:00+08:00`);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }).format(date);
}
