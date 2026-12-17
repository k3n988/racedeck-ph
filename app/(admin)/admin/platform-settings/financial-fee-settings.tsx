'use client';

import { useState } from 'react';
import { Check, CircleHelp, LoaderCircle, Save, TriangleAlert } from 'lucide-react';

type FeeAllocation = 'merchant_absorbs' | 'organizer_absorbs' | 'customer_pass_through';
type MethodFee = { enabled: boolean; percentBps: number; fixedFeeCents: number; vatBps: number; customerPassThroughPermitted?: boolean };
export type FinancialFeeConfiguration = {
  version: number;
  serviceFeeCents: number;
  feeAllocation: FeeAllocation;
  customerPassThroughEnabled?: boolean;
  methods: Record<string, MethodFee>;
};

const methodNames: Record<string, string> = {
  qrph: 'QR Ph',
  gcash: 'GCash',
  paymaya: 'Maya',
  maya: 'Maya',
  grabpay: 'GrabPay',
  grab_pay: 'GrabPay',
  shopeepay: 'ShopeePay',
  shopee_pay: 'ShopeePay',
  local_cards: 'Local cards',
  cards: 'Local cards',
  international_cards: 'International cards',
  billease: 'BillEase',
  qrph_instant_settlement: 'QR Ph instant settlement',
  direct_online_banking: 'Direct online banking',
  online_banking: 'Direct online banking',
};

const isDirectBanking = (method: string) => /direct.*bank|online.*bank/i.test(method);
const money = (cents: number) => (Math.max(0, cents) / 100).toFixed(2);
const rate = (bps: number) => (Math.max(0, bps) / 100).toFixed(2);

