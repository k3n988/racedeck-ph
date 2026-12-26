import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { PayMongoProvider } from '@/lib/payments/paymongo.provider';
import type { Json } from '@/types/database.types';
import { createCheckoutClientKey, getTrustedCheckoutClientIp, REGISTRATION_CHECKOUT_LIMITS } from '@/lib/registrations/checkout-rate-limit';

/** Expire an abandoned hosted session before a participant starts with another payment method. */
export async function POST(_request: Request, { params }: { params: { paymentId: string } }) {
  const requestOrigin = _request.headers.get('origin');
  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? _request.url).origin;
  } catch {
    return NextResponse.json({ error: 'This checkout cannot be changed.' }, { status: 403 });
  }
  if (!requestOrigin || requestOrigin !== expectedOrigin) return NextResponse.json({ error: 'This checkout cannot be changed.' }, { status: 403 });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.paymentId)) {
    return NextResponse.json({ error: 'This checkout cannot be changed.' }, { status: 404 });
  }

  const admin = createAdminClient();
  const { data: payment, error: lookupError } = await admin.from('payments')
    .select('id,event_id,registration_id,status,gateway,gateway_payment_id,metadata')
    .eq('id', params.paymentId).maybeSingle();
  if (lookupError || !payment) return NextResponse.json({ error: 'This checkout cannot be changed.' }, { status: 404 });
  const metadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
    ? payment.metadata as Record<string, unknown>
    : {};
  const alreadyExpired = payment.status === 'expired' && metadata.gateway_terminal_status === 'expired';
  if (!payment.registration_id || payment.gateway !== 'paymongo' || !payment.gateway_payment_id || (!alreadyExpired && !['pending', 'processing'].includes(payment.status))) {
    return NextResponse.json({ error: 'This checkout is no longer available to change.' }, { status: 409 });
  }

  if (!alreadyExpired) {
    const clientIp = getTrustedCheckoutClientIp(_request);
    const serviceSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!clientIp || !serviceSecret) return NextResponse.json({ error: 'This checkout cannot be changed right now. Please try again shortly.' }, { status: 503 });
    const { data: quotaAvailable, error: quotaError } = await admin.rpc('consume_registration_checkout_quota', {
      p_client_key: createCheckoutClientKey(clientIp, serviceSecret),
      p_event_id: payment.event_id,
      p_event_max: REGISTRATION_CHECKOUT_LIMITS.perEvent.requests,
      p_event_window_seconds: REGISTRATION_CHECKOUT_LIMITS.perEvent.windowSeconds,
      p_client_max: REGISTRATION_CHECKOUT_LIMITS.perClient.requests,
      p_client_window_seconds: REGISTRATION_CHECKOUT_LIMITS.perClient.windowSeconds,
    });
    if (quotaError || typeof quotaAvailable !== 'number' || !Number.isInteger(quotaAvailable) || quotaAvailable < 0) return NextResponse.json({ error: 'This checkout cannot be changed right now. Please try again shortly.' }, { status: 503 });
    if (quotaAvailable > 0) return NextResponse.json({ error: 'Too many checkout changes. Please wait before trying again.' }, { status: 429, headers: { 'Retry-After': String(quotaAvailable), 'Cache-Control': 'no-store' } });

    const providerState = await new PayMongoProvider().expireCheckoutSession(payment.gateway_payment_id);
    if (providerState !== 'expired') {
      return NextResponse.json({
        error: providerState === 'paid'
          ? 'PayMongo reports a completed payment. Wait for RaceDeck to verify it before starting another checkout.'
          : 'This payment attempt is still active or processing. Resume the existing checkout or wait for its status before changing payment methods.',
      }, { status: providerState === 'unavailable' ? 503 : 409 });
    }

    const { data: expired, error: expireError } = await admin.from('payments').update({
      status: 'expired',
      failure_message: 'Checkout expired at participant request',
      metadata: { ...metadata, gateway_terminal_status: 'expired', gateway_terminal_source: 'participant_change' } as Json,
    }).eq('id', payment.id).in('status', ['pending', 'processing']).select('id').maybeSingle();
    if (expireError) return NextResponse.json({ error: 'The checkout could not be updated. Please try again.' }, { status: 503 });
    if (!expired) return NextResponse.json({ error: 'The payment status changed. Refresh to check its latest status before continuing.' }, { status: 409 });
  }

  const registrationIds = Array.from(new Set([
    payment.registration_id,
    ...(Array.isArray(metadata.registration_ids) ? metadata.registration_ids.filter((id): id is string => typeof id === 'string') : []),
  ]));
  const { data: registrations, error: registrationLookupError } = await admin.from('registrations')
    .select('id,hold_id').eq('event_id', payment.event_id).in('id', registrationIds).eq('status', 'pending_payment');
  if (registrationLookupError) return NextResponse.json({ error: 'Checkout expired; registration cleanup is pending.' }, { status: 503 });
  if (registrations?.length) {
    const { error: registrationUpdateError } = await admin.from('registrations').update({ status: 'expired' })
      .in('id', registrations.map((row) => row.id)).eq('status', 'pending_payment');
    if (registrationUpdateError) return NextResponse.json({ error: 'Checkout expired; registration cleanup is pending.' }, { status: 503 });
    const holdIds = registrations.map((row) => row.hold_id).filter((id): id is string => Boolean(id));
    if (holdIds.length) {
      const { error: holdUpdateError } = await admin.from('registration_holds').update({ status: 'expired' })
        .in('id', holdIds).eq('status', 'active');
      if (holdUpdateError) return NextResponse.json({ error: 'Checkout expired; registration cleanup is pending.' }, { status: 503 });
    }
  }
  const { error: promoError } = await admin.rpc('reverse_promo_redemption', { p_payment_id: payment.id, p_registration_id: payment.registration_id });
  if (promoError) return NextResponse.json({ error: 'Checkout expired; registration cleanup is pending.' }, { status: 503 });

  return NextResponse.json({ status: 'expired', event_id: payment.event_id }, { headers: { 'Cache-Control': 'no-store' } });
}
