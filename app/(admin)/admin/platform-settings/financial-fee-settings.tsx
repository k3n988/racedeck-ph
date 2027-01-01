'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, CircleHelp, LoaderCircle, Save } from 'lucide-react';
import { onlyPlatformPaymentMethods, PLATFORM_PAYMENT_METHOD_IDS, setPaymentMethodEnabled } from '@/lib/payments/platform-payment-methods';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';

type MethodFee = { enabled: boolean; percentBps: number; fixedFeeCents: number; vatBps: number; customerPassThroughPermitted: boolean };
export type FinancialFeeConfiguration = {
  version: number;
  effectiveAt?: string | null;
  serviceFeeCents: 3000;
  feeAllocation: 'customer_pass_through';
  customerPassThroughEnabled?: boolean;
  methods: Record<string, MethodFee>;
};

const methodNames: Record<string, string> = {
  qrph: 'QR Ph',
  gcash: 'GCash',
  paymaya: 'Maya',
  maya: 'Maya',
  shopeepay: 'ShopeePay',
  shopee_pay: 'ShopeePay',
  local_card: 'Debit / credit cards (Philippines)',
  international_card: 'Debit / credit cards (international)',
};

const money = (cents: number) => (Math.max(0, cents) / 100).toFixed(2);
const rate = (bps: number) => (Math.max(0, bps) / 100).toFixed(2);
const supportedConfiguration = (value: FinancialFeeConfiguration): FinancialFeeConfiguration => ({
  ...value,
  methods: onlyPlatformPaymentMethods(value.methods),
});

function rebaseConfiguration(
  current: FinancialFeeConfiguration,
  previousBaseline: FinancialFeeConfiguration,
  freshBaseline: FinancialFeeConfiguration,
): FinancialFeeConfiguration {
  const methods = { ...freshBaseline.methods };
  for (const [method, currentFee] of Object.entries(current.methods)) {
    const previousFee = previousBaseline.methods[method];
    const freshFee = freshBaseline.methods[method];
    if (!previousFee || !freshFee) continue;
    methods[method] = {
      enabled: currentFee.enabled !== previousFee.enabled ? currentFee.enabled : freshFee.enabled,
      percentBps: currentFee.percentBps !== previousFee.percentBps ? currentFee.percentBps : freshFee.percentBps,
      fixedFeeCents: currentFee.fixedFeeCents !== previousFee.fixedFeeCents ? currentFee.fixedFeeCents : freshFee.fixedFeeCents,
      vatBps: currentFee.vatBps !== previousFee.vatBps ? currentFee.vatBps : freshFee.vatBps,
      customerPassThroughPermitted: currentFee.customerPassThroughPermitted !== previousFee.customerPassThroughPermitted
        ? currentFee.customerPassThroughPermitted
        : freshFee.customerPassThroughPermitted,
    };
  }
  return { ...freshBaseline, methods };
}

