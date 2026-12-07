'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type KeyboardEvent, type ClipboardEvent } from 'react';
import { AlertCircle, Check, CheckCircle2, ChevronRight, ImagePlus, LifeBuoy, LoaderCircle, X } from 'lucide-react';
import { ToastFeedback } from '@/components/toast-feedback';
import { formatDiagnosticTime, hasRestorableDraft, missingIssueFields, parseBrowser, readPreviousOrganizerPath, resolveCameFrom } from '@/lib/issues/issue-page-context';

type IssueCategory = 'registration' | 'payments' | 'event_setup' | 'reports_data' | 'account' | 'other';
type IssueImpact = 'minor' | 'blocking' | 'urgent';
type EventOption = { id: string; name: string };
type IssueRow = { id: string; ticketNo: string; event_id: string | null; category: IssueCategory; impact: IssueImpact; title: string; status: string; updated_at: string; hasUnread: boolean };
type Draft = { category: IssueCategory | ''; impact: IssueImpact; eventId: string; title: string; description: string; savedAt?: string };
type PendingFile = { id: string; file: File };

export function PendingImagePreview({ file, alt }: { file: File; alt: string }) {
  const [source, setSource] = useState('');
  useEffect(() => { const url = URL.createObjectURL(file); setSource(url); return () => URL.revokeObjectURL(url); }, [file]);
  return source ? <img src={source} alt={alt} className="h-12 w-14 shrink-0 rounded-md border border-slate-200 bg-white object-cover" /> : <span aria-hidden="true" className="h-12 w-14 shrink-0 animate-pulse rounded-md bg-slate-100" />;
}

const categories: Array<{ value: IssueCategory; label: string }> = [
  { value: 'registration', label: 'Registration' }, { value: 'payments', label: 'Payments & payouts' },
  { value: 'event_setup', label: 'Event setup' }, { value: 'reports_data', label: 'Reports & data' },
  { value: 'account', label: 'Account & login' }, { value: 'other', label: 'Other' },
];
const impacts: Array<{ value: IssueImpact; label: string; detail: string }> = [
  { value: 'minor', label: 'Minor', detail: 'I can work around it' },
  { value: 'blocking', label: 'Blocking', detail: "I can't finish my task" },
  { value: 'urgent', label: 'Urgent', detail: 'Payments or a live event' },
];
const statusNames: Record<string, string> = { open: 'Open', in_review: 'In review', waiting_on_organizer: 'Waiting on you', resolved: 'Resolved' };
const statusTones: Record<string, string> = { open: 'bg-slate-100 text-slate-700', in_review: 'bg-blue-50 text-blue-800', waiting_on_organizer: 'bg-amber-50 text-amber-900', resolved: 'bg-emerald-50 text-emerald-800' };
const draftKey = (organizationId: string) => `racedeck:issue-draft:${organizationId}`;
const dismissedDraftKey = (organizationId: string) => `racedeck:issue-draft-banner-dismissed:${organizationId}`;
const relativeTime = (value: string) => {
  const hours = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 3600000));
  if (hours < 1) return 'Updated just now';
  if (hours < 24) return `Updated ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `Updated ${days} ${days === 1 ? 'day' : 'days'} ago`;
};

export function IssueStatusPill({ status }: { status: string }) {
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusTones[status] ?? statusTones.open}`}><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />{statusNames[status] ?? status.replaceAll('_', ' ')}</span>;
}

function readFiles(list: FileList | File[]) {
  return Array.from(list).filter((file) => file.type.startsWith('image/'));
}

