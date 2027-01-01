'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ToastFeedback } from '@/components/toast-feedback';

type SetupResponse = { email?: string; accountSetupRequired?: boolean; error?: string };

export default function StaffInviteAccountSetupPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/staff-invite/setup', { cache: 'no-store' }).then(async (response) => {
      const body = await response.json().catch(() => ({})) as SetupResponse;
      if (!active) return;
      if (!response.ok || !body.accountSetupRequired || !body.email) {
        setError(body.error ?? 'Open the latest staff invitation email to set up your account.');
        return;
      }
      setEmail(body.email);
    }).catch(() => {
      if (active) setError('We could not verify this invitation. Open the latest link from your email and try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => window.location.assign('/login?staff=activated'), 900);
    return () => window.clearTimeout(timer);
  }, [success]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !email) return;
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/auth/staff-invite/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, confirm_password: confirmation }),
      });
      const body = await response.json().catch(() => ({})) as SetupResponse;
      if (!response.ok) {
        setError(body.error ?? 'Your account could not be set up. Try again or request a new invitation.');
        return;
      }
      setPassword('');
      setConfirmation('');
      setSuccess(true);
    } catch {
      setError('We could not reach RaceDeck. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const checks = [
    ['At least 8 characters', password.length >= 8],
    ['At least one letter', /[a-z]/i.test(password)],
    ['At least one number', /[0-9]/.test(password)],
    ['At least one special character', /[^A-Za-z0-9\s]/.test(password)],
  ] as const;

  return <main className="flex min-h-screen items-center justify-center bg-[#f7f8fb] px-4 py-10 text-slate-900 sm:px-6">
    <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-bold uppercase tracking-[0.16em] text-orange-600">RaceDeck PH</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#071b41]">Set up your staff account</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">Create a password for your RaceDeck login. The person who invited you will never see your password.</p>
      {loading ? <p role="status" className="mt-6 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">Verifying your invitation…</p> : success ? <ToastFeedback message="Your password is set. Redirecting you to login…" tone="success" /> : error ? <div className="mt-5 space-y-3"><ToastFeedback message={error} tone="error" /><Link href="/login" className="inline-flex min-h-10 items-center font-semibold text-orange-700 underline-offset-4 hover:underline">Go to login</Link></div> : <form onSubmit={submit} className="mt-6 space-y-4">
        <label htmlFor="staff-setup-email" className="block text-sm font-semibold text-slate-700">Email address
          <input id="staff-setup-email" type="email" value={email} readOnly autoComplete="username" className="mt-1.5 w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700" />
        </label>
        <label htmlFor="staff-setup-password" className="block text-sm font-semibold text-slate-700">Password
          <input id="staff-setup-password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
        </label>
        <ul aria-label="Password requirements" className="grid grid-cols-2 gap-1 text-xs text-slate-600">{checks.map(([label, valid]) => <li key={label} className={valid ? 'text-emerald-700' : ''}>{valid ? '✓' : '○'} {label}</li>)}</ul>
        <label htmlFor="staff-setup-confirm-password" className="block text-sm font-semibold text-slate-700">Re-enter password
          <input id="staff-setup-confirm-password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
        </label>
        {error && <ToastFeedback message={error} tone="error" />}
        <button type="submit" disabled={busy || !password || password !== confirmation || checks.some(([, valid]) => !valid)} className="w-full rounded-lg bg-orange-600 px-4 py-3 font-bold text-white transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60">{busy ? 'Setting up account…' : 'Set password and continue to login'}</button>
      </form>}
      <p className="mt-5 border-t border-slate-100 pt-4 text-center text-xs leading-5 text-slate-500">Already have a RaceDeck password? <Link href="/login" className="font-semibold text-orange-700 underline-offset-4 hover:underline">Go to login</Link>.</p>
    </section>
  </main>;
}
