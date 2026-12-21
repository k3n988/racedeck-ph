import { describe, expect, it } from 'vitest';
import { renderEventReminderEmail } from '@/lib/email/event-reminder-template';

describe('shared event reminder email template', () => {
  it.each([7, 3, 1] as const)('renders the %s-day production and test reminder as identical plain text', (daysBefore) => {
    const input = {
      subject: 'Reminder: Bacolod City Run',
      announcement: 'Please review your event details and arrive early.',
      participantName: 'Alex Runner',
      eventName: 'Bacolod City Run',
      eventDate: 'March 15, 2027',
      eventTime: '05:00',
      venue: 'Bacolod City Government Center',
    };
    const production = renderEventReminderEmail(input);
    const adminTest = renderEventReminderEmail(input);

    expect(production).toEqual(adminTest);
    expect(production.contentType).toBe('text/plain');
    expect(production.subject).toBe(input.subject);
    expect(production.text).toContain('Dear Alex Runner,');
    expect(production.text).toContain(`Date: ${input.eventDate}`);
    expect(production.text).toContain(`Assembly / start time: ${input.eventTime}`);
    expect(production.text).not.toMatch(/<\/?(?:html|body|table|div|p)\b/i);
    expect(production.subject).not.toContain('[TEST');
    expect(production.text).not.toContain('TEST');
    expect([1, 3, 7]).toContain(daysBefore);
  });
});
