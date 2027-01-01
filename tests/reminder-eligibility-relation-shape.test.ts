import { describe, expect, it } from 'vitest';
import { isEligibleReminderRegistration } from '@/lib/email/reminder.service';

const registration = {
  id: 'registration-1',
  user_id: null,
  email: 'runner@example.test',
};

describe('reminder payment relation shapes', () => {
  it('preserves eligibility when Supabase returns the payment relation as an array', () => {
    expect(isEligibleReminderRegistration({
      ...registration,
      payments: [{ status: 'succeeded', amount_paid: 300, amount_refunded: 0 }],
    })).toBe(true);
    expect(isEligibleReminderRegistration({
      ...registration,
      payments: [{ status: 'succeeded', amount_paid: 300, amount_refunded: 300 }],
    })).toBe(false);
  });

  it('normalizes a single payment object and retains refund exclusions', () => {
    expect(isEligibleReminderRegistration({
      ...registration,
      payments: { status: 'succeeded', amount_paid: 300, amount_refunded: 0 },
    })).toBe(true);
    expect(isEligibleReminderRegistration({
      ...registration,
      payments: { status: 'refunded', amount_paid: 300, amount_refunded: 0 },
    })).toBe(false);
    expect(isEligibleReminderRegistration({
      ...registration,
      payments: { status: 'succeeded', amount_paid: 300, amount_refunded: 300 },
    })).toBe(false);
  });

  it('treats null or absent payment relations as no payment records', () => {
    expect(isEligibleReminderRegistration({ ...registration, payments: null })).toBe(true);
    expect(isEligibleReminderRegistration(registration)).toBe(true);
  });
});
