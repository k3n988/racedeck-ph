'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { defaultEventReminderMessage, eventReminderSubject, formatEventReminderDate, hasUnsupportedReminderTemplateTokens, reminderDaysBeforeFromLeadTime } from '@/lib/email/event-reminder-template';
import { useCallback, useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { DeliveryData, EmailReminderDeliveryPanel } from './delivery-panel';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type ReminderSetting = {
  id: string;
  reminder_key: string;
  reminder_purpose: 'race_day' | 'race_kit_claiming';
  lead_time_minutes: number;
  enabled: boolean;
  email_subject?: string;
  email_body?: string;
  dispatched_at: string | null;
};
type ReminderDraft = { minutes: number; reminderPurpose: 'race_day' | 'race_kit_claiming'; scheduleEnabled: boolean; emailSubject: string; emailMessage: string; subjectEdited: boolean; messageEdited: boolean };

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
  const [previewDetails, setPreviewDetails] = useState({ venue: '', categoryName: '', gunStartTime: '', assemblyTime: '', eventUrl: '', organizerName: '' });
  const [recipientCount, setRecipientCount] = useState(0);
  const [deliveryData, setDeliveryData] = useState<DeliveryData | null>(null);
  const [minutes, setMinutes] = useState<number>(10080);
  const [reminderPurpose, setReminderPurpose] = useState<'race_day' | 'race_kit_claiming'>('race_day');
  const [enabled, setEnabled] = useState(false);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [subjectEdited, setSubjectEdited] = useState(false);
  const [messageEdited, setMessageEdited] = useState(false);
  const [dispatchedAt, setDispatchedAt] = useState<string | null>(null);
  const [savedDraft, setSavedDraft] = useState<ReminderDraft | null>(null);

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
      const details = {
        venue: typeof data.event_venue === 'string' ? data.event_venue : '',
        categoryName: typeof data.sample_category_name === 'string' ? data.sample_category_name : '',
        gunStartTime: typeof data.event_gun_start_time === 'string' ? data.event_gun_start_time : '',
        assemblyTime: typeof data.event_assembly_time === 'string' ? data.event_assembly_time : '',
        eventUrl: typeof data.event_url === 'string' ? data.event_url : '',
        organizerName: typeof data.organizer_name === 'string' ? data.organizer_name : '',
      };
      setPreviewDetails(details);
      setRecipientCount(eligibleRecipients);
      const selectedMinutes = saved?.lead_time_minutes ?? 10080;
      setMinutes(selectedMinutes);
      setReminderPurpose(saved?.reminder_purpose ?? 'race_day');
      const daysBefore = reminderDaysBeforeFromLeadTime(selectedMinutes);
      const defaultSubject = eventReminderSubject(daysBefore, name);
      const savedSubject = typeof saved?.email_subject === 'string' && saved.email_subject.trim() ? saved.email_subject : defaultSubject;
      const defaultMessage = defaultEventReminderMessage({ daysBefore, eventName: name, eventDate: formatEventReminderDate(eventDateValue), ...details });
      const hasTemplateMessage = typeof saved?.email_body === 'string' && saved.email_body.includes('{{PARTICIPANT_NAME}}') && !hasUnsupportedReminderTemplateTokens(saved.email_body);
      setEmailSubject(savedSubject);
      setEmailMessage(hasTemplateMessage ? saved.email_body as string : defaultMessage);
      setSubjectEdited(savedSubject !== defaultSubject);
      setMessageEdited(hasTemplateMessage && saved?.email_body !== defaultMessage);
      const savedSendAt = saved ? scheduleDate(eventDateValue, saved.lead_time_minutes) : null;
      const isScheduled = Boolean(saved?.enabled && savedSendAt && savedSendAt.getTime() > Date.now());
      setEnabled(isScheduled);
      setScheduleEnabled(isScheduled);
      setSavedDraft({ minutes: selectedMinutes, reminderPurpose: saved?.reminder_purpose ?? 'race_day', scheduleEnabled: isScheduled, emailSubject: savedSubject, emailMessage: hasTemplateMessage ? saved.email_body as string : defaultMessage, subjectEdited: savedSubject !== defaultSubject, messageEdited: hasTemplateMessage && saved?.email_body !== defaultMessage });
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

  const currentDraft: ReminderDraft = { minutes, reminderPurpose, scheduleEnabled, emailSubject, emailMessage, subjectEdited, messageEdited };
  const isDirty = savedDraft !== null && JSON.stringify(currentDraft) !== JSON.stringify(savedDraft);
  const unsavedGuard = useUnsavedChangesGuard({
    isDirty,
    isSaving: busy,
    saveChanges: () => save(scheduleEnabled),
    discardChanges: () => {
      if (!savedDraft) return;
      setMinutes(savedDraft.minutes); setReminderPurpose(savedDraft.reminderPurpose); setScheduleEnabled(savedDraft.scheduleEnabled);
      setEmailSubject(savedDraft.emailSubject); setEmailMessage(savedDraft.emailMessage);
      setSubjectEdited(savedDraft.subjectEdited); setMessageEdited(savedDraft.messageEdited);
      setError(false); setMessage('');
    },
  });

  function selectReminderTime(nextMinutes: number) {
    const nextDaysBefore = reminderDaysBeforeFromLeadTime(nextMinutes);
    if (!subjectEdited) setEmailSubject(eventReminderSubject(nextDaysBefore, eventName));
    if (!messageEdited) setEmailMessage(defaultEventReminderMessage({ daysBefore: nextDaysBefore, eventName, eventDate: formatEventReminderDate(eventDate), ...previewDetails }));
    setMinutes(nextMinutes);
  }

  async function save(scheduleReminder: boolean): Promise<boolean> {
    if (busy) return false;
    if (!emailSubject.trim() || !emailMessage.trim()) {
      setError(true);
      setMessage('Enter an email subject and message before saving.');
      return false;
    }
    const requestedSendAt = scheduleDate(eventDate, minutes);
    if (scheduleReminder && (!requestedSendAt || requestedSendAt.getTime() <= Date.now())) {
      setError(true);
      setMessage('Choose an upcoming send time before scheduling this reminder.');
      return false;
    }
    setBusy(true);
    setError(false);
    setMessage('');
    try {
      const response = await fetch(`/api/organizer/events/${params.eventId}/email-reminders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lead_time_minutes: minutes, reminder_purpose: reminderPurpose, enabled: scheduleReminder, email_subject: emailSubject, email_body: emailMessage }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Reminder could not be saved.');
      const saved = data.setting as ReminderSetting;
      setEnabled(saved.enabled);
      setScheduleEnabled(saved.enabled);
      setDispatchedAt(saved.dispatched_at);
      setMessage(scheduleReminder ? 'One-time email reminder scheduled.' : 'Reminder settings saved as a draft.');
      setSavedDraft({ ...currentDraft, scheduleEnabled: saved.enabled });
      return true;
    } catch (saveError) {
      setError(true);
      setMessage(saveError instanceof Error ? saveError.message : 'Reminder could not be saved.');
      return false;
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
  const canSchedule = activeChoices.length > 0;
  const syncReminderState = useCallback((state: { enabled: boolean; dispatchedAt: string | null }) => {
    setEnabled(state.enabled);
    setScheduleEnabled(state.enabled);
    setDispatchedAt(state.dispatchedAt);
    setSavedDraft((current) => current ? { ...current, scheduleEnabled: state.enabled } : current);
  }, []);

  return <main className="mx-auto max-w-5xl space-y-5 bg-[#f5f7fa] p-4 sm:p-6 lg:p-8">
    {message && <ToastFeedback message={message} tone={error ? 'error' : 'auto'}>{error && !loading && !busy && <div className="flex flex-wrap items-center justify-between gap-3"><span>{message}</span><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline underline-offset-2">Try again</button></div>}</ToastFeedback>}
    {loading ? <div role="status" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"><span className="sr-only">Loading email reminder settings</span><div className="h-5 w-48 animate-pulse rounded bg-slate-200" /><div className="h-24 animate-pulse rounded-xl bg-slate-100" /></div> : !loadFailed ? <form onSubmit={(event) => { event.preventDefault(); void save(scheduleEnabled); }} className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#071b41]">Email reminder</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">The email stays as a draft until you turn the reminder on and save it. Then it is scheduled once for confirmed participants with an email address.</p></div>
          <div className="flex flex-wrap items-center gap-2">
            {!locked && <button type="button" role="switch" aria-checked={scheduleEnabled} aria-label="Schedule one-time reminder" disabled={busy} onClick={() => setScheduleEnabled((current) => !current)} className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-wait disabled:opacity-50 ${scheduleEnabled ? 'border-orange-300 bg-orange-50 text-orange-900' : 'border-slate-300 bg-white text-slate-700'}`}>
              <span aria-hidden="true" className={`relative h-5 w-9 rounded-full transition ${scheduleEnabled ? 'bg-orange-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${scheduleEnabled ? 'left-[18px]' : 'left-0.5'}`} /></span>
              {scheduleEnabled ? 'Reminder on' : 'Reminder off'}
            </button>}
            <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${locked ? 'bg-emerald-50 text-emerald-700' : enabled ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600'}`}>{locked ? `Queued once · ${manilaDateTime(new Date(dispatchedAt as string))}` : enabled ? 'Scheduled' : 'Draft'}</span>
          </div>
        </div>

        {locked ? <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">This event reminder has already been queued once and cannot be edited or sent again.</div> : <>
          <fieldset className="mt-5" disabled={busy || locked}>
            <legend className="text-sm font-semibold text-slate-800">When should it be sent?</legend>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {choices.map((choice) => {
                const at = scheduleDate(eventDate, choice.minutes);
                const available = Boolean(at && at.getTime() > Date.now());
                return <label key={choice.minutes} className={`rounded-xl border p-4 transition ${minutes === choice.minutes ? 'border-orange-300 bg-orange-50/60' : 'border-slate-200'} ${available ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
                  <span className="flex items-start gap-3"><input type="radio" name="reminder-time" value={choice.minutes} checked={minutes === choice.minutes} onChange={() => selectReminderTime(choice.minutes)} disabled={!available || busy} className="mt-1 h-4 w-4 accent-orange-600" /><span className="min-w-0"><span className="block font-bold text-[#071b41]">{choice.title}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{choice.detail}</span>{at && <span className="mt-2 block text-xs font-semibold text-slate-500">{manilaDateTime(at)} · Manila time</span>}</span></span>
                </label>;
              })}
            </div>
            {!activeChoices.length && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">The event date has passed, so this reminder can no longer be scheduled. You can still save the reminder settings as a draft.</p>}
            {recipientCount === 0 && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">There are no confirmed participants with an email address yet. You can still schedule this reminder; eligible participants registered before the send time will receive it.</p>}
            {scheduleEnabled && activeChoices.length > 0 && !isUpcoming && <p role="alert" className="mt-3 text-sm text-amber-700">Choose an upcoming send time before scheduling this reminder.</p>}
          </fieldset>

          <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div><h3 className="font-bold text-[#071b41]">Email subject and message</h3><p className="mt-1 text-xs leading-5 text-slate-600">Default content follows the reminder preview. Event details are filled in for this event. The participant name is personalized when each email is sent.</p></div>
            <label className="block text-sm font-semibold text-slate-800">Subject<input value={emailSubject} maxLength={200} onChange={(event) => { setEmailSubject(event.target.value); setSubjectEdited(true); }} className={fieldClass} /></label>
            <label className="block text-sm font-semibold text-slate-800">Message<textarea value={emailMessage} maxLength={4000} rows={16} onChange={(event) => { setEmailMessage(event.target.value); setMessageEdited(true); }} className={`${fieldClass} resize-y leading-6`} /><span className={`mt-1 block text-right text-xs font-normal ${emailMessage.length > 4000 ? 'text-red-700' : 'text-slate-500'}`}>{emailMessage.length}/4,000</span><span className="mt-1 block text-xs font-normal text-slate-500">Use {'{{PARTICIPANT_NAME}}'} where you want the participant’s name to appear.</span></label>
          </div>

        </>}

        <p className="mt-5 flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600"><Mail size={15} className="mt-0.5 shrink-0" aria-hidden="true" />Sent to confirmed participants with an email address through RaceDeck’s configured email provider. The reminder includes the participant greeting, event details, race-day preparation note, and event link.</p>
      </section>
      {!locked && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4"><p className="text-xs leading-5 text-slate-500">{scheduleEnabled ? 'Turning this on does not send immediately. Save to keep this email draft and schedule its one-time delivery.' : enabled ? 'Saving with the reminder off will cancel its schedule and keep this draft.' : 'This draft will not be sent unless you turn the reminder on and save it.'}</p><button type="submit" disabled={busy || (scheduleEnabled && (!isUpcoming || !canSchedule))} className="min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed disabled:opacity-60">{busy ? 'Saving…' : scheduleEnabled ? enabled ? 'Save schedule changes' : 'Save and schedule reminder' : enabled ? 'Turn off and save draft' : 'Save draft'}</button></div>}
    </form> : null}
    {!loading && !loadFailed && <EmailReminderDeliveryPanel eventId={params.eventId} initialData={deliveryData} scheduled={enabled} canSchedule={canSchedule} scheduleDueAt={enabled && selectedAt ? selectedAt.toISOString() : null} dispatchedAt={dispatchedAt} onReminderState={syncReminderState} />}
    {unsavedGuard.dialog}
  </main>;
}
