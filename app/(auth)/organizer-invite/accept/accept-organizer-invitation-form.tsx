'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Circle, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

type FormField = 'password' | 'confirm_password' | 'email' | null;

export type OrganizerInviteCredentials = { tokenHash: string; accessToken: string; type: string };

export function consumeOrganizerInviteCredentialsFromUrl(): OrganizerInviteCredentials | null {
  if (typeof window === 'undefined') return null;
  const currentUrl = new URL(window.location.href);
  const tokenHash = currentUrl.searchParams.get('token_hash') ?? '';
  const accessToken = new URLSearchParams(currentUrl.hash.slice(1)).get('access_token') ?? '';
  const type = currentUrl.searchParams.get('type')
    ?? new URLSearchParams(currentUrl.hash.slice(1)).get('type')
    ?? '';
  if (tokenHash || accessToken) {
    currentUrl.searchParams.delete('token_hash');
    currentUrl.searchParams.delete('type');
    // The default Supabase invite template redirects access/refresh tokens in
    // the fragment. Remove the entire fragment before the page makes requests.
    currentUrl.hash = '';
    window.history.replaceState(window.history.state, '', `${currentUrl.pathname}${currentUrl.search}`);
    return { tokenHash, accessToken, type };
  }
  return null;
}

export default function AcceptOrganizerInvitationForm() {
  const searchParams = useSearchParams();
  const [tokenHash, setTokenHash] = useState(searchParams.get('token_hash') ?? '');
  const [accessToken, setAccessToken] = useState('');
  const [invitationType, setInvitationType] = useState(searchParams.get('type') ?? '');
  const [email] = useState((searchParams.get('email') ?? '').trim().toLowerCase());
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<FormField>(null);
  const [success, setSuccess] = useState(false);
  const passwordChecks = [
    { label: 'At least 8 characters', valid: password.length >= 8 },
    { label: 'At least one letter', valid: /[a-z]/i.test(password) },
    { label: 'At least one number', valid: /[0-9]/.test(password) },
    { label: 'At least one special character', valid: /[^A-Za-z0-9\s]/.test(password) },
  ];
  const passwordMeetsRequirements = passwordChecks.every((check) => check.valid);

  useEffect(() => {
    // Keep the one-time credential in component memory only. Repeating this
    // immediately before fetch also covers browsers that restore the URL.
    const credentials = consumeOrganizerInviteCredentialsFromUrl();
    if (credentials) {
      setTokenHash((current) => current || credentials.tokenHash);
      setAccessToken(credentials.accessToken);
      setInvitationType(credentials.type);
    }
  }, []);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => window.location.assign('/login?invite=activated'), 1800);
    return () => window.clearTimeout(timer);
  }, [success]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const credentialsFromUrl = consumeOrganizerInviteCredentialsFromUrl();
    const submittedTokenHash = tokenHash || credentialsFromUrl?.tokenHash || '';
    const submittedAccessToken = accessToken || credentialsFromUrl?.accessToken || '';
    const submittedType = credentialsFromUrl?.type || invitationType;
    setError('');
    setErrorField(null);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('The invitation email is missing or invalid. Open the latest invitation link or ask for a resend.');
      setErrorField('email');
      return;
    }
    if ((!submittedTokenHash && !submittedAccessToken) || !['invite', 'magiclink'].includes(submittedType)) {
      setError('This invitation link is incomplete or invalid. Ask a RaceDeck administrator to resend it.');
      return;
    }
    if (!passwordMeetsRequirements) {
      setError('Meet all password requirements shown below.');
      setErrorField('password');
      return;
    }
    if (password !== confirmation) {
      setError('Passwords do not match.');
      setErrorField('confirm_password');
      return;
    }
    if (!acceptTerms) {
      setError('Please review and accept the Terms of Service to activate your organizer account.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/organizer-invite/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, ...(submittedTokenHash ? { token_hash: submittedTokenHash } : { access_token: submittedAccessToken }), type: submittedType, password, confirm_password: confirmation, accept_terms_of_service: true }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? 'Your account could not be activated. Check the invitation link and try again.');
        setErrorField(response.status === 400 && body.error?.toLowerCase().includes('password') ? 'password' : null);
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

  const invitationInvalid = (!tokenHash && !accessToken) || !['invite', 'magiclink'].includes(invitationType) || !email;
  return <main className="flex min-h-screen items-center justify-center bg-[#f7f8fb] px-4 py-12 text-slate-900 sm:px-6">
    <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-extrabold uppercase tracking-[0.16em] text-orange-600">RaceDeck PH</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#071b41]">Set up your account</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">Create a password to activate your organizer account. You can complete your profile and organization details after you log in.</p>

      {invitationInvalid && <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">This invitation link is incomplete or invalid. Ask a RaceDeck administrator to send a new invitation.</p>}
      {success ? <div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900"><p className="font-bold">Your account has been activated successfully.</p><p>Log in to complete your organizer profile. Redirecting you to RaceDeck login…</p></div> : <>
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="invite-email" className="mb-1.5 block text-sm font-semibold text-slate-700">Invited email address</label>
            <input id="invite-email" type="email" value={email} readOnly aria-readonly="true" aria-invalid={errorField === 'email'} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm text-slate-700 outline-none" />
          </div>
          <div>
            <label htmlFor="invite-password" className="mb-1.5 block text-sm font-semibold text-slate-700">Password</label>
            <div className="relative">
              <input id="invite-password" required minLength={8} maxLength={128} type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} aria-invalid={errorField === 'password'} aria-describedby="password-requirements" className="w-full rounded-lg border border-slate-300 px-3.5 py-3 pr-12 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500 hover:text-slate-800">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
            <ul id="password-requirements" className="mt-2 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
              {passwordChecks.map((check) => {
                const RequirementIcon = check.valid ? CheckCircle2 : Circle;
                return <li key={check.label} className={`flex items-center gap-1.5 ${check.valid ? 'text-emerald-700' : 'text-slate-500'}`}>
                  <RequirementIcon size={14} aria-hidden="true" />{check.label}
                </li>;
              })}
            </ul>
          </div>
          <div>
            <label htmlFor="invite-confirm-password" className="mb-1.5 block text-sm font-semibold text-slate-700">Confirm password</label>
            <div className="relative">
              <input id="invite-confirm-password" required minLength={8} maxLength={128} type={showConfirmation ? 'text' : 'password'} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} aria-invalid={errorField === 'confirm_password'} className="w-full rounded-lg border border-slate-300 px-3.5 py-3 pr-12 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
              <button type="button" onClick={() => setShowConfirmation((value) => !value)} aria-label={showConfirmation ? 'Hide confirmation password' : 'Show confirmation password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500 hover:text-slate-800">{showConfirmation ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm leading-6 text-slate-700">
            <input type="checkbox" checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-orange-600" />
            <span>I have read and agree to the <Link href="/legal/terms" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Terms of Service</Link>. This is separate from the <Link href="/legal/privacy" target="_blank" rel="noreferrer" className="font-semibold text-orange-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Privacy Policy</Link>.</span>
          </label>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-5 text-red-800">{error}</p>}
          <button type="submit" disabled={busy || invitationInvalid} className="w-full rounded-lg bg-orange-600 px-4 py-3 font-bold text-white transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60">{busy ? 'Activating account…' : 'Create password and activate account'}</button>
        </form>
        <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />Your invitation email is private to this address. If you weren’t expecting it, you can ignore the message.</p>
      </>}
      <p className="mt-6 text-center text-sm text-slate-600">Already activated? <a href="/login" className="font-semibold text-orange-700 underline-offset-4 hover:underline">Log in</a></p>
      <p className="mt-3 text-center text-xs leading-5 text-slate-500">Read the <Link href="/legal/privacy" className="font-semibold text-orange-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">Privacy Policy</Link> to learn how account information is handled.</p>
    </section>
  </main>;
}
