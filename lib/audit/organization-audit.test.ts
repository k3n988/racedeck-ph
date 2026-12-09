import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { safeAuditSnapshot } from '@/lib/audit/organization-audit';

describe('organization audit snapshots', () => {
  it('keeps changed operational values and excludes personal or payment data', () => {
    expect(safeAuditSnapshot({
      role: 'event_manager',
      status: 'Active',
      event_count: 3,
      profile_name: 'Main payout account',
      participant_name: 'Private Person',
      notification_email: 'private@example.com',
      bank_account_number_last4: '1234',
      swift_bic: 'TESTPHMM',
      password: 'do-not-store',
    })).toEqual({ role: 'event_manager', status: 'Active', event_count: 3 });
  });

  it('returns null when a snapshot contains no safe fields', () => {
    expect(safeAuditSnapshot({ user_id: 'private-id', email: 'private@example.com' })).toBeNull();
  });

  it('does not serialize arbitrary nested or raw JSON values', () => {
    expect(safeAuditSnapshot({ settings: { secret: 'private' }, choices: ['a', 'b'], status: 'Published' })).toEqual({ choices: ['a', 'b'], status: 'Published' });
  });
});
