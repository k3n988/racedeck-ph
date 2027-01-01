'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toCumulative } from '@/lib/reports/registration-trend';
import { ChartNoAxesCombined, ChevronDown, LoaderCircle } from 'lucide-react';
import {
  formatRegistrationTrendTooltip,
  useRegistrationTrend,
  type RegistrationTrendData,
} from './use-registration-trend';

const chartColors = {
  registrations: '#F97316',
  confirmed: '#0B2348',
  grid: '#E2E8F0',
  cursor: '#CBD5E1',
  text: '#4B5563',
  capacity: '#6B7280',
  areaOpacity: 0.09,
};

type Props = {
  trend?: RegistrationTrendData;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  rangeLabel?: string;
  from?: string;
  to?: string;
};

const left = 32;
const right = 70;
const top = 8;

export function registrationTrendYAxisMaximum(
  points: RegistrationTrendData['buckets'],
  showRegistrations: boolean,
  showConfirmed: boolean,
) {
  const maximum = points.reduce((result, point) => Math.max(
    result,
    showRegistrations ? point.registrations : 0,
    showConfirmed ? point.confirmed : 0,
  ), 0);
  const requiredStep = Math.max(1, Math.ceil(maximum / 4));
  const magnitude = 10 ** Math.floor(Math.log10(requiredStep));
  const normalized = requiredStep / magnitude;
  const niceStep = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  return Math.max(4, niceStep * 4);
}

export function formatRegistrationTrendChartTooltip(bucket: RegistrationTrendData['buckets'][number]) {
  const { date, registrations } = formatRegistrationTrendTooltip(bucket);
  const confirmed = `${bucket.confirmed.toLocaleString()} confirmed`;
  return `${date} · ${registrations} · ${confirmed}`;
}

function Swatch({ confirmed = false }: { confirmed?: boolean }) {
  return <span aria-hidden="true" className="inline-flex h-3 w-3 items-end justify-center"><span className={confirmed ? 'h-3 w-1.5' : 'h-3 w-3'} style={{ backgroundColor: confirmed ? chartColors.confirmed : chartColors.registrations }} /></span>;
}

function bucketText(bucket: RegistrationTrendData['buckets'][number], granularity: RegistrationTrendData['granularity'], from = '', to = '') {
  const date = new Date(bucket.date.includes('T') ? `${bucket.date}:00:00Z` : `${bucket.date}T00:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(date);
  let dateLabel = granularity === 'hourly' ? format({ month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', hour12: true }) : granularity === 'quarterly' ? `Q${Math.ceil(Number(bucket.date.slice(5, 7)) / 3)} ${bucket.date.slice(0, 4)}` : granularity === 'weekly' ? `Week of ${format({ month: 'short', day: 'numeric', year: 'numeric' })}` : granularity === 'monthly' ? format({ month: 'long', year: 'numeric' }) : format({ month: 'long', day: 'numeric', year: 'numeric' });
  if (granularity === 'weekly' || granularity === 'monthly' || granularity === 'quarterly') {
    const last = new Date(date);
    if (granularity === 'weekly') last.setUTCDate(last.getUTCDate() + 6);
    else { last.setUTCMonth(last.getUTCMonth() + (granularity === 'monthly' ? 1 : 3)); last.setUTCDate(last.getUTCDate() - 1); }
    const start = from && from > bucket.date ? from : bucket.date;
    const endDay = last.toISOString().slice(0, 10);
    const end = to && to < endDay ? to : endDay;
    const label = (day: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${day}T00:00:00Z`));
    dateLabel = `${label(start)} – ${label(end)}`;
  }
  return { date: dateLabel, registrations: `${bucket.registrations.toLocaleString()} ${bucket.registrations === 1 ? 'registration' : 'registrations'}`, confirmed: `${bucket.confirmed.toLocaleString()} confirmed`, percentage: bucket.registrations ? `${Math.round(bucket.confirmed / bucket.registrations * 100)}% confirmed` : '' };
}

