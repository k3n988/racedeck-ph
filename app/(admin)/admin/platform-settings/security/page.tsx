import Link from 'next/link';
import { ArrowUpRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { AdminPage } from '@/components/admin/admin-ui';
import { requireInternalRoles } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';

export default async function SecuritySettingsPage() {
  const context = await requireInternalRoles(['super_admin']);
  const db = createAdminClient();
  const { count: activeRoleAssignments } = await db.from('racedeck_internal_user_roles').select('user_id', { head: true, count: 'exact' }).eq('is_active', true);
  return <AdminPage title="Access & Security" description="Review the signed-in administrator context and open the existing access-control and audit tools." compactTop compactSections>
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex items-center gap-2"><ShieldCheck size={18} className="text-slate-600" aria-hidden="true" /><h2 className="font-bold text-[#071b41]">Administrator access</h2></div><dl className="mt-3 grid gap-3 sm:grid-cols-3"><div><dt className="text-xs font-semibold text-slate-500">Signed-in account</dt><dd className="mt-1 break-all text-sm font-medium text-slate-900">{context.user.email ?? 'Email unavailable'}</dd></div><div><dt className="text-xs font-semibold text-slate-500">Internal roles</dt><dd className="mt-1 flex flex-wrap gap-1.5">{context.internalRoles.map((role) => <span key={role} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold capitalize text-slate-700">{role.replaceAll('_', ' ')}</span>)}</dd></div><div><dt className="text-xs font-semibold text-slate-500">Active role assignments</dt><dd className="mt-1 text-sm font-semibold text-slate-900">{activeRoleAssignments ?? 'Unavailable'}</dd></div></dl><p className="mt-3 text-xs leading-5 text-slate-500">Platform settings routes and sensitive APIs enforce Super Admin authorization on the server. Session inventory and MFA status are not exposed by the current authentication integration.</p></section>
    <section className="grid gap-3 sm:grid-cols-2">{[
      { title: 'Staff roles and permissions', description: 'Manage internal role assignments in the existing admin module.', href: '/admin/roles-permissions', label: 'Manage access', icon: ShieldCheck },
      { title: 'Audit logs', description: 'Review recorded platform and administrator activity.', href: '/admin/audit-logs', label: 'Review audit logs', icon: LockKeyhole },
    ].map(({ title, description, href, label, icon: Icon }) => <article key={href} className="rounded-xl border border-slate-200 bg-white p-4"><Icon size={18} className="text-slate-500" aria-hidden="true" /><h2 className="mt-2 font-bold text-[#071b41]">{title}</h2><p className="mt-1 text-sm leading-5 text-slate-500">{description}</p><Link href={href} className="mt-3 inline-flex min-h-9 items-center gap-1 text-sm font-bold text-orange-700 hover:underline">{label}<ArrowUpRight size={14} aria-hidden="true" /></Link></article>)}</section>
  </AdminPage>;
}
