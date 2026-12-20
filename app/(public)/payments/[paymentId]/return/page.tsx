'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Status = 'pending' | 'processing' | 'succeeded' | 'failed' | 'expired' | 'cancelled' | 'partially_refunded' | 'refunded' | 'unavailable';

export default function PaymentReturnPage({ params }: { params: { paymentId: string } }) {
  const [status, setStatus] = useState<Status>('pending');
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeError, setChangeError] = useState('');

  useEffect(() => {
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch(`/api/public/payments/${encodeURIComponent(params.paymentId)}/status`, { cache: 'no-store' });
        const result = await response.json().catch(() => ({})) as { status?: Status; checkout_url?: string | null };
        const nextStatus = response.ok && result.status ? result.status : 'unavailable';
        if (!active) return;
        setStatus(nextStatus);
        setCheckoutUrl(typeof result.checkout_url === 'string' ? result.checkout_url : null);
        if ((nextStatus === 'pending' || nextStatus === 'processing') && attempts < 15) {
          attempts += 1;
          timer = setTimeout(check, 2000);
        }
      } catch {
        if (active) setStatus('unavailable');
      }
    };
    void check();
    return () => { active = false; clearTimeout(timer); };
  }, [params.paymentId]);

  const title = status === 'succeeded'
    ? 'Payment confirmed'
    : status === 'pending'
      ? 'Payment is still pending'
    : status === 'failed' || status === 'expired' || status === 'cancelled'
      ? 'Payment not completed'
      : status === 'unavailable'
        ? 'Payment status unavailable'
        : 'Checking your payment';
  const message = status === 'succeeded'
    ? 'Your payment has been verified. RaceDeck will send your registration confirmation separately.'
    : status === 'pending'
      ? 'No verified payment has been received yet. You can reopen the original checkout to continue with the selected payment method.'
    : status === 'failed' || status === 'expired' || status === 'cancelled'
      ? 'This payment was not completed. Return to the event registration page to review your options.'
      : status === 'unavailable'
        ? 'We could not verify this payment right now. Check your email for an update or contact RaceDeck support.'
        : 'PayMongo is processing your payment. This page will update when RaceDeck receives verified confirmation.';

  async function changePaymentMethod() {
    setChangeBusy(true);
    setChangeError('');
    try {
      const response = await fetch(`/api/public/payments/${encodeURIComponent(params.paymentId)}/expire`, { method: 'POST' });
      const result = await response.json().catch(() => ({})) as { event_id?: string; error?: string };
      if (!response.ok || !result.event_id) {
        setChangeError(result.error ?? 'The existing checkout could not be safely changed.');
        return;
      }
      window.location.assign(`/events/${encodeURIComponent(result.event_id)}/register`);
    } catch {
      setChangeError('The existing checkout could not be safely changed. Check its status before trying again.');
    } finally {
      setChangeBusy(false);
    }
  }

  return (
    <main className="min-h-[60vh] bg-slate-50 px-4 py-12 sm:py-20">
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10" aria-live="polite">
        <p className="text-sm font-bold uppercase tracking-wide text-orange-600">RaceDeck</p>
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">{message}</p>
        {status === 'pending' && checkoutUrl && <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <a href={checkoutUrl} rel="noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-orange-600 px-5 py-2 text-sm font-bold text-white hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Resume payment</a>
          <button type="button" onClick={() => void changePaymentMethod()} disabled={changeBusy} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-wait disabled:opacity-60">{changeBusy ? 'Closing current checkout…' : 'Change payment method'}</button>
        </div>}
        {changeError && <p className="mt-3 text-sm text-red-700" role="alert">{changeError}</p>}
        {(status === 'failed' || status === 'expired' || status === 'cancelled' || status === 'unavailable' || status === 'succeeded') && (
          <Link href="/events" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-orange-600 px-5 py-2 text-sm font-bold text-white hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">
            Browse events
          </Link>
        )}
      </section>
    </main>
  );
}
