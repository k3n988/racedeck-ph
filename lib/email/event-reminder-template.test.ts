import { describe, expect, it } from 'vitest';
import {
  defaultEventReminderMessage,
  renderConfiguredEventReminder,
  type EventReminderTemplateInput,
} from '@/lib/email/event-reminder-template';

const eventDetails: Omit<EventReminderTemplateInput, 'participantName'> = {
  daysBefore: 7,
  eventName: 'Bacolod City Run',
  eventDate: 'March 15, 2027',
  eventUrl: 'https://racedeck.ph/events/bacolod-city-run',
  venue: 'Bacolod City Plaza',
  categoryName: '10K',
  gunStartTime: '5:30 AM',
  assemblyTime: '4:30 AM',
  organizerName: 'Sample Organizer',
};

describe('event reminder email renderer', () => {
  it('renders the same saved event details for test and participant sends, personalizing only the participant name', () => {
    const draft = defaultEventReminderMessage(eventDetails);
    const testEmail = renderConfiguredEventReminder({
      subject: '7 Days to Go! Bacolod City Run',
      message: draft,
      values: { ...eventDetails, participantName: 'Alex Runner' },
    });
    const participantEmail = renderConfiguredEventReminder({
      subject: '7 Days to Go! Bacolod City Run',
      message: draft,
      values: { ...eventDetails, participantName: 'Jamie Runner' },
    });

    expect(testEmail.subject).toBe(participantEmail.subject);
    expect(testEmail.text).toContain('Dear Alex Runner,');
    expect(participantEmail.text).toContain('Dear Jamie Runner,');
    for (const detail of ['Bacolod City Run', 'March 15, 2027', 'Bacolod City Plaza', '10K', '5:30 AM', '4:30 AM', 'https://racedeck.ph/events/bacolod-city-run']) {
      expect(testEmail.text).toContain(detail);
      expect(participantEmail.text).toContain(detail);
    }
    expect(testEmail.text).not.toContain('{{');
    expect(participantEmail.text).not.toContain('{{');
  });

  it('uses the event-specific default if a saved message is missing the participant token', () => {
    const email = renderConfiguredEventReminder({
      subject: 'Reminder',
      message: 'Hello runner',
      values: { ...eventDetails, participantName: 'Alex Runner' },
    });

    expect(email.text).toContain('Dear Alex Runner,');
    expect(email.text).toContain('Bacolod City Plaza');
  });
});
