'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import { Camera, CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, Monitor, ShieldCheck, UserRound, X } from 'lucide-react';

type InitialProfile = {
  firstName: string; lastName: string; mobile: string; email: string; emailVerified: boolean; pendingEmail: string | null;
  avatarPath: string | null; avatarUrl: string | null; organizationName: string; role: string; hasPassword: boolean;
};
type Tab = 'profile' | 'security';
type SecurityDialog = 'email' | 'password' | 'sessions' | null;

const inputClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-50';

async function readResponse(response: Response) {
  const result = await response.json().catch(() => ({})) as { error?: string; message?: string; pendingEmail?: string; next?: string | null; profile?: { first_name: string; last_name: string; mobile: string | null }; avatarUrl?: string | null; avatarPath?: string | null };
  if (!response.ok) throw new Error(result.error ?? 'Something went wrong. Please try again.');
  return result;
}

export default function MyAccountClient({ initialProfile }: { initialProfile: InitialProfile }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('profile');
  const [profile, setProfile] = useState(initialProfile);
  const [draft, setDraft] = useState({ firstName: initialProfile.firstName, lastName: initialProfile.lastName, mobile: initialProfile.mobile });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [emailFields, setEmailFields] = useState({ email: '', password: '' });
  const [emailError, setEmailError] = useState('');
  const [pendingEmail, setPendingEmail] = useState(initialProfile.pendingEmail);
  const [securityDialog, setSecurityDialog] = useState<SecurityDialog>(null);
  const [securityError, setSecurityError] = useState('');
  const [securityMessage, setSecurityMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const busyRef = useRef(busy);
  const allowNavigation = useRef(false);
  const supabase = useMemo(() => createClient(), []);
  const dirty = draft.firstName !== profile.firstName || draft.lastName !== profile.lastName || draft.mobile !== profile.mobile;

  useEffect(() => { busyRef.current = busy; }, [busy]);

  const closeSecurityDialog = useCallback((force = false) => {
    if (busyRef.current && !force) return;
    setSecurityDialog(null);
    setPasswords({ current: '', next: '', confirm: '' });
    setEmailFields({ email: '', password: '' });
    setShowPasswords(false);
    setSecurityError('');
    setEmailError('');
  }, []);

  useEffect(() => {
    if (!securityMessage) return;
    const timeout = window.setTimeout(() => setSecurityMessage(''), 5000);
    return () => window.clearTimeout(timeout);
  }, [securityMessage]);

  useEffect(() => {
    if (!securityDialog) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusable = () => dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
    (dialog?.querySelector<HTMLElement>('[data-dialog-autofocus]') ?? focusable()?.[0])?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!busyRef.current) closeSecurityDialog();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items?.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trapFocus);
    return () => { document.removeEventListener('keydown', trapFocus); previousFocusRef.current?.focus(); };
  }, [securityDialog, closeSecurityDialog]);

  useEffect(() => {
    if (!dirty) return;
    const preventLeave = (event: BeforeUnloadEvent) => { if (allowNavigation.current) return; event.preventDefault(); event.returnValue = ''; };
    const guardOrganizerLinks = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin === window.location.origin && destination.pathname === window.location.pathname) return;
      if (!window.confirm('You have unsaved profile changes. Leave this page and discard them?')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else allowNavigation.current = true;
    };
    window.addEventListener('beforeunload', preventLeave);
    document.addEventListener('click', guardOrganizerLinks, true);
    return () => { window.removeEventListener('beforeunload', preventLeave); document.removeEventListener('click', guardOrganizerLinks, true); };
  }, [dirty]);

  useEffect(() => {
    setProfile((current) => ({
      ...current,
      email: initialProfile.email,
      emailVerified: initialProfile.emailVerified,
      avatarPath: initialProfile.avatarPath,
      avatarUrl: initialProfile.avatarUrl ?? (current.avatarPath === initialProfile.avatarPath ? current.avatarUrl : null),
    }));
    setPendingEmail(initialProfile.pendingEmail);
  }, [initialProfile.email, initialProfile.emailVerified, initialProfile.pendingEmail, initialProfile.avatarPath, initialProfile.avatarUrl]);

  function changeTab(next: Tab) {
    if (next === tab) return false;
    if (dirty && !window.confirm('You have unsaved profile changes. Discard them?')) return false;
    if (dirty) setDraft({ firstName: profile.firstName, lastName: profile.lastName, mobile: profile.mobile });
    setError(''); setMessage(''); setTab(next);
    return true;
  }

  function handleTabKey(event: ReactKeyboardEvent<HTMLButtonElement>, current: Tab) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: Tab = current === 'profile' ? 'security' : 'profile';
    if (changeTab(next)) document.getElementById(`account-${next}-tab`)?.focus();
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try {
      const response = await fetch('/api/organizer/account/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ first_name: draft.firstName, last_name: draft.lastName, mobile: draft.mobile }) });
      const result = await readResponse(response);
      const next = { ...profile, firstName: result.profile!.first_name, lastName: result.profile!.last_name, mobile: result.profile!.mobile ?? '' };
      setProfile(next); setDraft({ firstName: next.firstName, lastName: next.lastName, mobile: next.mobile }); setMessage('Profile saved.'); router.refresh();
      if (result.next) router.push(result.next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Profile could not be saved.'); }
    finally { setBusy(false); }
  }

  async function uploadAvatar(file?: File) {
    if (!file) return;
    setError(''); setMessage('');
    if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPG, PNG, or WebP image up to 2 MiB.'); return; }
    setAvatarBusy(true);
    try {
      const body = new FormData(); body.set('file', file);
      const result = await readResponse(await fetch('/api/organizer/account/avatar', { method: 'POST', body }));
      setProfile((current) => ({ ...current, avatarPath: result.avatarPath ?? null, avatarUrl: result.avatarUrl ?? null })); setMessage('Profile photo updated.'); router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Photo could not be uploaded.'); }
    finally { setAvatarBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }

  async function removeAvatar() {
    setError(''); setMessage(''); setAvatarBusy(true);
    try { await readResponse(await fetch('/api/organizer/account/avatar', { method: 'DELETE' })); setProfile((current) => ({ ...current, avatarPath: null, avatarUrl: null })); setMessage('Profile photo removed.'); router.refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Photo could not be removed.'); }
    finally { setAvatarBusy(false); }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); setSecurityError(''); setSecurityMessage('');
    if (passwords.next !== passwords.confirm) { setSecurityError('The new password and confirmation do not match.'); return; }
    if (passwords.next.length < 12 || !/[a-z]/.test(passwords.next) || !/[A-Z]/.test(passwords.next) || !/\d/.test(passwords.next)) { setSecurityError('Use at least 12 characters, including uppercase, lowercase, and a number.'); return; }
    setBusy(true);
    try {
      await readResponse(await fetch('/api/organizer/account/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.next }) }));
      setPasswords({ current: '', next: '', confirm: '' }); setProfile((current) => ({ ...current, hasPassword: true })); closeSecurityDialog(true); setSecurityMessage('Password updated successfully.');
    } catch (reason) { setSecurityError(reason instanceof Error ? reason.message : 'Password could not be changed.'); }
    finally { setBusy(false); }
  }

  async function sendPasswordReset() {
    setSecurityError(''); setSecurityMessage(''); setBusy(true);
    try { const result = await readResponse(await fetch('/api/organizer/account/password-reset', { method: 'POST' })); closeSecurityDialog(true); setSecurityMessage(result.message ?? 'Password reset link sent.'); }
    catch (reason) { setSecurityError(reason instanceof Error ? reason.message : 'Password reset could not be sent.'); }
    finally { setBusy(false); }
  }

  async function requestEmailChange(event: FormEvent) {
    event.preventDefault(); setEmailError(''); setBusy(true);
    try {
      const result = await readResponse(await fetch('/api/organizer/account/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(emailFields) }));
      setPendingEmail(result.pendingEmail ?? emailFields.email); closeSecurityDialog(true); setSecurityMessage(result.message ?? 'Check your email to verify the change.');
    } catch (reason) { setEmailError(reason instanceof Error ? reason.message : 'Email could not be changed.'); }
    finally { setBusy(false); }
  }

  async function signOutOtherSessions() {
    setSecurityError(''); setSecurityMessage(''); setBusy(true);
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' });
      if (signOutError) setSecurityError('Other sessions could not be signed out. Please try again.');
      else { closeSecurityDialog(true); setSecurityMessage('Other devices have been signed out.'); }
    } catch { setSecurityError('Other sessions could not be signed out. Please try again.'); }
    finally { setBusy(false); }
  }

  const initials = `${profile.firstName[0] ?? ''}${profile.lastName[0] ?? ''}`.toUpperCase() || 'U';
  const passwordFields = profile.hasPassword
    ? [{ key: 'current' as const, label: 'Current password (if you use one)', autocomplete: 'current-password' }, { key: 'next' as const, label: 'New password', autocomplete: 'new-password' }, { key: 'confirm' as const, label: 'Confirm new password', autocomplete: 'new-password' }]
    : [{ key: 'next' as const, label: 'New password', autocomplete: 'new-password' }, { key: 'confirm' as const, label: 'Confirm new password', autocomplete: 'new-password' }];
  return <main className="mx-auto w-full max-w-5xl p-4 sm:p-6 lg:p-8">
    <div className="mb-5"><h2 className="text-2xl font-extrabold tracking-tight text-[#0b2b5b]">My Account</h2><p className="mt-1 text-sm text-slate-600">Manage your personal details and account security.</p></div>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div role="tablist" aria-label="Account settings" className="flex border-b border-slate-200 px-5 sm:px-7">
        <button role="tab" id="account-profile-tab" tabIndex={tab === 'profile' ? 0 : -1} aria-controls="account-profile-panel" aria-selected={tab === 'profile'} onKeyDown={(event) => handleTabKey(event, 'profile')} onClick={() => changeTab('profile')} className={`min-h-14 border-b-2 px-3 text-sm font-bold ${tab === 'profile' ? 'border-orange-500 text-orange-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}><span className="inline-flex items-center gap-2"><UserRound size={16} />Profile</span></button>
        <button role="tab" id="account-security-tab" tabIndex={tab === 'security' ? 0 : -1} aria-controls="account-security-panel" aria-selected={tab === 'security'} onKeyDown={(event) => handleTabKey(event, 'security')} onClick={() => changeTab('security')} className={`ml-4 min-h-14 border-b-2 px-3 text-sm font-bold ${tab === 'security' ? 'border-orange-500 text-orange-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}><span className="inline-flex items-center gap-2"><ShieldCheck size={16} />Security</span></button>
      </div>

      {tab === 'profile' ? <div id="account-profile-panel" role="tabpanel" aria-labelledby="account-profile-tab" className="p-5 sm:p-7">
        <form onSubmit={saveProfile}>
          <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-6">
            {profile.avatarUrl ? <Image src={profile.avatarUrl} alt="Your profile" width={64} height={64} unoptimized className="h-16 w-16 rounded-full border border-slate-200 object-cover" /> : <span aria-label="Profile initials" className="grid h-16 w-16 place-items-center rounded-full bg-orange-50 text-lg font-extrabold text-orange-700">{initials}</span>}
            <div><p className="font-bold text-slate-900">Profile photo</p><p className="mt-0.5 text-xs text-slate-500">JPG, PNG, or WebP. Maximum 2 MiB.</p><div className="mt-2 flex gap-2"><button type="button" disabled={avatarBusy} aria-busy={avatarBusy} onClick={() => fileInput.current?.click()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Camera size={14} />{avatarBusy ? 'Uploading…' : profile.avatarUrl ? 'Replace photo' : 'Upload photo'}</button>{(profile.avatarUrl || profile.avatarPath) && <button type="button" disabled={avatarBusy} onClick={removeAvatar} className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-semibold text-slate-500 hover:text-red-700 disabled:opacity-50">Remove</button>}</div><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => void uploadAvatar(event.target.files?.[0])} /></div>
          </div>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">First name<input required maxLength={80} value={draft.firstName} onChange={(event) => { setDraft({ ...draft, firstName: event.target.value }); setError(''); setMessage(''); }} className={inputClass} autoComplete="given-name" /></label>
            <label className="text-sm font-semibold text-slate-700">Last name<input required maxLength={80} value={draft.lastName} onChange={(event) => { setDraft({ ...draft, lastName: event.target.value }); setError(''); setMessage(''); }} className={inputClass} autoComplete="family-name" /></label>
            <label className="text-sm font-semibold text-slate-700">Email address<div className="relative"><input value={profile.email} readOnly className={`${inputClass} pr-28`} /><span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">{profile.emailVerified ? 'Verified' : 'Unverified'}</span></div><span className="mt-1 block text-xs font-normal text-slate-500">Email can be changed in the Security tab.</span></label>
            <label className="text-sm font-semibold text-slate-700">Phone number<input value={draft.mobile} onChange={(event) => { setDraft({ ...draft, mobile: event.target.value }); setError(''); setMessage(''); }} className={inputClass} autoComplete="tel" inputMode="tel" maxLength={30} /></label>
          </div>
          <div className="mt-7 border-t border-slate-100 pt-6"><h3 className="text-base font-bold text-slate-900">Organization access</h3><p className="mt-1 text-xs text-slate-500">These details are managed by your organization.</p><div className="mt-4 grid gap-5 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-700">Organization<input readOnly value={profile.organizationName} className={inputClass} /></label><label className="text-sm font-semibold text-slate-700">Role<input readOnly value={profile.role.replaceAll('_', ' ')} className={`${inputClass} capitalize`} /></label></div></div>
          {(error || message) && <p role={error ? 'alert' : 'status'} className={`mt-5 text-sm ${error ? 'text-red-700' : 'text-emerald-700'}`}>{error || message}</p>}
          <div className="mt-6 flex justify-end"><button disabled={!dirty || busy} className="inline-flex min-h-11 min-w-32 items-center justify-center gap-2 rounded-lg bg-orange-600 px-5 text-sm font-bold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-45">{busy && <LoaderCircle size={16} className="animate-spin" />}Save changes</button></div>
        </form>
      </div> : <div id="account-security-panel" role="tabpanel" aria-labelledby="account-security-tab" className="p-5 sm:p-7">
        <header><h3 className="text-lg font-bold text-slate-900">Sign-in &amp; security</h3><p className="mt-1 text-sm text-slate-500">Manage how you sign in and protect your RaceDeck account.</p></header>
        <div className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 px-4 sm:px-5">
          <section className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-700"><Mail size={18} /></span><div className="min-w-0"><h4 className="font-semibold text-slate-900">Email address</h4><div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600"><span className="break-all">{profile.email}</span><span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${profile.emailVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{profile.emailVerified && <CheckCircle2 size={13} />}{profile.emailVerified ? 'Verified' : 'Not verified'}</span></div>{pendingEmail && <p className="mt-1 text-xs text-amber-800">Email change pending verification: <span className="font-semibold">{pendingEmail}</span></p>}</div></div>
            <button type="button" onClick={() => { setSecurityError(''); setSecurityMessage(''); setSecurityDialog('email'); }} className="min-h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">Change email</button>
          </section>
          <section className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-700"><LockKeyhole size={18} /></span><div><h4 className="font-semibold text-slate-900">Password</h4><p className="mt-1 text-sm text-slate-600">{profile.hasPassword ? <span aria-label="Password is set" className="tracking-[0.18em]">••••••••••••</span> : 'No password set for this account.'}</p><p className="mt-1 text-xs text-slate-500">Keep your account secure with a strong password.</p></div></div>
            <button type="button" onClick={() => { setSecurityError(''); setSecurityMessage(''); setSecurityDialog('password'); }} className="min-h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">{profile.hasPassword ? 'Change password' : 'Set password'}</button>
          </section>
          <section className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-700"><Monitor size={18} /></span><div><h4 className="font-semibold text-slate-900">Account sessions</h4><p className="mt-1 text-sm text-slate-600">Sign out of your account on other devices.</p></div></div>
            <button type="button" onClick={() => { setSecurityError(''); setSecurityMessage(''); setSecurityDialog('sessions'); }} className="min-h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">Sign out other devices</button>
          </section>
        </div>
      </div>}

      {securityDialog && <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeSecurityDialog(); }}>
        <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="security-dialog-title" aria-describedby="security-dialog-description" tabIndex={-1} className="my-auto max-h-[min(90vh,760px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
          <header className="flex items-start justify-between gap-4"><div><h3 id="security-dialog-title" className="text-lg font-bold text-slate-900">{securityDialog === 'email' ? 'Change email address' : securityDialog === 'password' ? (profile.hasPassword ? 'Change password' : 'Set password') : 'Sign out other devices?'}</h3><p id="security-dialog-description" className="mt-1 text-sm text-slate-500">{securityDialog === 'email' ? 'Your email changes only after you complete the verification process.' : securityDialog === 'password' ? (profile.hasPassword ? 'Choose a new password. Enter your current password if you have one.' : 'Add a password so you can sign in with your email address.') : 'Other devices will need to sign in again. You will remain signed in on this device. Some access tokens may remain valid until they expire.'}</p></div><button type="button" disabled={busy} onClick={() => closeSecurityDialog()} aria-label="Close dialog" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button></header>

          {securityDialog === 'email' && <form onSubmit={requestEmailChange} className="mt-5 space-y-4">
            <label className="block text-sm font-semibold text-slate-700">Current email<input readOnly disabled={busy} value={profile.email} className={inputClass} autoComplete="email" /></label>
            <label className="block text-sm font-semibold text-slate-700">New email address<input required disabled={busy} type="email" autoComplete="email" maxLength={254} value={emailFields.email} onChange={(event) => { setEmailFields({ ...emailFields, email: event.target.value }); setEmailError(''); }} className={inputClass} data-dialog-autofocus /></label>
            <label className="block text-sm font-semibold text-slate-700">Current password (if you use one)<input disabled={busy} type="password" autoComplete="current-password" value={emailFields.password} onChange={(event) => { setEmailFields({ ...emailFields, password: event.target.value }); setEmailError(''); }} className={inputClass} /></label>
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Passwordless accounts use the current signed-in session. The change still requires email verification.</p>
            {emailError && <p role="alert" className="text-sm text-red-700">{emailError}</p>}
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button type="button" disabled={busy} onClick={() => closeSecurityDialog()} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button><button disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50">{busy && <LoaderCircle size={16} className="animate-spin" />}Send verification email</button></div>
          </form>}

          {securityDialog === 'password' && <form onSubmit={changePassword} className="mt-5 space-y-4">
            {passwordFields.map(({ key, label, autocomplete }) => <label key={key} className="block text-sm font-semibold text-slate-700">{label}<span className="relative block"><input disabled={busy} required={key !== 'current'} type={showPasswords ? 'text' : 'password'} autoComplete={autocomplete} value={passwords[key]} onChange={(event) => { setPasswords({ ...passwords, [key]: event.target.value }); setSecurityError(''); }} className={`${inputClass} pr-12`} minLength={key === 'current' ? 1 : 12} maxLength={128} data-dialog-autofocus={key === (profile.hasPassword ? 'current' : 'next') ? true : undefined} /><button disabled={busy} type="button" aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'} onClick={() => setShowPasswords((value) => !value)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-50">{showPasswords ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>)}
            <p className="text-xs text-slate-500">Use at least 12 characters, including uppercase, lowercase, and a number.</p>
            {profile.hasPassword && <button type="button" disabled={busy} onClick={sendPasswordReset} className="text-sm font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 disabled:opacity-50">Forgot password?</button>}
            {securityError && <p role="alert" className="text-sm text-red-700">{securityError}</p>}
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button type="button" disabled={busy} onClick={() => closeSecurityDialog()} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button><button disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50">{busy && <LoaderCircle size={16} className="animate-spin" />}{profile.hasPassword ? 'Update password' : 'Set password'}</button></div>
          </form>}

          {securityDialog === 'sessions' && <div className="mt-5">
            {securityError && <p role="alert" className="mb-4 text-sm text-red-700">{securityError}</p>}
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button type="button" disabled={busy} onClick={() => closeSecurityDialog()} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button><button type="button" disabled={busy} onClick={() => void signOutOtherSessions()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50">{busy && <LoaderCircle size={16} className="animate-spin" />}Sign out other devices</button></div>
          </div>}
        </section>
      </div>}
      {securityMessage && <div role="status" aria-live="polite" className="fixed right-4 top-4 z-[130] flex max-w-[calc(100vw-2rem)] items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg sm:right-6 sm:top-6"><CheckCircle2 size={18} className="mt-0.5 shrink-0" />{securityMessage}</div>}
    </section>
  </main>;
}
