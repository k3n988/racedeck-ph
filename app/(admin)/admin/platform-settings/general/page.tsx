import { ExternalLink } from 'lucide-react';
import { AdminPage } from '@/components/admin/admin-ui';
import { requireInternalRoles } from '@/lib/auth/rbac';

export const dynamic = 'force-dynamic';

function configuredSite() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try { return new URL(raw).origin; } catch { return null; }
}

const values = (site: string | null) => [
  { label: 'Platform display name', value: 'RaceDeck PH', source: 'Brand constant' },
  { label: 'Registered business name', value: 'E-TERNAL SOFTWARE DEVELOPMENT SERVICES', source: 'Business identity' },
  { label: 'Business address', value: 'Blk 8 Lot 16 Paglaum Village, Brgy. Mansilingan, Bacolod City, Philippines', source: 'Published legal page · read-only' },
  { label: 'Customer support email', value: 'racedecksupport@gmail.com', source: 'Published support contact · read-only' },
  { label: 'Customer support phone', value: '0967 763 6730', source: 'Published legal contact · read-only' },
  { label: 'Official website', value: site ?? 'Deployment URL not configured', source: 'Deployment-managed' },
  { label: 'Official social links', value: 'Not configured', source: 'No platform profile source exists' },
  { label: 'Default currency', value: 'PHP · Philippine peso', source: 'Application payment configuration' },
  { label: 'Default timezone', value: 'Asia/Manila', source: 'Application date and time handling' },
];

export default async function GeneralSettingsPage() {
  await requireInternalRoles(['super_admin']);
  const site = configuredSite();
  return <AdminPage title="General Settings" description="Platform identity and defaults used by the existing application." compactTop compactSections>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-4 py-3 sm:px-5"><h2 className="font-bold text-[#071b41]">Platform information</h2><p className="mt-1 text-sm text-slate-500">Values are read-only here because RaceDeck does not yet have a shared editable platform-profile store.</p></div>
      <dl className="divide-y divide-slate-100">
        {values(site).map((item) => <div key={item.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center sm:px-5"><dt className="text-sm font-semibold text-slate-700">{item.label}</dt><dd className="min-w-0"><span className="block break-words text-sm text-slate-900">{item.value === site && site ? <a className="inline-flex items-center gap-1 text-orange-700 underline-offset-2 hover:underline" href={site} target="_blank" rel="noreferrer">{site}<ExternalLink size={13} aria-hidden="true" /></a> : item.value === 'racedecksupport@gmail.com' ? <a className="text-orange-700 underline-offset-2 hover:underline" href="mailto:racedecksupport@gmail.com">{item.value}</a> : item.value}</span><span className="mt-0.5 block text-xs text-slate-500">{item.source}</span></dd></div>)}
      </dl>
    </section>
  </AdminPage>;
}
