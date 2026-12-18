'use client';

import { useState } from 'react';

type PreviewEvent = { id: string; name: string; event_date: string };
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
  const [kind, setKind] = useState<'registration_pending' | 'registration_confirmed'>('registration_confirmed');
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
        body: JSON.stringify({ event_id: eventId, kind, confirmation }),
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
    <p className="mt-1 max-w-3xl text-sm text-slate-600">Sends exactly one synthetic preview directly through SES to the dedicated test recipient. It bypasses the participant queue; SES account-level suppression still applies. The sample ticket QR is not valid for race-kit claiming.</p>
    {!enabled ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Test sending is disabled. Configure <code>RACEDECK_SES_TEST_SEND_ENABLED=true</code> and a dedicated <code>SES_TEST_RECIPIENT_EMAIL</code> for a controlled test environment.</p>
      : events.length === 0 ? <p className="mt-4 text-sm text-slate-600">No event is available to use for the preview.</p>
      : <div className="mt-4 grid gap-3 md:grid-cols-[minmax(200px,1fr)_minmax(200px,1fr)_minmax(210px,1fr)_auto] md:items-end">
        <label className="text-sm font-medium text-slate-700">Event
          <select value={eventId} onChange={(event) => setEventId(event.target.value)} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3">
            {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">Email preview
          <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3">
            <option value="registration_confirmed">Confirmed + sample PDF ticket</option>
            <option value="registration_pending">Pending payment</option>
          </select>
        </label>
        <div className="text-sm font-medium text-slate-700">
          <label htmlFor="ses-test-confirmation">Type <code>SEND ONE TEST EMAIL</code> to confirm</label>
          <input id="ses-test-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" spellCheck={false} aria-describedby="ses-test-confirmation-hint" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3" />
          <p id="ses-test-confirmation-hint" className={`mt-1 text-xs ${confirmation && !confirmationMatches ? 'text-red-700' : 'text-slate-500'}`}>
            {confirmation && !confirmationMatches ? 'Phrase incomplete. Include SEND at the beginning: SEND ONE TEST EMAIL.' : confirmationMatches ? 'Confirmation matches. This sends one test email to the configured recipient.' : 'Enter the exact phrase to enable the test send.'}
          </p>
        </div>
        <button type="button" disabled={busy || !eventId || !confirmationMatches} onClick={sendPreview} className="min-h-10 rounded-lg bg-[#f4510b] px-4 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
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
