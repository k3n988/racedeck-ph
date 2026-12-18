import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createAdminClient: vi.fn(), isConfigured: vi.fn(), send: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/email/amazon-ses.service', () => ({ isAmazonSesConfigured: mocks.isConfigured, sendAmazonSesEmail: mocks.send }));

import { processEmailQueue } from '@/lib/email/email.service';

function fakeAdmin(suppressed = false) {
  let row: Record<string, unknown> = {
    id: 'queued-email-1', status: 'queued', provider_message_id: null, recipient_email: 'runner@example.test',
    subject: 'Hello', template_snapshot: { type: 'notice', body: 'RaceDeck update' }, rendered_body_reference: null,
    retry_count: 0, event_id: null, organization_id: null, registration_id: null, payment_id: null, receipt_id: null,
    provider_metadata: {}, email_type: 'organizer_announcement', queued_at: new Date().toISOString(),
  };
  const admin = {
    from(table: string) {
      let mode = 'select';
      let patch: Record<string, unknown> = {};
      const filters: Array<[string, unknown, 'eq' | 'is']> = [];
      const chain: Record<string, unknown> = {
        select() { if (mode !== 'update') mode = 'select'; return chain; },
        update(value: Record<string, unknown>) { mode = 'update'; patch = value; filters.length = 0; return chain; },
        eq(column: string, value: unknown) { filters.push([column, value, 'eq']); return chain; },
        is(column: string, value: unknown) { filters.push([column, value, 'is']); return chain; },
        in() { return chain; }, lt() { return chain; }, or() { return chain; }, order() { return chain; },
        limit() { return chain; },
        maybeSingle: async () => {
          if (table !== 'email_messages') return { data: null, error: null };
          if (mode === 'update') {
            const matches = filters.every(([column, value, operator]) => operator === 'is' ? row[column] === value : row[column] === value);
            if (!matches) return { data: null, error: null };
            row = { ...row, ...patch };
          }
          return { data: { ...row }, error: null };
        },
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          if (mode === 'update' && table === 'email_messages') {
            const matches = filters.every(([column, value]) => row[column] === value);
            if (matches) row = { ...row, ...patch };
          }
          return Promise.resolve({ data: table === 'email_messages' ? [{ ...row }] : null, error: null }).then(resolve, reject);
        },
      };
      return chain;
    },
    rpc(name: string) {
      if (name === 'is_email_suppressed') return Promise.resolve({ data: suppressed, error: null });
      if (name === 'reserve_email_delivery_slot') return Promise.resolve({ data: new Date(Date.now() - 2000).toISOString(), error: null });
      return Promise.resolve({ data: null, error: null });
    },
    get row() { return row; },
  };
  return admin;
}

describe('persistent transactional email queue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('RACEDECK_EMAIL_WORKERS_ENABLED', 'true');
    mocks.isConfigured.mockReturnValue(true);
    mocks.send.mockResolvedValue({ messageId: 'ses-message-1' });
  });

  afterEach(() => vi.unstubAllEnvs());

  it('never drains queued participant mail while the worker gate is disabled', async () => {
    vi.stubEnv('RACEDECK_EMAIL_WORKERS_ENABLED', 'false');

    await expect(processEmailQueue()).rejects.toThrow('Automated email workers are disabled');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('records SES acceptance separately from inbox delivery', async () => {
    const admin = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(admin);
    const result = await processEmailQueue();
    expect(result).toEqual({ claimed: 1, accepted: 1, failed: 0 });
    expect(admin.row).toMatchObject({ status: 'accepted', provider_message_id: 'ses-message-1' });
  });

  it('schedules a delayed retry after a definitive SES 429 rejection', async () => {
    const admin = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(admin);
    mocks.send.mockRejectedValue(Object.assign(new Error('rate limited'), { $metadata: { httpStatusCode: 429 } }));
    const result = await processEmailQueue();
    expect(result).toEqual({ claimed: 1, accepted: 0, failed: 1 });
    expect(admin.row).toMatchObject({ status: 'failed', retry_count: 1 });
    expect(typeof admin.row.next_attempt_at).toBe('string');
  });

  it('stops automatic retries when a network failure leaves the SES outcome uncertain', async () => {
    const admin = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(admin);
    mocks.send.mockRejectedValue(new Error('socket closed'));
    await processEmailQueue();
    expect(admin.row).toMatchObject({ status: 'uncertain', retry_count: 0, next_attempt_at: null });
  });

  it('atomically claims a queued row so concurrent workers send only once', async () => {
    const admin = fakeAdmin();
    mocks.createAdminClient.mockReturnValue(admin);
    const results = await Promise.all([processEmailQueue(), processEmailQueue()]);
    expect(results.reduce((sum, result) => sum + result.claimed, 0)).toBe(1);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('marks a suppressed recipient without sending through SES', async () => {
    const admin = fakeAdmin(true);
    mocks.createAdminClient.mockReturnValue(admin);
    const result = await processEmailQueue();
    expect(result).toEqual({ claimed: 1, accepted: 0, failed: 0 });
    expect(admin.row).toMatchObject({ status: 'suppressed', next_attempt_at: null });
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