export default function FinancialFeeSettings({ initialConfig }: { initialConfig: FinancialFeeConfiguration }) {
  const [configuration, setConfiguration] = useState<FinancialFeeConfiguration>(() => structuredClone(initialConfig));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const updateMethod = (method: string, changes: Partial<MethodFee>) => {
    setConfiguration((current) => ({
      ...current,
      methods: { ...current.methods, [method]: { ...current.methods[method], ...changes } },
    }));
    setFeedback(null);
  };

  const updatePassThroughAcknowledgment = (enabled: boolean) => {
    setConfiguration((current) => ({ ...current, customerPassThroughEnabled: enabled }));
    setFeedback(null);
  };

  const save = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/financial-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configuration }),
      });
      const body = await response.json().catch(() => null) as { configuration?: FinancialFeeConfiguration; error?: string } | null;
      if (!response.ok || !body?.configuration) throw new Error(body?.error || 'Financial fee settings could not be saved.');
      setConfiguration(body.configuration);
      setFeedback({ kind: 'success', text: `Settings saved as configuration v${body.configuration.version}.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Financial fee settings could not be saved.' });
    } finally {
      setSaving(false);
    }
  };

  return <section aria-labelledby="financial-fees-heading" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
      <div>
        <h2 id="financial-fees-heading" className="text-lg font-bold text-[#071b41]">Financial fee settings</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Configure versioned platform fees and payment methods. Saved rates apply to new checkouts; existing payments retain their saved fee snapshot.</p>
      </div>
      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">Configuration v{configuration.version}</span>
    </div>

    <div className="grid gap-5 py-5 lg:grid-cols-2">
      <label className="block text-sm font-semibold text-slate-800">
        RaceDeck service fee per paid participant (PHP)
        <span className="relative mt-1.5 block max-w-xs">
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">₱</span>
          <input type="number" min="0" step="0.01" inputMode="decimal" value={money(configuration.serviceFeeCents)} onChange={(event) => { const value = Number(event.target.value); setConfiguration((current) => ({ ...current, serviceFeeCents: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 })); setFeedback(null); }} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-sm font-medium outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
        </span>
        <span className="mt-1 block text-xs font-normal text-slate-500">Charged once for each participant who owes a registration fee.</span>
      </label>

      <label className="block text-sm font-semibold text-slate-800">
        Processing fee allocation
        <select value={configuration.feeAllocation} onChange={(event) => { setConfiguration((current) => ({ ...current, feeAllocation: event.target.value as FeeAllocation })); setFeedback(null); }} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100">
          <option value="merchant_absorbs">RaceDeck / merchant absorbs</option>
          <option value="organizer_absorbs">Organizer absorbs</option>
          <option value="customer_pass_through">Customer pass-through (where permitted)</option>
        </select>
        <span className="mt-1 block text-xs font-normal text-slate-500">Customer pass-through requires an approved payment method and merchant arrangement.</span>
      </label>
    </div>

    {configuration.feeAllocation === 'customer_pass_through' && <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <label className="flex items-start gap-2 text-sm font-semibold text-amber-950"><input type="checkbox" checked={configuration.customerPassThroughEnabled === true} onChange={(event) => updatePassThroughAcknowledgment(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-amber-400 text-orange-600 focus:ring-orange-500" /><span>Merchant arrangements and local rules permit PayMongo to pass applicable fees to customers for selected methods.</span></label>
      <p className="mt-2 pl-6 text-xs leading-5 text-amber-900">When enabled, RaceDeck asks PayMongo to apply its supported pass-on-fees option. RaceDeck will not add a manual processing fee to the checkout amount.</p>
    </div>}

    <div className="border-t border-slate-100 pt-4">
      <div className="mb-3">
        <h3 className="font-bold text-slate-900">PayMongo method rates</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">Rates use basis points (100 bps = 1%). Fixed fees and VAT are applied per provider transaction.</p>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">Saving enabled methods does not open participant checkout. Live collection also requires an approved merchant setup and the deployment switch <code>PAYMONGO_LIVE_PAYMENTS_ENABLED=true</code> together with a configured PayMongo secret key.</p>
      </div>
      <div className="space-y-3">
        {Object.entries(configuration.methods).map(([method, fee]) => {
          const directBanking = isDirectBanking(method);
          const label = methodNames[method.toLowerCase()] ?? method.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
          return <fieldset key={method} className="rounded-xl border border-slate-200 p-3 sm:p-4">
            <legend className="sr-only">{label} fee configuration</legend>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <input id={`fee-enabled-${method}`} type="checkbox" checked={fee.enabled} onChange={(event) => updateMethod(method, { enabled: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500" />
                <label htmlFor={`fee-enabled-${method}`} className="font-semibold text-slate-900">{label}</label>
                {directBanking && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800"><TriangleAlert size={13} aria-hidden="true" />Rate unverified</span>}
              </div>
              {directBanking && <p className="basis-full pl-7 text-xs leading-5 text-amber-800 sm:basis-auto sm:pl-0">Confirm bank pricing with PayMongo before enabling. Disabled by default.</p>}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-600">Percent rate (%)<input type="number" min="0" step="0.01" inputMode="decimal" value={rate(fee.percentBps)} onChange={(event) => { const value = Number(event.target.value); updateMethod(method, { percentBps: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
              <label className="text-xs font-semibold text-slate-600">Fixed fee (PHP)<input type="number" min="0" step="0.01" inputMode="decimal" value={money(fee.fixedFeeCents)} onChange={(event) => { const value = Number(event.target.value); updateMethod(method, { fixedFeeCents: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
              <label className="col-span-2 text-xs font-semibold text-slate-600 sm:col-span-1">VAT on fee (%)<input type="number" min="0" step="0.01" inputMode="decimal" value={rate(fee.vatBps)} onChange={(event) => { const value = Number(event.target.value); updateMethod(method, { vatBps: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
            </div>
            <label className="mt-3 flex items-start gap-2 text-xs font-medium text-slate-700"><input type="checkbox" checked={fee.customerPassThroughPermitted === true} disabled={!fee.enabled || directBanking} onChange={(event) => updateMethod(method, { customerPassThroughPermitted: event.target.checked })} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 disabled:opacity-50" /><span>Allow customer fee pass-through for this method only after the merchant arrangement has been confirmed.</span></label>
          </fieldset>;
        })}
        {!Object.keys(configuration.methods).length && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No payment methods are configured yet.</p>}
      </div>
    </div>

    <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p role="status" aria-live="polite" className={`min-h-5 text-sm ${feedback?.kind === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>{feedback && <span className="inline-flex items-center gap-1.5">{feedback.kind === 'success' ? <Check size={15} aria-hidden="true" /> : <CircleHelp size={15} aria-hidden="true" />}{feedback.text}</span>}</p>
      <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-orange-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-wait disabled:opacity-60">
        {saving ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Save size={17} aria-hidden="true" />}{saving ? 'Saving settings…' : 'Save fee settings'}
      </button>
    </div>
  </section>;
}
