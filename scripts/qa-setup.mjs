import { createHash, randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const projectRoot = process.cwd();
const envPath = path.join(projectRoot, '.env.playwright.local');
const lockPath = path.join(projectRoot, 'supabase', '.temp', 'qa-setup.lock');
if (!existsSync(envPath)) {
  throw new Error('Missing ignored .env.playwright.local. Copy .env.playwright.example first.');
}
mkdirSync(path.dirname(lockPath), { recursive: true });
let lockFd;
try {
  lockFd = openSync(lockPath, 'wx', 0o600);
  writeFileSync(lockFd, String(process.pid));
} catch {
  throw new Error('Another QA setup or seed run is active. Wait for it to finish before retrying.');
}
process.on('exit', () => {
  try { closeSync(lockFd); } catch {}
  try { unlinkSync(lockPath); } catch {}
});

function readEnvFile() {
  return Object.fromEntries(readFileSync(envPath, 'utf8').split(/\r?\n/).flatMap((line) => {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!match) return [];
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    return [[match[1], value]];
  }));
}

function writeEnvValues(updates) {
  let lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const [key, value] of Object.entries(updates)) {
    const index = lines.findIndex((line) => new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`).test(line));
    const line = `${key}=${value}`;
    if (index >= 0) lines[index] = line;
    else lines.push(line);
  }
  while (lines.length && lines.at(-1) === '') lines.pop();
  writeFileSync(envPath, `${lines.join('\n')}\n`, { mode: 0o600 });
}

function runSupabase(args) {
  const result = spawnSync(process.platform === 'win32' ? 'supabase.cmd' : 'supabase', args, {
    cwd: projectRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Local Supabase command failed: supabase ${args.join(' ')}. Verify the local Docker stack and retry.`);
  }
  return `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
}

function parseStatusEnv(output) {
  const result = {};
  for (const key of ['ANON_KEY', 'SERVICE_ROLE_KEY']) {
    const match = output.match(new RegExp(`^${key}="?([^"\\r\\n]+)"?`, 'm'));
    if (!match) throw new Error(`Local Supabase status did not provide ${key}.`);
    result[key] = match[1];
  }

  const apiUrl = output.match(/^API_URL="?([^"\r\n]+)"?/m)?.[1];
  if (apiUrl) {
    result.API_URL = apiUrl;
    return result;
  }

  // Supabase CLI 2.116 omits API_URL from `status -o env`. Derive the local
  // endpoint from the repo's API config instead of assuming the default port.
  const config = readFileSync(path.join(projectRoot, 'supabase', 'config.toml'), 'utf8');
  let inApiSection = false;
  let apiEnabled = false;
  let apiPort = 0;
  for (const line of config.split(/\r?\n/)) {
    const section = line.trim().match(/^\[([^\]]+)\]$/)?.[1];
    if (section) {
      if (inApiSection) break;
      inApiSection = section === 'api';
      continue;
    }
    if (!inApiSection) continue;
    const enabled = line.match(/^\s*enabled\s*=\s*(true|false)\s*(?:#.*)?$/i)?.[1];
    const port = line.match(/^\s*port\s*=\s*(\d+)\s*(?:#.*)?$/)?.[1];
    if (enabled) apiEnabled = enabled.toLowerCase() === 'true';
    if (port) apiPort = Number(port);
  }
  if (!apiEnabled || !Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
    throw new Error('Local Supabase status did not provide API_URL and supabase/config.toml has no valid enabled API port.');
  }
  result.API_URL = `http://127.0.0.1:${apiPort}`;
  return result;
}

function localUuid(name) {
  const bytes = createHash('sha256').update(`racedeck-local-qa:${name}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function qaPassword() { return randomBytes(24).toString('base64url'); }

function requireNoError(label, error) {
  if (error) throw new Error(`${label} failed: ${error.message}`);
}

async function upsert(client, label, table, rows, onConflict) {
  const { error } = await client.from(table).upsert(rows, onConflict ? { onConflict } : undefined);
  requireNoError(label, error);
}

const status = parseStatusEnv(runSupabase(['status', '-o', 'env']));
const supabaseUrl = new URL(status.API_URL);
if (supabaseUrl.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(supabaseUrl.hostname)) {
  throw new Error('QA setup stopped: Supabase CLI did not report a loopback API URL.');
}
if (!status.ANON_KEY || !status.SERVICE_ROLE_KEY) throw new Error('Local Supabase did not return the required local API keys.');
const qaPort = Number(process.env.RACEDECK_QA_PORT ?? 3001);
if (!Number.isInteger(qaPort) || qaPort < 1024 || qaPort > 65535) {
  throw new Error('RACEDECK_QA_PORT must be a valid local TCP port.');
}

const migrationOutput = runSupabase(['db', 'push', '--local']);
const appliedMigrations = (migrationOutput.match(/Applying migration /g) ?? []).length;

const previousEnv = readEnvFile();
const accountDefinitions = [
  { role: 'ORGANIZER', email: 'qa.organizer@racedeck.test', firstName: 'QA Organizer', lastName: 'Local' },
  { role: 'STAFF', email: 'qa.organizer.staff@racedeck.test', firstName: 'QA Staff', lastName: 'Local' },
  { role: 'SUPER_ADMIN', email: 'qa.superadmin@racedeck.test', firstName: 'QA Super Admin', lastName: 'Local' },
];
const credentialUpdates = {
  TEST_BASE_URL: `http://127.0.0.1:${qaPort}`,
  E2E_SUPABASE_URL: status.API_URL,
  E2E_SUPABASE_ANON_KEY: status.ANON_KEY,
  E2E_SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  TEST_ADMIN_EMAIL: '',
  TEST_ADMIN_PASSWORD: '',
  TEST_PARTICIPANT_EMAIL: '',
  TEST_PARTICIPANT_PASSWORD: '',
  TEST_RACEDECK_STAFF_EMAIL: '',
  TEST_RACEDECK_STAFF_PASSWORD: '',
};
for (const account of accountDefinitions) {
  credentialUpdates[`TEST_${account.role}_EMAIL`] = account.email;
  credentialUpdates[`TEST_${account.role}_PASSWORD`] = previousEnv[`TEST_${account.role}_EMAIL`] === account.email
    && previousEnv[`TEST_${account.role}_PASSWORD`] && previousEnv[`TEST_${account.role}_PASSWORD`] !== 'YOUR_PASSWORD'
    ? previousEnv[`TEST_${account.role}_PASSWORD`]
    : qaPassword();
}
writeEnvValues(credentialUpdates);

const anonKey = credentialUpdates.E2E_SUPABASE_ANON_KEY;
const restHealth = await fetch(`${status.API_URL.replace(/\/$/, '')}/rest/v1/`, { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } });
if (restHealth.status >= 500) throw new Error(`Local Supabase REST API health check failed with HTTP ${restHealth.status}.`);
const authHealth = await fetch(`${status.API_URL.replace(/\/$/, '')}/auth/v1/health`);
if (authHealth.status >= 500) throw new Error(`Local Supabase Auth health check failed with HTTP ${authHealth.status}.`);

const supabase = createClient(status.API_URL, status.SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

async function listUsersByEmail() {
  const users = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    requireNoError('Local test account lookup', error);
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  return users;
}

async function ensureUser(account, users) {
  const email = credentialUpdates[`TEST_${account.role}_EMAIL`];
  const password = credentialUpdates[`TEST_${account.role}_PASSWORD`];
  const existing = users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  const attributes = {
    email,
    password,
    email_confirm: true,
    user_metadata: { first_name: account.firstName, last_name: account.lastName },
  };
  const result = existing
    ? await supabase.auth.admin.updateUserById(existing.id, attributes)
    : await supabase.auth.admin.createUser(attributes);
  requireNoError(`Local ${account.role} auth account`, result.error);
  const user = result.data.user;
  if (!user) throw new Error(`Local ${account.role} auth account could not be loaded.`);
  await upsert(supabase, `${account.role} profile`, 'user_profiles', [{ id: user.id, first_name: account.firstName, last_name: account.lastName }], 'id');
  return user;
}

const users = await listUsersByEmail();
const accountUsers = {};
for (const account of accountDefinitions) accountUsers[account.role] = await ensureUser(account, users);

const orgId = localUuid('organization');
const eventId = localUuid('event');
const category5kId = localUuid('category-5k');
const category10kId = localUuid('category-10k');
const kitConfigId = localUuid('kit-config');
const runnerClaimedId = localUuid('registration-claimed');
const runnerUnclaimedId = localUuid('registration-unclaimed');
const runnerRefundedId = localUuid('registration-refunded');

const { data: templates, error: templateError } = await supabase.from('certificate_templates')
  .select('id').eq('is_system_template', true).eq('status', 'active').order('created_at', { ascending: true }).limit(1);
requireNoError('System certificate template lookup', templateError);
if (!templates?.[0]?.id) throw new Error('No active RaceDeck system certificate template exists locally.');

await upsert(supabase, 'QA organizer', 'organizations', [{
  id: orgId,
  name: 'RaceDeck Local QA Club',
  slug: 'racedeck-local-qa-club',
  description: 'Synthetic local-only organization used for isolated RaceDeck QA.',
  contact_person: 'QA Organizer Local',
  contact_email: credentialUpdates.TEST_ORGANIZER_EMAIL,
  city: 'Bacolod City',
  state_province: 'Negros Occidental',
  country_code: 'PH',
  timezone: 'Asia/Manila',
  account_status: 'active',
  verification_status: 'approved',
  invoice_mode: 'receipt_only',
  created_by: accountUsers.ORGANIZER.id,
}], 'id');

await upsert(supabase, 'Organizer membership', 'organization_members', [{
  organization_id: orgId, user_id: accountUsers.ORGANIZER.id, role: 'owner', is_active: true, restricted_event_ids: null,
}], 'organization_id,user_id');
await upsert(supabase, 'Organizer Staff membership', 'organization_members', [{
  organization_id: orgId, user_id: accountUsers.STAFF.id, role: 'event_manager', is_active: true, restricted_event_ids: null,
}], 'organization_id,user_id');
await upsert(supabase, 'Super Admin role', 'racedeck_internal_user_roles', [{
  user_id: accountUsers.SUPER_ADMIN.id, role: 'super_admin', is_active: true, assigned_by: accountUsers.SUPER_ADMIN.id,
}], 'user_id,role');

await upsert(supabase, 'QA event', 'events', [{
  id: eventId,
  organization_id: orgId,
  created_by: accountUsers.ORGANIZER.id,
  name: 'RaceDeck Local QA Night Run',
  slug: 'racedeck-local-qa-night-run',
  banner_url: null,
  description: 'A synthetic completed event for local browser QA. No real registrations, payments, or mail are used.',
  event_date: '2026-11-28',
  start_time: '06:00:00',
  venue: 'Bacolod City Government Center',
  address: 'Bacolod City, Negros Occidental',
  lifecycle_status: 'published',
  review_status: 'approved',
  registration_availability: 'closed',
  overall_capacity: 200,
  is_featured: false,
}], 'id');

await upsert(supabase, '5K category', 'race_categories', [{
  id: category5kId, event_id: eventId, name: '5K', category_group_name: 'Open', distance_km: 5,
  registration_fee: 500, max_slots: 100, confirmed_count: 0, registration_availability: 'closed',
}], 'id');
await upsert(supabase, '10K category', 'race_categories', [{
  id: category10kId, event_id: eventId, name: '10K', category_group_name: 'Open', distance_km: 10,
  registration_fee: 800, max_slots: 100, confirmed_count: 0, registration_availability: 'closed',
}], 'id');

await upsert(supabase, '5K race-kit configuration', 'race_kit_configs', [{
  id: kitConfigId, event_id: eventId, category_id: category5kId, name: '5K QA Race Kit', description: 'Synthetic kit config for QA.', status: 'active',
}], 'id');

const registrations = [
  { id: runnerClaimedId, registration_number: 'RDQA-2026-0001', category_id: category5kId, status: 'confirmed', first_name: 'Avery', last_name: 'Runner', email: 'qa.runner.claimed@racedeck.test', amount: 500, refunded: 0 },
  { id: runnerUnclaimedId, registration_number: 'RDQA-2026-0002', category_id: category10kId, status: 'confirmed', first_name: 'Jordan', last_name: 'Pacer', email: 'qa.runner.unclaimed@racedeck.test', amount: 800, refunded: 0 },
  { id: runnerRefundedId, registration_number: 'RDQA-2026-0003', category_id: category5kId, status: 'refunded', first_name: 'Casey', last_name: 'Refunded', email: 'qa.runner.refunded@racedeck.test', amount: 500, refunded: 500 },
];
for (const runner of registrations) {
  await upsert(supabase, `${runner.registration_number} registration`, 'registrations', [{
    id: runner.id,
    registration_number: runner.registration_number,
    event_id: eventId,
    category_id: runner.category_id,
    status: runner.status,
    first_name: runner.first_name,
    last_name: runner.last_name,
    email: runner.email,
    gender: 'prefer_not_to_say',
  }], 'id');
  await upsert(supabase, `${runner.registration_number} simulated payment`, 'payments', [{
    id: localUuid(`payment-${runner.id}`),
    registration_id: runner.id,
    event_id: eventId,
    organization_id: orgId,
    gateway: 'qa-local',
    idempotency_key: `racedeck-qa:${runner.registration_number}`,
    amount_due: runner.amount,
    amount_paid: runner.amount,
    amount_refunded: runner.refunded,
    currency: 'PHP',
    status: runner.refunded ? 'refunded' : 'succeeded',
    metadata: { source: 'local-qa-seed', no_gateway: true },
    paid_at: '2026-11-28T04:00:00.000Z',
  }], 'id');
}
await upsert(supabase, 'Race kit claim', 'race_kit_claims', [{
  id: localUuid('claim-claimed-runner'),
  registration_id: runnerClaimedId,
  event_id: eventId,
  category_id: category5kId,
  config_id: kitConfigId,
  claimed_by: accountUsers.STAFF.id,
  claim_method: 'manual_lookup',
  metadata: { source: 'local-qa-seed' },
  claimed_at: '2026-11-28T04:45:00.000Z',
}], 'registration_id');

const { error: certificateSettingsError } = await supabase.rpc('save_event_certificate_settings', {
  p_event_id: eventId,
  p_organization_id: orgId,
  p_settings: {
    enabled: true,
    template_id: templates[0].id,
    certificate_title: 'Certificate of Participation',
    event_logo_reference: null,
    organizer_logo_reference: null,
    sponsor_logo_config: [],
    signature_image_reference: null,
    signatory_name: null,
    signatory_position: null,
    certificate_message: null,
    eligibility_mode: 'organizer_defined',
    certificate_type: 'participation',
    participant_eligibility: 'race_kit_claimed',
  },
  p_category_ids: [category5kId, category10kId],
  p_registration_ids: [],
});
requireNoError('Certificate settings save', certificateSettingsError);
const { error: fiveKCounterError } = await supabase.from('race_categories').update({ confirmed_count: 2 }).eq('id', category5kId);
requireNoError('5K category counter', fiveKCounterError);
const { error: tenKCounterError } = await supabase.from('race_categories').update({ confirmed_count: 1 }).eq('id', category10kId);
requireNoError('10K category counter', tenKCounterError);

console.log(`Local QA setup complete. Applied ${appliedMigrations} pending local migration(s); created/reused three local-only accounts, one organizer event, two categories, three synthetic registrations, simulated local payment records, one race-kit claim, and enabled certificate settings.`);
