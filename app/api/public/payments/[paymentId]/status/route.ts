import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const statuses = new Set(['pending', 'processing', 'succeeded', 'failed', 'expired', 'cancelled', 'partially_refunded', 'refunded']);

/** Returns only a payment state for hosted-checkout return polling; no PII or amounts. */
export async function GET(_request: Request, { params }: { params: { paymentId: string } }) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.paymentId)) {
    return NextResponse.json({ error: 'Payment status is unavailable.' }, { status: 404 });
  }
  const admin = createAdminClient();
  const { data, error } = await admin.from('payments').select('status,checkout_url').eq('id', params.paymentId).maybeSingle();
  if (error || !data || !statuses.has(data.status)) return NextResponse.json({ error: 'Payment status is unavailable.' }, { status: 404 });
  const checkoutUrl = data.status === 'pending' && typeof data.checkout_url === 'string'
    && (() => { try { const url = new URL(data.checkout_url); return url.protocol === 'https:' && url.hostname === 'checkout.paymongo.com'; } catch { return false; } })()
    ? data.checkout_url
    : null;
  return NextResponse.json({ status: data.status, checkout_url: checkoutUrl }, { headers: { 'Cache-Control': 'no-store' } });
}
