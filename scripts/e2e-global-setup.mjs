import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export default async function globalSetup() {
  const serverMode = process.env.RACEDECK_E2E_SERVER_MODE || 'development';
  if (!['development', 'production'].includes(serverMode)) throw new Error('RACEDECK_E2E_SERVER_MODE must be development or production.');
  const baseUrl = new URL(process.env.TEST_BASE_URL || 'http://127.0.0.1:3001');
  if (baseUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(baseUrl.hostname)) {
    throw new Error('TEST_BASE_URL must be an http URL on localhost or 127.0.0.1.');
  }
  const appPort = Number(baseUrl.port || 80);
  const qaDistDir = process.env.RACEDECK_QA_DIST_DIR || '.next-qa-e2e';
  if (serverMode === 'production' && !existsSync(path.join(projectRoot, qaDistDir, 'BUILD_ID'))) {
    throw new Error(`QA production build is missing from ${qaDistDir}. Build the isolated QA app before running production-mode browser tests.`);
  }
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', (error) => reject(error.code === 'EADDRINUSE'
      ? new Error(`Playwright test port ${appPort} is already in use. Stop npm run dev:qa before running npm run test:e2e.`)
      : error));
    probe.listen(appPort, '127.0.0.1', () => probe.close(resolve));
  });
  const appOrigin = baseUrl.origin;
  const supabaseUrl = process.env.E2E_SUPABASE_URL || 'http://127.0.0.1:54321';
  const supabase = new URL(supabaseUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(supabase.hostname)) {
    throw new Error('E2E_SUPABASE_URL must point to a local loopback Supabase instance.');
  }

  let mockSupabase;
  if (!process.env.E2E_SUPABASE_URL) {
    mockSupabase = createServer((request, response) => {
      response.setHeader('Access-Control-Allow-Origin', '*');
      response.setHeader('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info, prefer');
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      if (request.method === 'OPTIONS') return response.writeHead(204).end();
      if (request.url === '/health') return response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ready');
      if (request.url?.startsWith('/rest/v1/')) {
        return response.writeHead(request.method === 'POST' ? 201 : 200, {
          'Content-Type': 'application/json', 'Content-Range': '0-0/0',
        }).end('[]');
      }
      return response.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: 'No fixture for this local Supabase endpoint.' }));
    });
    await new Promise((resolve, reject) => {
      mockSupabase.once('error', reject);
      mockSupabase.listen(Number(supabase.port || 54321), '127.0.0.1', resolve);
    });
  }

  const testEnv = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: '1',
    RACEDECK_QA_MODE: '1',
    RACEDECK_QA_DIST_DIR: qaDistDir,
    NEXT_PUBLIC_SITE_URL: appOrigin,
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
    SUPABASE_URL: supabaseUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.E2E_SUPABASE_ANON_KEY || 'racedeck-e2e-anon-placeholder',
    SUPABASE_SERVICE_ROLE_KEY: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY || 'racedeck-e2e-service-role-placeholder',
  };
  for (const name of [
    'PAYMONGO_SECRET_KEY', 'PAYMONGO_WEBHOOK_SECRET', 'PAYMENT_PROFILE_ENCRYPTION_KEY', 'PAYMONGO_PUBLIC_KEY',
    'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET', 'EMAIL_FROM', 'ISSUE_ADMIN_EMAIL',
    'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_REGION', 'AWS_PROFILE',
    'SES_FROM_EMAIL', 'SES_SNS_TOPIC_ARN', 'SES_CONFIGURATION_SET',
    'CRON_SECRET', 'REGISTRATION_QR_SECRET', 'RACEDECK_EMAIL_WORKERS_ENABLED',
  ]) testEnv[name] = '';

  const nextCli = path.join(projectRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const nextCommand = serverMode === 'production' ? 'start' : 'dev';
  const nextServer = spawn(process.execPath, [nextCli, nextCommand, '--hostname', '127.0.0.1', '--port', String(appPort)], {
    cwd: projectRoot,
    env: testEnv,
    stdio: 'inherit',
    detached: process.platform !== 'win32',
  });

  const stopNext = () => {
    if (nextServer.pid === undefined || nextServer.exitCode !== null) return;
    if (process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/PID', String(nextServer.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      try { process.kill(-nextServer.pid, 'SIGTERM'); } catch { /* The server already stopped. */ }
    }
  };
  const cleanup = async () => {
    stopNext();
    mockSupabase?.close();
    await Promise.race([
      new Promise((resolve) => nextServer.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
    if (nextServer.exitCode === null) stopNext();
  };

  try {
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      if (nextServer.exitCode !== null) throw new Error('Local RaceDeck test server exited before becoming ready.');
      try {
        const response = await fetch(new URL('/login', baseUrl));
        if (response.ok) return cleanup;
      } catch { /* The local Next.js server is still starting. */ }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('Local RaceDeck test server did not become ready within 120 seconds.');
  } catch (error) {
    await cleanup();
    throw error;
  }
}
