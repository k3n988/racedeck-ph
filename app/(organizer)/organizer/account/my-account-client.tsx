'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import { Camera, Check, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck, UserRound, X } from 'lucide-react';

type InitialProfile = {
  firstName: string; lastName: string; mobile: string; email: string; emailVerified: boolean;
  avatarPath: string | null; avatarUrl: string | null; organizationName: string; role: string; hasEmailProvider: boolean;
};
type Tab = 'profile' | 'security';

const inputClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-50';

async function readResponse(response: Response) {
  const result = await response.json().catch(() => ({})) as { error?: string; message?: string; profile?: { first_name: string; last_name: string; mobile: string | null }; avatarUrl?: string | null; avatarPath?: string | null };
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
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const allowNavigation = useRef(false);
  const supabase = useMemo(() => createClient(), []);
  const dirty = draft.firstName !== profile.firstName || draft.lastName !== profile.lastName || draft.mobile !== profile.mobile;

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
      avatarPath: initialProfile.avatarPath,
      avatarUrl: initialProfile.avatarUrl ?? (current.avatarPath === initialProfile.avatarPath ? current.avatarUrl : null),
    }));
  }, [initialProfile.avatarPath, initialProfile.avatarUrl]);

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
    event.preventDefault(); setError(''); setMessage('');
    if (passwords.next !== passwords.confirm) { setError('The new password and confirmation do not match.'); return; }
    setBusy(true);
    try {
      await readResponse(await fetch('/api/organizer/account/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.next }) }));
      setPasswords({ current: '', next: '', confirm: '' }); setMessage('Password changed successfully.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Password could not be changed.'); }
    finally { setBusy(false); }
  }

  async function sendPasswordReset() {
    setError(''); setMessage(''); setBusy(true);
    try { const result = await readResponse(await fetch('/api/organizer/account/password-reset', { method: 'POST' })); setMessage(result.message ?? 'Password reset link sent.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Password reset could not be sent.'); }
    finally { setBusy(false); }
  }

  async function requestEmailChange(event: FormEvent) {
    event.preventDefault(); setEmailError(''); setEmailMessage(''); setBusy(true);
    try {
      const result = await readResponse(await fetch('/api/organizer/account/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(emailFields) }));
      setEmailMessage(result.message ?? 'Check your email to verify the change.'); setEmailFields({ email: '', password: '' });
    } catch (reason) { setEmailError(reason instanceof Error ? reason.message : 'Email could not be changed.'); }
    finally { setBusy(false); }
  }

  async function signOutOtherSessions() {
    if (!window.confirm('Sign out other devices? Your current session stays active. Other access tokens may remain valid until they expire.')) return;
    setError(''); setMessage(''); setBusy(true);
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' });
    setBusy(false);
    if (signOutError) setError('Other sessions could not be signed out. Please try again.');
    else setMessage('Other refresh sessions have been signed out. Existing access tokens may remain valid until expiry.');
  }

  const initials = `${profile.firstName[0] ?? ''}${profile.lastName[0] ?? ''}`.toUpperCase() || 'U';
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
          <div className="mt-6 flex justify-end"><button disabled={!dirty || busy} className="inline-flex min-h-11 min-w-32 items-center justify-center gap-2 rounded-lg bg-[#0b2b5b] px-5 text-sm font-bold text-white hover:bg-[#123b78] disabled:cursor-not-allowed disabled:opacity-45">{busy && <LoaderCircle size={16} className="animate-spin" />}Save changes</button></div>
        </form>
      </div> : <div id="account-security-panel" role="tabpanel" aria-labelledby="account-security-tab" className="space-y-8 p-5 sm:p-7">
        <section><div className="mb-4"><h3 className="font-bold text-slate-900">Change password</h3><p className="mt-1 text-sm text-slate-500">Use at least 12 characters, with uppercase, lowercase, and a number.</p></div>
          {profile.hasEmailProvider ? <form onSubmit={changePassword} className="max-w-xl space-y-4">
            {(['current', 'next', 'confirm'] as const).map((key) => <label key={key} className="block text-sm font-semibold capitalize text-slate-700">{key === 'current' ? 'Current password' : key === 'next' ? 'New password' : 'Confirm new password'}<span className="relative block"><input required type={showPasswords ? 'text' : 'password'} autoComplete={key === 'current' ? 'current-password' : 'new-password'} value={passwords[key]} onChange={(event) => setPasswords({ ...passwords, [key]: event.target.value })} className={`${inputClass} pr-12`} minLength={key === 'current' ? 1 : 12} maxLength={128} /><button type="button" aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'} onClick={() => setShowPasswords((value) => !value)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded text-slate-500 hover:bg-slate-100">{showPasswords ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>)}
            <button disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0b2b5b] px-4 text-sm font-bold text-white disabled:opacity-50"><LockKeyhole size={15} />Update password</button>
            <button type="button" disabled={busy} onClick={sendPasswordReset} className="ml-2 min-h-10 px-2 text-base font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900">No current password? Send a setup or reset link</button>
          </form> : <div className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-700">This account uses an external or passwordless sign-in provider.</p><button type="button" disabled={busy} onClick={sendPasswordReset} className="mt-3 min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Send password setup link</button></div>}</section>

        <section className="border-t border-slate-100 pt-7"><h3 className="font-bold text-slate-900">Email address</h3><p className="mt-1 text-sm text-slate-500">Your new address takes effect after you verify it. Your organization access stays with this account.</p><form onSubmit={requestEmailChange} className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-700">New email<input required type="email" autoComplete="email" maxLength={254} value={emailFields.email} onChange={(event) => setEmailFields({ ...emailFields, email: event.target.value })} className={inputClass} /></label><label className="text-sm font-semibold text-slate-700">Current password<input required type="password" autoComplete="current-password" value={emailFields.password} onChange={(event) => setEmailFields({ ...emailFields, password: event.target.value })} className={inputClass} /></label><div className="sm:col-span-2"><button disabled={busy} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Send verification email</button><button type="button" disabled={busy} onClick={sendPasswordReset} className="ml-3 min-h-10 px-2 text-sm font-semibold text-slate-600 underline underline-offset-2 hover:text-slate-900">Need to set a password first?</button></div></form>{(emailError || emailMessage) && <p role={emailError ? 'alert' : 'status'} className={`mt-3 text-sm ${emailError ? 'text-red-700' : 'text-emerald-700'}`}>{emailError || emailMessage}</p>}</section>

        <section className="border-t border-slate-100 pt-7"><h3 className="font-bold text-slate-900">Active sessions</h3><p className="mt-1 max-w-2xl text-sm text-slate-500">Sign out other devices. Existing access tokens can remain valid until they expire; your current device stays signed in.</p><button type="button" disabled={busy} onClick={signOutOtherSessions} className="mt-4 min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Sign out other devices</button></section>
        {(error || message) && <div role={error ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{error ? <X size={16} className="mt-0.5 shrink-0" /> : <Check size={16} className="mt-0.5 shrink-0" />}{error || message}</div>}
      </div>}
    </section>
  </main>;
}
