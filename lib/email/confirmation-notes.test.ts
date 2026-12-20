import { describe, expect, it } from 'vitest';
import { buildConfirmationAdditionalNotes } from '@/lib/email/confirmation-notes';

describe('buildConfirmationAdditionalNotes', () => {
  it('includes named organizer notes and configured claiming locations', () => {
    const result = buildConfirmationAdditionalNotes({
      pages: [{ page_key: 'event-details', title: 'Event Details', content: 'Welcome runners' }, { page_key: 'notes', title: 'Additional Notes', content: 'Bring your confirmation email.' }],
      kits: [{ race_kit_items: [{ item_name: 'Race Kit Claiming', is_active: true, details: { description: 'Bring a valid ID.', variants: ['Bacolod City', 'Race Kit Delivery'] } }] }],
    });
    expect(result).toContain('Bring your confirmation email.');
    expect(result).toContain('Bring a valid ID.');
    expect(result).not.toContain('Available pickup locations');
    expect(result).not.toContain('Bacolod City');
    expect(result).not.toContain('Choose a pickup location or delivery');
    expect(result).not.toContain('Race Kit Delivery');
    expect(result).not.toContain('Welcome runners');
  });

  it('includes configured claiming schedules and reminder instructions, but ignores unrelated schedules', () => {
    const result = buildConfirmationAdditionalNotes({
      schedules: [
        { label: 'Race Kit Pickup', scheduled_at: '2026-12-18T07:00:00Z', notes: 'At the event venue' },
        { label: '5K Gun Start', scheduled_at: '2026-12-18T22:00:00Z' },
      ],
      reminders: [{ reminder_type: 'race_kit_claiming_deadline', custom_schedule_at: '2026-12-17T02:00:00Z', instructions: 'Check the organizer update before going.' }],
    });
    expect(result).toContain('Race Kit Pickup');
    expect(result).toContain('At the event venue');
    expect(result).toContain('Race kit claiming reminder:');
    expect(result).toContain('Check the organizer update before going.');
    expect(result).not.toContain('5K Gun Start');
  });

  it('returns an empty string when the organizer has not configured notes or claiming details', () => {
    expect(buildConfirmationAdditionalNotes()).toBe('');
  });
});
