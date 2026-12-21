'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { BadgeCheck, Clock3, CircleDollarSign, ClipboardList, Percent, RotateCcw, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { EventReportKpiCard } from '@/components/organizer/event-report-kpi-card';
import { useCallback, useEffect, useState } from 'react';

type Report = {
  event: { name: string; overall_capacity: number | null };
  categories: Array<{ id: string; name: string }>;
  category_performance: Array<{ id: string; name: string; registrations: number; confirmed: number; capacity: number | null; available: number | null; gross_sales: number }>;
  summary: { total_registrations: number; confirmed_registrations: number; pending_payment_registrations: number; capacity: number | null; available_slots: number | null };
  registration_trend: { unit: 'day' | 'week' | 'month'; points: Array<{ period_start: string; registrations: number }> };
  financial: { gross_registration_sales: number; discounts: number; refunds: number; racedeck_fees: number; racedeck_service_fees?: number; actual_processing_fees?: number; racedeck_net_revenue?: number; fee_reconciliation?: { reconciled: number; pending: number }; paid_total?: number; net_organizer_revenue: number; payments: { total: number; successful: number; by_status?: Record<string, number> } } | null;
  access: { financial: boolean };
};

const money = (value: number) => `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type ReportKpi = { label: string; value: string; definition: string; icon: LucideIcon; href?: string; valueTone?: string };

function trendLabel(value: string, unit: 'day' | 'week' | 'month') {
  const date = new Date(`${value}T12:00:00+08:00`);
  return new Intl.DateTimeFormat('en-PH', unit === 'month'
    ? { month: 'short', year: '2-digit', timeZone: 'Asia/Manila' }
    : { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' }).format(date);
}

function RegistrationTrendPanel({ trend }: { trend: Report['registration_trend'] }) {
  const total = trend.points.reduce((sum, point) => sum + point.registrations, 0);
  const peak = Math.max(1, ...trend.points.map((point) => point.registrations));
  const interval = trend.unit === 'day' ? 'Daily' : trend.unit === 'week' ? 'Weekly' : 'Monthly';

  return <section aria-labelledby="registration-trend-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h2 id="registration-trend-title" className="text-lg font-bold text-[#071b41]">Registrations over time</h2><p className="mt-1 text-sm text-slate-600">{interval} sign-ups by date, category, and registration status.</p></div>
      {total > 0 && <p className="text-sm font-semibold tabular-nums text-slate-600">{total.toLocaleString()} registrations</p>}
    </div>
    {total === 0 ? <p role="status" className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">No registration activity recorded for this event.</p> : <div role="group" aria-label={`${interval} registration counts`} className="mt-5 flex h-52 items-end gap-2 overflow-x-auto border-b border-slate-200 pb-1">
      {trend.points.map((point) => {
        const label = trendLabel(point.period_start, trend.unit);
        const height = point.registrations === 0 ? 2 : Math.max(6, Math.round((point.registrations / peak) * 128));
        return <div key={point.period_start} title={`${label}: ${point.registrations} registrations`} className="flex min-w-10 flex-1 flex-col items-center justify-end gap-2">
          <span className="text-[10px] font-semibold tabular-nums text-slate-600">{point.registrations}</span>
          <div className="flex h-36 w-full items-end rounded-t-md bg-slate-50"><span aria-hidden="true" className={`block w-full rounded-t-md ${point.registrations ? 'bg-orange-500' : 'bg-slate-200'}`} style={{ height: `${height}px` }} /></div>
          <span className="whitespace-nowrap text-[10px] font-medium text-slate-500">{label}</span>
        </div>;
      })}
    </div>}
  </section>;
}

export default function OrganizerEventReportsPage({ params }: { params: { eventId: string } }) {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/reports`, { cache: 'no-store', signal });
      const body = await response.json().catch(() => ({})) as Report & { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Reports could not be loaded.');
      setReport(body);
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Reports could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [params.eventId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function download() {
    setExporting(true);
    setError('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/reports?export=csv`);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? 'Report export could not be prepared.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${params.eventId}-report.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Report export could not be prepared.');
    } finally {
      setExporting(false);
    }
  }

  if (loading && !report) return <main className="min-h-full bg-[#f4f6fa] px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl space-y-5" role="status"><span className="sr-only">Loading event reports…</span><div className="h-8 w-52 animate-pulse rounded bg-slate-200" /><div className="h-20 animate-pulse rounded-2xl bg-white" /><div className="h-48 animate-pulse rounded-2xl bg-white" /></div></main>;
  if (!report && error) return <main className="min-h-full bg-[#f4f6fa] px-4 py-6 sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl space-y-4"><ToastFeedback message={String(error)} tone="auto"><div className="flex flex-wrap items-center justify-between gap-3"><span>{error}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Try again</button></div></ToastFeedback></div></main>;
  if (!report) return null;

  const registrationCards: ReportKpi[] = [
    { label: 'Total Registrations', value: report.summary.total_registrations.toLocaleString(), definition: 'Total registration records within this event.', icon: ClipboardList },
    { label: 'Confirmed', value: report.summary.confirmed_registrations.toLocaleString(), definition: 'Successfully confirmed registrations.', icon: BadgeCheck, valueTone: 'text-emerald-700' },
    { label: 'Pending Payment', value: report.summary.pending_payment_registrations.toLocaleString(), definition: 'Active registrations awaiting payment. Expired and cancelled registrations are excluded.', icon: Clock3, valueTone: 'text-amber-700', href: `/organizer/events/${params.eventId}/registrations?status=pending_payment&page=1` },
  ];
  const financialCards: ReportKpi[] = report.financial ? [
    { label: 'Gross Sales', value: money(report.financial.gross_registration_sales), definition: 'Successful organizer registration payments after discounts and before refunds. Excludes RaceDeck administration and separately charged processing fees.', icon: CircleDollarSign },
    { label: 'Net Revenue', value: money(report.financial.net_organizer_revenue), definition: 'Gross registration sales after completed refunds and applicable organizer-borne deductions. Discounts are already reflected in paid amounts.', icon: Wallet },
    { label: 'Discounts', value: money(report.financial.discounts), definition: 'Discounts applied to successfully paid registrations. These are not deducted again from Net Revenue.', icon: Percent },
    { label: 'Refunds', value: money(report.financial.refunds), definition: 'Completed refunds attributable to the organizer’s registration revenue, excluding fee amounts beyond the organizer-attributable payment amount.', icon: RotateCcw, valueTone: 'text-rose-700' },
  ] : [];

  return <main className="min-h-full bg-[#f4f6fa] px-4 py-6 sm:px-6 lg:px-8" aria-busy={loading}>
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Event operations</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#071b41] sm:text-3xl">Reports</h1><p className="mt-2 text-sm text-slate-600">Performance and operations summary for <span className="font-semibold text-slate-800">{report.event.name}</span>.</p></div>
        <button type="button" onClick={() => void download()} disabled={loading || exporting} className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-[#0b2b5b] transition hover:border-orange-300 hover:bg-orange-50 disabled:cursor-wait disabled:opacity-50">{exporting ? 'Preparing export…' : 'Export CSV'}</button>
      </header>

      {error && <ToastFeedback message={String(error)} tone="auto"><div className="flex flex-wrap items-center justify-between gap-3"><span>{error}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Refresh report</button></div></ToastFeedback>}
      {loading && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">Updating report…</p>}

      <section aria-labelledby="registration-overview-title" className="space-y-3">
        <h2 id="registration-overview-title" className="text-base font-bold text-[#071b41]">Registration Overview</h2>
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-3">
          {registrationCards.map((card) => <EventReportKpiCard key={card.label} {...card} />)}
        </div>
      </section>
      {financialCards.length > 0 && <section aria-labelledby="financial-overview-title" className="space-y-3">
        <h2 id="financial-overview-title" className="text-base font-bold text-[#071b41]">Financial Overview</h2>
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-4">
          {financialCards.map((card) => <EventReportKpiCard key={card.label} {...card} />)}
        </div>
      </section>}
      <RegistrationTrendPanel trend={report.registration_trend} />

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6"><h2 className="text-lg font-bold text-[#071b41]">Category performance</h2><p className="mt-1 text-sm text-slate-600">Registration counts reflect all event activity; capacity reflects the event setup.</p></div>
        {report.category_performance.length === 0 ? <p className="px-5 py-8 text-center text-sm text-slate-600">No categories are configured for this event.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Category</th><th className="px-5 py-3">Registrations</th><th className="px-5 py-3">Confirmed</th><th className="px-5 py-3">Capacity</th><th className="px-5 py-3">Available</th>{report.financial && <th className="px-5 py-3">Gross registration sales</th>}</tr></thead><tbody className="divide-y divide-slate-100">{report.category_performance.map((category) => <tr key={category.id} className="text-slate-700 hover:bg-slate-50/70"><td className="px-5 py-3.5 font-semibold text-[#071b41]">{category.name}</td><td className="px-5 py-3.5 font-semibold tabular-nums text-[#071b41]">{category.registrations.toLocaleString()}</td><td className="px-5 py-3.5 font-semibold tabular-nums text-[#071b41]">{category.confirmed.toLocaleString()}</td><td className="px-5 py-3.5 font-semibold tabular-nums text-[#071b41]">{category.capacity?.toLocaleString() ?? 'Unlimited'}</td><td className="px-5 py-3.5 font-semibold tabular-nums text-[#071b41]">{category.available?.toLocaleString() ?? '—'}</td>{report.financial && <td className="whitespace-nowrap px-5 py-3.5">{money(category.gross_sales)}</td>}</tr>)}</tbody></table></div>}
      </section>

    </div>
  </main>;
}
