'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { reminderHtmlToPlainText, reminderTextToHtml, sanitizeReminderHtml } from '@/lib/email/reminder-content';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, Mail, Users } from 'lucide-react';
import { DeliveryData, EmailReminderDeliveryPanel } from './delivery-panel';

type ReminderSetting = {
  id: string;
  reminder_key: string;
  reminder_purpose: 'race_day' | 'race_kit_claiming';
  lead_time_minutes: number;
  enabled: boolean;
  email_subject: string;
  email_body: string;
  email_body_format: 'text' | 'html';
  dispatched_at: string | null;
};

const choices = [
  { minutes: 10080, title: 'One week before', detail: 'Give participants time to plan and prepare.' },
  { minutes: 4320, title: 'Three days before', detail: 'A reminder closer to race day.' },
  { minutes: 1440, title: 'One day before', detail: 'A final reminder before the event.' },
] as const;

const fieldClass = 'mt-2 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';

function scheduleDate(eventDate: string, minutes: number) {
  if (!eventDate) return null;
  const date = new Date(new Date(`${eventDate}T00:00:00+08:00`).getTime() - minutes * 60_000);
  return Number.isFinite(date.getTime()) ? date : null;
}

function manilaDateTime(date: Date) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(date);
}

export default function EmailRemindersPage({ params }: { params: { eventId: string } }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventName, setEventName] = useState('your event');
  const [recipientCount, setRecipientCount] = useState(0);
  const [deliveryData, setDeliveryData] = useState<DeliveryData | null>(null);
  const [minutes, setMinutes] = useState<number>(10080);
  const [reminderPurpose, setReminderPurpose] = useState<'race_day' | 'race_kit_claiming'>('race_day');
  const [enabled, setEnabled] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [bodyFormat, setBodyFormat] = useState<'text' | 'html'>('text');
  const [dispatchedAt, setDispatchedAt] = useState<string | null>(null);
  const announcementEditorRef = useRef<HTMLDivElement>(null);
  const pendingEditorContentRef = useRef({ body: '', format: 'text' as 'text' | 'html' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/email-reminders`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Reminder settings could not be loaded.');
      const saved = data.setting as ReminderSetting | null;
      const name = typeof data.event_name === 'string' ? data.event_name : 'your event';
      const eventDateValue = typeof data.event_date === 'string' ? data.event_date : '';
      const eligibleRecipients = typeof data.recipient_count === 'number' ? data.recipient_count : 0;
      setEventName(name);
      setEventDate(eventDateValue);
      setRecipientCount(eligibleRecipients);
      setMinutes(saved?.lead_time_minutes ?? 10080);
      setReminderPurpose(saved?.reminder_purpose ?? 'race_day');
      const savedSendAt = saved ? scheduleDate(eventDateValue, saved.lead_time_minutes) : null;
      setEnabled(Boolean(saved?.enabled && eligibleRecipients > 0 && savedSendAt && savedSendAt.getTime() > Date.now()));
      setSubject(saved?.email_subject ?? `Reminder: ${name}`);
      const announcement = saved?.email_body ?? `This is a reminder that ${name} is coming up. Please review your registration for event details.`;
      const announcementFormat = saved?.email_body_format ?? 'text';
      setBody(announcement);
      setBodyFormat(announcementFormat);
      pendingEditorContentRef.current = { body: announcement, format: announcementFormat };
      setDispatchedAt(saved?.dispatched_at ?? null);
      setDeliveryData(data.delivery as DeliveryData);
      setLoadFailed(false);
      setError(false);
      setMessage('');
    } catch (loadError) {
      setLoadFailed(true);
      setError(true);
      setMessage(loadError instanceof Error ? loadError.message : 'Reminder settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [params.eventId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (loading || !announcementEditorRef.current) return;
    const pending = pendingEditorContentRef.current;
    announcementEditorRef.current.innerHTML = pending.format === 'html'
      ? sanitizeReminderHtml(pending.body)
      : reminderTextToHtml(pending.body);
  }, [loading]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(false);
    setMessage('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/email-reminders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lead_time_minutes: minutes, reminder_purpose: reminderPurpose, enabled, email_subject: subject, email_body: body, email_body_format: bodyFormat }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Reminder could not be saved.');
      const saved = data.setting as ReminderSetting;
      setBody(saved.email_body);
      setBodyFormat(saved.email_body_format);
      setDispatchedAt(saved.dispatched_at);
      setMessage(enabled ? 'One-time email reminder scheduled.' : 'Reminder announcement saved. Sending is turned off.');
    } catch (saveError) {
      setError(true);
      setMessage(saveError instanceof Error ? saveError.message : 'Reminder could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  const locked = Boolean(dispatchedAt);
  const activeChoices = choices.filter((choice) => {
    const at = scheduleDate(eventDate, choice.minutes);
    return Boolean(at && at.getTime() > Date.now());
  });
  const selectedAt = scheduleDate(eventDate, minutes);
  const isUpcoming = Boolean(selectedAt && selectedAt.getTime() > Date.now());
  const bodyText = bodyFormat === 'html' ? reminderHtmlToPlainText(body) : body;
  const canSchedule = recipientCount > 0 && activeChoices.length > 0;
  const syncReminderState = useCallback((state: { enabled: boolean; dispatchedAt: string | null }) => {
    setEnabled(state.enabled);
    setDispatchedAt(state.dispatchedAt);
  }, []);

  return <main className="mx-auto max-w-5xl space-y-5 bg-[#f5f7fa] p-4 sm:p-6 lg:p-8">
    {message && <ToastFeedback message={message} tone={error ? 'error' : 'auto'}>{error && !loading && !busy && <div className="flex flex-wrap items-center justify-between gap-3"><span>{message}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Try again</button></div>}</ToastFeedback>}
    {loading ? <div role="status" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"><span className="sr-only">Loading email reminder settings</span><div className="h-5 w-48 animate-pulse rounded bg-slate-200" /><div className="h-24 animate-pulse rounded-xl bg-slate-100" /></div> : !loadFailed ? <form onSubmit={(event) => void save(event)} className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#071b41]">Email reminder</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Send one scheduled reminder to confirmed participants who have an email address.</p></div>
          <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${locked ? 'bg-emerald-50 text-emerald-700' : enabled ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600'}`}>{locked ? `Queued once · ${manilaDateTime(new Date(dispatchedAt as string))}` : enabled ? 'Scheduled' : 'Off'}</span>
        </div>

        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-[#0b2a59] shadow-sm"><Users size={17} aria-hidden="true" /></span>
            <span><span className="block text-xs font-medium uppercase tracking-wide text-slate-500">Recipients</span><span className="block text-sm font-semibold text-[#071b41]">{recipientCount.toLocaleString()} confirmed participants with email</span></span>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-[#0b2a59] shadow-sm"><CalendarClock size={17} aria-hidden="true" /></span>
            <span><span className="block text-xs font-medium uppercase tracking-wide text-slate-500">Event date</span><span className="block text-sm font-semibold text-[#071b41]">{eventDate ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' }).format(new Date(`${eventDate}T00:00:00+08:00`)) : 'Not available'} · Manila time</span></span>
          </div>
        </div>

        {locked ? <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">This event reminder has already been queued once and cannot be edited or sent again.</div> : <>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} disabled={busy || (!enabled && (recipientCount === 0 || !activeChoices.length))} className="mt-1 h-4 w-4 accent-orange-600" />
            <span><span className="block font-semibold text-[#071b41]">Send one reminder email</span><span className="mt-1 block text-sm text-slate-600">When enabled, RaceDeck queues it once at the selected time for each confirmed participant with an email address.</span></span>
          </label>

          <fieldset className="mt-5" disabled={busy || locked}>
            <legend className="text-sm font-semibold text-slate-800">Reminder purpose</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([
                ['race_day', 'Race day', 'Share event-day instructions and schedule details.'],
                ['race_kit_claiming', 'Race kit claiming', 'Remind confirmed participants about collecting their race kit.'],
              ] as const).map(([value, title, detail]) => <label key={value} className={`rounded-xl border p-4 transition ${reminderPurpose === value ? 'border-orange-300 bg-orange-50/60' : 'border-slate-200'} cursor-pointer`}>
                <span className="flex items-start gap-3"><input type="radio" name="reminder-purpose" value={value} checked={reminderPurpose === value} onChange={() => setReminderPurpose(value)} disabled={busy} className="mt-1 h-4 w-4 accent-orange-600" /><span><span className="block font-bold text-[#071b41]">{title}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{detail}</span></span></span>
              </label>)}
            </div>
          </fieldset>

          <fieldset className="mt-5" disabled={busy || locked}>
            <legend className="text-sm font-semibold text-slate-800">When should it be sent?</legend>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {choices.map((choice) => {
                const at = scheduleDate(eventDate, choice.minutes);
                const available = Boolean(at && at.getTime() > Date.now());
                return <label key={choice.minutes} className={`rounded-xl border p-4 transition ${minutes === choice.minutes ? 'border-orange-300 bg-orange-50/60' : 'border-slate-200'} ${available ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
                  <span className="flex items-start gap-3"><input type="radio" name="reminder-time" value={choice.minutes} checked={minutes === choice.minutes} onChange={() => setMinutes(choice.minutes)} disabled={!available || busy} className="mt-1 h-4 w-4 accent-orange-600" /><span className="min-w-0"><span className="block font-bold text-[#071b41]">{choice.title}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{choice.detail}</span>{at && <span className="mt-2 block text-xs font-semibold text-slate-500">{manilaDateTime(at)} · Manila time</span>}</span></span>
                </label>;
              })}
            </div>
            {!activeChoices.length && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">The event date has passed, so this reminder can no longer be scheduled. You can still save the announcement as a draft.</p>}
            {recipientCount === 0 && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">There are no confirmed participants with an email address yet. You can save the announcement as a draft, then schedule it after eligible participants register.</p>}
            {enabled && activeChoices.length > 0 && !isUpcoming && <p role="alert" className="mt-3 text-sm text-amber-700">Choose an upcoming send time before scheduling this reminder.</p>}
          </fieldset>

          <div className="mt-5 grid gap-4">
            <label className="block text-sm font-semibold text-slate-800">Email subject<input required maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} disabled={busy || locked} className={fieldClass} placeholder={`Reminder: ${eventName}`} /></label>
            <div>
              <span className="block text-sm font-semibold text-slate-800">Announcement</span>
              <p id="announcement-format-help" className="mt-1 text-xs text-slate-500">Regular text by default. Select text and press Ctrl+B to bold.</p>
              <div
                ref={announcementEditorRef}
                role="textbox"
                aria-label="Announcement"
                aria-describedby="announcement-format-help"
                aria-multiline="true"
                contentEditable={!busy && !locked}
                suppressContentEditableWarning
                onInput={(event) => { setBody(event.currentTarget.innerHTML); setBodyFormat('html'); }}
                onPaste={(event) => {
                  event.preventDefault();
                  const pastedText = event.clipboardData.getData('text/plain');
                  document.execCommand('insertText', false, pastedText);
                }}
                className={`${fieldClass} min-h-40 whitespace-pre-wrap leading-6`}
              />
              <span className={`mt-1 block text-right text-xs font-normal ${bodyText.length > 4000 ? 'text-red-700' : 'text-slate-500'}`}>{bodyText.length}/4,000</span>
            </div>
          </div>
          <details className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[#071b41]">Preview email</summary>
            <div className="border-t border-slate-200 bg-white p-4 sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subject</p>
              <p className="mt-1 font-semibold text-[#071b41]">{subject || 'No subject entered'}</p>
              <div className="mt-4 rounded-lg border border-slate-200 p-4 text-sm leading-6 text-slate-700">
                <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: bodyFormat === 'html' ? sanitizeReminderHtml(body) : reminderTextToHtml(bodyText) }} />
                <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">Event: {eventName}<br />Date: {eventDate ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }).format(new Date(`${eventDate}T00:00:00+08:00`)) : 'Not available'} · Manila time<br />Review your RaceDeck registration for details.</p>
              </div>
            </div>
          </details>
        </>}

        <p className="mt-5 flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600"><Mail size={15} className="mt-0.5 shrink-0" aria-hidden="true" />Sent to confirmed participants with an email address through RaceDeck’s configured email provider. The email includes the event name, event date, subject, and your announcement.</p>
      </section>
      {!locked && <div className="flex justify-end border-t border-slate-200 pt-4"><button disabled={busy || (enabled && (!isUpcoming || !canSchedule)) || bodyText.length > 4000 || !bodyText.trim()} className="min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed disabled:opacity-60">{busy ? 'Saving…' : enabled ? 'Schedule reminder' : 'Save draft'}</button></div>}
    </form> : null}
    {!loading && !loadFailed && <EmailReminderDeliveryPanel eventId={params.eventId} initialData={deliveryData} scheduled={enabled} canSchedule={canSchedule} scheduleDueAt={enabled && selectedAt ? selectedAt.toISOString() : null} dispatchedAt={dispatchedAt} onReminderState={syncReminderState} />}
  </main>;
}
