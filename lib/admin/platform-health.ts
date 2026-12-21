import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { isAmazonSesConfigured } from '@/lib/email/amazon-ses.service';

export type HealthItem = {
  name: string;
  purpose: string;
  configuration: 'Configured' | 'Not Configured';
  status: 'Operational' | 'Not Verified' | 'Unavailable' | 'Degraded';
  evidence: string;
  detail?: string;
};

export type PlatformHealth = { checkedAt: string; items: HealthItem[] };

export async function getPlatformHealth(): Promise<PlatformHealth> {
  const checkedAt = new Date().toISOString();
  const admin = createAdminClient();
  let supabaseReachable = false;
  try {
    const { error } = await admin.from('audit_logs').select('id', { head: true, count: 'exact' }).abortSignal(AbortSignal.timeout(5_000));
    supabaseReachable = !error;
  } catch { supabaseReachable = false; }

  let latestDelivery: string | null = null;
  try {
    const { data } = await admin.from('email_messages').select('updated_at').eq('status', 'delivered').order('updated_at', { ascending: false }).limit(1).abortSignal(AbortSignal.timeout(5_000)).maybeSingle();
    latestDelivery = data?.updated_at ?? null;
  } catch { latestDelivery = null; }

  const payMongoKey = process.env.PAYMONGO_SECRET_KEY?.trim() ?? '';
  const payMongoConfigured = Boolean(payMongoKey && process.env.PAYMONGO_WEBHOOK_SECRET?.trim());
  const livePaymentsEnabled = process.env.PAYMONGO_LIVE_PAYMENTS_ENABLED === 'true';
  const sesConfigured = isAmazonSesConfigured();
  const cronConfigured = Boolean(process.env.CRON_SECRET?.trim());

  return {
    checkedAt,
    items: [
      { name: 'Supabase', purpose: 'Application database and server-side data access', configuration: process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? 'Configured' : 'Not Configured', status: supabaseReachable ? 'Operational' : 'Unavailable', evidence: supabaseReachable ? 'Authenticated read-only database query succeeded.' : 'The database connectivity query did not succeed.', detail: 'This checks Supabase database access only.' },
      { name: 'PayMongo', purpose: 'Hosted registration checkout and payment webhooks', configuration: payMongoConfigured ? 'Configured' : 'Not Configured', status: 'Not Verified', evidence: livePaymentsEnabled ? 'Live switch is enabled; provider account capabilities are not verified here.' : 'No non-mutating provider health check is configured; live checkout remains gated unless explicitly enabled.', detail: payMongoKey.startsWith('sk_test_') ? 'Test key detected.' : payMongoKey.startsWith('sk_live_') ? 'Live key detected; value hidden.' : payMongoKey ? 'Key is present; mode cannot be inferred.' : undefined },
      { name: 'Amazon SES', purpose: 'Transactional email delivery and feedback processing', configuration: sesConfigured ? 'Configured' : 'Not Configured', status: latestDelivery ? 'Not Verified' : 'Not Verified', evidence: latestDelivery ? `A delivered email record exists (${latestDelivery}). SES identity and current provider health are not checked by this app.` : 'Sender credentials and identity are not verified with an external SES health check.', detail: process.env.SES_SNS_TOPIC_ARN && process.env.AWS_REGION ? 'SES feedback configuration is present.' : 'SES feedback configuration is incomplete or unavailable.' },
      { name: 'Scheduled Jobs', purpose: 'Registration holds, payment recovery, email delivery, and reminders', configuration: cronConfigured ? 'Configured' : 'Not Configured', status: 'Not Verified', evidence: 'No scheduled-job execution history is stored, so the last successful run cannot be verified.' },
    ],
  };
}
