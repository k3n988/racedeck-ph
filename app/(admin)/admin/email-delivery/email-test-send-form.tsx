'use client';

import { useEffect, useState } from 'react';

type PreviewEvent = { id: string; name: string; event_date: string };
type PreviewKind = 'registration_pending' | 'registration_confirmed' | 'reminder' | 'certificate_default' | 'certificate_custom';
type ReminderPreview = { from: string; subject: string; text: string; contentType: 'text/plain' };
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

const sampleParticipants = ['Alex Runner', 'Jordan Reyes', 'Sam Santos'];
const fieldClass = 'mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

export default function EmailTestSendForm({ enabled, events }: { enabled: boolean; events: PreviewEvent[] }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? '');
  const [kind, setKind] = useState<PreviewKind>('registration_confirmed');
  const [reminderDaysBefore, setReminderDaysBefore] = useState(7);
  const [participantName, setParticipantName] = useState(sampleParticipants[0]);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<ReminderPreview | null>(null);
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [deliveryStatus, setDeliveryStatus] = useState('');
  const [feedback, setFeedback] = useState<{ error: boolean; text: string; diagnostic?: SesDiagnostic | null } | null>(null);
  const confirmationMatches = confirmation.trim() === 'SEND ONE TEST EMAIL';

  useEffect(() => {
    if (!feedback || feedback.error) return;
    const timeout = window.setTimeout(() => setFeedback(null), 70000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  useEffect(() => {
    if (kind !== 'reminder' || !eventId || !participantName.trim()) {
      setPreview(null);
      setPreviewState('idle');
      return;
    }
    const controller = new AbortController();
    setPreviewState('loading');
    void fetch(`/api/admin/email-delivery/reminder-preview?${new URLSearchParams({ event_id: eventId, days_before: String(reminderDaysBefore), participant_name: participantName.trim() })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as ReminderPreview & { error?: string };
        if (!response.ok) throw new Error(result.error ?? 'Reminder preview could not be loaded.');
        setPreview(result);
        setPreviewState('idle');
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        setPreview(null);
        setPreviewState('error');
      });
    return () => controller.abort();
  }, [eventId, kind, participantName, reminderDaysBefore]);

  async function watchDelivery(emailMessageId: string) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => window.setTimeout(resolve, 5000));
      try {
        const response = await fetch(`/api/admin/email-delivery/test-send?email_message_id=${encodeURIComponent(emailMessageId)}`, { cache: 'no-store' });
        const result = await response.json() as { status?: string; delivered_at?: string | null; failure_reason?: string | null; error?: string };
        if (!response.ok) throw new Error(result.error ?? 'Delivery status could not be loaded.');
        const status = result.status ?? 'accepted';
        setDeliveryStatus(status === 'delivered'
          ? `Delivered by the recipient mail server${result.delivered_at ? ` at ${new Date(result.delivered_at).toLocaleString()}` : ''}.`
          : status === 'accepted'
            ? 'Accepted by Amazon SES; waiting for delivery feedback.'
            : `Delivery status: ${status.replaceAll('_', ' ')}${result.failure_reason ? ` — ${result.failure_reason}` : ''}.`);
        if (status !== 'accepted' && status !== 'sending' && status !== 'queued') return;
      } catch {
        setDeliveryStatus('SES accepted the email; delivery feedback is not available yet.');
        return;
      }
    }
    setDeliveryStatus('SES accepted the email; delivery confirmation is still pending.');
  }

  async function sendPreview() {
    setBusy(true);
    setDeliveryStatus('');
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/email-delivery/test-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId, kind,
          reminder_days_before: kind === 'reminder' ? reminderDaysBefore : undefined,
          sample_participant_name: kind === 'reminder' ? participantName.trim() : undefined,
          confirmation,
        }),
      });
      const result = await response.json() as { error?: string; sent?: boolean; message_id?: string; email_message_id?: string | null; diagnostic?: SesDiagnostic | null };
      if (!response.ok || !result.sent) {
        const failure = new Error(result.error ?? 'Test email was not sent.') as Error & { diagnostic?: SesDiagnostic | null };
        failure.diagnostic = result.diagnostic;
        throw failure;
      }
      setFeedback({ error: false, text: 'Amazon SES accepted the test email for the configured test inbox.' });
      setDeliveryStatus('Accepted by Amazon SES; waiting for delivery feedback.');
      if (kind === 'reminder' && result.email_message_id) void watchDelivery(result.email_message_id);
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
    {!enabled ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Test sending is disabled. Configure <code>RACEDECK_SES_TEST_SEND_ENABLED=true</code>, Amazon SES, and a dedicated <code>SES_TEST_RECIPIENT_EMAIL</code> inbox for this environment.</p>
      : events.length === 0 ? <p className="mt-4 text-sm text-slate-600">No event is available to use for the preview.</p>
        : <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 xl:items-end">
          <label className="min-w-0 text-sm font-medium text-slate-700">Event
            <select value={eventId} onChange={(event) => setEventId(event.target.value)} className={fieldClass}>
              {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium text-slate-700">Email type
            <select value={kind} onChange={(event) => setKind(event.target.value as PreviewKind)} className={fieldClass}>
              <option value="registration_pending">Registration confirmation (pending payment)</option>
              <option value="registration_confirmed">Registration confirmed + ticket</option>
              <option value="reminder">Event reminder</option>
              <option value="certificate_default">E-certificate — default design + sample PDF</option>
              <option value="certificate_custom">E-certificate — custom upload + sample PDF</option>
            </select>
          </label>
          {kind === 'reminder' && <>
            <label className="min-w-0 text-sm font-medium text-slate-700">Reminder type
              <select value={reminderDaysBefore} onChange={(event) => setReminderDaysBefore(Number(event.target.value))} className={fieldClass}>
                <option value={7}>7 days before event</option>
                <option value={3}>3 days before event</option>
                <option value={1}>1 day before event</option>
              </select>
            </label>
            <label className="min-w-0 text-sm font-medium text-slate-700">Sample participant
              <select value={participantName} onChange={(event) => setParticipantName(event.target.value)} className={fieldClass}>
                {sampleParticipants.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          </>}
          <label className="min-w-0 text-sm font-medium text-slate-700">Type <code>SEND ONE TEST EMAIL</code> to confirm
            <input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" spellCheck={false} className={fieldClass} />
          </label>
          <button type="button" disabled={busy || !eventId || !confirmationMatches || (kind === 'reminder' && (!preview || previewState !== 'idle'))} onClick={sendPreview} className="min-h-10 w-full min-w-0 rounded-lg bg-[#f4510b] px-4 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? 'Sending…' : 'Send one test'}
          </button>
          {kind === 'reminder' && <div className="sm:col-span-2 xl:col-span-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual event reminder preview · text/plain</p>
              {previewState === 'loading' ? <p role="status" className="mt-2 text-sm text-slate-500">Rendering the saved reminder…</p>
                : previewState === 'error' ? <p role="alert" className="mt-2 text-sm text-red-700">Could not render the reminder preview.</p>
                  : preview && <>
                    <p className="mt-3 text-xs font-semibold text-slate-500">From</p>
                    <p className="mt-1 text-sm text-slate-900">{preview.from}</p>
                    <p className="mt-3 text-xs font-semibold text-slate-500">Subject</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{preview.subject}</p>
                    <p className="mt-3 text-xs font-semibold text-slate-500">Plain-text message</p>
                    <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 font-sans text-sm leading-6 text-slate-700">{preview.text}</pre>
                  </>}
              <p className="mt-3 text-xs leading-5 text-slate-500">The test goes only to the server-configured test inbox. Participant records and reminder schedules are not changed.</p>
            </div>
          </div>}
        </div>}
    {feedback && <div role={feedback.error ? 'alert' : 'status'} className={`fixed right-4 top-4 z-50 w-[min(28rem,calc(100vw-2rem))] rounded-lg border p-3 pr-10 text-sm shadow-lg ${feedback.error ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
      <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss notification" className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded text-lg leading-none opacity-70 hover:bg-black/5 hover:opacity-100">×</button>
      <p>{feedback.text}</p>
      {deliveryStatus && <p className="mt-1 font-semibold">{deliveryStatus}</p>}
      {feedback.diagnostic && <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-semibold">Technical details</summary>
        <dl className="mt-2 grid gap-x-3 gap-y-1 break-all font-mono sm:grid-cols-[auto_1fr]">
          {feedback.diagnostic.principal && <><dt>Principal</dt><dd>{feedback.diagnostic.principal}</dd></>}
          {feedback.diagnostic.action && <><dt>Denied action</dt><dd>{feedback.diagnostic.action}</dd></>}
          {feedback.diagnostic.resource && <><dt>Denied resource</dt><dd>{feedback.diagnostic.resource}</dd></>}
          {feedback.diagnostic.awsRequestId && <><dt>AWS request ID</dt><dd>{feedback.diagnostic.awsRequestId}</dd></>}
          {feedback.diagnostic.runtimeRegion && <><dt>Runtime region</dt><dd>{feedback.diagnostic.runtimeRegion}</dd></>}
          {feedback.diagnostic.runtimeSender && <><dt>Runtime sender</dt><dd>{feedback.diagnostic.runtimeSender}</dd></>}
          {feedback.diagnostic.runtimeConfigurationSet && <><dt>Runtime configuration set</dt><dd>{feedback.diagnostic.runtimeConfigurationSet}</dd></>}
          <dt>Credential source</dt><dd>{feedback.diagnostic.runtimeCredentialSource}</dd>
        </dl>
      </details>}
    </div>}
  </section>;
}
