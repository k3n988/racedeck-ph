'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRegistrationsHeader } from '@/components/organizer/registrations-header-context';

type SectionErrorProps = { message: string; retry: () => void };
type CurrencyAmount = { currency: string; amount: number };
type DashboardData = {
  events: Array<{ id: string; name: string }>;
  summary: { total_events: number; published_events: number; registrations: number; confirmed_participants: number; gross_sales?: CurrencyAmount[]; refunds?: CurrencyAmount[]; fees?: CurrencyAmount[]; net_revenue?: CurrencyAmount[] };
  can_view_participants: boolean;
  can_view_financials: boolean;
  chart_currency: string;
  registration_trend: ChartPoint[];
  net_revenue_trend: ChartPoint[];
  top_revenue_events: TopEvent[];
  top_registration_events: TopEvent[];
};

const money = (value: number, currency = 'PHP') => new Intl.NumberFormat('en-PH', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value) || 0);

function Skeleton({ className = '' }: { className?: string }) { return <div className={`animate-pulse rounded-lg bg-slate-200 ${className}`} />; }
function ErrorState({ message, retry }: SectionErrorProps) { return <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{message}</span><button onClick={retry} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-bold hover:bg-red-100">Retry</button></div>; }
function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) { return <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-black tracking-tight text-[#071b41]">{title}</h2>{action}</div>; }
function Kpi({ title, value, detail, href }: { title: string; value: string | number; detail: string; href: string; tone?: 'white' | 'navy' | 'orange' }) {
  return <Link href={href} className="group flex min-h-[132px] min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-[#071b41] shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 sm:p-5">
    <div className="flex min-w-0 items-start justify-between gap-3"><p className="min-w-0 text-xs font-bold uppercase leading-5 tracking-[0.08em] text-slate-500">{title}</p><span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center text-sm font-black text-[#071b41]">&#8599;</span></div>
    <div className="mt-3 min-w-0"><p className="truncate text-2xl font-black tracking-tight sm:text-3xl" title={typeof value === 'string' ? value : undefined}>{typeof value === 'number' ? value.toLocaleString() : value}</p><p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{detail}</p></div>
  </Link>;
}

type TopEvent = { id: string; name: string; value: number; confirmedCount?: number };

function TopEventsList({ events, format, color }: { events: TopEvent[]; format: (value: number) => string; color: 'orange' | 'navy' }) {
  const maxValue = Math.max(1, ...events.map((event) => event.value));
  const barColor = color === 'orange' ? 'bg-orange-500' : 'bg-[#071b41]';
  return <ol className="space-y-4">{events.map((event, index) => <li key={event.id} className="space-y-2"><div className="flex items-center gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-black text-slate-600">{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-[#071b41]" title={event.name}>{event.name}</p>{event.confirmedCount !== undefined && <p className="text-xs text-slate-500">{event.confirmedCount.toLocaleString()} confirmed registrations</p>}</div><span className="shrink-0 text-sm font-black text-[#071b41]">{format(event.value)}</span></div><div className="ml-10 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(4, (event.value / maxValue) * 100)}%` }} /></div></li>)}</ol>;
}

function EmptyChartState({ icon, title, description }: { icon: 'chart' | 'trophy'; title: string; description: string }) {
  return <div role="status" className="flex min-h-64 flex-col items-center justify-center px-4 text-center"><span aria-hidden="true" className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-slate-50 text-slate-400"><svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icon === 'chart' ? <><path d="M4 19V5" /><path d="M4 19h16" /><path d="m7 15 4-4 3 2 5-6" /></> : <><path d="M8 21h8m-4-4v4" /><path d="M7 4h10v6a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4" /></>}</svg></span><h3 className="text-base font-bold text-[#071b41]">{title}</h3><p className="mt-1 max-w-sm text-sm leading-5 text-slate-500">{description}</p></div>;
}
type ChartPoint = { label: string; value: number };

function DashboardChart({ points, kind, currency = 'PHP' }: { points: ChartPoint[]; kind: 'line' | 'bar'; currency?: string }) {
  const width = 760;
  const height = 250;
  const left = 48;
  const right = 2;
  const top = 12;
  const bottom = 38;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = points.map((point) => point.value);
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const span = max - min || 1;
  const y = (value: number) => top + ((max - value) / span) * plotHeight;
  const x = (index: number) => left + (points.length <= 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth);
  const zeroY = y(0);
  const tickValues = Array.from({ length: 5 }, (_, index) => min + (span * (4 - index)) / 4);
  const moneyAxis = new Intl.NumberFormat('en-PH', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 });
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point.value)}`).join(' ');
  const labelStep = Math.max(1, Math.ceil(points.length / 6));
  return <svg className="h-64 w-full overflow-visible" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={kind === 'line' ? 'Net revenue by period' : 'Registrations by period'}>
    {tickValues.map((value, index) => <g key={`tick-${index}`}><line x1={left} x2={width - right} y1={y(value)} y2={y(value)} stroke="#e2e8f0" strokeDasharray={index === tickValues.length - 1 ? undefined : '4 5'} /><text x={left - 10} y={y(value) + 4} textAnchor="end" className="fill-slate-500" fontSize="11">{kind === 'line' ? moneyAxis.format(value) : Math.round(value).toLocaleString()}</text></g>)}
    {kind === 'bar' ? points.map((point, index) => { const barWidth = Math.min(34, (plotWidth / points.length) * 0.54); const pointY = y(point.value); return <g key={`${point.label}-${index}`}><rect x={left + ((index + 0.5) / points.length) * plotWidth - barWidth / 2} y={Math.min(pointY, zeroY)} width={barWidth} height={Math.max(2, Math.abs(zeroY - pointY))} rx="5" fill="#f97316"><title>{`${point.label}: ${point.value.toLocaleString()} registrations`}</title></rect></g>; }) : <><path d={path} fill="none" stroke="#f97316" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />{points.map((point, index) => <circle key={`${point.label}-${index}`} cx={x(index)} cy={y(point.value)} r="4" fill="white" stroke="#f97316" strokeWidth="2"><title>{`${point.label}: ${moneyAxis.format(point.value)}`}</title></circle>)}</>}
    {points.map((point, index) => index % labelStep === 0 || index === points.length - 1 ? <text key={`label-${index}`} x={kind === 'bar' ? left + ((index + 0.5) / points.length) * plotWidth : x(index)} y={height - 10} textAnchor="middle" className="fill-slate-500" fontSize="11">{point.label}</text> : null)}
  </svg>;
}
export default function OrganizerDashboardPage() {
  const { setDashboardControls } = useRegistrationsHeader();
  const [data, setData] = useState<DashboardData | null>(null);
  const [eventFilter, setEventFilter] = useState('all'); const [periodFilter, setPeriodFilter] = useState('12m'); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ period: periodFilter });
      if (eventFilter !== 'all') params.set('eventId', eventFilter);
      const response = await fetch(`/api/organizer/dashboard?${params.toString()}`, { cache: 'no-store', signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Dashboard data could not be loaded.');
      setData(body as DashboardData);
    } catch (cause) {
      if (signal?.aborted) return;
      setData(null);
      setError(cause instanceof Error ? cause.message : 'Dashboard data could not be loaded.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [eventFilter, periodFilter]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  useEffect(() => {
    setDashboardControls(<div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto" aria-label="Dashboard filters">
      <label className="sr-only" htmlFor="organizer-dashboard-event-filter">Filter by event</label>
      <select id="organizer-dashboard-event-filter" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)} disabled={loading} className="h-10 min-w-36 max-w-[min(45vw,18rem)] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100 disabled:opacity-60 sm:flex-none">
        <option value="all">All events</option>{(data?.events ?? []).map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
      </select>
      <label className="sr-only" htmlFor="organizer-dashboard-period-filter">Filter by period</label>
      <select id="organizer-dashboard-period-filter" value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)} className="h-10 min-w-36 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100 sm:w-44">
        <option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="12m">Last 12 months</option><option value="all">All time</option>
      </select>
    </div>);
    return () => setDashboardControls(null);
  }, [data?.events, eventFilter, periodFilter, loading, setDashboardControls]);

  const formatBreakdown = (amounts?: CurrencyAmount[]) => amounts?.length ? amounts.map((item) => money(item.amount, item.currency)).join(' / ') : money(0);
  const empty = !loading && !error && (data?.events.length ?? 0) === 0;
  const dashboardHref = (path: string, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams();
    if (eventFilter !== 'all') params.set('eventId', eventFilter);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const shift = (days: number) => { const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
    if (periodFilter !== 'all') params.set('from', shift(periodFilter === '30d' ? -29 : periodFilter === '90d' ? -89 : -364));
    params.set('to', today);
    for (const [key, value] of Object.entries(extra)) params.set(key, value);
    if (params.get('from') === '') params.delete('from');
    const query = params.toString();
    return query ? `${path}?${query}` : path;
  };
  return <main className="w-full min-w-0 space-y-4 bg-[#f5f7fa] p-4 pt-3 sm:p-6 sm:pt-4 xl:p-7 xl:pt-4">
    {error && <ErrorState message={error} retry={() => void load()} />}
    {empty ? <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-sm"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-50 text-2xl">🏁</div><h2 className="mt-4 text-xl font-black text-[#071b41]">Create your first race event</h2><p className="mx-auto mt-2 max-w-md text-sm text-slate-500">Set up your race details, categories, registration form, and payment settings in one event workspace.</p><Link href="/organizer/events" className="mt-5 inline-flex rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white">Create your first event</Link></section> : <>
      <section aria-label="Organizer performance indicators" className="grid !mt-0 grid-flow-col auto-cols-[minmax(220px,1fr)] gap-3 overflow-x-auto pb-2 sm:auto-cols-[minmax(240px,1fr)] sm:gap-4 xl:grid-flow-row xl:grid-cols-5 xl:auto-cols-auto xl:overflow-visible xl:pb-0">
        {loading ? [1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-[132px]" />) : <>
          <Kpi title="Total events" value={error ? '—' : data?.summary.total_events ?? 0} detail="Events matching selected filters" href={dashboardHref('/organizer/events')} />
          <Kpi title="Published events" value={error ? '—' : data?.summary.published_events ?? 0} detail="Published or ongoing events" href={dashboardHref('/organizer/events', { lifecycle_status: 'published,ongoing' })} />
          <Kpi title="Total registrations" value={error ? '—' : data?.can_view_participants ? data.summary.registrations : 'Restricted'} detail="Registration records matching filters" href={dashboardHref('/organizer/registrations')} />
          <Kpi title="Confirmed participants" value={error ? '—' : data?.can_view_participants ? data.summary.confirmed_participants : 'Restricted'} detail="Unique confirmed participants" href={dashboardHref('/organizer/registrations', { registrationStatus: 'confirmed' })} />
          <Kpi title="Net organizer revenue" value={error ? '—' : data?.can_view_financials ? formatBreakdown(data.summary.net_revenue) : 'Restricted'} detail="After applicable fees and refunds" href={dashboardHref('/organizer/reports', { metric: 'net' })} />
        </>}
      </section>
      <section aria-label="Revenue insights" className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)] xl:gap-5">
        <div className="flex min-h-[360px] min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><SectionTitle title="Net revenue" action={<Link href={dashboardHref('/organizer/reports', { metric: 'net' })} className="shrink-0 text-sm font-bold text-orange-600 hover:text-orange-700">View reports →</Link>} />{loading ? <Skeleton className="h-64 flex-1" /> : !data?.can_view_financials ? <EmptyChartState icon="chart" title="Financial access restricted" description="Ask an organization owner to grant financial reporting access." /> : data.net_revenue_trend.some((point) => point.value !== 0) ? <DashboardChart points={data.net_revenue_trend} kind="line" currency={data.chart_currency} /> : <EmptyChartState icon="chart" title="No revenue data yet" description="Revenue trends will appear once your events receive successful payments." />}</div>
        <div className="flex min-h-[360px] min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><SectionTitle title="Top events by revenue" />{loading ? <div className="space-y-5">{[1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-8" />)}</div> : !data?.can_view_financials ? <EmptyChartState icon="trophy" title="Financial access restricted" description="Ask an organization owner to grant financial reporting access." /> : data.top_revenue_events.length ? <TopEventsList events={data.top_revenue_events} format={(value) => money(value, data.chart_currency)} color="orange" /> : <EmptyChartState icon="trophy" title="No revenue data yet" description="Your top-performing events will appear here once payments are received." />}</div>
      </section>
      <section aria-label="Registration insights" className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)] xl:gap-5">
        <div className="flex min-h-[360px] min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><SectionTitle title="Registrations" action={<Link href={dashboardHref('/organizer/registrations')} className="shrink-0 text-sm font-bold text-orange-600 hover:text-orange-700">View all →</Link>} />{loading ? <Skeleton className="h-64 flex-1" /> : !data?.can_view_participants ? <EmptyChartState icon="chart" title="Participant access restricted" description="Ask an organization owner to grant participant access." /> : data.registration_trend.some((point) => point.value > 0) ? <DashboardChart points={data.registration_trend} kind="bar" /> : <EmptyChartState icon="chart" title="No registration activity yet" description="Registration activity for the selected period will appear here." />}</div>
        <div className="flex min-h-[360px] min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><SectionTitle title="Top events by registrations" />{loading ? <div className="space-y-5">{[1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-8" />)}</div> : !data?.can_view_participants ? <EmptyChartState icon="trophy" title="Participant access restricted" description="Ask an organization owner to grant participant access." /> : data.top_registration_events.length ? <TopEventsList events={data.top_registration_events} format={(value) => value.toLocaleString()} color="navy" /> : <EmptyChartState icon="trophy" title="No registrations yet" description="Your events will rank here after participants register." />}</div>
      </section>
    </>}</main>;
}
