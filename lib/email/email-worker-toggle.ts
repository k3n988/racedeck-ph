/**
 * Automated participant email processing is opt-in. Keep cron delivery and
 * reminders stopped until production database and provider checks are complete.
 */
export function areAutomatedEmailWorkersEnabled(): boolean {
  return process.env.RACEDECK_EMAIL_WORKERS_ENABLED === 'true';
}
