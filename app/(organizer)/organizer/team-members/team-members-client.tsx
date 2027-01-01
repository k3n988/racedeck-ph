'use client';

import { ToastFeedback } from '@/components/toast-feedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ProfileAvatar } from '@/components/profile-avatar';
import { Check, ChevronLeft, ChevronRight, Mail, MailPlus, MoreHorizontal, Search, Shield, Trash2, UsersRound, X } from 'lucide-react';
import { useRegistrationsHeader } from '@/components/organizer/registrations-header-context';

export type TeamMemberView = { id: string; userId: string; name: string; avatarUrl: string | null; email: string | null; role: string; roleLabel: string; isActive: boolean; invitePending: boolean; allEvents: boolean; restrictedEventIds: string[] };
export type TeamRoleView = { role: string; displayName: string };
export type TeamEventView = { id: string; name: string };
type Props = { members: TeamMemberView[]; roles: TeamRoleView[]; events: TeamEventView[]; canManage: boolean; canDeleteMembers: boolean; canResendInvitations: boolean; currentUserId: string; organizationId: string };
type Mode = 'invite' | 'edit' | null;
type ActionMenuPosition = { top: number; left: number };

const fieldClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100';
const actionMenuWidth = 192;
const actionMenuHeight = 176;

function getActionMenuPosition(button: HTMLButtonElement): ActionMenuPosition {
  const rect = button.getBoundingClientRect();
  const edge = 8;
  const openAbove = window.innerHeight - rect.bottom < actionMenuHeight + edge && rect.top > actionMenuHeight + edge;
  return {
    top: openAbove
      ? Math.max(edge, rect.top - actionMenuHeight - edge)
      : Math.max(edge, Math.min(rect.bottom + edge, window.innerHeight - actionMenuHeight - edge)),
    left: Math.max(edge, Math.min(rect.right - actionMenuWidth, window.innerWidth - actionMenuWidth - edge)),
  };
}

