import { describe, expect, it } from 'vitest';
import {
  aggregateRegistrationTrend,
  manilaDay,
  registrationTrendGranularity,
  toCumulative,
} from '@/lib/reports/registration-trend';

describe('registration trend aggregation', () => {
  it('carries the baseline through zero-filled buckets and reconciles both cumulative totals', () => {
    const buckets = [{ date: '2026-12-31', registrations: 0, confirmed: 0 }, { date: '2027-01-01', registrations: 2, confirmed: 1 }, { date: '2027-01-08', registrations: 1, confirmed: 1 }];
    const result = toCumulative(buckets, { registrations: 5, confirmed: 3 });
    expect(result.map((row) => [row.registrations, row.confirmed])).toEqual([[5, 3], [7, 4], [8, 5]]);
    expect(result.at(-1)).toMatchObject({ registrations: 5 + 3, confirmed: 3 + 2, addedRegistrations: 1, addedConfirmed: 1 });
  });
  it('buckets UTC timestamps by the Asia/Manila calendar day', () => {
    expect(manilaDay('2026-11-13T15:30:00.000Z')).toBe('2026-11-13');
    expect(manilaDay('2026-11-13T16:30:00.000Z')).toBe('2026-11-14');
  });

  it('uses Manila hourly buckets and zero-fills each hour', () => {
    const rows = [{ created_at: '2026-11-13T15:30:00Z', status: 'confirmed' }, { created_at: '2026-11-12T16:30:00Z', status: 'cancelled' }];
    const result = aggregateRegistrationTrend(rows, '2026-11-13', '2026-11-13');
    expect(result.granularity).toBe('hourly');
    expect(result.buckets).toHaveLength(24);
    expect(result.buckets[0].registrations).toBe(1);
    expect(result.buckets[23].confirmed).toBe(1);
    const last = toCumulative(result.buckets, { registrations: 0, confirmed: 0 }).at(-1);
    expect(last).toMatchObject(result.totals);
  });

  it('honours preset granularities and fills quarterly intervals', () => {
    expect(aggregateRegistrationTrend([], '2026-01-01', '2026-01-01', new Date(), 'month').granularity).toBe('daily');
    expect(aggregateRegistrationTrend([], '2026-01-01', '2026-04-01', new Date(), '3m').granularity).toBe('weekly');
    expect(aggregateRegistrationTrend([], '2025-01-01', '2026-01-01', new Date(), '12m').granularity).toBe('monthly');
    const result = aggregateRegistrationTrend([], '2023-12-15', '2026-01-02');
    expect(result.granularity).toBe('quarterly');
    expect(result.buckets[0].date).toBe('2023-10-01');
    expect(result.buckets.at(-1)?.date).toBe('2026-01-01');
  });

  it('zero-fills each daily bucket and reconciles totals with report summary definitions', () => {
    const rows = [
      { created_at: '2026-11-13T15:30:00.000Z', status: 'confirmed' },
      { created_at: '2026-11-13T16:30:00.000Z', status: 'cancelled' },
      { created_at: '2026-11-15T03:00:00.000Z', status: 'pending' },
    ];
    const result = aggregateRegistrationTrend(rows, '2026-11-13', '2026-11-15');
    const summaryRegistrations = rows.length;
    const summaryConfirmed = rows.filter((row) => row.status === 'confirmed').length;

    expect(result.granularity).toBe('daily');
    expect(result.buckets).toEqual([
      { date: '2026-11-13', registrations: 1, confirmed: 1 },
      { date: '2026-11-14', registrations: 1, confirmed: 0 },
      { date: '2026-11-15', registrations: 1, confirmed: 0 },
    ]);
    expect(result.totals).toEqual({ registrations: summaryRegistrations, confirmed: summaryConfirmed });
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.registrations, 0)).toBe(summaryRegistrations);
    expect(result.buckets.reduce((sum, bucket) => sum + bucket.confirmed, 0)).toBe(summaryConfirmed);
  });

  it('selects daily, weekly, and monthly granularity at the requested thresholds', () => {
    expect(registrationTrendGranularity('2026-01-01', '2026-01-31')).toBe('daily');
    expect(registrationTrendGranularity('2026-01-01', '2026-03-31')).toBe('weekly');
    expect(registrationTrendGranularity('2026-01-01', '2026-04-01')).toBe('monthly');
    expect(registrationTrendGranularity('2025-01-01', '2026-01-01')).toBe('monthly');
    expect(registrationTrendGranularity('2023-01-01', '2026-01-01')).toBe('quarterly');
    expect(registrationTrendGranularity('2024-01-01', '2026-01-01')).toBe('monthly');
    expect(registrationTrendGranularity('2024-01-01', '2026-01-02')).toBe('quarterly');
  });

  it('handles single-day ranges, empty histories, and year boundaries', () => {
    const single = aggregateRegistrationTrend([{ created_at: '2026-12-31T16:30:00Z', status: 'confirmed' }], '2027-01-01', '2027-01-01');
    expect(single.buckets).toHaveLength(24);
    expect(single.buckets[0]).toEqual({ date: '2027-01-01T00', registrations: 1, confirmed: 1 });
    expect(single.buckets[23].date).toBe('2027-01-01T23');
    const empty = aggregateRegistrationTrend([], '2026-12-31', '2027-01-02');
    expect(empty.buckets.map((bucket) => bucket.date)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
    expect(empty.totals).toEqual({ registrations: 0, confirmed: 0 });
  });
});
