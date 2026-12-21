'use client';

import { useState } from 'react';
import { Activity, CircleHelp, Database, Mail, RefreshCw, Timer, Webhook } from 'lucide-react';
import type { PlatformHealth } from '@/lib/admin/platform-health';

const icons = { Supabase: Database, PayMongo: Webhook, 'Amazon SES': Mail, 'Scheduled Jobs': Timer };
const tones = { Operational: 'bg-emerald-50 text-emerald-800', 'Not Verified': 'bg-slate-100 text-slate-700', Unavailable: 'bg-red-50 text-red-800', Degraded: 'bg-amber-50 text-amber-900' };
const dateTime = (value: string) => new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

export default function HealthPanel({ initial }: { initial: PlatformHealth }) {
  const [health, setHealth] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/platform-settings/health', { cache: 'no-store' });
      const body = await response.json().catch(() => null) as PlatformHealth & { error?: string } | null;
      if (!response.ok || !body?.items) throw new Error(body?.error ?? 'System status could not be refreshed.');
      setHealth(body);
      setMessage('Status refreshed.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'System status could not be refreshed.');
    } finally { setBusy(false); }
  };

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-500">Last checked {dateTime(health.checkedAt)} (Philippine time)</p><div className="flex items-center gap-3"><p role="status" aria-live="polite" className="text-xs text-slate-600">{message}</p><button type="button" onClick={() => void refresh()} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-orange-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-wait disabled:opacity-60"><RefreshCw size={15} className={busy ? 'animate-spin' : ''} aria-hidden="true" />{busy ? 'Checking…' : 'Refresh status'}</button></div></div>
    <div className="grid gap-3 xl:grid-cols-2">{health.items.map((item) => { const Icon = icons[item.name as keyof typeof icons] ?? Activity; return <article key={item.name} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div className="flex min-w-0 items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-50 text-slate-600"><Icon size={17} aria-hidden="true" /></span><div><h2 className="font-bold text-[#071b41]">{item.name}</h2><p className="mt-0.5 text-xs text-slate-500">{item.purpose}</p></div></div><span className={`rounded-full px-2 py-1 text-xs font-bold ${tones[item.status]}`}>{item.status}</span></div><dl className="mt-3 grid gap-2 border-t border-slate-100 pt-3 text-xs sm:grid-cols-2"><div><dt className="font-semibold text-slate-500">Configuration</dt><dd className="mt-0.5 text-slate-800">{item.configuration}</dd></div><div><dt className="font-semibold text-slate-500">Evidence</dt><dd className="mt-0.5 leading-5 text-slate-700">{item.evidence}</dd></div></dl>{item.detail && <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-5 text-slate-500"><CircleHelp size={13} className="mt-0.5 shrink-0" aria-hidden="true" />{item.detail}</p>}</article>; })}</div>
    <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm"><summary className="cursor-pointer font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">Technical details</summary><p className="mt-2 text-xs leading-5 text-slate-600">NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, PAYMONGO_SECRET_KEY, PAYMONGO_WEBHOOK_SECRET, PAYMONGO_LIVE_PAYMENTS_ENABLED, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, SES_FROM_EMAIL, SES_SNS_TOPIC_ARN, and CRON_SECRET are checked server-side for presence only. Values are never returned.</p></details>
  </>;
}
