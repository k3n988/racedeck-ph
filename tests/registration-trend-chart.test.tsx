import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  computedCategoryTickIndexes,
  formatRegistrationTrendChartTooltip,
  RegistrationTrendChart,
  registrationTrendYAxisMaximum,
  intervalTickIndexes,
} from '@/components/organizer/reports/registration-trend-chart';
import { formatRegistrationTrendTooltip, type RegistrationTrendData } from '@/components/organizer/reports/use-registration-trend';

const sampleTrend: RegistrationTrendData = {
  granularity: 'daily',
  buckets: [
    { date: '2026-11-13', registrations: 1, confirmed: 1 },
    { date: '2026-11-14', registrations: 3, confirmed: 2 },
  ],
  totals: { registrations: 4, confirmed: 3 },
};

describe('RegistrationTrendChart', () => {
  it('renders the fixed-height loading skeleton', () => {
    const html = renderToStaticMarkup(<RegistrationTrendChart loading trend={undefined} onRetry={() => undefined} />);
    expect(html).toContain('Loading registration trend');
    expect(html).toContain('h-[220px]');
  });

  it('renders the friendly empty state without chart axes', () => {
    const empty: RegistrationTrendData = { granularity: 'daily', buckets: [], totals: { registrations: 0, confirmed: 0 } };
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={empty} onRetry={() => undefined} />);
    expect(html).toContain('No registrations in this period');
    expect(html).not.toContain('role="img"');
  });

  it('renders an inline error and retry action', () => {
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} error="Request failed" trend={undefined} onRetry={() => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Retry');
  });

  it('renders data, axes, both series, accessibility summary, and hidden table fallback', () => {
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={sampleTrend} onRetry={() => undefined} />);
    expect(html).toContain('role="img"');
    expect(html).toContain('4 total registrations');
    expect(html).toContain('Registrations');
    expect(html).toContain('aria-label="Chart type"');
    expect(html).toContain('Bar Chart');
    expect(html).toContain('Cumulative');
    expect(html).toContain('Confirmed participants');
    expect(html).toContain('<table class="sr-only">');
    expect(html).toContain('November 13, 2026');
    expect(html).toMatch(/text-anchor="end"[^>]*>Nov 14<\/text>/);
    expect(html).not.toMatch(/<title(?:\s|>)|\stitle=/i);
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
  });

  it('draws narrower confirmed bars above registration bars', () => {
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={sampleTrend} onRetry={() => undefined} />);
    expect(html.indexOf('data-series="registrations"')).toBeLessThan(html.indexOf('data-series="confirmed"'));
    expect(html.match(/data-series="registrations"/g)).toHaveLength(2);
    expect(html.match(/data-series="confirmed"/g)).toHaveLength(2);
    const heights = Array.from(html.matchAll(/data-series="registrations"[^>]*height="([\d.]+)"/g), (match) => Number(match[1]));
    expect(heights[1]).toBeCloseTo(heights[0] * 3);
    expect(html).toMatch(/data-series="registrations"[^>]*width="19.2"/);
    expect(html).toMatch(/data-series="confirmed"[^>]*width="19.2"/);
    expect(html).toContain('data-x-key="date"');
  });

  it('renders bars for weekly and monthly series', () => {
    const weekly: RegistrationTrendData = { ...sampleTrend, granularity: 'weekly' };
    const monthly: RegistrationTrendData = { ...sampleTrend, granularity: 'monthly' };
    for (const trend of [weekly, monthly]) {
      const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={trend} onRetry={() => undefined} />);
      expect(html).toContain('data-series="confirmed"');
      expect(html).toContain('data-series="registrations"');
    }
  });

  it('re-fits the integer Y-axis to the visible series with a minimum maximum of four', () => {
    expect(registrationTrendYAxisMaximum(sampleTrend.buckets, true, true)).toBe(4);
    expect(registrationTrendYAxisMaximum(sampleTrend.buckets, false, true)).toBe(4);
    expect(registrationTrendYAxisMaximum(sampleTrend.buckets, true, false)).toBe(4);
    const larger = [{ date: '2026-11-13', registrations: 9, confirmed: 2 }];
    expect(registrationTrendYAxisMaximum(larger, true, true)).toBe(20);
    expect(registrationTrendYAxisMaximum(larger, false, true)).toBe(4);
  });

  it('omits zero bars and keeps the summary metrics hidden', () => {
    const trend: RegistrationTrendData = { granularity: 'daily', buckets: [{ date: '2026-11-13', registrations: 1, confirmed: 0 }, { date: '2026-11-14', registrations: 0, confirmed: 0 }], totals: { registrations: 1, confirmed: 0 } };
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={trend} onRetry={() => undefined} />);
    expect(html.match(/data-series="registrations"/g)).toHaveLength(1);
    expect(html).not.toContain('data-series="confirmed"');
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toContain('Registration trend summary');
    expect(html).not.toContain('Confirmation Rate');
    expect(html).not.toContain('Peak:');
  });

  it('describes the selected range and chooses the first tied peak', () => {
    const trend: RegistrationTrendData = { granularity: 'daily', buckets: [{ date: '2026-11-13', registrations: 1, confirmed: 1 }, { date: '2026-11-14', registrations: 1, confirmed: 0 }], totals: { registrations: 2, confirmed: 1 } };
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={trend} rangeLabel="the last 30 days" onRetry={() => undefined} />);
    expect(html).toContain('Registrations 2');
    expect(html).toContain('Confirmed 1');
  });

  it('uses category ticks with evenly spaced indices, always including the endpoints', () => {
    expect(computedCategoryTickIndexes(10, false)).toEqual([0, 2, 4, 5, 7, 9]);
    expect(computedCategoryTickIndexes(30, false)).toEqual([0, 6, 12, 17, 23, 29]);
    expect(computedCategoryTickIndexes(10, true)).toEqual([0, 3, 6, 9]);
    for (const mobile of [false, true]) {
      const ticks = computedCategoryTickIndexes(365, mobile);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBe(364);
      expect(ticks.length).toBeLessThanOrEqual(mobile ? 4 : 6);
    }
    const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={sampleTrend} onRetry={() => undefined} />);
    expect(html).toContain('data-x-scale="category"');
    expect(html).not.toContain('scale="time"');
    expect(html).not.toContain('type="number"');
    expect(html).toMatch(/text-anchor="end"[^>]*>Nov 14<\/text>/);
  });

  it('uses regular last-anchored weekly and monthly tick intervals', () => {
    expect(intervalTickIndexes(13, 'monthly', 6)).toEqual([0, 3, 6, 9, 12]);
    expect(intervalTickIndexes(12, 'monthly', 6)).toEqual([1, 3, 5, 7, 9, 11]);
    expect(intervalTickIndexes(18, 'weekly', 6)).toEqual([2, 5, 8, 11, 14, 17]);
    expect(intervalTickIndexes(1, 'weekly', 6)).toEqual([0]);
  });

  it('defaults to New and labels the control for each granularity', () => {
    for (const [granularity, unit] of [['daily', 'day'], ['weekly', 'week'], ['monthly', 'month']] as const) {
      const html = renderToStaticMarkup(<RegistrationTrendChart loading={false} trend={{ ...sampleTrend, granularity }} onRetry={() => undefined} />);
      expect(html).toContain('<option value="daily" selected="">Bar Chart</option>');
      expect(html).toContain('<option value="cumulative">Cumulative</option>');
      expect(html.indexOf('aria-label="Chart series"')).toBeLessThan(html.indexOf('aria-label="Chart type"'));
    }
  });

  it('formats tooltip counts with singular and plural labels', () => {
    expect(formatRegistrationTrendChartTooltip({ date: '2026-11-13', registrations: 1, confirmed: 0 }))
      .toBe('Fri, Nov 13, 2026 · 1 registration · 0 confirmed');
    expect(formatRegistrationTrendChartTooltip({ date: '2026-11-14', registrations: 2, confirmed: 0 }))
      .toBe('Sat, Nov 14, 2026 · 2 registrations · 0 confirmed');
    expect(formatRegistrationTrendTooltip({ date: '2026-11-13', registrations: 1, confirmed: 1 })).toEqual({
      date: 'Fri, Nov 13, 2026', registrations: '1 registration', confirmed: '1 confirmed participant',
    });
    expect(formatRegistrationTrendTooltip({ date: '2026-11-14', registrations: 3, confirmed: 2 })).toEqual({
      date: 'Sat, Nov 14, 2026', registrations: '3 registrations', confirmed: '2 confirmed participants',
    });
  });
});
