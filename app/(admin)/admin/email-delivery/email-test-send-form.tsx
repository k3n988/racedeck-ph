'use client';

import { useState } from 'react';

type PreviewReminder = { id: string; label: string };
type PreviewEvent = { id: string; name: string; event_date: string; reminders: PreviewReminder[] };
type PreviewKind = 'registration_pending' | 'registration_confirmed' | 'reminder' | 'certificate';
type SesDiagnostic = {
  awsRequestId: string | null;
  principal: string | null;
  action: string | null;
  resource: string | null;
  runtimeRegion: string | null;
  runtimeSender: string | null;
  runtimeConfigurationSet: string | null;
  runtimeCredentialSource: string;
};

export default function EmailTestSendForm({ enabled, events }: { enabled: boolean; events: PreviewEvent[] }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? '');
  const [kind, setKind] = useState<PreviewKind>('registration_confirmed');
  const [reminderId, setReminderId] = useState(events[0]?.reminders[0]?.id ?? '');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string; diagnostic?: SesDiagnostic | null } | null>(null);
  const confirmationMatches = confirmation.trim() === 'SEND ONE TEST EMAIL';

  async function sendPreview() {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/email-delivery/test-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_id: eventId, kind, reminder_id: kind === 'reminder' ? reminderId : undefined, confirmation }),
      });
      const result = await response.json() as { error?: string; sent?: boolean; recipient?: string; message_id?: string; diagnostic?: SesDiagnostic | null };
      if (!response.ok || !result.sent) {
        const failure = new Error(result.error ?? 'Test email was not sent.') as Error & { diagnostic?: SesDiagnostic | null };
        failure.diagnostic = result.diagnostic;
        throw failure;
      }
      setFeedback({ error: false, text: `One test email was sent to ${result.recipient}. SES message ID: ${result.message_id}` });
      setConfirmation('');
    } catch (error) {
      const failure = error instanceof Error ? error as Error & { diagnostic?: SesDiagnostic | null } : null;
      setFeedback({ error: true, text: failure?.message ?? 'Test email was not sent.', diagnostic: failure?.diagnostic });
    } finally {
      setBusy(false);
    }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-base font-bold text-slate-900">Send a test email</h2>
    {!enabled ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Test sending is disabled. Configure <code>RACEDECK_SES_TEST_SEND_ENABLED=true</code> and a dedicated <code>SES_TEST_RECIPIENT_EMAIL</code> for a controlled test environment.</p>
      : events.length === 0 ? <p className="mt-4 text-sm text-slate-600">No event is available to use for the preview.</p>
      : <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(170px,1fr)_minmax(190px,1.15fr)_minmax(190px,1fr)_minmax(210px,1fr)_auto] xl:items-end">
        <label className="text-sm font-medium text-slate-700">Event
          <select value={eventId} onChange={(event) => {
            const nextEvent = events.find((item) => item.id === event.target.value);
            setEventId(event.target.value);
            setReminderId(nextEvent?.reminders[0]?.id ?? '');
          }} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3">
            {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">Email type
          <select value={kind} onChange={(event) => setKind(event.target.value as PreviewKind)} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3">
            <option value="registration_confirmed">Registration confirmation + sample PDF ticket</option>
            <option value="reminder">Organizer reminder (send one test)</option>
            <option value="certificate">E-certificate + sample PDF</option>
          </select>
        </label>
        {kind === 'reminder' && <label className="text-sm font-medium text-slate-700">Organizer reminder
          <select value={reminderId} onChange={(event) => setReminderId(event.target.value)} disabled={events.find((item) => item.id === eventId)?.reminders.length === 0} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 disabled:bg-slate-100">
            {(events.find((item) => item.id === eventId)?.reminders ?? []).map((reminder) => <option key={reminder.id} value={reminder.id}>{reminder.label}</option>)}
            {(events.find((item) => item.id === eventId)?.reminders.length ?? 0) === 0 && <option value="">No configured reminders</option>}
          </select>
          {(events.find((item) => item.id === eventId)?.reminders.length ?? 0) === 0 && <span className="mt-1 block text-xs text-slate-500">No organizer-configured reminders are available for this event.</span>}
        </label>}
        <div className="text-sm font-medium text-slate-700">
          <label htmlFor="ses-test-confirmation">Type <code>SEND ONE TEST EMAIL</code> to confirm</label>
          <input id="ses-test-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" spellCheck={false} aria-describedby={confirmation ? 'ses-test-confirmation-hint' : undefined} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3" />
          {confirmation && <p id="ses-test-confirmation-hint" className={`mt-1 text-xs ${confirmationMatches ? 'text-slate-500' : 'text-red-700'}`}>
            {confirmationMatches ? 'Confirmation matches. This sends one test email to the configured recipient.' : 'Phrase incomplete. Include SEND at the beginning: SEND ONE TEST EMAIL.'}
          </p>}
        </div>
        <button type="button" disabled={busy || !eventId || (kind === 'reminder' && !reminderId) || !confirmationMatches} onClick={sendPreview} className="min-h-10 rounded-lg bg-[#f4510b] px-4 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Sending…' : 'Send one test'}
        </button>
      </div>}
    {feedback && <div role={feedback.error ? 'alert' : 'status'} className={`mt-4 rounded-lg p-3 text-sm ${feedback.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-900'}`}>
      <p>{feedback.text}</p>
      {feedback.diagnostic && <dl className="mt-2 grid gap-x-3 gap-y-1 break-all font-mono text-xs sm:grid-cols-[auto_1fr]">
        {feedback.diagnostic.principal && <><dt>Principal</dt><dd>{feedback.diagnostic.principal}</dd></>}
        {feedback.diagnostic.action && <><dt>Denied action</dt><dd>{feedback.diagnostic.action}</dd></>}
        {feedback.diagnostic.resource && <><dt>Denied resource</dt><dd>{feedback.diagnostic.resource}</dd></>}
        {feedback.diagnostic.awsRequestId && <><dt>AWS request ID</dt><dd>{feedback.diagnostic.awsRequestId}</dd></>}
        {feedback.diagnostic.runtimeRegion && <><dt>Runtime region</dt><dd>{feedback.diagnostic.runtimeRegion}</dd></>}
        {feedback.diagnostic.runtimeSender && <><dt>Runtime sender</dt><dd>{feedback.diagnostic.runtimeSender}</dd></>}
        {feedback.diagnostic.runtimeConfigurationSet && <><dt>Runtime configuration set</dt><dd>{feedback.diagnostic.runtimeConfigurationSet}</dd></>}
        <dt>Credential source</dt><dd>{feedback.diagnostic.runtimeCredentialSource}</dd>
      </dl>}
    </div>}
  </section>;
}
