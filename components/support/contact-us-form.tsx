'use client';

import { useState, type FormEvent } from 'react';

const topics = [
  ['general_account', 'General RaceDeck question'],
  ['registration', 'Registration'],
  ['payment', 'Payment'],
  ['refund', 'Refund'],
  ['race_kit', 'Race kit'],
  ['event', 'Event'],
  ['privacy', 'Privacy or data request'],
] as const;

type Topic = typeof topics[number][0];

export default function ContactUsForm({ email, organizer }: { email: string; organizer: boolean }) {
  const [topic, setTopic] = useState<Topic>('general_account');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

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
          case_type: topic === 'privacy' ? 'general_account' : form.get('case_type'),
          subject: topic === 'privacy' ? `[Privacy request] ${String(form.get('subject') ?? '')}` : form.get('subject'),
          description: form.get('description'),
          email: String(form.get('email') ?? ''),
          registration_number: String(form.get('registration_number') ?? ''),
          website: String(form.get('website') ?? ''),
        }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; case_reference?: string };
      if (!response.ok || !body.case_reference) {
        setError(body.error ?? 'Your message could not be sent. Please try again.');
        return;
      }
      setReference(body.case_reference);
      formElement.reset();
      setTopic('general_account');
    } catch {
      setError('Your message could not be sent. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (reference) return <section role="status" className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
    <h2 className="text-lg font-bold text-[#071b41]">Message sent</h2>
    <p className="mt-2 text-sm leading-6 text-slate-600">RaceDeck Support received your message. Keep this reference for follow-up.</p>
    <p className="mt-3 inline-flex rounded-lg bg-emerald-50 px-3 py-2 font-mono text-sm font-bold text-emerald-800">{reference}</p>
    <button type="button" onClick={() => setReference('')} className="mt-5 block text-sm font-bold text-orange-700 hover:text-orange-800">Send another message</button>
  </section>;

  const needsRegistration = !organizer && topic !== 'general_account' && topic !== 'privacy';
  return <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <div className="grid gap-4 sm:grid-cols-2">
      {!organizer && <div className={needsRegistration ? '' : 'sm:col-span-2'}>
        <label htmlFor="contact-email" className="mb-1.5 block text-sm font-semibold text-slate-700">Your email</label>
        <input id="contact-email" name="email" type="email" required defaultValue={email} maxLength={320} autoComplete="email" className="min-h-11 w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
      </div>}
      <div className={!organizer && needsRegistration ? '' : 'sm:col-span-2'}>
        <label htmlFor="contact-topic" className="mb-1.5 block text-sm font-semibold text-slate-700">How can we help?</label>
        <select id="contact-topic" name="case_type" value={topic} onChange={(event) => setTopic(event.target.value as Topic)} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100">
          {topics.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {needsRegistration && <div className="sm:col-span-2">
        <label htmlFor="contact-registration" className="mb-1.5 block text-sm font-semibold text-slate-700">Registration number</label>
        <input id="contact-registration" name="registration_number" required={needsRegistration} maxLength={80} placeholder="REG-2026-123456" className="min-h-11 w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
        <p className="mt-1 text-xs text-slate-500">Use the email address from that registration so we can find the right event record.</p>
      </div>}
    </div>
    <div>
      <label htmlFor="contact-subject" className="mb-1.5 block text-sm font-semibold text-slate-700">Subject</label>
      <input id="contact-subject" name="subject" required minLength={4} maxLength={160} placeholder="What do you need help with?" className="min-h-11 w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
    </div>
    <div>
      <label htmlFor="contact-description" className="mb-1.5 block text-sm font-semibold text-slate-700">Message</label>
      <textarea id="contact-description" name="description" required minLength={10} maxLength={5000} rows={6} placeholder="Tell us how we can help. Please do not include passwords, card details, or one-time codes." className="w-full resize-y rounded-lg border border-slate-300 px-3.5 py-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
    </div>
    <div className="hidden" aria-hidden="true"><label htmlFor="contact-website">Leave this field empty</label><input id="contact-website" name="website" tabIndex={-1} autoComplete="off" /></div>
    <p className="text-xs leading-5 text-slate-500">For event-specific decisions or details, contact the organizer through the event page. RaceDeck Support can help with platform, registration, and payment issues.</p>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-orange-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-wait disabled:opacity-60">{busy ? 'Sending…' : 'Send message'}</button>
  </form>;
}
