'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, LoaderCircle, Send } from 'lucide-react';

export default function ContactUsForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [messageLength, setMessageLength] = useState(0);
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch('/api/support-cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          case_type: 'general_account',
          source: 'contact_us',
          subject: form.get('subject'),
          description: form.get('description'),
          email: String(form.get('email') ?? ''),
          website: String(form.get('website') ?? ''),
        }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; case_reference?: string; email_sent?: boolean };
      if (!response.ok || !body.case_reference) {
        setError(body.error ?? 'Your message could not be sent. Please try again.');
        return;
      }
      setReference(body.case_reference);
      setEmailSent(body.email_sent === true);
      setMessageLength(0);
      formElement.reset();
    } catch {
      setError('Your message could not be sent. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (reference) return <section aria-labelledby="contact-success-title" role="status" className="max-w-3xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
    <div className="flex items-start gap-4">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700"><CheckCircle2 size={24} aria-hidden="true" /></span>
      <div className="min-w-0">
        <h2 id="contact-success-title" className="text-xl font-bold text-[#071b41]">{emailSent ? 'Message sent' : 'Message received'}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">{emailSent ? 'Your message has been emailed to RaceDeck Support. Keep this reference for follow-up.' : 'Your message was saved, but the email notification could not be sent. Keep this reference for follow-up.'}</p>
      </div>
    </div>
    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Support reference</p>
        <p className="mt-1 break-all font-mono text-sm font-bold text-[#071b41]">{reference}</p>
      </div>
      <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(reference);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        } catch {
          setCopied(false);
        }
      }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">
        <Copy size={15} aria-hidden="true" />{copied ? 'Copied' : 'Copy reference'}
      </button>
    </div>
    <button type="button" onClick={() => { setReference(''); setError(''); setCopied(false); }} className="mt-6 text-sm font-bold text-orange-700 hover:text-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Send another message</button>
  </section>;

  return <form onSubmit={submit} aria-busy={busy} className="max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <div className="grid gap-5 sm:grid-cols-2">
      <div>
        <label htmlFor="contact-email" className="mb-1.5 block text-sm font-semibold text-slate-700">Email address <span className="text-orange-600" aria-hidden="true">*</span></label>
        <input id="contact-email" name="email" type="email" required maxLength={320} autoComplete="off" placeholder="you@example.com" disabled={busy} className="min-h-11 w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-50" />
        <p className="mt-1 text-xs text-slate-500">We’ll reply to this address.</p>
      </div>
      <div>
        <label htmlFor="contact-subject" className="mb-1.5 block text-sm font-semibold text-slate-700">Subject <span className="text-orange-600" aria-hidden="true">*</span></label>
        <input id="contact-subject" name="subject" required minLength={4} maxLength={160} placeholder="What do you need help with?" disabled={busy} className="min-h-11 w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-50" />
      </div>
    </div>
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor="contact-description" className="block text-sm font-semibold text-slate-700">Message <span className="text-orange-600" aria-hidden="true">*</span></label>
        <span className="text-xs tabular-nums text-slate-500">{messageLength.toLocaleString()} / 5,000</span>
      </div>
      <textarea id="contact-description" name="description" required minLength={10} maxLength={5000} rows={7} placeholder="Tell us how we can help. Please do not include passwords, card details, or one-time codes." disabled={busy} onChange={(changeEvent) => setMessageLength(changeEvent.target.value.length)} className="w-full resize-y rounded-lg border border-slate-300 px-3.5 py-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-50" />
    </div>
    <div className="hidden" aria-hidden="true"><label htmlFor="contact-website">Leave this field empty</label><input id="contact-website" name="website" tabIndex={-1} autoComplete="off" /></div>
    <p className="text-xs leading-5 text-slate-500">For event-specific decisions or details, contact the organizer through the event page. RaceDeck Support can help with platform, registration, and payment issues.</p>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-700">{error}</p>}
    <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-slate-500"><span className="text-orange-600" aria-hidden="true">*</span> Required fields</p>
      <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-orange-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-wait disabled:opacity-60">
        {busy ? <><LoaderCircle size={17} className="animate-spin" aria-hidden="true" />Sending…</> : <><Send size={16} aria-hidden="true" />Send message</>}
      </button>
    </div>
  </form>;
}
