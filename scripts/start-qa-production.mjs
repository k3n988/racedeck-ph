import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';

const projectRoot = process.cwd();
const envPath = path.join(projectRoot, '.env.playwright.local');
if (!existsSync(envPath)) throw new Error('Missing .env.playwright.local. Run npm run qa:setup first.');

const fileEnv = Object.fromEntries(readFileSync(envPath, 'utf8').split(/\r?\n/).flatMap((sourceLine) => {
  const match = sourceLine.trim().match(/^(?:export\s+)?((?:TEST|E2E)_[A-Z0-9_]+)\s*=\s*(.*)$/);
  if (!match) return [];
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  return [[match[1], value]];
}));

const supabaseUrl = new URL(fileEnv.E2E_SUPABASE_URL ?? '');
if (supabaseUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(supabaseUrl.hostname)) {
  throw new Error('QA production server stopped. E2E_SUPABASE_URL must point to local loopback Supabase.');
}
if (!fileEnv.E2E_SUPABASE_ANON_KEY || !fileEnv.E2E_SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('QA production server stopped. Local Supabase keys are missing. Run npm run qa:setup.');
}

const testBaseUrl = new URL(fileEnv.TEST_BASE_URL ?? 'http://127.0.0.1:3001');
if (testBaseUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(testBaseUrl.hostname)) {
  throw new Error('QA production server stopped. TEST_BASE_URL must point to local loopback.');
}
const port = Number(process.env.RACEDECK_QA_PORT ?? (testBaseUrl.port || 80));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('TEST_BASE_URL has an invalid port.');

await new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.once('error', (error) => reject(error.code === 'EADDRINUSE'
    ? new Error(`Port ${port} is already in use. Stop the existing QA server before starting another.`)
    : error));
  probe.listen(port, '127.0.0.1', () => probe.close(resolve));
});

const qaEnv = {
  ...process.env,
  ...fileEnv,
  RACEDECK_QA_MODE: '1',
  RACEDECK_QA_DIST_DIR: process.env.RACEDECK_QA_DIST_DIR || '.next-qa-e2e',
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}`,
  NEXT_PUBLIC_SUPABASE_URL: fileEnv.E2E_SUPABASE_URL,
  SUPABASE_URL: fileEnv.E2E_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: fileEnv.E2E_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: fileEnv.E2E_SUPABASE_SERVICE_ROLE_KEY,
};
for (const key of [
  'PAYMONGO_SECRET_KEY', 'PAYMONGO_WEBHOOK_SECRET', 'PAYMENT_PROFILE_ENCRYPTION_KEY', 'PAYMONGO_PUBLIC_KEY',
  'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET', 'EMAIL_FROM', 'ISSUE_ADMIN_EMAIL',
  'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_REGION', 'AWS_PROFILE',
  'SES_FROM_EMAIL', 'SES_SNS_TOPIC_ARN', 'SES_CONFIGURATION_SET',
  'CRON_SECRET', 'REGISTRATION_QR_SECRET', 'RACEDECK_EMAIL_WORKERS_ENABLED',
]) qaEnv[key] = '';

const nextCli = path.join(projectRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
const server = spawn(process.execPath, [nextCli, 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
  cwd: projectRoot,
  env: qaEnv,
  stdio: 'inherit',
  windowsHide: true,
});

const stop = () => {
  if (!server.pid || server.exitCode !== null) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    killer.unref();
  } else {
    server.kill('SIGTERM');
  }
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => { process.exitCode = code ?? 1; });