export default function FinancialFeeSettings({ initialConfig, livePaymentsEnabled }: { initialConfig: FinancialFeeConfiguration; livePaymentsEnabled: boolean }) {
  const [configuration, setConfiguration] = useState<FinancialFeeConfiguration>(() => supportedConfiguration(structuredClone(initialConfig)));
  const [baseline, setBaseline] = useState<FinancialFeeConfiguration>(() => supportedConfiguration(structuredClone(initialConfig)));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const hasChanges = JSON.stringify(configuration) !== JSON.stringify(baseline);
  const currentValues = useRef({ configuration, baseline });
  currentValues.current = { configuration, baseline };

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/admin/financial-settings', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return null;
        const body = await response.json().catch(() => null) as { configuration?: FinancialFeeConfiguration } | null;
        return body?.configuration ? supportedConfiguration(body.configuration) : null;
      })
      .then((freshConfiguration) => {
        if (!freshConfiguration || controller.signal.aborted) return;
        const latest = currentValues.current;
        if (JSON.stringify(latest.configuration) !== JSON.stringify(latest.baseline)) return;
        setConfiguration(freshConfiguration);
        setBaseline(freshConfiguration);
      })
      .catch(() => { /* Keep the server-rendered settings if a background refresh fails. */ });
    return () => controller.abort();
  }, []);

  const unsavedGuard = useUnsavedChangesGuard({
    isDirty: hasChanges,
    isSaving: saving,
    saveChanges: () => save(),
    discardChanges: () => { setConfiguration(structuredClone(baseline)); setFeedback(null); },
  });

  const updateMethod = (method: string, changes: Partial<MethodFee>) => {
    setConfiguration((current) => {
      const updated = { ...current.methods[method], ...changes };
      const nextMethod = changes.enabled === undefined ? updated : setPaymentMethodEnabled(updated, changes.enabled);
      return { ...current, methods: { ...current.methods, [method]: nextMethod } };
    });
    setFeedback(null);
  };

  const save = async (confirmApply = true): Promise<boolean> => {
    if (!hasChanges || (confirmApply && !window.confirm('Apply this fee configuration to eligible new checkouts? Existing transaction pricing will remain unchanged.'))) return false;
    setSaving(true);
    setFeedback(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch('/api/admin/financial-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configuration: supportedConfiguration(configuration) }),
        signal: controller.signal,
      });
      const body = await response.json().catch(() => null) as { configuration?: FinancialFeeConfiguration; error?: string } | null;
      if (response.status === 409 && body?.configuration) {
        const freshBaseline = supportedConfiguration(body.configuration);
        const latest = currentValues.current;
        setBaseline(freshBaseline);
        setConfiguration(rebaseConfiguration(latest.configuration, latest.baseline, freshBaseline));
        setFeedback({
          kind: 'error',
          text: `Fee settings changed in another session. Your edits were kept on configuration v${freshBaseline.version}; review them and save again.`,
        });
        return false;
      }
      if (!response.ok || !body?.configuration) throw new Error(body?.error || 'Financial fee settings could not be saved.');
      setConfiguration(body.configuration);
      setBaseline(body.configuration);
      setFeedback({ kind: 'success', text: `Settings saved as configuration v${body.configuration.version}. New eligible checkouts will use this version.` });
      return true;
    } catch (error) {
      const message = controller.signal.aborted
        ? 'The save request timed out. Refresh settings to check whether it saved before trying again.'
        : error instanceof Error ? error.message : 'Financial fee settings could not be saved.';
      setFeedback({ kind: 'error', text: message });
      return false;
    } finally {
      window.clearTimeout(timeoutId);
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
        <span className="mt-1.5 block max-w-xs rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold tabular-nums text-slate-800">PHP {money(3_000)}</span>
        <span className="mt-1 block text-xs font-normal text-slate-500">Fixed at PHP 30.00 once for each participant who owes a registration fee.</span>
      </label>

      <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950">
        <p className="font-bold">Default processing fee policy: Customer pays where approved</p>
        <p className="mt-1 text-xs leading-5">This platform policy is fixed. A fee is added only for methods a Super Admin has explicitly approved after checking the merchant agreement and applicable rules. Unverified methods stay fee-free at checkout.</p>
      </div>
    </div>

    <div className="border-t border-slate-100 pt-4">
      <div className="mb-3">
        <h3 className="font-bold text-slate-900">PayMongo method rates</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">Rates use basis points (100 bps = 1%). Fixed fees and VAT are applied per provider transaction.</p>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">Saving enabled methods does not open participant checkout. Live collection also requires an approved merchant setup and the deployment switch <code>PAYMONGO_LIVE_PAYMENTS_ENABLED=true</code> together with a configured PayMongo secret key.</p>
      </div>
      <div className="space-y-3">
        {Object.entries(configuration.methods).filter(([method]) => PLATFORM_PAYMENT_METHOD_IDS.includes(method as typeof PLATFORM_PAYMENT_METHOD_IDS[number])).map(([method, fee]) => {
          const label = methodNames[method.toLowerCase()] ?? method.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
          return <fieldset key={method} className="rounded-xl border border-slate-200 p-3 sm:p-4">
            <legend className="sr-only">{label} fee configuration</legend>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <input id={`fee-enabled-${method}`} type="checkbox" checked={fee.enabled} onChange={(event) => updateMethod(method, { enabled: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500" />
                <label htmlFor={`fee-enabled-${method}`} className="font-semibold text-slate-900">{label}</label>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${fee.enabled && livePaymentsEnabled ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{fee.enabled ? livePaymentsEnabled ? 'Checkout active' : 'Configured · live gated' : 'Disabled'}</span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-600">Percent rate (%)<input type="number" min="0" step="0.01" inputMode="decimal" value={rate(fee.percentBps)} onChange={(event) => { const value = Number(event.target.value); updateMethod(method, { percentBps: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
              <label className="text-xs font-semibold text-slate-600">Fixed fee (PHP)<input type="number" min="0" step="0.01" inputMode="decimal" value={money(fee.fixedFeeCents)} onChange={(event) => { const value = Number(event.target.value); updateMethod(method, { fixedFeeCents: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
              <label className="col-span-2 text-xs font-semibold text-slate-600 sm:col-span-1">VAT on fee (%)<input type="number" min="0" step="0.01" inputMode="decimal" value={rate(fee.vatBps)} onChange={(event) => { const value = Number(event.target.value); updateMethod(method, { vatBps: Number.isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0 }); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" /></label>
            </div>
            <label className="mt-3 flex items-start gap-2 text-xs font-medium text-slate-700"><input type="checkbox" checked={fee.customerPassThroughPermitted} disabled={!fee.enabled} onChange={(event) => updateMethod(method, { customerPassThroughPermitted: event.target.checked })} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 disabled:opacity-50" /><span>Customer fee pass-through for this method; automatically selected when enabled. Uncheck if the merchant agreement or applicable rules restrict it.</span></label>
          </fieldset>;
        })}
        {!Object.keys(configuration.methods).length && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No payment methods are configured yet.</p>}
      </div>
    </div>

    <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p role="status" aria-live="polite" className={`min-h-5 text-sm ${feedback?.kind === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>{feedback && <span className="inline-flex items-center gap-1.5">{feedback.kind === 'success' ? <Check size={15} aria-hidden="true" /> : <CircleHelp size={15} aria-hidden="true" />}{feedback.text}</span>}</p>
      <button type="button" onClick={() => void save()} disabled={saving || !hasChanges} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-orange-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Save size={17} aria-hidden="true" />}{saving ? 'Saving settings…' : 'Save fee settings'}
      </button>
    </div>
    {unsavedGuard.dialog}
  </section>;
}
