import { describe, expect, it } from 'vitest';
import { renderEventReminderEmail } from '@/lib/email/event-reminder-template';

const baseInput = {
  participantName: 'Alex Runner',
  eventName: 'Bacolod City Run',
  eventDate: 'February 2, 2027',
  eventUrl: 'https://racedeck.ph/events/bacolod-city-run',
  venue: 'Bacolod City Government Center',
  categoryName: '3K',
  gunStartTime: '5:30 AM',
  assemblyTime: '5:00 AM',
  organizerName: 'One Foster Foundation',
  instructions: 'Collect your race kit at the organizer desk before race day.',
};

describe('shared event reminder email template', () => {
  it.each([
    [7, '7 Days to Go! Bacolod City Run', 'Only 7 days to go until Bacolod City Run!'],
    [3, '3 Days to Go! Bacolod City Run', 'Race day is just 3 days away!'],
    [1, 'Race Day Is Tomorrow! Bacolod City Run', 'Race day is tomorrow!'],
  ] as const)('renders the %s-day milestone with its production subject and content', (daysBefore, subject, introduction) => {
    const input = { ...baseInput, daysBefore };
    const production = renderEventReminderEmail(input);
    const adminPreview = renderEventReminderEmail(input);

    expect(production).toEqual(adminPreview);
    expect(production.fromName).toBe('RaceDeck PH');
    expect(production.fromEmail).toBe('notifications@racedeck.e-ternalsolutions.com');
    expect(production.subject).toBe(subject);
    expect(production.contentType).toBe('text/plain');
    expect(production.text).toContain('Dear Alex Runner,');
    expect(production.text).toContain(introduction);
    expect(production.text).toContain('Date: February 2, 2027');
    expect(production.text).toContain('Venue: Bacolod City Government Center');
    expect(production.text).toContain('Race Category: 3K');
    expect(production.text).toContain('Gun Start: 5:30 AM');
    expect(production.text).toContain('Assembly Time: 5:00 AM');
    expect(production.text).toContain(baseInput.instructions);
    expect(production.text).toContain(`Event Details:\n${baseInput.eventUrl}`);
    expect(production.text).toContain('On behalf of One Foster Foundation');
    expect(production.text).not.toMatch(/<\/?(?:html|body|table|div|p)\b/i);
    expect(production.subject).not.toContain('[TEST');
  });

  it('omits unavailable event details without rendering empty or placeholder values', () => {
    const result = renderEventReminderEmail({
      daysBefore: 1,
      participantName: '',
      eventName: 'City Run',
      eventDate: '',
      venue: null,
      categoryName: '',
      gunStartTime: null,
      assemblyTime: undefined,
      organizerName: null,
      eventUrl: null,
    });

    expect(result.text).toContain('Hello,');
    expect(result.text).not.toMatch(/Date:|Venue:|Race Category:|Gun Start:|Assembly Time:|Event Details:/);
    expect(result.text).not.toMatch(/undefined|null|To be confirmed/);
  });
});
