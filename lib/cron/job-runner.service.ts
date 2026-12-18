import 'server-only';

import { expireRegistrationHolds } from '@/lib/cron/hold-expiry.service';
import { processEmailQueue } from '@/lib/email/email.service';
import { dispatchDueReminders } from '@/lib/email/reminder.service';
import { areAutomatedEmailWorkersEnabled } from '@/lib/email/email-worker-toggle';
import { recoverPayMongoWebhooks } from '@/lib/payments/webhook-recovery.service';

export type CronJobName = 'hold_expiry' | 'payment_webhook_recovery' | 'email_delivery' | 'race_reminders';
export type CronJobResult = { status: 'succeeded' | 'failed' | 'disabled'; result?: unknown; error?: string };

async function runJob(name: CronJobName): Promise<CronJobResult> {
  try {
    const result = name === 'hold_expiry'
      ? await expireRegistrationHolds()
      : name === 'payment_webhook_recovery'
        ? await recoverPayMongoWebhooks()
        : name === 'email_delivery'
          ? await processEmailQueue()
          : await dispatchDueReminders();
    return { status: 'succeeded', result };
  } catch (error) {
    return { status: 'failed', error: error instanceof Error ? error.message.slice(0, 500) : 'Cron job failed' };
  }
}

export async function runScheduledJobs(): Promise<Record<CronJobName, CronJobResult>> {
  const [holdExpiry, paymentRecovery] = await Promise.all([
    runJob('hold_expiry'),
    runJob('payment_webhook_recovery'),
  ]);
  if (!areAutomatedEmailWorkersEnabled()) {
    const disabled: CronJobResult = { status: 'disabled', error: 'Automated email workers are disabled' };
    return {
      hold_expiry: holdExpiry,
      payment_webhook_recovery: paymentRecovery,
      race_reminders: disabled,
      email_delivery: disabled,
    };
  }
  // Queue reminders before draining email delivery so newly due reminder emails
  // can be accepted by the provider during the same cron invocation.
  const raceReminders = await runJob('race_reminders');
  const emailDelivery = await runJob('email_delivery');
  return {
    hold_expiry: holdExpiry,
    payment_webhook_recovery: paymentRecovery,
    race_reminders: raceReminders,
    email_delivery: emailDelivery,
  };
}