function TrendTooltip({ bucket, granularity, cumulative, added, capacity, from, to }: { bucket: RegistrationTrendData['buckets'][number]; granularity: RegistrationTrendData['granularity']; cumulative: boolean; added: number; capacity: number | null; from?: string; to?: string }) {
  const text = bucketText(bucket, granularity, from, to);
  void added; void capacity; void cumulative;
  return <><p className="font-semibold">{text.date}</p><p className="flex items-center gap-2"><Swatch />Registrations: {bucket.registrations.toLocaleString()}</p><p className="flex items-center gap-2"><Swatch confirmed />Confirmed: {bucket.confirmed.toLocaleString()}</p><p className="mt-1 text-slate-300">Confirmation Rate: {bucket.registrations ? Math.round(bucket.confirmed / bucket.registrations * 100) : 0}%</p></>;
}

export function computedCategoryTickIndexes(pointCount: number, mobile: boolean) {
  if (pointCount <= 0) return [];
  const tickCount = Math.min(mobile ? 4 : 6, pointCount);
  if (tickCount === 1) return [0];
  return Array.from({ length: tickCount }, (_, index) => Math.round(index * (pointCount - 1) / (tickCount - 1)));
}

export function intervalTickIndexes(count: number, granularity: 'weekly' | 'monthly', maxTicks: number) {
  if (count <= 0) return [];
  if (count === 1) return [0];
  const minimumStep = Math.max(1, Math.ceil(count / maxTicks));
  const candidates = [1, 2, 3, 4, 6, 12];
  const step = granularity === 'monthly' ? candidates.find((value) => value >= minimumStep) ?? Math.ceil(minimumStep / 12) * 12 : minimumStep;
  const ticks: number[] = [];
  for (let index = count - 1; index >= 0; index -= step) ticks.unshift(index);
  return ticks;
}