export default function TeamMembersClient({ members, roles, events, canManage, canDeleteMembers, canResendInvitations, currentUserId, organizationId }: Props) {
  const router = useRouter();
  const { setHeaderAction } = useRegistrationsHeader();
  const dialogRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [target, setTarget] = useState<TeamMemberView | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(roles.find(item => item.role !== 'owner')?.role ?? '');
  const [allEvents, setAllEvents] = useState(true);
  const [access, setAccess] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [presenceAvailable, setPresenceAvailable] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [openActionId, setOpenActionId] = useState<string | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);
  const actionTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [actionMenuPosition, setActionMenuPosition] = useState<ActionMenuPosition | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const staffRoles = useMemo(() => roles.filter(item => item.role !== 'owner'), [roles]);
  const filteredMembers = useMemo(() => members.filter(member => {
    const haystack = `${member.name} ${member.email ?? ''} ${member.roleLabel}`.toLowerCase();
    const isOnline = member.isActive && !member.invitePending && onlineUserIds.has(member.userId);
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'online' ? isOnline : statusFilter === 'offline' ? member.isActive && !member.invitePending && !isOnline : statusFilter === 'active' ? member.isActive && !member.invitePending : statusFilter === 'pending' ? member.isActive && member.invitePending : !member.isActive);
    return haystack.includes(search.trim().toLowerCase()) && matchesStatus;
  }), [members, onlineUserIds, search, statusFilter]);
  const showActions = canManage && members.some(member => member.role !== 'owner' && member.userId !== currentUserId);
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  const visibleMembers = filteredMembers.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const openActionMember = visibleMembers.find(member => member.id === openActionId) ?? null;
  useEffect(() => {
    let active = true;
    let consecutiveFailures = 0;
    let timer: number | undefined;
    const schedule = (delay: number) => {
      if (active) timer = window.setTimeout(() => void refreshPresence(), delay);
    };
    const refreshPresence = async () => {
      try {
        const response = await fetch(`/api/organizer/team-presence?organization_id=${encodeURIComponent(organizationId)}`, { cache: 'no-store' });
        const result = await response.json().catch(() => ({})) as { onlineUserIds?: string[] };
        if (active && response.ok) {
          setOnlineUserIds(new Set(Array.isArray(result.onlineUserIds) ? result.onlineUserIds : []));
          setPresenceAvailable(true);
          consecutiveFailures = 0;
        } else if (active) {
          setPresenceAvailable(false);
          consecutiveFailures += 1;
        }
      } catch {
        if (active) {
          setPresenceAvailable(false);
          consecutiveFailures += 1;
        }
      } finally {
        const delay = consecutiveFailures === 0 ? 30_000 : Math.min(30_000 * 2 ** Math.min(consecutiveFailures, 4), 300_000);
        schedule(delay);
      }
    };
    void refreshPresence();
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [organizationId]);
  useEffect(() => setCurrentPage(1), [search, statusFilter]);
  useEffect(() => setCurrentPage(page => Math.min(page, pageCount)), [pageCount]);
  useEffect(() => {
    if (!openActionId) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !actionMenuRef.current?.contains(event.target) && !actionTriggerRef.current?.contains(event.target)) {
        setOpenActionId(null);
        setActionMenuPosition(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenActionId(null);
        setActionMenuPosition(null);
        actionTriggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown); };
  }, [openActionId]);
  useEffect(() => {
    if (!openActionId) return;
    const updatePosition = () => {
      if (actionTriggerRef.current) setActionMenuPosition(getActionMenuPosition(actionTriggerRef.current));
      else {
        setOpenActionId(null);
        setActionMenuPosition(null);
      }
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [openActionId]);

  function toggleActionMenu(memberId: string, button: HTMLButtonElement) {
    if (openActionId === memberId) {
      setOpenActionId(null);
      setActionMenuPosition(null);
      return;
    }
    actionTriggerRef.current = button;
    setActionMenuPosition(getActionMenuPosition(button));
    setOpenActionId(memberId);
  }

  const openInvite = useCallback(() => {
    setTarget(null); setEmail(''); setRole(staffRoles[0]?.role ?? ''); setAllEvents(true); setAccess([]); setActive(true);
    setError(''); setMessage(''); setMode('invite');
  }, [staffRoles]);
  function openEdit(member: TeamMemberView) {
    setOpenActionId(null);
    setActionMenuPosition(null);
    setTarget(member); setEmail(''); setRole(member.role); setAllEvents(member.allEvents); setAccess(member.restrictedEventIds); setActive(member.isActive);
    setError(''); setMessage(''); setMode('edit');
  }
  function toggleEvent(id: string) { setAccess(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]); }

  useEffect(() => {
    if (!canManage) {
      setHeaderAction(null);
      return () => setHeaderAction(null);
    }
    setHeaderAction(<button type="button" onClick={openInvite} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-orange-700 focus:outline-none focus:ring-4 focus:ring-orange-200"><MailPlus size={16} aria-hidden="true" /> Add staff</button>);
    return () => setHeaderAction(null);
  }, [canManage, openInvite, setHeaderAction]);

  useEffect(() => {
    if (!mode) return;
    const returnFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>('input:not([type="hidden"]), select, button:not([disabled])')?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) setMode(null);
      if (event.key === 'Tab') {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) { event.preventDefault(); dialogRef.current?.focus(); return; }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);
      if (returnFocusTo?.isConnected) returnFocusTo.focus();
    };
  }, [mode]);

  async function submit() {
    if (!mode) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const invitation = mode === 'invite';
      const response = await fetch(invitation ? '/api/organizer/team-members' : `/api/organizer/team-members/${target?.id}`, {
        method: invitation ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invitation
          ? { email: email.trim(), role, restricted_event_ids: allEvents ? null : access }
          : { role, restricted_event_ids: allEvents ? null : access, is_active: active }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'The request could not be completed.');
      setMode(null);
      setMessage(invitation ? data.accountSetupRequired
        ? `Account setup link sent to ${email.trim()}. They can create and confirm their own password before signing in.`
        : data.signInLinkSent
          ? `Secure sign-in link sent to ${email.trim()}. They can use their existing RaceDeck account to sign in.`
          : `Secure invitation link sent to ${email.trim()}. They can use their existing RaceDeck account to sign in.`
        : 'Staff member updated.');
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'The request could not be completed.');
    } finally { setBusy(false); }
  }

  async function setMemberActive(member: TeamMemberView, nextActive: boolean) {
    if (member.userId === currentUserId || (!nextActive && !window.confirm(`Deactivate ${member.name}? They will lose access to this organization.`))) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/api/organizer/team-members/${member.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_active: nextActive }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? `The staff member could not be ${nextActive ? 'reactivated' : 'deactivated'}.`);
      setOpenActionId(null); setActionMenuPosition(null); setMessage(`${member.name} has been ${nextActive ? 'reactivated' : 'deactivated'}.`); router.refresh();
    } catch (deactivateError) { setError(deactivateError instanceof Error ? deactivateError.message : `The staff member could not be ${nextActive ? 'reactivated' : 'deactivated'}.`); }
    finally { setBusy(false); }
  }

  async function resendInvitation(member: TeamMemberView) {
    if (!canResendInvitations || !member.invitePending || !member.email) return;
    setBusy(true); setError(''); setMessage(''); setOpenActionId(null); setActionMenuPosition(null);
    try {
      const response = await fetch(`/api/organizer/team-members/${member.id}/resend`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'The invitation email could not be resent.');
      setMessage(`Invitation email resent to ${member.email}.`);
      router.refresh();
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : 'The invitation email could not be resent.');
    } finally { setBusy(false); }
  }

  async function deleteMember(member: TeamMemberView) {
    if (!canDeleteMembers || member.role === 'owner' || member.userId === currentUserId) return;
    const confirmed = window.confirm(`Permanently delete ${member.name}'s RaceDeck account? This removes their login and profile and cannot be undone. Accounts with access to another organization or protected event records cannot be deleted here.`);
    if (!confirmed) return;
    setBusy(true); setError(''); setMessage(''); setOpenActionId(null); setActionMenuPosition(null);
    try {
      const response = await fetch(`/api/organizer/team-members/${member.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'The staff member could not be removed.');
      setMessage(data.auditWarning
        ? `${member.name}'s RaceDeck account was deleted, but the audit entry could not be saved.`
        : `${member.name}'s RaceDeck account was permanently deleted.`);
      router.refresh();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'The staff member could not be removed.');
    } finally { setBusy(false); }
  }

  return <div className="space-y-6">
    {(message || error) && <ToastFeedback message={error || message} tone={error ? 'error' : 'success'} />}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-sm"><span className="sr-only">Search staff</span><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email" className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100"/></label>
        <label><span className="sr-only">Filter staff by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 sm:w-auto"><option value="all">All statuses</option><option value="online" disabled={!presenceAvailable}>Online now</option><option value="offline" disabled={!presenceAvailable}>Offline</option><option value="active">Active membership</option><option value="pending">Invitation pending</option><option value="inactive">Inactive</option></select></label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-bold">Staff member</th><th className="px-5 py-3 font-bold">Role</th><th className="px-5 py-3 font-bold">Event access</th><th className="px-5 py-3 font-bold">Status</th>{showActions && <th className="px-5 py-3 text-right font-bold">Actions</th>}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleMembers.map(member => <tr key={member.id} className="hover:bg-slate-50/70">
              <td className="px-5 py-4"><div className="flex items-center gap-3"><ProfileAvatar src={member.avatarUrl} name={member.name} size={40} className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover" fallbackClassName="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange-50 text-sm font-extrabold text-orange-700" /><div className="min-w-0"><p className="font-bold text-[#0b2348]">{member.name}</p><p className="max-w-[280px] truncate text-xs text-slate-500">{member.email ?? 'Email unavailable'}</p></div></div></td>
              <td className="px-5 py-4"><span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"><Shield size={13} aria-hidden="true"/>{member.roleLabel}</span></td>
              <td className="px-5 py-4 text-slate-600">{member.allEvents ? 'All events' : `${member.restrictedEventIds.length} selected event${member.restrictedEventIds.length === 1 ? '' : 's'}`}</td>
              <td className="px-5 py-4"><span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${!member.isActive ? 'bg-slate-100 text-slate-600' : member.invitePending ? 'bg-amber-50 text-amber-800' : presenceAvailable && onlineUserIds.has(member.userId) ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`} title={member.isActive && !member.invitePending && !presenceAvailable ? 'Online presence is unavailable until the database migration is applied.' : undefined}><span className={`h-1.5 w-1.5 rounded-full ${!member.isActive ? 'bg-slate-400' : member.invitePending ? 'bg-amber-500' : presenceAvailable && onlineUserIds.has(member.userId) ? 'bg-emerald-500' : 'bg-slate-400'}`}/>{!member.isActive ? 'Inactive' : member.invitePending ? 'Invitation pending' : `Active · ${!presenceAvailable ? 'Presence unavailable' : onlineUserIds.has(member.userId) ? 'Online' : 'Offline'}`}</span></td>
              {showActions && <td className="px-5 py-4 text-right">{member.role !== 'owner' && member.userId !== currentUserId ? <div className="inline-block text-left"><button type="button" disabled={busy} ref={openActionId === member.id ? actionTriggerRef : null} aria-label={`Actions for ${member.name}`} aria-haspopup="menu" aria-expanded={openActionId === member.id} onClick={(event) => toggleActionMenu(member.id, event.currentTarget)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-orange-300 hover:bg-orange-50 hover:text-[#0b2348] disabled:opacity-50"><MoreHorizontal size={20} aria-hidden="true"/></button></div> : <span aria-label="No actions available" className="text-slate-400">—</span>}</td>}
            </tr>)}
          </tbody>
        </table>
        {!filteredMembers.length && <div className="flex flex-col items-center px-5 py-12 text-center"><span className="grid h-14 w-14 place-items-center rounded-full bg-orange-50 text-orange-600"><UsersRound size={24} aria-hidden="true"/></span><h3 className="mt-4 font-bold text-[#0b2348]">{members.length ? 'No staff match your filters' : 'No staff members yet'}</h3><p className="mt-1 max-w-md text-sm text-slate-600">{members.length ? 'Try another name, email, or status.' : 'Add a staff member by email to send them an invitation link and get started.'}</p></div>}
      </div>
      {filteredMembers.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm text-slate-600"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredMembers.length)} of {filteredMembers.length} staff members</span><div className="flex items-center gap-2"><button type="button" onClick={() => setCurrentPage(page => Math.max(1, page - 1))} disabled={currentPage === 1} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"><ChevronLeft size={15} aria-hidden="true"/>Previous</button><span className="px-1">Page {currentPage} of {pageCount}</span><button type="button" onClick={() => setCurrentPage(page => Math.min(pageCount, page + 1))} disabled={currentPage === pageCount} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Next<ChevronRight size={15} aria-hidden="true"/></button></div></div>}
    </section>

    {openActionMember && actionMenuPosition && typeof document !== 'undefined' && createPortal(
      <div ref={actionMenuRef} role="menu" style={{ top: actionMenuPosition.top, left: actionMenuPosition.left }} className="fixed z-[100] min-w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
        {canResendInvitations && openActionMember.invitePending && openActionMember.email && <button type="button" role="menuitem" disabled={busy} onClick={() => void resendInvitation(openActionMember)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-orange-700 hover:bg-orange-50 disabled:opacity-50"><Mail size={15} aria-hidden="true"/>Resend invitation email</button>}
        <button type="button" role="menuitem" disabled={busy} onClick={() => openEdit(openActionMember)} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Edit access</button>
        <button type="button" role="menuitem" disabled={busy} onClick={() => void setMemberActive(openActionMember, !openActionMember.isActive)} className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium disabled:opacity-50 ${openActionMember.isActive ? 'text-red-700 hover:bg-red-50' : 'text-emerald-700 hover:bg-emerald-50'}`}>{openActionMember.isActive ? 'Deactivate' : 'Reactivate'}</button>
        {canDeleteMembers && openActionMember.role !== 'owner' && openActionMember.userId !== currentUserId && <button type="button" role="menuitem" disabled={busy} onClick={() => void deleteMember(openActionMember)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={15} aria-hidden="true"/>Delete account</button>}
      </div>,
      document.body,
    )}

    {mode && <div role="presentation" onMouseDown={event => { if (!busy && event.target === event.currentTarget) setMode(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="staff-dialog-title" aria-describedby="staff-dialog-description" aria-busy={busy} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-orange-600">Team access</p><h2 id="staff-dialog-title" className="mt-1 text-xl font-bold text-[#0b2348]">{mode === 'invite' ? 'Add staff member' : 'Edit staff access'}</h2><p id="staff-dialog-description" className="mt-1 text-sm text-slate-600">{mode === 'invite' ? 'We’ll email a secure link. New staff can set their own password; existing RaceDeck users can sign in with their account.' : 'Update role, event access, or membership status.'}</p></div><button type="button" disabled={busy} onClick={() => setMode(null)} aria-label="Close dialog" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={19}/></button></div>
        <form onSubmit={event => { event.preventDefault(); void submit(); }} className="space-y-5 p-5 sm:p-6">
          {mode === 'invite' && <label className="block text-sm font-semibold text-slate-700">Email address <span className="text-orange-600">*</span><input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="staff@example.com" className={fieldClass}/><span className="mt-1.5 block text-xs font-normal text-slate-500">The staff member creates their password privately from the email link. Never enter or share their credentials here.</span></label>}
          <label className="block text-sm font-semibold text-slate-700">Staff role <span className="text-orange-600">*</span><select required value={role} onChange={event => setRole(event.target.value)} className={fieldClass}><option value="">Choose a role</option>{staffRoles.map(item => <option key={item.role} value={item.role}>{item.displayName}</option>)}</select><span className="mt-1.5 block text-xs font-normal text-slate-500">Role determines which organizer tools this staff member can use.</span></label>
          <fieldset className="space-y-3"><legend className="text-sm font-semibold text-slate-700">Event access</legend><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3"><input type="radio" name="event-access" checked={allEvents} onChange={() => setAllEvents(true)} className="mt-0.5 accent-orange-600"/><span><span className="block text-sm font-semibold text-slate-800">All events</span><span className="text-xs text-slate-500">Access to current and future organization events.</span></span></label><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3"><input type="radio" name="event-access" checked={!allEvents} onChange={() => setAllEvents(false)} className="mt-0.5 accent-orange-600"/><span><span className="block text-sm font-semibold text-slate-800">Selected events only</span><span className="text-xs text-slate-500">Limit access to the events selected below.</span></span></label>
            {!allEvents && <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-3">{events.length ? events.map(event => <label key={event.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm text-slate-700 hover:bg-slate-50"><input type="checkbox" checked={access.includes(event.id)} onChange={() => toggleEvent(event.id)} className="h-4 w-4 accent-orange-600"/>{event.name}</label>) : <p className="p-2 text-sm text-slate-500">There are no events to assign yet.</p>}</div>}
          </fieldset>
          {mode === 'edit' && <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3"><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} className="mt-0.5 h-4 w-4 accent-orange-600"/><span><span className="block text-sm font-semibold text-slate-800">Active membership</span><span className="text-xs text-slate-500">Inactive members can no longer access this organization.</span></span></label>}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end"><button type="button" disabled={busy} onClick={() => setMode(null)} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button><button type="submit" disabled={busy || !role || (!allEvents && (!events.length || !access.length))} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-bold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">{mode === 'invite' ? <MailPlus size={16}/> : <Check size={16}/>} {busy ? 'Saving…' : mode === 'invite' ? 'Send invitation link' : 'Save changes'}</button></div>
        </form>
      </section>
    </div>}
  </div>;
}
