import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { AdminPage, StatusBadge } from '@/components/admin/admin-ui';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireInternalRoles } from '@/lib/auth/rbac';

export const dynamic = 'force-dynamic';
const timestamp = (value: string) => new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'full', timeStyle: 'medium' });
const shortId = (value: string | null) => value ? `${value.slice(0, 8)}…` : '—';
function redact(value: unknown, key = ''): unknown {
  if (/(email|phone|mobile|address|token|secret|password|account_number|birthdate)/i.test(key)) return '[redacted]';
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [childKey, redact(childValue, childKey)]));
  return value;
}

export default async function AuditLogDetailPage({ params }: { params: { logId: string } }) {
  await requireInternalRoles(['finance', 'admin', 'super_admin']);
  const db = createAdminClient();
  const { data: log, error } = await db.from('audit_logs').select('id,actor_user_id,actor_role_context,action,resource_type,resource_id,organization_id,event_id,previous_values,new_values,metadata,ip_address,user_agent,occurred_at').eq('id', params.logId).maybeSingle();
  if (error) return <AdminPage showHeading compactTop compactSections title="Audit record" description="Inspect an immutable platform audit entry."><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Audit record could not be loaded.</p></AdminPage>;
  if (!log) notFound();
  const { data: actorProfile } = log.actor_user_id
    ? await db.from('user_profiles').select('id,first_name,last_name,avatar_path').eq('id', log.actor_user_id).maybeSingle()
    : { data: null };
  const actorName = actorProfile ? [actorProfile.first_name, actorProfile.last_name].filter(Boolean).join(' ').trim() || 'Unknown user' : log.actor_user_id ? 'Unknown user' : 'System';
  const actorAvatarPath = actorProfile?.avatar_path?.startsWith(`${log.actor_user_id}/`) ? actorProfile.avatar_path : null;
  const { data: signedActorAvatar } = actorAvatarPath
    ? await db.storage.from('profile-avatars').createSignedUrl(actorAvatarPath, 3600)
    : { data: null };
  const snapshots = [
    { title: 'Previous values', value: redact(log.previous_values) },
    { title: 'New values', value: redact(log.new_values) },
    { title: 'Metadata', value: redact(log.metadata) },
  ];
  return <AdminPage showHeading compactTop compactSections title="Audit record" description={`${log.action.replaceAll('_', ' ')} · ${timestamp(log.occurred_at)}`} action={<Link href="/admin/audit-logs" className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold hover:border-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">← Audit logs</Link>}>
    <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-3"><div><p className="text-xs font-bold uppercase text-slate-500">Action</p><p className="mt-1 font-semibold capitalize">{log.action.replaceAll('_', ' ')}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Resource</p><div className="mt-1"><StatusBadge value={log.resource_type} /></div></div><div><p className="text-xs font-bold uppercase text-slate-500">Timestamp</p><p className="mt-1">{timestamp(log.occurred_at)}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Actor / role</p><div className="mt-1 flex min-w-0 items-center gap-2">{signedActorAvatar?.signedUrl ? <Image src={signedActorAvatar.signedUrl} alt={`${actorName} profile`} width={34} height={34} unoptimized className="h-[34px] w-[34px] shrink-0 rounded-full border border-slate-200 object-cover" /> : <span aria-hidden="true" className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-orange-50 text-xs font-extrabold text-orange-700">{actorName.slice(0, 1).toUpperCase()}</span>}<span className="min-w-0"><span className="block truncate font-semibold">{actorName}</span><span className="block text-xs text-slate-500">{log.actor_role_context ?? 'System'} · {shortId(log.actor_user_id)}</span></span></div></div><div><p className="text-xs font-bold uppercase text-slate-500">Resource ID</p><p className="mt-1 font-mono text-xs">{log.resource_id ?? '—'}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Organization / event</p><p className="mt-1 font-mono text-xs">{shortId(log.organization_id)} / {shortId(log.event_id)}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Request source</p><p className="mt-1 text-sm">{typeof log.ip_address === 'string' ? log.ip_address : 'Not recorded'}</p><p className="mt-1 break-all text-xs text-slate-500">{log.user_agent ?? ''}</p></div></section>
    <section className="grid gap-2 xl:grid-cols-3">{snapshots.map((snapshot) => <article key={snapshot.title} className="overflow-hidden rounded-xl border border-slate-200 bg-white"><h2 className="border-b border-slate-100 px-4 py-3 font-bold text-[#071b41]">{snapshot.title}</h2><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words p-3 text-xs leading-4 text-slate-700">{snapshot.value == null ? 'No values recorded.' : JSON.stringify(snapshot.value, null, 2)}</pre></article>)}</section>
  </AdminPage>;
}