export function RegistrationTrendChart({ trend, loading, error, onRetry, from, to }: Props) {
  const chartContainer = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [dimensions, setDimensions] = useState({ width: 960, height: 280 });
  const [showRegistrations, setShowRegistrations] = useState(true);
  const [showConfirmed, setShowConfirmed] = useState(true);
  const [mode, setMode] = useState<'daily' | 'cumulative'>('daily');
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [pointerX, setPointerX] = useState(0);
  const cumulative = useMemo(() => toCumulative(trend?.buckets ?? [], { registrations: 0, confirmed: 0 }), [trend]);
  const displayedTrend = useMemo(() => trend && mode === 'cumulative' ? { ...trend, buckets: cumulative } : trend, [trend, mode, cumulative]);
  const { points } = useRegistrationTrend(displayedTrend);
  useEffect(() => {
    const container = chartContainer.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = Math.max(280, Math.round(entry.contentRect.width));
      const nextHeight = nextWidth < 640 ? 220 : 280;
      setDimensions((current) => current.width === nextWidth && current.height === nextHeight ? current : { width: nextWidth, height: nextHeight });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const dismiss = () => setActiveDate(null);
    const outside = (event: PointerEvent) => { if (chartContainer.current && !chartContainer.current.contains(event.target as Node)) dismiss(); };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('pointerdown', outside);
    return () => { window.removeEventListener('scroll', dismiss, true); window.removeEventListener('pointerdown', outside); };
  }, []);
  const width = dimensions.width;
  const height = dimensions.height;
  const bottom = height - 54;
  const capacity = null as number | null;
  const visibleMaximum = registrationTrendYAxisMaximum(points, showRegistrations, showConfirmed);
  const yMaximum = capacity == null ? visibleMaximum : Math.max(visibleMaximum, registrationTrendYAxisMaximum([{ date: '', registrations: capacity, confirmed: 0 }], true, false));
  const yTicks = Array.from({ length: 5 }, (_, index) => (yMaximum / 4) * index);
  const plotWidth = width - left - right;
  const plotHeight = bottom - top;
  const xForIndex = useCallback((index: number) => points.length <= 1
    ? left + plotWidth / 2
    : left + (index / (points.length - 1)) * plotWidth, [points.length, plotWidth]);
  const y = useCallback((value: number) => bottom - (value / yMaximum) * plotHeight, [bottom, plotHeight, yMaximum]);
  const registrationPoints = useMemo(() => points.map((point, index) => ({ x: xForIndex(index), y: y(point.registrations), point })), [points, xForIndex, y]);
  const confirmedPoints = useMemo(() => points.map((point, index) => ({ x: xForIndex(index), y: y(point.confirmed), point })), [points, xForIndex, y]);
  const tickIndexes = trend?.granularity === 'weekly' || trend?.granularity === 'monthly'
    ? intervalTickIndexes(points.length, trend.granularity, width < 400 ? 3 : width < 640 ? 4 : 6)
    : computedCategoryTickIndexes(points.length, width < 640);
  const bandWidth = plotWidth / Math.max(1, points.length);
  const barWidth = Math.min(40, Math.max(2, bandWidth * 0.6));
  const active = points.find((point) => point.date === activeDate);
  const activeIndex = active ? points.indexOf(active) : -1;
  const peak = points.reduce((best, point) => point.registrations > (best?.registrations ?? -1) ? point : best, undefined as (typeof points)[number] | undefined);
  const total = trend?.totals.registrations ?? 0;
  const cumulativeEnd = cumulative.at(-1) ?? { registrations: 0, confirmed: 0 };
  const imageLabel = mode === 'cumulative' ? `Cumulative registrations rising to ${cumulativeEnd.registrations}, ${cumulativeEnd.confirmed} confirmed${capacity != null ? ` of ${capacity} capacity` : ''}.` : `${total.toLocaleString()} total registrations${peak?.registrations ? `; peak ${peak.registrations} on ${peak.fullDate}` : ''}. Registration counts are grouped by ${trend?.granularity ?? 'day'}.`;
  const hasData = Boolean(trend?.buckets.length && (mode === 'daily' ? total : cumulativeEnd.registrations) > 0);
  const activeAdded = activeIndex >= 0 ? cumulative[activeIndex]?.addedRegistrations ?? 0 : 0;
  const unit = trend?.granularity === 'weekly' ? 'week' : trend?.granularity === 'monthly' ? 'month' : 'day';
  const confirmedTotal = mode === 'daily' ? trend?.totals.confirmed ?? 0 : cumulativeEnd.confirmed;
  const legendTotal = mode === 'daily' ? total : cumulativeEnd.registrations;
  const linePath = useCallback((items: typeof registrationPoints) => items.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' '), []);
  const registrationLine = useMemo(() => linePath(registrationPoints), [registrationPoints, linePath]);
  const confirmedLine = useMemo(() => linePath(confirmedPoints), [confirmedPoints, linePath]);
  const chartMarks = useMemo(() => points.map((point, index) => <g key={point.date}>
    {mode === 'daily' && showRegistrations && point.registrations > 0 && <rect data-series="registrations" x={registrationPoints[index].x - barWidth / 2} y={registrationPoints[index].y} width={barWidth * 0.48} height={bottom - registrationPoints[index].y} rx={2} fill={chartColors.registrations} />}
    {mode === 'daily' && showConfirmed && point.confirmed > 0 && <rect data-series="confirmed" x={confirmedPoints[index].x + barWidth * 0.02} y={confirmedPoints[index].y} width={barWidth * 0.48} height={bottom - confirmedPoints[index].y} rx={2} fill={chartColors.confirmed} />}
    {tickIndexes.includes(index) && <text data-x-key="date" x={registrationPoints[index].x} y={height - 8} textAnchor={points.length === 1 ? 'middle' : index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} fill={chartColors.text} fontSize={width < 640 ? 12 : 13}>{point.label}</text>}
  </g>), [points, registrationPoints, confirmedPoints, showRegistrations, showConfirmed, mode, width, height, barWidth, bottom, tickIndexes]);

  return <section aria-labelledby="registration-trend-title" className="relative flex min-h-[350px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div className="shrink-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <h2 id="registration-trend-title" className="text-base font-bold text-[#0b2348]">Registration Trend</h2>
        <div className="order-3 col-span-2 flex min-h-7 flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-600 sm:order-none sm:col-span-1" aria-label="Chart series">
          {hasData && !error && <><button type="button" aria-pressed={showRegistrations} onClick={() => setShowRegistrations((value) => !value)} className="inline-flex min-h-7 items-center gap-2 rounded focus:outline-none focus:ring-2 focus:ring-orange-300"><Swatch />Registrations {legendTotal.toLocaleString()}</button>
          <button type="button" aria-pressed={showConfirmed} onClick={() => setShowConfirmed((value) => !value)} className="inline-flex min-h-7 items-center gap-2 rounded focus:outline-none focus:ring-2 focus:ring-orange-300"><Swatch confirmed />Confirmed {confirmedTotal.toLocaleString()}</button>
          {capacity != null && <span>Capacity {capacity.toLocaleString()}</span>}</>}
        </div>
        <label className="relative inline-flex items-center justify-self-end"><span className="sr-only">Chart type</span><select aria-label="Chart type" value={mode} onChange={(event) => setMode(event.target.value === 'cumulative' ? 'cumulative' : 'daily')} className="min-h-9 w-32 appearance-none border-0 border-b border-slate-300 bg-transparent py-1 pr-7 text-sm text-slate-700 focus:border-orange-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-200"><option value="daily">Bar Chart</option><option value="cumulative">Cumulative</option></select><ChevronDown aria-hidden="true" size={15} className="pointer-events-none absolute right-1 text-slate-500" /></label>
      </div>
      <span className="sr-only" aria-live="polite">{mode === 'daily' ? `New per ${unit}` : 'Total to date'} view</span>
      <p className="mt-1 text-sm text-slate-600">{mode === 'daily' ? 'Registrations per reporting interval' : 'Accumulated registrations within the selected period'}</p>
    </div>
    {loading && !trend ? <div aria-label="Loading registration trend" role="status" className="mt-3"><div className="h-[220px] w-full animate-pulse rounded-lg bg-slate-100 sm:h-[280px]" /></div>
      : error ? <div role="alert" className="flex min-h-[220px] flex-1 flex-col items-center justify-center gap-3 text-center sm:min-h-[280px]">
        <p className="text-sm text-slate-600">Registration trend could not be loaded.</p>
        <button type="button" onClick={onRetry} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-orange-300">Retry</button>
      </div>
      : !hasData ? <div className="flex min-h-[220px] flex-1 flex-col items-center justify-center py-8 text-center sm:min-h-[280px]">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-orange-50 text-orange-600"><ChartNoAxesCombined aria-hidden="true" size={21} /></span>
        <p className="mt-3 text-sm font-semibold text-slate-700">No registrations in this period</p>
        <Link href="/organizer/events" className="mt-3 text-sm font-semibold text-orange-700 underline">Go to Events</Link>
      </div>
      : <div className={`relative mt-3 min-w-0 flex-1 transition-opacity ${loading ? 'opacity-55' : 'opacity-100'}`}>
        {loading && <span role="status" aria-label="Updating registration trend" className="absolute right-1 top-1 z-10 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2 py-1 text-xs text-slate-600 shadow-sm"><LoaderCircle aria-hidden="true" size={14} className="animate-spin" />Updating</span>}
        <div ref={chartContainer} className="relative w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500" role="img" tabIndex={0} aria-label={`${imageLabel} Use the left and right arrow keys to explore the chart.`} onFocus={() => { if (points.length && !active) { setActiveDate(points[0].date); setPointerX(xForIndex(0) * (chartContainer.current?.clientWidth ?? width) / width); } }} onBlur={() => setActiveDate(null)} onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const index = Math.max(0, Math.min(points.length - 1, (activeIndex < 0 ? 0 : activeIndex) + (event.key === 'ArrowRight' ? 1 : -1)));
          setActiveDate(points[index]?.date ?? null);
          setPointerX(xForIndex(index) * (chartContainer.current?.clientWidth ?? width) / width);
        }} onPointerLeave={(event) => { if (event.pointerType !== 'touch') setActiveDate(null); }} onPointerDown={(event) => { if (event.pointerType === 'touch') touchStart.current = { x: event.clientX, y: event.clientY }; }} onPointerUp={(event) => {
          if (event.pointerType !== 'touch' || !touchStart.current) return;
          const start = touchStart.current; touchStart.current = null;
          if (Math.abs(event.clientX - start.x) > 10 || Math.abs(event.clientY - start.y) > 10) { setActiveDate(null); return; }
          const rect = event.currentTarget.getBoundingClientRect();
          const localX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
          const index = points.length <= 1 ? 0 : Math.max(0, Math.min(points.length - 1, Math.round(((localX * width / rect.width) - left) / plotWidth * (points.length - 1))));
          setPointerX(localX); setActiveDate((current) => current === points[index]?.date ? null : points[index]?.date ?? null);
        }} onPointerMove={(event) => {
          if (event.pointerType === 'touch') return;
          const rect = event.currentTarget.getBoundingClientRect();
          const localX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
          const svgX = localX * width / rect.width;
          const index = points.length <= 1 ? 0 : Math.max(0, Math.min(points.length - 1, Math.round((svgX - left) / plotWidth * (points.length - 1))));
          setPointerX(localX);
          setActiveDate(points[index]?.date ?? null);
        }}>
          {active && <div role="status" className="pointer-events-none absolute top-1 z-20 max-w-[calc(100%-24px)] rounded-lg bg-[#0b2348] px-3 py-2 text-xs text-white shadow-lg" style={{ left: pointerX > (chartContainer.current?.clientWidth ?? width) / 2 ? undefined : Math.max(0, pointerX + 12), right: pointerX > (chartContainer.current?.clientWidth ?? width) / 2 ? Math.max(0, (chartContainer.current?.clientWidth ?? width) - pointerX + 12) : undefined }}>
            <TrendTooltip bucket={active} granularity={trend?.granularity ?? 'daily'} cumulative={mode === 'cumulative'} added={activeAdded} capacity={capacity} from={from} to={to} />
          </div>}
          <svg viewBox={`0 0 ${width} ${height}`} className="h-[220px] w-full overflow-hidden sm:h-[280px]" aria-hidden="true" focusable="false" data-y-axis-maximum={yMaximum} data-x-scale="category">
            {yTicks.map((tick) => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke={chartColors.grid} strokeWidth="1" /><text x={left - 9} y={y(tick) + 4} textAnchor="end" fill={chartColors.text} fontSize="12">{tick.toLocaleString()}</text></g>)}
            {activeIndex >= 0 && <rect x={Math.max(left, xForIndex(activeIndex) - bandWidth / 2)} y={top} width={Math.min(bandWidth, width - right - Math.max(left, xForIndex(activeIndex) - bandWidth / 2))} height={plotHeight} fill={chartColors.grid} opacity="0.4" />}
            {activeIndex >= 0 && <line data-testid="hover-cursor" data-x-key="date" x1={xForIndex(activeIndex)} x2={xForIndex(activeIndex)} y1={top} y2={bottom} stroke={chartColors.cursor} strokeWidth="1" pointerEvents="none" />}
            {capacity != null && <g><line data-series="capacity" x1={left} x2={width - right} y1={y(capacity)} y2={y(capacity)} stroke={chartColors.capacity} strokeWidth="1.5" strokeDasharray="6 4" /><text x={width - right} y={Math.max(top + 12, y(capacity) - 4)} textAnchor="end" fill={chartColors.capacity} fontSize="12">Capacity {capacity.toLocaleString()}</text></g>}
            {mode === 'cumulative' && showRegistrations && registrationPoints.length > 0 && <path data-series="cumulative-area" d={`${registrationLine} L ${registrationPoints.at(-1)?.x} ${bottom} L ${registrationPoints[0].x} ${bottom} Z`} fill={chartColors.registrations} fillOpacity={chartColors.areaOpacity} />}
            {mode === 'cumulative' && showRegistrations && <path data-series="registrations-line" d={registrationLine} fill="none" stroke={chartColors.registrations} strokeWidth={mode === 'cumulative' ? 2.5 : 3} strokeLinejoin="round" />}
            {mode === 'cumulative' && showConfirmed && <path data-series="confirmed-line" d={confirmedLine} fill="none" stroke={chartColors.confirmed} strokeWidth="1.75" strokeDasharray="6 4" strokeLinejoin="round" />}
            {chartMarks}
            {mode === 'daily' && showRegistrations && peak && peak.registrations > 0 && <text x={registrationPoints[points.indexOf(peak)].x} y={Math.max(top + 12, registrationPoints[points.indexOf(peak)].y - 5)} textAnchor="middle" fill={chartColors.text} fontSize="12" fontWeight="bold">{peak.registrations}</text>}
            {mode === 'cumulative' && showRegistrations && registrationPoints.length > 0 && <g><circle cx={registrationPoints[registrationPoints.length - 1].x} cy={registrationPoints[registrationPoints.length - 1].y} r="4" fill={chartColors.registrations} /><text x={registrationPoints[registrationPoints.length - 1].x + 7} y={Math.max(top + 12, registrationPoints[registrationPoints.length - 1].y - 6)} fill={chartColors.registrations} fontSize="12" fontWeight="bold">{cumulativeEnd.registrations.toLocaleString()}</text></g>}
            {mode === 'cumulative' && showConfirmed && confirmedPoints.length > 0 && <g><circle cx={confirmedPoints[confirmedPoints.length - 1].x} cy={confirmedPoints[confirmedPoints.length - 1].y} r="4" fill={chartColors.confirmed} /><text x={confirmedPoints[confirmedPoints.length - 1].x + 7} y={Math.min(bottom - 2, Math.max(top + 26, confirmedPoints[confirmedPoints.length - 1].y + 15))} fill={chartColors.confirmed} fontSize="12" fontWeight="bold">{cumulativeEnd.confirmed.toLocaleString()}</text></g>}
            {mode === 'cumulative' && activeIndex >= 0 && showRegistrations && <circle cx={registrationPoints[activeIndex].x} cy={registrationPoints[activeIndex].y} r="5" fill={chartColors.registrations} stroke="white" strokeWidth="2" />}
            {mode === 'cumulative' && activeIndex >= 0 && showConfirmed && <circle cx={confirmedPoints[activeIndex].x} cy={confirmedPoints[activeIndex].y} r="4" fill={chartColors.confirmed} stroke="white" strokeWidth="2" />}
          </svg>
        </div>
        <table className="sr-only"><caption>{mode === 'cumulative' ? 'Cumulative' : 'Daily'} registration trend data by {trend?.granularity} interval</caption><thead><tr><th>Date</th><th>Registrations</th><th>Confirmed participants</th><th>Added registrations</th><th>Added confirmed</th></tr></thead><tbody>{points.map((point, index) => { const formatted = bucketText(point, trend?.granularity ?? 'daily', from, to); return <tr key={point.date}><th scope="row">{formatted.date}</th><td>{formatted.registrations}</td><td>{formatted.confirmed}</td><td>{mode === 'cumulative' ? cumulative[index]?.addedRegistrations : point.registrations}</td><td>{mode === 'cumulative' ? cumulative[index]?.addedConfirmed : point.confirmed}</td></tr>; })}</tbody><tfoot><tr><th scope="row">Total</th><td>{legendTotal}</td><td>{confirmedTotal}</td></tr></tfoot></table>
      </div>}
  </section>;
}
