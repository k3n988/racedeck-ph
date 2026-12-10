'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Award, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Download, MailCheck, RefreshCw, RotateCcw } from 'lucide-react';

type EmailStatus = 'queued' | 'sending' | 'delivered' | 'failed' | 'bounced' | 'suppressed';
type CertificateItem = {
  id: string;
  certificate_reference: string;
  registration_id: string;
  verification_path: string | null;
  status: 'generated' | 'issued' | 'revoked';
  generated_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
  participant_name_snapshot: string;
  category_name_snapshot: string;
  registration: { registration_number: string; email: string; first_name: string; middle_name: string | null; last_name: string } | null;
  email: {
    id: string;
    status: EmailStatus;
    queued_at: string;
    sent_at: string | null;
    delivered_at: string | null;
    failure_reason: string | null;
    retry_count: number;
    provider_message_id: string | null;
    provider_metadata: unknown;
  } | null;
  retryable: boolean;
  manual_retry_limit_reached: boolean;
};
type HistoryData = {
  items: CertificateItem[];
  page: number;
  page_size: number;
  total: number;
  certificate_counts: { generated: number; issued: number; revoked: number };
  delivery_counts: Record<EmailStatus, number>;
};

function formatDate(value: string | null) {
  return value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

function statusStyle(status: string) {
  if (status === 'issued' || status === 'delivered') return 'bg-emerald-50 text-emerald-800';
  if (status === 'queued' || status === 'sending') return 'bg-amber-50 text-amber-800';
  if (status === 'failed' || status === 'bounced' || status === 'revoked') return 'bg-red-50 text-red-800';
  return 'bg-slate-100 text-slate-700';
}

function deliveryLabel(item: CertificateItem) {
  if (!item.email) return 'Not queued';
  if (item.email.status === 'sending' && item.email.provider_message_id) return 'Sent · awaiting delivery';
  return item.email.status.charAt(0).toUpperCase() + item.email.status.slice(1);
}

export function CertificateHistoryPanel({ eventId, refreshToken }: { eventId: string; refreshToken: number }) {
  const [data, setData] = useState<HistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [revokingCertificate, setRevokingCertificate] = useState<CertificateItem | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeError, setRevokeError] = useState('');
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(async (page = 1, silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/certificates?page=${page}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? 'Certificate history could not be loaded.');
      setData(payload as HistoryData);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Certificate history could not be loaded.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [eventId]);

  useEffect(() => { void load(1); }, [eventId, load, refreshToken]);
  useEffect(() => {
    if (!data || !data.delivery_counts || data.delivery_counts.queued + data.delivery_counts.sending === 0) return;
    const timer = window.setInterval(() => { void load(data.page, true); }, 30_000);
    return () => window.clearInterval(timer);
  }, [data, load]);

  async function retry(item: CertificateItem) {
    if (!item.email) return;
    setRetryingId(item.email.id);
    setNotice('');
    setError('');
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/certificates/retry`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message_id: item.email.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? 'Certificate email could not be queued for retry.');
      setNotice(`Retry queued for ${item.registration?.email ?? item.participant_name_snapshot}.`);
      await load(data?.page ?? 1, true);
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : 'Certificate email could not be queued for retry.');
    } finally {
      setRetryingId(null);
    }
  }

  async function revokeCertificate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!revokingCertificate) return;
    setRevoking(true);
    setRevokeError('');
    setNotice('');
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/certificates/${revokingCertificate.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: revokeReason }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? 'Certificate could not be revoked.');
      setNotice(payload.audit_recorded === false
        ? `Certificate ${revokingCertificate.certificate_reference} revoked, but its audit entry could not be saved. Contact RaceDeck support.`
        : `Certificate ${revokingCertificate.certificate_reference} revoked. Its download link is now unavailable.`);
      setRevokingCertificate(null);
      setRevokeReason('');
      await load(data?.page ?? 1, true);
    } catch (revokeError) {
      setRevokeError(revokeError instanceof Error ? revokeError.message : 'Certificate could not be revoked.');
    } finally {
      setRevoking(false);
    }
  }

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / (data?.page_size ?? 10)));
  const start = total ? ((data?.page ?? 1) - 1) * (data?.page_size ?? 10) + 1 : 0;
  const end = Math.min((data?.page ?? 1) * (data?.page_size ?? 10), total);
  const counts = data?.delivery_counts;

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="certificate-history-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="certificate-history-heading" className="text-lg font-bold text-[#071b41]">Issued certificates</h2><p className="mt-1 max-w-3xl text-sm leading-5 text-slate-600">Review certificate records and confirm whether participant emails were delivered.</p></div>
      <button type="button" onClick={() => void load(data?.page ?? 1, true)} disabled={loading || refreshing} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:border-orange-300 disabled:opacity-60"><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />Refresh</button>
    </div>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span>{error}</span><button type="button" onClick={() => void load(data?.page ?? 1)} className="font-semibold underline underline-offset-2">Retry</button></div>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

    {loading && !data ? <div role="status" className="space-y-3"><span className="sr-only">Loading certificate history</span><div className="h-16 animate-pulse rounded-xl bg-slate-100" /><div className="h-40 animate-pulse rounded-xl bg-slate-100" /></div> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Issued', value: data?.certificate_counts.issued ?? 0, detail: 'Available to participants', Icon: Award, color: 'text-emerald-700' },
          { label: 'Delivered', value: counts?.delivered ?? 0, detail: 'Accepted by recipient mail server', Icon: CheckCircle2, color: 'text-emerald-700' },
          { label: 'In queue', value: (counts?.queued ?? 0) + (counts?.sending ?? 0), detail: 'Waiting for email processing', Icon: Clock3, color: 'text-amber-700' },
          { label: 'Needs attention', value: (counts?.failed ?? 0) + (counts?.bounced ?? 0) + (counts?.suppressed ?? 0), detail: `${counts?.failed ?? 0} failed · ${counts?.bounced ?? 0} bounced · ${counts?.suppressed ?? 0} suppressed`, Icon: AlertCircle, color: 'text-red-700' },
        ].map(({ label, value, detail, Icon, color }) => <article key={label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5"><div className="flex items-start justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className={`mt-1 text-2xl font-bold ${color}`}>{value.toLocaleString()}</p></div><Icon size={18} className={`mt-0.5 shrink-0 ${color}`} aria-hidden="true" /></div><p className="mt-1 text-xs leading-4 text-slate-500">{detail}</p></article>)}
      </div>

      {!total ? <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-9 text-center"><MailCheck size={23} className="mx-auto text-slate-400" aria-hidden="true" /><p className="mt-3 font-semibold text-[#071b41]">No certificates issued yet</p><p className="mx-auto mt-1 max-w-xl text-sm leading-5 text-slate-600">After you save the certificate setup and issue eligible participants, their certificate and email status will appear here.</p></div> : <>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3">Participant / registration</th><th className="px-4 py-3">Certificate</th><th className="px-4 py-3">Email delivery</th><th className="px-4 py-3">Issued</th><th className="px-4 py-3">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data?.items.map((item) => {
              const email = item.email;
              const retryable = item.retryable && email?.status === 'failed';
              return <tr key={item.id} className="align-middle hover:bg-slate-50/70">
                <td className="px-4 py-3"><p className="font-semibold text-[#071b41]">{item.participant_name_snapshot}</p><p className="mt-0.5 text-xs text-slate-600">{item.registration?.email || 'No email address'} · {item.registration?.registration_number ?? item.category_name_snapshot}</p></td>
                <td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-slate-800">{item.certificate_reference}</p><span className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(item.status)}`}>{item.status.charAt(0).toUpperCase() + item.status.slice(1)}</span>{item.revocation_reason && <p className="mt-1 max-w-52 text-xs text-red-700">{item.revocation_reason}</p>}</td>
                <td className="px-4 py-3">{email ? <><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(email.status)}`}>{deliveryLabel(item)}</span><p className="mt-1 max-w-56 break-words text-xs text-slate-500">{email.failure_reason ?? (email.delivered_at ? `Delivered ${formatDate(email.delivered_at)}` : email.sent_at ? `Sent ${formatDate(email.sent_at)}` : `Queued ${formatDate(email.queued_at)}`)}</p></> : <span className="text-sm text-slate-500">Not queued</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{formatDate(item.generated_at)}</td>
                <td className="px-4 py-3">{item.status === 'issued' && item.verification_path ? <><a href={item.verification_path} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-[#071b41] hover:border-orange-300"><Download size={15} aria-hidden="true" />Download</a><button type="button" onClick={() => { setRevokingCertificate(item); setRevokeReason(''); setRevokeError(''); }} className="mt-2 block text-xs font-semibold text-red-700 underline underline-offset-2 hover:text-red-800">Revoke certificate</button></> : <span className="text-slate-400">—</span>}{retryable && <button type="button" onClick={() => void retry(item)} disabled={retryingId !== null} className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-orange-200 px-2.5 text-xs font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50"><RotateCcw size={13} className={retryingId === email?.id ? 'animate-spin' : ''} aria-hidden="true" />{retryingId === email?.id ? 'Queuing…' : 'Retry email'}</button>}{item.manual_retry_limit_reached && <p className="mt-1 text-xs text-slate-500">Manual retry limit reached.</p>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"><p>Showing {start}–{end} of {total.toLocaleString()} certificates</p><div className="flex items-center gap-2"><button type="button" onClick={() => void load((data?.page ?? 1) - 1)} disabled={loading || (data?.page ?? 1) <= 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-45"><ChevronLeft size={15} aria-hidden="true" />Previous</button><span className="min-w-20 text-center">Page {data?.page ?? 1} of {pageCount}</span><button type="button" onClick={() => void load((data?.page ?? 1) + 1)} disabled={loading || (data?.page ?? 1) >= pageCount} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-45">Next<ChevronRight size={15} aria-hidden="true" /></button></div></div>
      </>}
    </>}
    {revokingCertificate && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4" role="presentation" onKeyDown={(event) => { if (event.key === 'Escape' && !revoking) setRevokingCertificate(null); }} onMouseDown={(event) => { if (event.target === event.currentTarget && !revoking) setRevokingCertificate(null); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="revoke-certificate-heading" onSubmit={(event) => void revokeCertificate(event)} className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <h3 id="revoke-certificate-heading" className="text-lg font-bold text-[#071b41]">Revoke certificate?</h3>
        <p className="mt-2 text-sm leading-5 text-slate-600">This disables the download link for <strong>{revokingCertificate.participant_name_snapshot}</strong>. The issuance record and email history stay available for audit.</p>
        <label className="mt-4 block text-sm font-semibold text-slate-700">Reason <span className="font-normal text-slate-500">(required)</span>
          <textarea autoFocus required minLength={5} maxLength={500} value={revokeReason} onChange={(event) => setRevokeReason(event.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100" placeholder="Explain why this certificate should no longer be valid." />
        </label>
        {revokeError && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{revokeError}</p>}
        <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={revoking} onClick={() => setRevokingCertificate(null)} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Cancel</button><button type="submit" disabled={revoking || revokeReason.trim().length < 5} className="min-h-10 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-wait disabled:opacity-50">{revoking ? 'Revoking…' : 'Revoke certificate'}</button></div>
      </form>
    </div>}
  </section>;
}
