import Link from 'next/link';
import { ArrowUpRight, Info } from 'lucide-react';
import { AdminPage } from '@/components/admin/admin-ui';
import { requireInternalRoles } from '@/lib/auth/rbac';

export default async function MaintenanceSettingsPage() {
  await requireInternalRoles(['super_admin']);
  return <AdminPage title="Maintenance" description="Review the controls RaceDeck currently supports for limiting platform availability." compactTop compactSections>
    <section className="rounded-xl border border-blue-200 bg-white p-4 sm:p-5"><div className="flex items-start gap-3"><Info size={19} className="mt-0.5 shrink-0 text-blue-700" aria-hidden="true" /><div><h2 className="font-bold text-[#071b41]">No global maintenance mode is configured</h2><p className="mt-1 text-sm leading-5 text-slate-600">RaceDeck has no platform-wide maintenance switch or public maintenance message. Registration availability is configured per event. No global control is shown here because it could interrupt checkout, webhooks, reconciliation, or email processing.</p><Link href="/admin/events" className="mt-3 inline-flex min-h-9 items-center gap-1 text-sm font-bold text-orange-700 hover:underline">Open event management<ArrowUpRight size={14} aria-hidden="true" /></Link></div></div></section>
  </AdminPage>;
}
