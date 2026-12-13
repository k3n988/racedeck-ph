import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminPage, Money, StatCard, StatusBadge } from '@/components/admin/admin-ui';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireInternalRoles } from '@/lib/auth/rbac';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateTime = (value: string | null) => value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';

export default async function ReconciliationDetails({ params }: { params: { reconciliationId: string } }) {
  await requireInternalRoles(['finance', 'admin', 'super_admin']);
  if (!UUID.test(params.reconciliationId)) notFound();
  const db = createAdminClient();
  const result = await db.from('finance_reconciliation_records').select('id,reconciliation_reference,organization_id,reconciliation_period_start,reconciliation_period_end,gateway_provider,gateway_reported_gross_amount,recorded_gross_payments,refunds_amount,net_collected_amount,gateway_reported_net_collected_amount,platform_fees_amount,processing_fees_amount,other_adjustments_amount,organizer_split_amount,discrepancy_amount,discrepancy_status,status,reconciled_by,reconciled_at,notes,created_at,updated_at,organizations(name)').eq('id', params.reconciliationId).maybeSingle();
  if (result.error) return <AdminPage showHeading title="Reconciliation details" description="Inspect the finance batch and its recorded values." action={<Link href="/admin/finance/reconciliation" className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold">Back to reconciliation</Link>}><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Reconciliation details could not be loaded. Refresh to try again.</p></AdminPage>;
  const record = result.data;
  if (!record) notFound();
  const currency = 'PHP';
  const field = (label: string, value: React.ReactNode) => <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm font-semibold text-slate-800">{value}</dd></div>;

  return <AdminPage eyebrow="Platform / Finance" title={record.reconciliation_reference} description="Review gateway and RaceDeck totals for this reconciliation batch." showHeading compactTop compactSections action={<Link href="/admin/finance/reconciliation" className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-[#071b41]">← Reconciliation list</Link>}>
    <div className="flex flex-wrap items-center gap-2"><StatusBadge value={record.status} /><StatusBadge value={record.discrepancy_status === 'open' ? 'discrepancy open' : record.discrepancy_status} />{record.organizations?.name && <span className="text-sm text-slate-600">Organization: {record.organizations.name}</span>}</div>
    <section aria-label="Reconciliation totals" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Gateway gross" value={<Money value={Number(record.gateway_reported_gross_amount)} currency={currency} />} /><StatCard label="Recorded gross" value={<Money value={Number(record.recorded_gross_payments)} currency={currency} />} /><StatCard label="Net collected" value={<Money value={Number(record.net_collected_amount)} currency={currency} />} tone="green" /><StatCard label="Difference" value={<Money value={Number(record.discrepancy_amount)} currency={currency} />} tone={Number(record.discrepancy_amount) ? 'orange' : 'plain'} /></section>
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="text-lg font-extrabold text-[#071b41]">Batch details</h2><dl className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">{field('Gateway provider', record.gateway_provider ?? 'Not set')}{field('Period start', dateTime(record.reconciliation_period_start))}{field('Period end', dateTime(record.reconciliation_period_end))}{field('Refunds', <Money value={Number(record.refunds_amount)} currency={currency} />)}{field('Gateway reported net', record.gateway_reported_net_collected_amount == null ? 'Not provided' : <Money value={Number(record.gateway_reported_net_collected_amount)} currency={currency} />)}{field('Platform fees', <Money value={Number(record.platform_fees_amount)} currency={currency} />)}{field('Processing fees', <Money value={Number(record.processing_fees_amount)} currency={currency} />)}{field('Other adjustments', <Money value={Number(record.other_adjustments_amount)} currency={currency} />)}{field('Organizer split', <Money value={Number(record.organizer_split_amount)} currency={currency} />)}{field('Reviewed at', dateTime(record.reconciled_at))}{field('Created', dateTime(record.created_at))}{field('Updated', dateTime(record.updated_at))}</dl>{record.notes && <div className="mt-4 border-t border-slate-100 pt-3"><h3 className="text-sm font-bold text-[#071b41]">Finance notes</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{record.notes}</p></div>}</section>
  </AdminPage>;
}
