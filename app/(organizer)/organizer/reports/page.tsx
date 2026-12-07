import ReportsDashboard from '@/components/organizer/reports-dashboard';

type SearchParams = { eventId?: string; from?: string; to?: string };

function manilaDate(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export default function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const today = manilaDate(new Date());
  const [year, month, day] = today.split('-').map(Number);
  const defaultEnd = new Date(Date.UTC(year, month - 1, day));
  defaultEnd.setUTCDate(defaultEnd.getUTCDate() - 29);
  const defaultFrom = `${defaultEnd.getUTCFullYear()}-${String(defaultEnd.getUTCMonth() + 1).padStart(2, '0')}-${String(defaultEnd.getUTCDate()).padStart(2, '0')}`;
  const hasCustomRange = Boolean(searchParams.from || searchParams.to);

  return <ReportsDashboard
    initialEventId={searchParams.eventId ?? ''}
    initialFrom={hasCustomRange ? searchParams.from ?? '' : defaultFrom}
    initialTo={hasCustomRange ? searchParams.to ?? '' : today}
    initialPeriod={hasCustomRange ? 'custom' : '30d'}
  />;
}
