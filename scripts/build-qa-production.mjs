import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const projectRoot = process.cwd();
const envPath = path.join(projectRoot, '.env.playwright.local');
if (!existsSync(envPath)) throw new Error('Missing ignored .env.playwright.local. Run npm run qa:setup first.');

const fileEnv = Object.fromEntries(readFileSync(envPath, 'utf8').split(/\r?\n/).flatMap((line) => {
  const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  if (!match) return [];
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  return [[match[1], value]];
}));

const supabaseUrl = new URL(fileEnv.E2E_SUPABASE_URL ?? '');
if (supabaseUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(supabaseUrl.hostname)) {
  throw new Error('QA production build stopped: E2E_SUPABASE_URL must point to loopback Supabase. Run npm run qa:setup.');
}
if (!fileEnv.E2E_SUPABASE_ANON_KEY || !fileEnv.E2E_SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('QA production build stopped: local Supabase keys are missing. Run npm run qa:setup.');
}

const buildEnv = {
  ...process.env,
  RACEDECK_QA_MODE: '1',
  RACEDECK_QA_DIST_DIR: process.env.RACEDECK_QA_DIST_DIR || '.next-qa-e2e',
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SITE_URL: fileEnv.TEST_BASE_URL ?? 'http://127.0.0.1:3001',
  NEXT_PUBLIC_SUPABASE_URL: fileEnv.E2E_SUPABASE_URL,
  SUPABASE_URL: fileEnv.E2E_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: fileEnv.E2E_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: fileEnv.E2E_SUPABASE_SERVICE_ROLE_KEY,
};
for (const name of [
  'PAYMONGO_SECRET_KEY', 'PAYMONGO_WEBHOOK_SECRET', 'PAYMENT_PROFILE_ENCRYPTION_KEY', 'PAYMONGO_PUBLIC_KEY',
  'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET', 'EMAIL_FROM', 'ISSUE_ADMIN_EMAIL',
  'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_REGION', 'AWS_PROFILE',
  'SES_FROM_EMAIL', 'SES_SNS_TOPIC_ARN', 'SES_CONFIGURATION_SET',
  'CRON_SECRET', 'REGISTRATION_QR_SECRET', 'RACEDECK_EMAIL_WORKERS_ENABLED',
]) buildEnv[name] = '';

const nextCli = path.join(projectRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
const result = spawnSync(process.execPath, [nextCli, 'build'], { cwd: projectRoot, env: buildEnv, stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
