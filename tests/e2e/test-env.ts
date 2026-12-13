import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const localEnvPath = path.resolve(process.cwd(), '.env.playwright.local');
if (existsSync(localEnvPath)) {
  for (const sourceLine of readFileSync(localEnvPath, 'utf8').split(/\r?\n/)) {
    const line = sourceLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?((?:TEST|E2E)_[A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

export type TestAccountRole =
  | 'ORGANIZER'
  | 'ADMIN'
  | 'PARTICIPANT'
  | 'STAFF'
  | 'RACEDECK_STAFF'
  | 'SUPER_ADMIN';

export function testAccountCredentials(role: TestAccountRole) {
  return {
    email: process.env[`TEST_${role}_EMAIL`] ?? '',
    password: process.env[`TEST_${role}_PASSWORD`] ?? '',
  };
}

export function hasConfiguredTestAccount(role: TestAccountRole) {
  const { email, password } = testAccountCredentials(role);
  return Boolean(email && password && password !== 'YOUR_PASSWORD' && process.env.E2E_SUPABASE_URL);
}

export const testBaseUrl = process.env.TEST_BASE_URL || 'http://127.0.0.1:3001';
const parsedBaseUrl = new URL(testBaseUrl);
if (parsedBaseUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsedBaseUrl.hostname)) {
  throw new Error('TEST_BASE_URL must be an http URL on localhost or 127.0.0.1.');
}
