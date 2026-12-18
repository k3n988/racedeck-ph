import { describe, expect, it } from 'vitest';
import { isEligibleReminderRegistration } from '@/lib/email/reminder.service';

describe('reminder recipient eligibility', () => {
  it('allows a confirmed registration with an email and no refund', () => {
    expect(isEligibleReminderRegistration({ id: 'r1', user_id: null, email: ' runner@example.test ', payments: [] })).toBe(true);
  });

  it('excludes missing email addresses and fully refunded registrations', () => {
    expect(isEligibleReminderRegistration({ id: 'r2', user_id: null, email: '  ', payments: [] })).toBe(false);
    expect(isEligibleReminderRegistration({
      id: 'r3', user_id: null, email: 'runner@example.test',
      payments: [{ status: 'refunded', amount_paid: 300, amount_refunded: 0 }],
    })).toBe(false);
    expect(isEligibleReminderRegistration({
      id: 'r4', user_id: null, email: 'runner@example.test',
      payments: [{ status: 'succeeded', amount_paid: 300, amount_refunded: 300 }],
    })).toBe(false);
  });
});
