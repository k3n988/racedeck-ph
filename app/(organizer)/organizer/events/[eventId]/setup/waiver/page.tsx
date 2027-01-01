'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { DEFAULT_PARTICIPANT_WAIVER_TITLE } from '@/lib/events/default-participant-waiver';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { History, X } from 'lucide-react';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type Waiver = {
  id: string;
  title: string;
  version: number;
  content: string | null;
  status: 'draft' | 'published' | 'retired';
  effective_at: string;
  published_at: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  acceptance_count: number;
};

const controlClass = 'mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';

export default function OrganizerWaiverPage({ params }: { params: { eventId: string } }) {
  const [waivers, setWaivers] = useState<Waiver[]>([]);
  const [selected, setSelected] = useState<Waiver | null>(null);
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyDetail, setHistoryDetail] = useState<Waiver | null>(null);

  const load = useCallback(async (preferredId?: string): Promise<boolean> => {
    setLoading(true);
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/waiver`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Waiver could not be loaded.');
      const next = Array.isArray(data.waivers) ? data.waivers as Waiver[] : [];
      const current = next.find((waiver) => waiver.id === preferredId) ?? next.find((waiver) => waiver.status === 'published') ?? next[0] ?? null;
      setWaivers(next);
      setSelected(current);
      setContent(current?.content ?? '');
      setSavedContent(current?.content ?? '');
      setMessage('');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Waiver could not be loaded.');
      return false;
    } finally {
      setLoading(false);
    }
  }, [params.eventId]);

  useEffect(() => { void load(); }, [load]);

  const unsavedGuard = useUnsavedChangesGuard({
    isDirty: content !== savedContent,
    isSaving: busy,
    saveChanges: () => save(),
    discardChanges: () => { setContent(savedContent); setMessage(''); },
  });

  useEffect(() => {
    if (!historyOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHistoryOpen(false);
        setHistoryDetail(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyOpen]);

  function formatHistoryDate(value: string | null | undefined) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(date);
  }

  async function save(event?: FormEvent<HTMLFormElement>): Promise<boolean> {
    event?.preventDefault();
    if (busy) return false;
    if (!content.trim()) { setMessage('Enter waiver terms before saving.'); return false; }
    setBusy(true);
    setMessage('');
    const updateExistingDraft = selected?.status === 'draft';
    const waiverTitle = selected?.title ?? DEFAULT_PARTICIPANT_WAIVER_TITLE;
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/waiver`, {
        method: updateExistingDraft ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateExistingDraft ? { id: selected.id, title: waiverTitle, content } : { title: waiverTitle, content }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Waiver could not be saved.');
      const loaded = await load(data.id);
      if (!loaded) return false;
      setMessage(updateExistingDraft ? 'Waiver draft updated.' : 'Changes saved as a new waiver draft. Activate it when it is ready for registration.');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Waiver could not be saved.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function activate() {
    if (content !== savedContent) { setMessage('Save or discard your waiver changes before activating this version.'); return; }
    if (!selected || selected.status !== 'draft' || !window.confirm('Activate this waiver version for future registrations?')) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/waiver`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selected.id, action: 'publish' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Waiver could not be activated.');
      await load(selected.id);
      setMessage('Waiver activated for future registrations.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Waiver could not be activated.');
    } finally {
      setBusy(false);
    }
  }

  async function removeFromFutureRegistrations() {
    if (content !== savedContent) { setMessage('Save or discard your waiver changes before removing this version.'); return; }
    if (!selected || selected.status !== 'published' || !window.confirm('Remove this waiver from future registrations? Existing participant acceptances and version history will be preserved.')) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/waiver`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selected.id, action: 'retire' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'The waiver could not be removed from future registrations.');
      await load(data.id);
      setMessage('Waiver removed from future registrations. Existing acceptances and history are preserved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The waiver could not be removed from future registrations.');
    } finally {
      setBusy(false);
    }
  }

  const isError = /could not|failed|error/i.test(message);

  return <main className="mx-auto max-w-6xl space-y-6 bg-[#f5f7fa] p-4 sm:p-6 lg:p-8">
    {message && !loading && <ToastFeedback message={String(message)} tone="auto">{isError ? <div className="flex flex-wrap items-center justify-between gap-3"><span>{message}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Try again</button></div> : undefined}</ToastFeedback>}

    {loading ? <div role="status" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"><span className="sr-only">Loading waiver settings…</span><div className="h-5 w-48 animate-pulse rounded bg-slate-200" /><div className="h-32 animate-pulse rounded-xl bg-slate-100" /></div> : !isError && <>
      <form onSubmit={(event) => { void save(event); }} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#071b41]">{selected ? `Waiver version ${selected.version}` : 'New waiver draft'}</h2><p className="mt-1 text-sm text-slate-600">{selected?.status === 'published' ? 'Edit the fields below. Saving creates a draft; activate it to use the changes for future registrations.' : selected?.status === 'retired' ? 'Edit this version or create a new draft. Saving creates a draft without changing this archived version.' : !selected && waivers.length ? 'Edit the copied terms and save a draft. Activate it when it is ready for registration.' : 'Save a draft first, then activate it when it is ready for registration.'}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            {waivers.length > 0 && <button type="button" onClick={() => { setHistoryOpen(true); setHistoryDetail(null); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange-100"><History aria-hidden="true" className="h-4 w-4" />View history</button>}
            {selected?.status === 'published' && <button type="button" disabled={busy} onClick={() => void removeFromFutureRegistrations()} className="min-h-10 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50">Remove waiver</button>}
          </div>
        </div>
        {selected?.status === 'published' && <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900">Published terms and existing participant acceptances remain unchanged. Saving your edits creates a new draft version.</p>}
        <label className="block text-sm font-semibold text-slate-700">Waiver terms
          <textarea required maxLength={10000} value={content} disabled={busy} onChange={(event) => setContent(event.target.value)} rows={12} className={`${controlClass} min-h-64 resize-y leading-6`} placeholder="Enter the terms participants must read and accept." />
          <span className="mt-1 block text-xs font-normal text-slate-500">{content.length}/10,000 characters.</span>
        </label>
        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          {selected?.status === 'draft' && <button type="button" disabled={busy} onClick={() => void activate()} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">Activate current version</button>}
          <button disabled={busy} className="min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Saving…' : selected?.status === 'published' || selected?.status === 'retired' ? 'Save as new draft' : 'Save draft'}</button>
        </div>
      </form>

    </>}

    {historyOpen && <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button type="button" aria-label="Close waiver version history" onClick={() => { setHistoryOpen(false); setHistoryDetail(null); }} className="absolute inset-0 bg-slate-950/35" />
      <aside role="dialog" aria-modal="true" aria-labelledby="waiver-history-title" className="relative flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div><h2 id="waiver-history-title" className="text-lg font-bold text-[#071b41]">{historyDetail ? `Version ${historyDetail.version}` : 'Waiver history'}</h2><p className="mt-1 text-sm text-slate-600">{historyDetail ? 'Read-only version details' : `${waivers.length} saved version${waivers.length === 1 ? '' : 's'}`}</p></div>
          <button type="button" autoFocus aria-label="Close history drawer" onClick={() => { setHistoryOpen(false); setHistoryDetail(null); }} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"><X aria-hidden="true" className="h-5 w-5" /></button>
        </div>
        {isError ? <div role="alert" className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{message}<button type="button" onClick={() => void load()} className="ml-2 font-semibold underline underline-offset-2">Retry</button></div> : loading ? <div role="status" className="space-y-3 p-5"><span className="sr-only">Loading waiver history…</span><div className="h-16 animate-pulse rounded-xl bg-slate-100"/><div className="h-16 animate-pulse rounded-xl bg-slate-100"/><div className="h-16 animate-pulse rounded-xl bg-slate-100"/></div> : historyDetail ? <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          <button type="button" onClick={() => setHistoryDetail(null)} className="mb-5 text-sm font-semibold text-orange-700 hover:text-orange-800">← All versions</button>
          <div className="mb-5 flex flex-wrap items-center gap-2"><span className="text-base font-bold text-[#071b41]">Version {historyDetail.version}</span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${historyDetail.status === 'published' ? 'bg-emerald-50 text-emerald-700' : historyDetail.status === 'draft' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{historyDetail.status === 'published' ? 'Active' : historyDetail.status === 'draft' ? 'Draft' : 'Archived'}</span></div>
          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
            <div><dt className="text-xs font-medium text-slate-500">Date created</dt><dd className="mt-1 font-medium text-slate-800">{formatHistoryDate(historyDetail.created_at)}</dd></div>
            <div><dt className="text-xs font-medium text-slate-500">Created by</dt><dd className="mt-1 font-medium text-slate-800">{historyDetail.created_by_name || 'Organizer'}</dd></div>
            {historyDetail.published_at && <div className="sm:col-span-2"><dt className="text-xs font-medium text-slate-500">Date activated</dt><dd className="mt-1 font-medium text-slate-800">{formatHistoryDate(historyDetail.published_at)}</dd></div>}
          </dl>
          <section className="mt-5"><h3 className="text-sm font-bold text-[#071b41]">Waiver content</h3><div className="mt-2 min-h-40 whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">{historyDetail.content || 'No content was saved for this version.'}</div></section>
        </div> : <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <ul className="space-y-3">{waivers.map((waiver) => <li key={waiver.id} className="rounded-xl border border-slate-200 p-4 transition hover:border-slate-300">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold text-[#071b41]">Version {waiver.version}</p><p className="mt-1 text-xs text-slate-500">Created {formatHistoryDate(waiver.created_at)}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${waiver.status === 'published' ? 'bg-emerald-50 text-emerald-700' : waiver.status === 'draft' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{waiver.status === 'published' ? 'Active' : waiver.status === 'draft' ? 'Draft' : 'Archived'}</span></div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><span>Created by {waiver.created_by_name || 'Organizer'}</span>{waiver.published_at && <span>Activated {formatHistoryDate(waiver.published_at)}</span>}</div>
            <button type="button" onClick={() => setHistoryDetail(waiver)} className="mt-3 text-sm font-semibold text-orange-700 hover:text-orange-800">View details <span aria-hidden="true">→</span></button>
          </li>)}</ul>
        </div>}
      </aside>
    </div>}
    {unsavedGuard.dialog}
  </main>;
}
