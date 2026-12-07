'use client';

import { useMemo } from 'react';

export type RegistrationTrendGranularity = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'quarterly';
export type RegistrationTrendBucket = { date: string; registrations: number; confirmed: number };
export type RegistrationTrendData = {
  granularity: RegistrationTrendGranularity;
  buckets: RegistrationTrendBucket[];
  totals: { registrations: number; confirmed: number };
  baseline?: { registrations: number; confirmed: number };
  capacity?: number | null;
};
export type FormattedRegistrationTrendBucket = RegistrationTrendBucket & {
  timestamp: number;
  label: string;
  fullDate: string;
};

function dateFromDay(day: string) {
  return new Date(day.includes('T') ? `${day}:00:00.000Z` : `${day}T00:00:00.000Z`);
}

function formatDate(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(dateFromDay(day));
}

export function formatRegistrationTrendTooltip(bucket: RegistrationTrendBucket) {
  const day = formatDate(bucket.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const registrationLabel = `${bucket.registrations.toLocaleString()} ${bucket.registrations === 1 ? 'registration' : 'registrations'}`;
  const confirmedLabel = `${bucket.confirmed.toLocaleString()} ${bucket.confirmed === 1 ? 'confirmed participant' : 'confirmed participants'}`;
  return { date: day, registrations: registrationLabel, confirmed: confirmedLabel };
}

function niceYAxisMaximum(maximum: number) {
  const requiredStep = Math.max(1, Math.ceil(maximum / 4));
  const magnitude = 10 ** Math.floor(Math.log10(requiredStep));
  const normalized = requiredStep / magnitude;
  const niceStep = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  return Math.max(4, niceStep * 4);
}

export function useRegistrationTrend(data?: RegistrationTrendData) {
  return useMemo(() => {
    if (!data) return { points: [] as FormattedRegistrationTrendBucket[], yMaximum: 4, yTicks: [0, 1, 2, 3, 4], tickIndexes: [] as number[] };
    const points = data.buckets.map((bucket) => ({
      ...bucket,
      timestamp: dateFromDay(bucket.date).getTime(),
      label: data.granularity === 'hourly' ? formatDate(bucket.date, { hour: 'numeric', hour12: true }) : data.granularity === 'quarterly' ? `Q${Math.ceil(Number(bucket.date.slice(5, 7)) / 3)} ${bucket.date.slice(0, 4)}` : data.granularity === 'weekly'
        ? `Wk of ${formatDate(bucket.date, { month: 'short', day: 'numeric' })}`
        : data.granularity === 'monthly'
          ? formatDate(bucket.date, { month: 'short', year: 'numeric' })
          : formatDate(bucket.date, { month: 'short', day: 'numeric' }),
      fullDate: formatDate(bucket.date, data.granularity === 'hourly' ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', hour12: true } : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
    }));
    const maximum = points.reduce((result, point) => Math.max(result, point.registrations, point.confirmed), 0);
    const yMaximum = niceYAxisMaximum(maximum);
    const step = yMaximum / 4;
    const tickCount = points.length <= 1 ? points.length : Math.min(4, points.length);
    const tickIndexes = Array.from({ length: tickCount }, (_, index) => {
      if (tickCount <= 1) return 0;
      const targetTime = points[0].timestamp + ((points.at(-1)!.timestamp - points[0].timestamp) * index) / (tickCount - 1);
      return points.reduce((nearestIndex, point, pointIndex) =>
        Math.abs(point.timestamp - targetTime) < Math.abs(points[nearestIndex].timestamp - targetTime) ? pointIndex : nearestIndex, 0);
    });
    return { points, yMaximum, yTicks: Array.from({ length: 5 }, (_, index) => index * step), tickIndexes };
  }, [data]);
}
