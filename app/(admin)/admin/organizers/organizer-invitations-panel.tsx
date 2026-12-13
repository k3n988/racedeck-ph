'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Clock3, MailPlus, RefreshCw, ShieldCheck, UserPlus, X } from 'lucide-react';

type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
type Invitation = {
  id: string;
  email: string;
  status: InvitationStatus;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  last_sent_at: string | null;
  resend_count: number;
};

const cooldownMs = 5 * 60 * 1000;
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }) : '—';

function statusClass(status: InvitationStatus) {
  if (status === 'accepted') return 'bg-emerald-50 text-emerald-700';
  if (status === 'pending') return 'bg-amber-50 text-amber-800';
  if (status === 'expired') return 'bg-slate-100 text-slate-600';
  return 'bg-red-50 text-red-700';
}

export default function OrganizerInvitationsPanel() {
  const router = useRouter();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function refresh() {
    setLoadError('');
    try {
      const response = await fetch('/api/admin/organizer-invitations', { cache: 'no-store' });
      const body = await response.json().catch(() => null) as Invitation[] | { error?: string } | null;
      if (!response.ok || !Array.isArray(body)) {
        setLoadError(body && !Array.isArray(body) ? body.error ?? 'Invitations could not be loaded.' : 'Invitations could not be loaded.');
        return;
      }
      setInvitations(body);
    } catch {
      setLoadError('Invitations could not be loaded. Check your connection and try again.');
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => { void refresh(); }, []);

  const pending = useMemo(() => invitations.filter((item) => item.status === 'pending'), [invitations]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/organizer-invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; invitation?: Invitation };
      if (!response.ok) {
        setError(body.error ?? 'The invitation could not be sent. Try again.');
        return;
      }
      setNotice(`Invitation sent to ${body.invitation?.email ?? email.trim().toLowerCase()}.`);
      setEmail('');
      setOpen(false);
      await refresh();
      router.refresh();
    } catch {
      setError('The invitation could not be sent. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function act(invitation: Invitation, action: 'resend' | 'revoke') {
    if (busy) return;
    if (action === 'revoke' && !window.confirm(`Revoke the pending invitation for ${invitation.email}? The account will not be deleted.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/admin/organizer-invitations/${invitation.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? `The invitation could not be ${action === 'resend' ? 'resent' : 'revoked'}.`);
        return;
      }
      setNotice(action === 'resend' ? `Invitation resent to ${invitation.email}.` : `Invitation for ${invitation.email} was revoked.`);
      await refresh();
      router.refresh();
    } catch {
      setError(`The invitation could not be ${action === 'resend' ? 'resent' : 'revoked'}. Check your connection and try again.`);
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="organizer-invitations-title" className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.15em] text-orange-600"><ShieldCheck size={15} aria-hidden="true" />Organizer access</p>
        <h2 id="organizer-invitations-title" className="mt-1 text-lg font-extrabold text-[#071b41]">Organizer invitations</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">Invite an organizer by email. They’ll set a password and complete their account and organization details before managing events.</p>
      </div>
      <button type="button" onClick={() => { setOpen(true); setError(''); }} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"><UserPlus size={16} aria-hidden="true" />Invite organizer</button>
    </div>

    {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
    {error && !open && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
    {loadError && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"><span>{loadError}</span><button type="button" onClick={() => void refresh()} className="font-bold underline">Try again</button></div>}

    <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
      {loaded && !loadError && pending.length === 0 ? <div className="flex items-center gap-3 px-4 py-4 text-sm text-slate-600"><MailPlus size={19} className="text-slate-400" aria-hidden="true" /><p>No pending organizer invitations.</p></div> : loaded && !loadError ? <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50"><tr>{['Invited email', 'Status', 'Sent', 'Expires', 'Actions'].map((heading) => <th key={heading} className="px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500 sm:px-4">{heading}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{invitations.slice(0, 20).map((invitation) => {
          const remaining = now !== null && invitation.last_sent_at ? cooldownMs - (now - new Date(invitation.last_sent_at).getTime()) : 0;
          const checkingCooldown = now === null;
          return <tr key={invitation.id} className="align-middle">
            <td className="break-all px-3 py-3 font-semibold text-[#071b41] sm:px-4">{invitation.email}</td>
            <td className="px-3 py-3 sm:px-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ${statusClass(invitation.status)}`}>{invitation.status.replaceAll('_', ' ')}</span></td>
            <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600 sm:px-4">{dateLabel(invitation.last_sent_at ?? invitation.created_at)}</td>
            <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600 sm:px-4">{dateLabel(invitation.expires_at)}</td>
            <td className="whitespace-nowrap px-3 py-3 sm:px-4">{invitation.status === 'pending' ? <div className="flex items-center gap-3">
              <button type="button" disabled={busy || checkingCooldown || remaining > 0} onClick={() => void act(invitation, 'resend')} title={checkingCooldown || remaining > 0 ? 'Please wait before resending' : 'Resend invitation'} className="inline-flex items-center gap-1 font-bold text-[#102b58] hover:underline disabled:cursor-not-allowed disabled:opacity-45"><RefreshCw size={14} aria-hidden="true" />{checkingCooldown ? 'Checking…' : remaining > 0 ? `Resend in ${Math.ceil(remaining / 1000)}s` : 'Resend'}</button>
              <button type="button" disabled={busy} onClick={() => void act(invitation, 'revoke')} className="font-bold text-red-700 hover:underline disabled:opacity-50">Revoke</button>
            </div> : <span className="text-xs text-slate-400">—</span>}</td>
          </tr>;
        })}</tbody>
      </table></div> : <div className="flex items-center gap-3 px-4 py-4 text-sm text-slate-500"><Clock3 size={17} className="animate-pulse" aria-hidden="true" />Loading invitations…</div>}
    </div>

    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="invite-organizer-title" aria-describedby="invite-organizer-description" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.15em] text-orange-600">Organizer access</p><h3 id="invite-organizer-title" className="mt-1 text-xl font-extrabold text-[#071b41]">Invite organizer</h3></div><button type="button" disabled={busy} onClick={() => setOpen(false)} aria-label="Close invitation" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={19} aria-hidden="true" /></button></div>
        <p id="invite-organizer-description" className="mt-2 text-sm leading-6 text-slate-600">Enter their email address. They’ll receive a secure link to create a password and finish setting up their organizer account.</p>
        <form onSubmit={send} className="mt-5 space-y-4">
          <label htmlFor="organizer-invite-email" className="block text-sm font-semibold text-slate-700">Email address<input id="organizer-invite-email" required type="email" maxLength={320} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="organizer@example.com" className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end"><button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button><button type="submit" disabled={busy || !email.trim()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-bold text-white hover:bg-orange-700 disabled:cursor-wait disabled:opacity-50"><MailPlus size={16} aria-hidden="true" />{busy ? 'Sending invitation…' : 'Send invitation'}</button></div>
        </form>
      </section>
    </div>}
  </section>;
}
