export type RegistrationTrendGranularity = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'quarterly';

export type RegistrationTrendRow = {
  created_at: string;
  status: string;
};

export type RegistrationTrendBucket = {
  date: string;
  registrations: number;
  confirmed: number;
};

export function toCumulative(buckets: readonly RegistrationTrendBucket[], baseline: { registrations: number; confirmed: number }) {
  let registrations = baseline.registrations;
  let confirmed = baseline.confirmed;
  return buckets.map((bucket) => {
    registrations += bucket.registrations;
    confirmed += bucket.confirmed;
    return { date: bucket.date, registrations, confirmed, addedRegistrations: bucket.registrations, addedConfirmed: bucket.confirmed };
  });
}

export type RegistrationTrendResult = {
  granularity: RegistrationTrendGranularity;
  buckets: RegistrationTrendBucket[];
  totals: { registrations: number; confirmed: number };
};

export function manilaDay(value: string | Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDay(day: string, amount: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function bucketStart(day: string, granularity: RegistrationTrendGranularity): string {
  if (granularity === 'hourly') return `${day}T00`;
  if (granularity === 'quarterly') return `${day.slice(0, 4)}-${String(Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
  if (granularity === 'monthly') return `${day.slice(0, 7)}-01`;
  if (granularity === 'weekly') {
    const date = new Date(`${day}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  return day;
}

function nextBucket(day: string, granularity: RegistrationTrendGranularity): string {
  if (granularity === 'hourly') { const date = new Date(`${day}:00:00Z`); date.setUTCHours(date.getUTCHours() + 1); return date.toISOString().slice(0, 13); }
  if (granularity === 'daily') return shiftDay(day, 1);
  if (granularity === 'weekly') return shiftDay(day, 7);
  const nextMonth = new Date(`${day.slice(0, 7)}-01T00:00:00.000Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + (granularity === 'quarterly' ? 3 : 1));
  return nextMonth.toISOString().slice(0, 10);
}

export function registrationTrendGranularity(startDay: string, endDay: string): RegistrationTrendGranularity {
  const durationDays = Math.floor((Date.parse(`${endDay}T00:00:00.000Z`) - Date.parse(`${startDay}T00:00:00.000Z`)) / 86_400_000) + 1;
  if (durationDays === 1) return 'hourly';
  if (durationDays <= 31) return 'daily';
  if (durationDays <= 90) return 'weekly';
  const [year, month, day] = startDay.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year + 2, month, 0)).getUTCDate();
  const twoYearsLater = new Date(Date.UTC(year + 2, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
  if (endDay <= twoYearsLater) return 'monthly';
  return 'quarterly';
}

export function aggregateRegistrationTrend(
  rows: readonly RegistrationTrendRow[],
  fromDay: string | null,
  toDay: string | null,
  now: string | Date = new Date(),
  preset?: string | null,
): RegistrationTrendResult {
  const latestRowDay = rows.reduce((latest, row) => {
    const day = manilaDay(row.created_at);
    return day > latest ? day : latest;
  }, manilaDay(now));
  const endDay = toDay ?? latestRowDay;
  const dayRows = rows
    .map((row) => ({ day: manilaDay(row.created_at), status: row.status }))
    .filter(({ day }) => (!fromDay || day >= fromDay) && day <= endDay);
  const days = dayRows.map((row) => row.day).sort();
  const startDay = fromDay ?? days[0] ?? shiftDay(endDay, -29);
  const granularity = preset === 'month' ? 'daily' : preset === '3m' ? 'weekly' : preset === '12m' ? 'monthly' : registrationTrendGranularity(startDay, endDay);

  if (startDay > endDay) return { granularity, buckets: [], totals: { registrations: 0, confirmed: 0 } };

  const counts = new Map<string, { registrations: number; confirmed: number }>();
  for (const source of rows) {
    const row = { day: manilaDay(source.created_at), status: source.status };
    if ((fromDay && row.day < fromDay) || row.day > endDay) continue;
    const key = granularity === 'hourly' ? `${row.day}T${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', hourCycle: 'h23' }).format(new Date(source.created_at))}` : bucketStart(row.day, granularity);
    const count = counts.get(key) ?? { registrations: 0, confirmed: 0 };
    count.registrations += 1;
    if (row.status === 'confirmed') count.confirmed += 1;
    counts.set(key, count);
  }

  const buckets: RegistrationTrendBucket[] = [];
  const firstBucket = bucketStart(startDay, granularity);
  const lastBucket = granularity === 'hourly' ? `${endDay}T23` : bucketStart(endDay, granularity);
  for (let date = firstBucket; date <= lastBucket; date = nextBucket(date, granularity)) {
    const count = counts.get(date) ?? { registrations: 0, confirmed: 0 };
    buckets.push({ date, ...count });
  }

  return {
    granularity,
    buckets,
    totals: {
      registrations: dayRows.length,
      confirmed: dayRows.filter((row) => row.status === 'confirmed').length,
    },
  };
}
