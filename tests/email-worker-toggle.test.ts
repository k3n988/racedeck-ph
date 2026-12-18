import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  expireRegistrationHolds: vi.fn(),
  recoverPayMongoWebhooks: vi.fn(),
  processEmailQueue: vi.fn(),
  dispatchDueReminders: vi.fn(),
}));

vi.mock('@/lib/cron/hold-expiry.service', () => ({ expireRegistrationHolds: mocks.expireRegistrationHolds }));
vi.mock('@/lib/payments/webhook-recovery.service', () => ({ recoverPayMongoWebhooks: mocks.recoverPayMongoWebhooks }));
vi.mock('@/lib/email/email.service', () => ({ processEmailQueue: mocks.processEmailQueue }));
vi.mock('@/lib/email/reminder.service', () => ({ dispatchDueReminders: mocks.dispatchDueReminders }));

import { runScheduledJobs } from '@/lib/cron/job-runner.service';
import { POST as runEmailDelivery } from '@/app/api/cron/email-delivery/route';
import { POST as runRaceReminders } from '@/app/api/cron/race-reminders/route';

describe('automated email worker gate', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('keeps scheduled email workers disabled unless explicitly enabled', async () => {
    mocks.expireRegistrationHolds.mockResolvedValue({ holds_expired: 0, payments_expired: 0 });
    mocks.recoverPayMongoWebhooks.mockResolvedValue({ processed: 0 });

    const results = await runScheduledJobs();

    expect(results.race_reminders.status).toBe('disabled');
    expect(results.email_delivery.status).toBe('disabled');
    expect(mocks.dispatchDueReminders).not.toHaveBeenCalled();
    expect(mocks.processEmailQueue).not.toHaveBeenCalled();
    expect(mocks.expireRegistrationHolds).toHaveBeenCalledOnce();
    expect(mocks.recoverPayMongoWebhooks).toHaveBeenCalledOnce();
  });

  it('requires the explicit true value to run automated email jobs', async () => {
    vi.stubEnv('RACEDECK_EMAIL_WORKERS_ENABLED', 'true');
    mocks.expireRegistrationHolds.mockResolvedValue({ holds_expired: 0, payments_expired: 0 });
    mocks.recoverPayMongoWebhooks.mockResolvedValue({ processed: 0 });
    mocks.dispatchDueReminders.mockResolvedValue({ settings: 0, registrations: 0, notifications: 0, emails: 0 });
    mocks.processEmailQueue.mockResolvedValue({ claimed: 0, accepted: 0, failed: 0 });

    const results = await runScheduledJobs();

    expect(results.race_reminders.status).toBe('succeeded');
    expect(results.email_delivery.status).toBe('succeeded');
    expect(mocks.dispatchDueReminders).toHaveBeenCalledOnce();
    expect(mocks.processEmailQueue).toHaveBeenCalledOnce();
  });

  it('blocks direct cron email endpoints while disabled and keeps cron auth required', async () => {
    vi.stubEnv('CRON_SECRET', 'test-cron-secret');
    const authorized = new Request('http://localhost/api/cron/email-delivery', {
      method: 'POST', headers: { authorization: 'Bearer test-cron-secret' },
    });
    const unauthorized = new Request('http://localhost/api/cron/race-reminders', { method: 'POST' });

    expect((await runEmailDelivery(authorized)).status).toBe(503);
    expect((await runRaceReminders(authorized)).status).toBe(503);
    expect((await runRaceReminders(unauthorized)).status).toBe(401);
    expect(mocks.processEmailQueue).not.toHaveBeenCalled();
    expect(mocks.dispatchDueReminders).not.toHaveBeenCalled();
  });
});
