'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock3, MailCheck, RefreshCw, RotateCcw } from 'lucide-react';
import { AUTOMATIC_EMAIL_RETRY_LIMIT } from '@/lib/email/delivery-policy';

type DeliveryStatus = 'queued' | 'sending' | 'delivered' | 'failed' | 'bounced' | 'suppressed';
type DeliveryMessage = {
  id: string;
  recipient_email: string;
  registration_id: string | null;
  status: DeliveryStatus;
  retry_count: number;
  provider_message_id: string | null;
  failure_reason: string | null;
  queued_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  updated_at: string;
  retryable: boolean;
  retry_limit_reached: boolean;
  registrations: { registration_number: string; first_name: string; last_name: string } | null;
};
type DeliveryCounts = { queued: number; sending: number; accepted: number; delivered: number; failed: number; bounced: number; suppressed: number };
export type DeliveryData = { items: DeliveryMessage[]; page: number; page_size: number; total: number; counts: DeliveryCounts };

const emptyDelivery: DeliveryData = {
  items: [], page: 1, page_size: 10, total: 0,
  counts: { queued: 0, sending: 0, accepted: 0, delivered: 0, failed: 0, bounced: 0, suppressed: 0 },
};

function displayTime(value: string | null) {
  return value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

function statusPresentation(message: DeliveryMessage) {
  if (message.status === 'sending' && message.provider_message_id) return { label: 'Sent · awaiting delivery', style: 'bg-blue-50 text-blue-800' };
  if (message.status === 'sending') return { label: 'Sending', style: 'bg-amber-50 text-amber-800' };
  if (message.status === 'failed' && message.retry_count < AUTOMATIC_EMAIL_RETRY_LIMIT && !message.provider_message_id) return { label: `Retrying automatically (${message.retry_count}/${AUTOMATIC_EMAIL_RETRY_LIMIT})`, style: 'bg-amber-50 text-amber-800' };
  const labels: Record<DeliveryStatus, { label: string; style: string }> = {
    queued: { label: 'Queued', style: 'bg-slate-100 text-slate-700' },
    sending: { label: 'Sending', style: 'bg-amber-50 text-amber-800' },
    delivered: { label: 'Delivered', style: 'bg-emerald-50 text-emerald-800' },
    failed: { label: 'Failed', style: 'bg-red-50 text-red-800' },
    bounced: { label: 'Bounced', style: 'bg-red-50 text-red-800' },
    suppressed: { label: 'Suppressed', style: 'bg-slate-100 text-slate-700' },
  };
  return labels[message.status];
}

export function EmailReminderDeliveryPanel({
  eventId,
  initialData,
  scheduled,
  canSchedule,
  scheduleDueAt,
  dispatchedAt,
  onReminderState,
}: {
  eventId: string;
  initialData: DeliveryData | null;
  scheduled: boolean;
  canSchedule: boolean;
  scheduleDueAt: string | null;
  dispatchedAt: string | null;
  onReminderState: (state: { enabled: boolean; dispatchedAt: string | null }) => void;
}) {
  const [delivery, setDelivery] = useState<DeliveryData>(initialData ?? emptyDelivery);
  const [loading, setLoading] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const loadingRef = useRef(false);

  const refresh = useCallback(async (page = delivery.page) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/email-reminders?page=${page}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? 'Delivery records could not be refreshed.');
      setDelivery(payload.delivery as DeliveryData);
      onReminderState({
        enabled: Boolean(payload.setting?.enabled),
        dispatchedAt: typeof payload.setting?.dispatched_at === 'string' ? payload.setting.dispatched_at : null,
      });
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : 'Delivery records could not be refreshed.');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [delivery.page, eventId, onReminderState]);

  useEffect(() => {
    const { queued, sending, accepted } = delivery.counts;
    const inProgress = queued > 0 || sending > 0 || accepted > 0;
    if (inProgress) {
      const timer = window.setInterval(() => { void refresh(delivery.page); }, 30_000);
      return () => window.clearInterval(timer);
    }
    if (!scheduled || !scheduleDueAt) return;
    const delay = new Date(scheduleDueAt).getTime() - Date.now();
    if (!Number.isFinite(delay)) return;
    if (delay > 0) {
      const timer = window.setTimeout(() => { void refresh(delivery.page); }, delay + 5_000);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setInterval(() => { void refresh(delivery.page); }, 30_000);
    return () => window.clearInterval(timer);
  }, [delivery.counts, delivery.page, refresh, scheduleDueAt, scheduled]);

  async function retry(message: DeliveryMessage) {
    setRetryingId(message.id);
    setNotice('');
    setError('');
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/email-reminders/retry`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message_id: message.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? 'The reminder could not be queued for retry.');
      setNotice(`Retry queued for ${message.recipient_email}. The delivery worker will process it on its next run.`);
      await refresh(delivery.page);
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : 'The reminder could not be queued for retry.');
    } finally {
      setRetryingId(null);
    }
  }

  const counts = delivery.counts;
  const summary = [
    { label: 'Queued', value: counts.queued + counts.sending, note: 'Waiting for provider', icon: Clock3, color: 'text-amber-700' },
    { label: 'Sent', value: counts.accepted, note: 'Provider accepted; awaiting delivery status', icon: MailCheck, color: 'text-blue-700' },
    { label: 'Delivered', value: counts.delivered, note: 'Recipient mail server accepted', icon: CheckCircle2, color: 'text-emerald-700' },
    { label: 'Needs attention', value: counts.failed + counts.bounced + counts.suppressed, note: `${counts.failed} failed · ${counts.bounced} bounced · ${counts.suppressed} suppressed`, icon: AlertCircle, color: 'text-red-700' },
  ];
  const start = delivery.total ? (delivery.page - 1) * delivery.page_size + 1 : 0;
  const end = Math.min(delivery.page * delivery.page_size, delivery.total);
  const pageCount = Math.max(1, Math.ceil(delivery.total / delivery.page_size));

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="email-delivery-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="email-delivery-heading" className="text-lg font-bold text-[#071b41]">Email delivery</h2><p className="mt-1 max-w-3xl text-sm leading-5 text-slate-600">Track each participant’s reminder. “Delivered” means their mail server accepted it; it does not guarantee inbox placement.</p></div>
      <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:border-orange-300 hover:text-[#071b41] disabled:cursor-wait disabled:opacity-60"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />Refresh</button>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {summary.map(({ label, value, note, icon: Icon, color }) => <article key={label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className={`mt-1 text-2xl font-bold ${color}`}>{value.toLocaleString()}</p></div><Icon size={18} className={`mt-0.5 shrink-0 ${color}`} aria-hidden="true" /></div><p className="mt-1 text-xs leading-4 text-slate-500">{note}</p></article>)}
    </div>

    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">{error}</p>}

    {!delivery.total ? <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-8 text-center">
      <MailCheck size={22} className="mx-auto text-slate-400" aria-hidden="true" />
      <p className="mt-3 font-semibold text-[#071b41]">No reminder delivery records yet</p>
      <p className="mx-auto mt-1 max-w-xl text-sm leading-5 text-slate-600">{dispatchedAt ? 'The reminder was processed, but no participant emails were queued. Check the current confirmed recipient count and event email settings.' : scheduled ? 'Delivery details will appear here after the scheduled reminder is processed.' : canSchedule ? 'Enable and save a reminder schedule to see per-participant delivery results here.' : 'Once the event has eligible participants and a future reminder time, you can schedule email delivery here.'}</p>
    </div> : <>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="min-w-[860px] w-full border-collapse text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3">Participant / registration</th><th className="px-4 py-3">Email address</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Sent / delivered</th><th className="px-4 py-3">Details / action</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {delivery.items.map((message) => {
              const status = statusPresentation(message);
              const participantName = message.registrations ? `${message.registrations.first_name} ${message.registrations.last_name}` : 'Participant';
              return <tr key={message.id} className="align-top hover:bg-slate-50/70">
                <td className="px-4 py-3"><p className="font-semibold text-[#071b41]">{participantName}</p><p className="mt-0.5 text-xs text-slate-500">{message.registrations?.registration_number ?? 'Registration unavailable'}</p></td>
                <td className="max-w-64 break-all px-4 py-3 text-slate-700">{message.recipient_email}</td>
                <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status.style}`}>{status.label}</span>{message.status === 'failed' && message.retry_count < AUTOMATIC_EMAIL_RETRY_LIMIT && !message.provider_message_id && <p className="mt-1 max-w-40 text-xs text-slate-500">The system will retry automatically.</p>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600"><span className="block">{message.delivered_at ? `Delivered ${displayTime(message.delivered_at)}` : message.sent_at ? `Sent ${displayTime(message.sent_at)}` : `Queued ${displayTime(message.queued_at)}`}</span></td>
                <td className="max-w-72 px-4 py-3">
                  {message.failure_reason && <p className="mb-2 break-words text-xs leading-5 text-red-700">{message.failure_reason}</p>}
                  {message.retryable ? <button type="button" onClick={() => void retry(message)} disabled={retryingId !== null} className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-orange-200 px-2.5 text-xs font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50"><RotateCcw size={13} className={retryingId === message.id ? 'animate-spin' : ''} aria-hidden="true" />{retryingId === message.id ? 'Queuing…' : 'Retry delivery'}</button> : message.retry_limit_reached || (message.status === 'failed' && message.retry_count >= AUTOMATIC_EMAIL_RETRY_LIMIT && !message.provider_message_id) ? <p className="text-xs leading-5 text-slate-500">Retry limit reached. Contact RaceDeck support for help.</p> : message.status === 'bounced' ? <p className="text-xs leading-5 text-slate-500">Check the participant’s email address before sending a new message.</p> : <p className="text-xs text-slate-400">—</p>}
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <p>Showing {start}–{end} of {delivery.total.toLocaleString()} reminder emails</p>
        <div className="flex items-center gap-2"><button type="button" onClick={() => void refresh(delivery.page - 1)} disabled={loading || delivery.page <= 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-45"><ChevronLeft size={15} aria-hidden="true" />Previous</button><span className="min-w-20 text-center">Page {delivery.page} of {pageCount}</span><button type="button" onClick={() => void refresh(delivery.page + 1)} disabled={loading || delivery.page >= pageCount} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-45">Next<ChevronRight size={15} aria-hidden="true" /></button></div>
      </div>
    </>}
  </section>;
}
