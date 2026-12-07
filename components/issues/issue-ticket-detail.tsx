'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, LoaderCircle, Paperclip, Send, ShieldCheck } from 'lucide-react';
import { ToastFeedback } from '@/components/toast-feedback';
import { IssueStatusPill, PendingImagePreview } from './issue-workspace';

type Ticket = { id: string; ticket_no: number; ticketNo: string; event_id: string | null; event_name_snapshot: string | null; event_name: string | null; category: string; impact: string; title: string; description: string; status: string; admin_priority: string | null; diagnostics: Record<string, unknown> | null; contact_email: string; resolved_at: string | null; created_at: string; updated_at: string };
type Message = { id: string; author_role: 'organizer' | 'admin'; author_id: string; body: string; created_at: string };
type Attachment = { id: string; message_id: string | null; mime_type: string; size_bytes: number; created_at: string; url: string };
type DetailPayload = { report: Ticket; organizer?: { name: string; email: string }; messages: Message[]; attachments: Attachment[] };
type PendingFile = { id: string; file: File };

const categories: Record<string, string> = { registration: 'Registration', payments: 'Payments & payouts', event_setup: 'Event setup', reports_data: 'Reports & data', account: 'Account & login', other: 'Other' };
const statuses = ['open', 'in_review', 'waiting_on_organizer', 'resolved'] as const;
const priorities = ['low', 'normal', 'high', 'urgent'] as const;
const dateTime = (value: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const closedForReopen = (value: string | null) => !value || Date.now() - Date.parse(value) > 14 * 86400000;

export function IssueTicketDetail({ ticketId, adminMode = false }: { ticketId: string; adminMode?: boolean }) {
  const [payload, setPayload] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [statusValue, setStatusValue] = useState('');
  const [priorityValue, setPriorityValue] = useState('');
  const replyKey = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const endpoint = adminMode ? `/api/admin/issues/${ticketId}` : `/api/organizer/issues/${ticketId}`;

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      const body = await response.json().catch(() => ({})) as DetailPayload & { error?: string };
      if (!response.ok || !body.report) throw new Error(body.error ?? 'This ticket could not be loaded.');
      setPayload(body); setStatusValue(body.report.status); setPriorityValue(body.report.admin_priority ?? 'normal');
      if (!adminMode) window.dispatchEvent(new Event('racedeck:issue-read'));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'This ticket could not be loaded.'); }
    finally { setLoading(false); }
  }, [adminMode, endpoint]);

  useEffect(() => { void load(); }, [load]);
  const visibleDiagnostics = useMemo(() => {
    const labels: Record<string, string> = { pageUrl: 'Page', userAgent: 'Browser', viewport: 'Viewport', timezone: 'Time zone', appVersion: 'App version', eventId: 'Selected event' };
    return Object.entries(payload?.report.diagnostics ?? {}).filter(([key, value]) => key in labels && value !== null && value !== undefined).map(([key, value]) => [labels[key], String(value)] as const);
  }, [payload?.report.diagnostics]);

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    const currentAttachments = payload?.attachments.length ?? 0;
    const allowed = selected.filter((file) => ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) && file.size <= 5 * 1024 * 1024);
    setFiles((current) => [...current, ...allowed.slice(0, Math.max(0, 3 - currentAttachments - current.length)).map((file) => ({ id: crypto.randomUUID(), file }))]);
    event.target.value = '';
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || busy) return;
    setBusy(true); setError(''); replyKey.current ??= crypto.randomUUID();
    try {
      let response: Response;
      if (adminMode) {
        response = await fetch(`${endpoint}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: reply, status: statusValue === 'waiting_on_organizer' ? 'waiting_on_organizer' : 'in_review', idempotency_key: replyKey.current }) });
      } else {
        const form = new FormData(); form.set('body', reply); form.set('idempotency_key', replyKey.current);
        files.forEach(({ id, file }) => { form.append('files', file); form.append('upload_ids', id); });
        response = await fetch(`${endpoint}/messages`, { method: 'POST', body: form });
      }
      const body = await response.json().catch(() => ({})) as { error?: string; message?: Message };
      if (!response.ok || !body.message) throw new Error(body.error ?? 'Your reply could not be sent.');
      if (adminMode && files.length) {
        const form = new FormData(); form.set('message_id', body.message.id);
        files.forEach(({ id, file }) => { form.append('files', file); form.append('upload_ids', id); });
        const upload = await fetch(`${endpoint}/attachments`, { method: 'POST', body: form });
        const uploadBody = await upload.json().catch(() => ({})) as { error?: string };
        if (!upload.ok) throw new Error(uploadBody.error ?? 'The reply was sent, but screenshots could not be attached. Retry to attach them.');
      }
      setReply(''); setFiles([]); replyKey.current = null;
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Your reply could not be sent.'); }
    finally { setBusy(false); }
  }

  async function performAction(path: string, body?: Record<string, string | null>) {
    setActionBusy(true); setError('');
    try {
      const response = await fetch(`${endpoint}${path}`, { method: 'POST', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'This ticket could not be updated.');
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'This ticket could not be updated.'); }
    finally { setActionBusy(false); }
  }

  const backHref = adminMode ? '/admin/issues' : '/organizer/report-issue';
  if (loading && !payload) return <main className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6"><div className="h-9 w-1/3 animate-pulse rounded bg-slate-200" /><div className="h-48 animate-pulse rounded-2xl bg-white" /><div className="h-64 animate-pulse rounded-2xl bg-white" /></main>;
  if (error && !payload) return <main className="mx-auto w-full max-w-4xl p-4 sm:p-6"><div className="rounded-2xl border border-red-200 bg-white p-7 text-center"><p role="alert" className="text-sm text-red-700">{error}</p><button type="button" onClick={() => void load()} className="mt-4 min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Retry</button></div></main>;
  if (!payload) return null;
  const { report } = payload;
  const attachmentsFor = (messageId: string | null) => payload.attachments.filter((attachment) => attachment.message_id === messageId);
  const reopenClosed = report.status === 'resolved' && closedForReopen(report.resolved_at);

  return <main className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
    <Link href={backHref} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"><ArrowLeft aria-hidden="true" size={17} />{adminMode ? 'Back to issue inbox' : 'Back to my reports'}</Link>
    <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono text-xs font-semibold text-slate-500">{report.ticketNo}</p><h1 className="mt-1 break-words text-xl font-extrabold text-[#071b41] sm:text-2xl">{report.title}</h1><p className="mt-2 text-sm text-slate-600">{categories[report.category] ?? report.category}{report.event_id || report.event_name_snapshot ? ` · ${report.event_name ?? 'Event no longer available'}` : ''} · <span className="capitalize">{report.impact}</span> impact</p></div><IssueStatusPill status={report.status} /></div>{adminMode && payload.organizer && <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">{payload.organizer.name} · {payload.organizer.email}</p>}{report.status === 'waiting_on_organizer' && !adminMode && <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">RaceDeck Support is waiting for your reply.</p>}</header>
    {error && <ToastFeedback message={error} tone="error"><p role="alert" className="text-sm">{error}</p></ToastFeedback>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.35fr)]">
      <section aria-label="Ticket conversation" className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><h2 className="font-bold text-[#071b41]">Conversation</h2>
        <article className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-slate-800">Your report</p><time className="text-xs text-slate-500">{dateTime(report.created_at)}</time></div><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{report.description}</p>{attachmentsFor(null).length > 0 && <div className="mt-3 flex flex-wrap gap-2">{attachmentsFor(null).map((attachment) => <a key={attachment.id} href={attachment.url} target="_blank" rel="noopener noreferrer" className="block h-20 w-24 overflow-hidden rounded-lg border border-slate-200 bg-white"><img src={attachment.url} alt="Screenshot attached to the report" loading="lazy" className="h-full w-full object-cover" /></a>)}</div>}</article>
        {payload.messages.map((message) => <article key={message.id} className={`rounded-xl p-4 ${message.author_role === 'admin' ? 'border border-blue-200 bg-white' : 'border border-slate-200 bg-slate-50'}`}><div className="flex flex-wrap items-center justify-between gap-2"><p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800">{message.author_role === 'admin' ? <><ShieldCheck aria-hidden="true" size={15} className="text-blue-700" />RaceDeck Support</> : 'Organizer'}</p><time className="text-xs text-slate-500">{dateTime(message.created_at)}</time></div><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{message.body}</p>{attachmentsFor(message.id).length > 0 && <div className="mt-3 flex flex-wrap gap-2">{attachmentsFor(message.id).map((attachment) => <a key={attachment.id} href={attachment.url} target="_blank" rel="noopener noreferrer" className="block h-20 w-24 overflow-hidden rounded-lg border border-slate-200 bg-white"><img src={attachment.url} alt="Screenshot attached to this reply" loading="lazy" className="h-full w-full object-cover" /></a>)}</div>}</article>)}
        {!(report.status === 'resolved' && reopenClosed) && <form onSubmit={sendReply} className="border-t border-slate-100 pt-4"><label htmlFor="issue-reply" className="mb-1.5 block text-sm font-bold text-slate-800">Reply</label><textarea id="issue-reply" value={reply} onChange={(event) => setReply(event.target.value.slice(0, 5000))} maxLength={5000} rows={4} placeholder="Write a reply…" className="w-full resize-y rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none focus-visible:border-orange-500 focus-visible:ring-2 focus-visible:ring-orange-100" /><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={addFiles} /><button type="button" disabled={(payload.attachments.length + files.length) >= 3} onClick={() => inputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"><Paperclip aria-hidden="true" size={15} />Add screenshots</button>{files.map(({ id, file }) => <div key={id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-1"><PendingImagePreview file={file} alt={`Preview of ${file.name}`} /><button type="button" onClick={() => setFiles((current) => current.filter((item) => item.id !== id))} className="max-w-28 truncate text-xs text-slate-600 underline" title={`Remove ${file.name}`}>{file.name} ×</button></div>)}</div><button type="submit" disabled={busy || !reply.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071b41] px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? <LoaderCircle aria-hidden="true" size={16} className="animate-spin" /> : <Send aria-hidden="true" size={15} />}{busy ? 'Sending…' : 'Send reply'}</button></div></form>}
        {report.status === 'resolved' && reopenClosed && <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">This ticket is closed. <Link href="/organizer/report-issue" className="font-bold text-orange-700 underline">Open a new report</Link>.</div>}
      </section>
      <aside className="space-y-4">
        {!adminMode && report.status === 'resolved' && !reopenClosed && <button type="button" disabled={actionBusy} onClick={() => void performAction('/reopen')} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50"><CheckCircle2 aria-hidden="true" size={16} />Reopen ticket</button>}
        {!adminMode && report.status !== 'resolved' && <button type="button" disabled={actionBusy} onClick={() => void performAction('/resolve')} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50"><CheckCircle2 aria-hidden="true" size={16} />Mark as resolved</button>}
        {adminMode && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="font-bold text-[#071b41]">Admin controls</h2><label className="block text-xs font-semibold text-slate-600">Status<select value={statusValue} disabled={actionBusy} onChange={(event) => { setStatusValue(event.target.value); void performAction('/status', { status: event.target.value }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800">{statuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label><label className="block text-xs font-semibold text-slate-600">Priority<select value={priorityValue} disabled={actionBusy} onChange={(event) => { const value = event.target.value; setPriorityValue(value); void performAction('/priority', { priority: value }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800">{priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></label></section>}
        {adminMode && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="font-bold text-[#071b41]">Diagnostics</h2>{visibleDiagnostics.length ? <dl className="mt-3 space-y-2">{visibleDiagnostics.map(([label, value]) => <div key={label}><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-0.5 break-words text-xs text-slate-700">{value}</dd></div>)}</dl> : <p className="mt-2 text-xs text-slate-500">No diagnostics were included.</p>}</section>}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-600 shadow-sm"><h2 className="font-bold text-[#071b41]">Ticket details</h2><p className="mt-2">Created {dateTime(report.created_at)}</p><p className="mt-1">Reply-to {report.contact_email}</p><p className="mt-1">Impact: <span className="capitalize">{report.impact}</span></p></section>
      </aside>
    </div>
  </main>;
}
