import { CalendarClock, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { AdminPage } from '@/components/admin/admin-ui';
import { getSavedPaymentFeeConfig } from '@/lib/payments/fee-configuration.repository';
import { onlyPlatformPaymentMethods, PLATFORM_PAYMENT_METHOD_IDS } from '@/lib/payments/platform-payment-methods';
import { requireInternalRoles } from '@/lib/auth/rbac';
import FinancialFeeSettings, { type FinancialFeeConfiguration } from '../financial-fee-settings';

export const dynamic = 'force-dynamic';

const dateTime = (value?: string) => value ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';

export default async function PaymentsSettingsPage() {
  await requireInternalRoles(['super_admin']);
  const config = await getSavedPaymentFeeConfig().catch(() => null);
  const payMongoSecretConfigured = Boolean(process.env.PAYMONGO_SECRET_KEY?.trim());
  const liveEnabled = process.env.PAYMONGO_LIVE_PAYMENTS_ENABLED === 'true' && payMongoSecretConfigured;
  const settings: FinancialFeeConfiguration | null = config ? {
    version: Number(config.version), effectiveAt: config.effectiveAt,
    serviceFeeCents: 3000,
    feeAllocation: 'customer_pass_through',
    customerPassThroughEnabled: true,
    methods: onlyPlatformPaymentMethods(Object.fromEntries(PLATFORM_PAYMENT_METHOD_IDS.map((name) => {
      const fee = config.methods[name];
      return [name, {
      enabled: fee.enabled,
      percentBps: Math.round(fee.percentagePpm / 100),
      fixedFeeCents: fee.fixedFeeCents,
      vatBps: config.processingFeeVatBps,
      customerPassThroughPermitted: fee.customerPassThroughPermitted,
      }];
    }))),
  } : null;

  return <AdminPage title="Fees & Payments" description="Versioned fees and the payment methods supported by RaceDeck checkout." compactTop compactSections>
    <section className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">RaceDeck administration fee</p><p className="mt-1 text-xl font-black tabular-nums text-[#071b41]">PHP 30.00</p><p className="mt-1 text-xs leading-5 text-slate-500">Current seeded fee per paid participant. Applicable only where the fee configuration says it is owed.</p></div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Active configuration</p><p className="mt-1 text-xl font-black text-[#071b41]">{config ? `v${config.version}` : 'Unavailable'}</p><p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><CalendarClock size={13} aria-hidden="true" />Effective {dateTime(config?.effectiveAt)}</p></div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">PayMongo checkout</p><p className="mt-1 text-base font-bold text-[#071b41]">{liveEnabled ? 'Live switch enabled' : 'Live payments gated'}</p><p className="mt-1 text-xs leading-5 text-slate-500">Credential presence is not provider verification. Live checkout requires the deployment switch and a configured key.</p></div>
    </section>
    <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm leading-5 text-blue-950">Organizer registration revenue, RaceDeck fees, processing fees, discounts, refunds, and settlement amounts use separate transaction snapshots. No split-settlement capability is configured here.</p>
    {settings ? <FinancialFeeSettings initialConfig={settings} livePaymentsEnabled={liveEnabled} /> : <section role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Fee configuration is unavailable. Check the local payment fee migration and database connection.</section>}
    <Link href="/admin/finance/platform-fees" className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-orange-700 hover:underline">View platform fee transactions<ExternalLink size={14} aria-hidden="true" /></Link>
  </AdminPage>;
}