export function IssueWorkspace({ organizationId, email, events, lockedEventId }: { organizationId: string; email: string; events: EventOption[]; lockedEventId: string | null }) {
  const [tab, setTab] = useState<'new' | 'reports'>('new');
  const [reports, setReports] = useState<IssueRow[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [filter, setFilter] = useState('all');
  const [listPage, setListPage] = useState(1);
  const [category, setCategory] = useState<IssueCategory | ''>('');
  const [impact, setImpact] = useState<IssueImpact>('minor');
  const [eventId, setEventId] = useState(lockedEventId ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [diagnosticPath, setDiagnosticPath] = useState('Unknown');
  const [browserLabel, setBrowserLabel] = useState('Unknown browser');
  const [diagnosticTime, setDiagnosticTime] = useState<Date | null>(null);
  const [timezone, setTimezone] = useState('Asia/Manila');
  const [diagnosticsReady, setDiagnosticsReady] = useState(false);
  const [formReady, setFormReady] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [successTicket, setSuccessTicket] = useState<{ id: string; ticketNo: string } | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [actionBarShadow, setActionBarShadow] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const firstFieldRef = useRef<HTMLButtonElement>(null);
  const idempotencyKey = useRef<string | null>(null);
  const descriptionCount = description.trim().length;

  const loadReports = useCallback(async () => {
    setListError('');
    setListLoading(true);
    try {
      const response = await fetch('/api/organizer/issues', { cache: 'no-store' });
      const body = await response.json().catch(() => ({})) as { reports?: IssueRow[]; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Your reports could not be loaded.');
      setReports(body.reports ?? []);
    } catch (error) {
      setListError(error instanceof Error ? error.message : 'Your reports could not be loaded.');
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => { void loadReports(); }, [loadReports]);
  useEffect(() => {
    let previous: string | null = null;
    try { previous = readPreviousOrganizerPath(sessionStorage, window.location.origin); } catch { /* Accessing sessionStorage itself can throw. */ }
    let referrer = '';
    try {
      referrer = document.referrer;
    } catch { /* Referrer may be unavailable. */ }
    let from: string | null = null;
    try { from = new URLSearchParams(window.location.search).get('from'); } catch { /* URL may be unavailable. */ }
    setDiagnosticPath(resolveCameFrom({ from, previous, referrer, origin: window.location.origin }));
    const currentTime = new Date();
    setDiagnosticTime(currentTime);
    const resolvedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila';
    setTimezone(resolvedTimezone);
    const browserNavigator = navigator as Navigator & { userAgentData?: { brands?: Array<{ brand: string; version: string }>; platform?: string } };
    setBrowserLabel(parseBrowser(navigator.userAgent, browserNavigator.userAgentData?.brands, browserNavigator.userAgentData?.platform));
    setDiagnosticsReady(true);
  }, []);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(draftKey(organizationId));
      if (raw) {
        const draft = JSON.parse(raw) as Partial<Draft>;
        setCategory(categories.some((item) => item.value === draft.category) ? draft.category as IssueCategory : '');
        setImpact(impacts.some((item) => item.value === draft.impact) ? draft.impact as IssueImpact : 'minor');
        setEventId(lockedEventId ?? (typeof draft.eventId === 'string' ? draft.eventId : ''));
        setTitle(typeof draft.title === 'string' ? draft.title.slice(0, 80) : '');
        setDescription(typeof draft.description === 'string' ? draft.description.slice(0, 5000) : '');
        setDraftRestored(hasRestorableDraft(draft));
        setDraftSavedAt(typeof draft.savedAt === 'string' && !Number.isNaN(Date.parse(draft.savedAt)) ? draft.savedAt : null);
        let dismissed = false;
        try { dismissed = sessionStorage.getItem(dismissedDraftKey(organizationId)) === '1'; } catch { /* Storage may be unavailable. */ }
        if (dismissed) setDraftRestored(false);
      }
    } catch { /* Storage may be unavailable in private browsing. */ }
    setFormReady(true);
  }, [lockedEventId, organizationId]);
  useEffect(() => {
    if (!formReady || successTicket) return;
    const hasDraft = Boolean(category || impact !== 'minor' || title.trim() || description.trim() || (eventId && eventId !== lockedEventId));
    try {
      if (hasDraft) {
        const savedAt = draftSavedAt ?? new Date().toISOString();
        sessionStorage.setItem(draftKey(organizationId), JSON.stringify({ category, impact, eventId, title, description, savedAt } satisfies Draft));
        if (!draftSavedAt) setDraftSavedAt(savedAt);
      }
      else sessionStorage.removeItem(draftKey(organizationId));
    }
    catch { /* Draft persistence is best-effort; form state remains available. */ }
  }, [category, description, draftSavedAt, eventId, formReady, impact, lockedEventId, organizationId, successTicket, title]);
  useEffect(() => {
    const dirty = Boolean(category || title.trim() || description.trim() || files.length || (eventId && eventId !== lockedEventId));
    if (!dirty || successTicket) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [category, description, eventId, files.length, lockedEventId, successTicket, title]);
  useEffect(() => { if (successTicket) successHeading.current?.focus(); }, [successTicket]);
  useEffect(() => {
    const updateShadow = () => setActionBarShadow(window.scrollY > 0);
    updateShadow();
    window.addEventListener('scroll', updateShadow, { passive: true });
    return () => window.removeEventListener('scroll', updateShadow);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    const previousPadding = root.style.scrollPaddingBottom;
    root.style.scrollPaddingBottom = '6rem';
    return () => { root.style.scrollPaddingBottom = previousPadding; };
  }, []);

  const visibleReports = useMemo(() => reports.filter((report) => {
    if (filter === 'open') return report.status === 'open' || report.status === 'in_review';
    if (filter === 'waiting') return report.status === 'waiting_on_organizer';
    if (filter === 'resolved') return report.status === 'resolved';
    return true;
  }), [filter, reports]);
  const pageCount = Math.max(1, Math.ceil(visibleReports.length / 20));
  const pageReports = visibleReports.slice((listPage - 1) * 20, listPage * 20);

  function addFiles(inputFiles: File[]) {
    setDraftSavedAt(new Date().toISOString());
    setFileError('');
    const accepted: PendingFile[] = [];
    for (const file of inputFiles) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setFileError(`${file.name}: use PNG, JPG, or WEBP screenshots.`); continue; }
      if (file.size > 5 * 1024 * 1024) { setFileError(`${file.name}: each screenshot must be 5 MB or smaller.`); continue; }
      if (files.length + accepted.length >= 3) { setFileError('A report can include up to 3 screenshots.'); break; }
      accepted.push({ id: crypto.randomUUID(), file });
    }
    setFiles((current) => [...current, ...accepted].slice(0, 3));
  }

  function fieldError(field: 'category' | 'title' | 'description') {
    if (field === 'category') return !category ? 'Choose a category.' : '';
    if (field === 'title') return title.trim().length < 5 ? 'Enter at least 5 characters.' : title.trim().length > 80 ? 'Use 80 characters or fewer.' : '';
    if (field === 'description') return descriptionCount < 20 ? 'Enter at least 20 characters.' : descriptionCount > 5000 ? 'Use 5,000 characters or fewer.' : '';
    return '';
  }

  const missing = missingIssueFields({ category, title, description });
  const requirementMessage = missing.length ? `Add ${missing.slice(0, -1).join(', ')}${missing.length > 1 ? ' and ' : ''}${missing[missing.length - 1]}` : 'We usually reply within 1 business day.';

  function markDraftEdited() { setDraftSavedAt(new Date().toISOString()); }
  function discardDraft() {
    setDraftRestored(false); setDraftSavedAt(null); setCategory(''); setImpact('minor'); setEventId(lockedEventId ?? '');
    setTitle(''); setDescription(''); setFiles([]); setAttempted(false); setFormError('');
    setFileError(''); setDragging(false);
    idempotencyKey.current = null;
    try { sessionStorage.removeItem(draftKey(organizationId)); } catch { /* Storage may be unavailable. */ }
  }
  function dismissDraftBanner() {
    setDraftRestored(false);
    try { sessionStorage.setItem(dismissedDraftKey(organizationId), '1'); } catch { /* Dismissal remains for this render. */ }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    setFormError('');
    if (missing.length) { formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); return; }
    setBusy(true);
    idempotencyKey.current ??= crypto.randomUUID();
    try {
      const diagnostics = includeDiagnostics ? {
        pageUrl: diagnosticPath,
        userAgent: navigator.userAgent.slice(0, 500),
        viewport: `${window.innerWidth} × ${window.innerHeight}`,
        timezone,
        capturedAt: new Date().toISOString(),
        ...(process.env.NEXT_PUBLIC_APP_VERSION ? { appVersion: process.env.NEXT_PUBLIC_APP_VERSION } : {}),
        eventId: eventId || null,
      } : null;
      const response = await fetch('/api/organizer/issues', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_id: eventId || null, category, impact, title, description, diagnostics, idempotency_key: idempotencyKey.current }) });
      const result = await response.json().catch(() => ({})) as { id?: string; ticketNo?: string; error?: string };
      if (!response.ok || !result.id || !result.ticketNo) throw new Error(result.error ?? 'Your report could not be sent. Please try again.');
      if (files.length) {
        const upload = new FormData();
        files.forEach(({ id, file }) => { upload.append('files', file); upload.append('upload_ids', id); });
        const uploaded = await fetch(`/api/organizer/issues/${result.id}/attachments`, { method: 'POST', body: upload });
        const uploadResult = await uploaded.json().catch(() => ({})) as { error?: string };
        if (!uploaded.ok) throw new Error(uploadResult.error ?? 'Your report was saved, but the screenshots need another try.');
      }
      try { sessionStorage.removeItem(draftKey(organizationId)); } catch { /* best effort */ }
      idempotencyKey.current = null;
      setSuccessTicket({ id: result.id, ticketNo: result.ticketNo });
      await loadReports();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Your report could not be sent. Please try again.');
    } finally { setBusy(false); }
  }

  function resetForAnother() {
    setSuccessTicket(null); discardDraft();
  }

  function categoryKey(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const currentIndex = buttons.findIndex((button) => button === document.activeElement);
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = buttons[(currentIndex + direction + buttons.length) % buttons.length];
    next?.focus(); next?.click();
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) { event.preventDefault(); setDragging(false); addFiles(readFiles(event.dataTransfer.files)); }
  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    const pasted = Array.from(event.clipboardData.items).flatMap((item) => item.kind === 'file' ? [item.getAsFile()].filter((file): file is File => Boolean(file)) : []);
    if (pasted.length) { event.preventDefault(); addFiles(readFiles(pasted)); }
  }

  const showError = (field: 'category' | 'title' | 'description') => attempted ? fieldError(field) : '';
  const fieldClass = (invalid: boolean) => `w-full rounded-lg border bg-white px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-600 outline-none focus-visible:border-orange-500 focus-visible:ring-2 focus-visible:ring-orange-100 ${invalid ? 'border-red-400' : 'border-slate-300'}`;

  return <div className="mx-auto w-full min-w-0 max-w-[1600px] space-y-5 p-4 sm:p-6">
    <div role="tablist" aria-label="Issue reports" className="flex gap-2 border-b border-slate-200">
      <button type="button" role="tab" aria-selected={tab === 'new'} onClick={() => setTab('new')} className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${tab === 'new' ? 'border-orange-500 text-[#071b41]' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>New report</button>
      <button type="button" role="tab" aria-selected={tab === 'reports'} onClick={() => { setTab('reports'); void loadReports(); }} className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${tab === 'reports' ? 'border-orange-500 text-[#071b41]' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>My reports ({reports.length})</button>
    </div>
    {tab === 'new' ? successTicket ? <section aria-live="polite" className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8"><span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-700"><CheckCircle2 aria-hidden="true" size={25} /></span><h2 ref={successHeading} tabIndex={-1} className="mt-4 text-xl font-bold text-[#071b41]">Report sent</h2><p className="mt-2 text-sm text-slate-600">Your ticket is <strong>{successTicket.ticketNo}</strong>. We usually reply within 1 business day. Urgent reports are checked first.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={() => { setTab('reports'); void loadReports(); }} className="min-h-11 rounded-lg bg-[#071b41] px-4 text-sm font-bold text-white hover:bg-[#102b58]">View my reports</button><button type="button" onClick={resetForAnother} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">Report another issue</button></div></section> : !formReady ? <div aria-busy="true" className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]"><div className="h-[780px] animate-pulse rounded-2xl border border-slate-200 bg-white" /><div className="hidden space-y-4 lg:block"><div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" /><div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" /></div></div> : <form ref={formRef} onSubmit={submitReport} noValidate className="grid scroll-pb-24 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <section className="min-w-0 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 pb-8 shadow-sm sm:p-6">
        {draftRestored && <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900"><span className="min-w-0 flex-1">Draft restored{draftSavedAt ? ` · saved ${new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(new Date(draftSavedAt))}` : ''}</span><button type="button" onClick={discardDraft} className="min-h-8 rounded-md px-2 text-xs font-bold text-blue-900 underline underline-offset-2">Discard draft</button><button type="button" aria-label="Dismiss draft restored message" onClick={dismissDraftBanner} className="grid h-8 w-8 place-items-center rounded-md text-blue-900 hover:bg-blue-100"><X aria-hidden="true" size={16} /></button></div>}
        <fieldset><legend className="mb-2 text-sm font-bold text-slate-800">Category <span className="text-orange-600">*</span></legend><div role="radiogroup" tabIndex={-1} aria-label="Issue category" aria-invalid={Boolean(showError('category'))} aria-describedby={showError('category') ? 'category-error' : undefined} onKeyDown={categoryKey} className="flex flex-wrap gap-2">{categories.map((item, index) => <button ref={index === 0 ? firstFieldRef : undefined} key={item.value} type="button" role="radio" aria-checked={category === item.value} tabIndex={category === item.value || (!category && item.value === categories[0].value) ? 0 : -1} onClick={() => { setCategory(item.value); markDraftEdited(); }} className={`min-h-10 rounded-full border px-3.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 ${category === item.value ? 'border-orange-500 bg-orange-50 text-orange-800' : 'border-slate-300 text-slate-700 hover:border-orange-300'}`}>{item.label}</button>)}</div>{showError('category') && <p id="category-error" className="mt-1 text-xs text-red-700">{showError('category')}</p>}</fieldset>
        <fieldset><legend className="mb-2 text-sm font-bold text-slate-800">Impact</legend><div className="grid gap-2 sm:grid-cols-3">{impacts.map((item) => <label key={item.value} className={`flex min-h-16 cursor-pointer items-start gap-2 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-orange-200 ${impact === item.value ? 'border-orange-400 bg-orange-50/60' : 'border-slate-200'}`}><input type="radio" name="impact" value={item.value} checked={impact === item.value} onChange={() => { setImpact(item.value); markDraftEdited(); }} className="mt-1 accent-orange-600" /><span><strong className="block text-sm text-slate-800">{item.label}</strong><span className="mt-0.5 block text-xs leading-4 text-slate-600">{item.detail}</span></span></label>)}</div><p className="mt-2 text-xs text-slate-600">Urgent is for payments or a live event.</p></fieldset>
        <div><label htmlFor="issue-event" className="mb-1.5 block text-sm font-bold text-slate-800">Related event <span className="font-normal text-slate-600">(optional)</span></label><select id="issue-event" value={eventId} disabled={Boolean(lockedEventId)} onChange={(event) => { setEventId(event.target.value); markDraftEdited(); }} className={`${fieldClass(false)} disabled:bg-slate-50`}><option value="">Not about a specific event</option>{events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select></div>
        <div><label htmlFor="issue-title" className="mb-1.5 block text-sm font-bold text-slate-800">Title <span className="text-orange-600">*</span></label><input id="issue-title" value={title} onChange={(event) => { setTitle(event.target.value.slice(0, 80)); markDraftEdited(); }} onBlur={() => setAttempted(true)} minLength={5} maxLength={80} aria-invalid={Boolean(showError('title'))} aria-describedby={`title-requirement${showError('title') ? ' title-error' : ''}`} className={fieldClass(Boolean(showError('title')))} placeholder="Briefly describe the issue" /><div id="title-requirement" className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-600"><span className="inline-flex items-center gap-1">{title.trim().length >= 5 ? <><Check aria-hidden="true" size={14} />Minimum reached</> : 'Minimum 5 characters'}</span><span className="tabular-nums">{title.length}/80</span></div>{showError('title') && <p id="title-error" className="mt-1 text-xs text-red-700">{showError('title')}</p>}</div>
        <div><label htmlFor="issue-description" className="mb-1.5 block text-sm font-bold text-slate-800">What happened? <span className="text-orange-600">*</span></label><textarea id="issue-description" value={description} onChange={(event) => { setDescription(event.target.value.slice(0, 5000)); markDraftEdited(); }} onBlur={() => setAttempted(true)} minLength={20} maxLength={5000} rows={7} aria-invalid={Boolean(showError('description'))} aria-describedby={`description-requirement description-help${showError('description') ? ' description-error' : ''}`} className={`${fieldClass(Boolean(showError('description')))} resize-y`} placeholder={'What were you trying to do?\nWhat did you expect?\nWhat happened instead?'} /><div id="description-requirement" className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-600"><span className="inline-flex items-center gap-1">{descriptionCount >= 20 ? <><Check aria-hidden="true" size={14} />Minimum reached</> : 'Minimum 20 characters'}</span><span className="tabular-nums">{description.length}/5000</span></div><p id="description-help" className="mt-1 text-xs text-slate-600">Steps and exact error messages help us fix it faster.</p>{showError('description') && <p id="description-error" className="mt-1 text-xs text-red-700">{showError('description')}</p>}</div>
        <div><span className="mb-1.5 block text-sm font-bold text-slate-800">Screenshots <span className="font-normal text-slate-600">(optional, up to 3)</span></span><div tabIndex={0} onKeyDown={(event) => { if (files.length < 3 && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); fileInput.current?.click(); } }} onClick={() => files.length < 3 && fileInput.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={handleDrop} onPaste={handlePaste} aria-label="Add screenshots by clicking, dragging files, or pasting an image" className={`grid min-h-28 cursor-pointer place-items-center rounded-xl border border-dashed px-4 py-5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 ${dragging ? 'border-orange-500 bg-orange-50' : 'border-slate-300 bg-slate-50'} ${files.length >= 3 ? 'cursor-not-allowed opacity-60' : ''}`}><span><ImagePlus aria-hidden="true" className="mx-auto text-orange-600" size={22} /><span className="mt-2 block text-sm font-semibold text-slate-700">Click, drag, or paste screenshots</span><span className="mt-1 block text-xs text-slate-600">PNG, JPG, or WEBP · up to 5 MB each</span></span></div><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(event: ChangeEvent<HTMLInputElement>) => { addFiles(readFiles(event.target.files ?? [])); event.target.value = ''; }} />{files.length > 0 && <ul className="mt-2 space-y-1">{files.map(({ id, file }) => <li key={id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-2 text-xs"><PendingImagePreview file={file} alt={`Preview of ${file.name}`} /><span className="min-w-0 flex-1 truncate">{file.name} <span className="text-slate-600">({(file.size / 1024 / 1024).toFixed(1)} MB)</span></span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((item) => item.id !== id))} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"><X aria-hidden="true" size={16} /></button></li>)}</ul>}{fileError && <p role="alert" className="mt-1 text-xs text-red-700">{fileError}</p>}</div>
        {formError && <ToastFeedback message={formError} tone="error"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-start gap-2"><AlertCircle aria-hidden="true" size={17} className="mt-0.5 shrink-0" /><p role="alert" className="text-sm">{formError}</p></div><button type="button" disabled={busy} onClick={() => formRef.current?.requestSubmit()} className="min-h-9 rounded-lg border border-red-300 bg-white px-3 text-xs font-bold text-red-800 disabled:opacity-50">Retry</button></div></ToastFeedback>}
      </section>
      <aside className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-20"><h2 className="font-bold text-[#071b41]">Sent with your report</h2><p className="mt-1 text-xs leading-5 text-slate-600">These technical details can help us reproduce the issue.</p><dl className="mt-3 space-y-2 text-xs"><div className="flex justify-between gap-2"><dt className="shrink-0 text-slate-600">Came from</dt><dd className="max-w-[65%] truncate text-right text-slate-700">{diagnosticsReady ? diagnosticPath : 'Loading…'}</dd></div><div className="flex justify-between gap-2"><dt className="shrink-0 text-slate-600">Browser</dt><dd className="min-w-0 truncate whitespace-nowrap text-right text-slate-700">{browserLabel}</dd></div><div className="flex justify-between gap-2"><dt className="shrink-0 text-slate-600">Screen</dt><dd className="text-right text-slate-700">{typeof window === 'undefined' ? 'Current screen' : `${window.innerWidth} × ${window.innerHeight}`}</dd></div><div className="flex justify-between gap-2"><dt className="shrink-0 text-slate-600">Time</dt><dd className="text-right text-slate-700">{diagnosticTime ? `${formatDiagnosticTime(diagnosticTime, timezone)} (${timezone})` : 'Loading…'}</dd></div><div className="flex justify-between gap-2"><dt className="shrink-0 text-slate-600">Account</dt><dd className="max-w-[65%] truncate text-right text-slate-700">{email || 'Not available'}</dd></div></dl><label className="mt-4 flex items-start gap-2 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-700"><input type="checkbox" checked={includeDiagnostics} onChange={(event) => setIncludeDiagnostics(event.target.checked)} className="mt-1 accent-orange-600" /><span>Include these details <strong>(recommended)</strong><span className="mt-1 block text-slate-600">We never collect passwords or card details.</span></span></label></section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><h2 className="font-bold text-[#071b41]">For faster replies</h2><ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-600"><li>Include the steps that led to the issue.</li><li>Share the exact error message if you saw one.</li><li>Remove personal or payment details from screenshots.</li></ul></section>
      </aside>
      <div className={`sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 ${actionBarShadow ? 'shadow-[0_-4px_14px_var(--tw-shadow-color)] shadow-slate-900/10' : ''} lg:col-span-2`}>
        <button type="submit" disabled={busy || missing.length > 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#071b41] px-5 text-sm font-bold text-white hover:bg-[#102b58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <><LoaderCircle aria-hidden="true" size={16} className="animate-spin" />Sending…</> : 'Send report'}</button>
        <button type="button" onClick={discardDraft} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Clear</button>
        <p className="min-w-0 flex-1 text-xs text-slate-600">{requirementMessage}</p>
      </div>
    </form> : <section role="tabpanel" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">{[['all', 'All'], ['open', 'Open'], ['waiting', 'Waiting on you'], ['resolved', 'Resolved']].map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setListPage(1); }} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${filter === value ? 'border-orange-300 bg-orange-50 text-orange-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{label}</button>)}<button type="button" onClick={() => void loadReports()} className="ml-auto min-h-9 px-3 text-xs font-semibold text-slate-600 hover:text-orange-700">Refresh</button></div>
      {listLoading ? <div role="status" aria-label="Loading your reports" className="space-y-3 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}</div>
        : listError ? <div className="p-8 text-center"><p role="alert" className="text-sm text-red-700">{listError}</p><button type="button" onClick={() => void loadReports()} className="mt-3 min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Retry</button></div>
          : pageReports.length ? <div className="divide-y divide-slate-100">{pageReports.map((report) => <Link key={report.id} href={`/organizer/report-issue/${report.id}`} className="flex min-h-20 items-center gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-300 sm:px-5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-600"><LifeBuoy aria-hidden="true" size={18} /></span><span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-bold text-[#071b41]">{report.title}</span>{report.hasUnread && <span aria-label="Unread support reply" className="h-2 w-2 shrink-0 rounded-full bg-orange-500" />}</span><span className="mt-1 block truncate text-xs text-slate-600">{report.ticketNo} · {categories.find((item) => item.value === report.category)?.label ?? report.category} · {relativeTime(report.updated_at)}</span></span><IssueStatusPill status={report.status} /><ChevronRight aria-hidden="true" size={17} className="shrink-0 text-slate-400" /></Link>)}</div>
            : reports.length === 0 ? <div className="px-5 py-14 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-orange-50 text-orange-600"><LifeBuoy aria-hidden="true" size={23} /></span><h2 className="mt-3 font-bold text-[#071b41]">No reports yet</h2><p className="mx-auto mt-1 max-w-md text-sm text-slate-600">You haven’t reported anything yet. When you send a report, you can follow replies here.</p><button type="button" onClick={() => { setTab('new'); window.requestAnimationFrame(() => firstFieldRef.current?.focus()); }} className="mt-4 min-h-10 rounded-lg bg-[#071b41] px-4 text-sm font-bold text-white">New report</button></div>
              : <div className="px-5 py-12 text-center text-sm text-slate-600">No reports match this status filter.</div>}
      {!listLoading && !listError && visibleReports.length > 0 && <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-600"><span>Showing {(listPage - 1) * 20 + 1}–{Math.min(listPage * 20, visibleReports.length)} of {visibleReports.length} reports</span><div className="flex items-center gap-2"><button type="button" disabled={listPage <= 1} onClick={() => setListPage((page) => Math.max(1, page - 1))} className="min-h-9 rounded-lg border border-slate-300 px-3 font-semibold disabled:opacity-50">Previous</button><span>Page {listPage} of {pageCount}</span><button type="button" disabled={listPage >= pageCount} onClick={() => setListPage((page) => Math.min(pageCount, page + 1))} className="min-h-9 rounded-lg border border-slate-300 px-3 font-semibold disabled:opacity-50">Next</button></div></footer>}
    </section>}
  </div>;
}
