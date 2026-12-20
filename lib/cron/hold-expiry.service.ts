import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { PayMongoProvider } from '@/lib/payments/paymongo.provider';
import type { Json } from '@/types/database.types';

type ServerRpcClient = {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
};

export async function expireRegistrationHolds(): Promise<{ holds_expired: number; payments_expired: number }> {
  const admin = createAdminClient();
  const expiryCutoff = new Date().toISOString();
  const { data: duePayments, error: paymentError } = await admin
    .from('payments')
    .select('id,registration_id,metadata,gateway,gateway_payment_id,status')
    .in('status', ['pending', 'processing'])
    .lt('expires_at', expiryCutoff)
    .limit(100);
  if (paymentError) throw paymentError;

  const provider = new PayMongoProvider();
  const payments = [];
  for (const payment of duePayments ?? []) {
    let gatewayConfirmedExpired = payment.gateway !== 'paymongo';
    if (payment.gateway === 'paymongo') {
      if (!payment.gateway_payment_id) continue;
      const providerState = await provider.expireCheckoutSession(payment.gateway_payment_id);
      // `active`, `paid`, `processing`, and `unavailable` all keep local payment
      // and registration state untouched for a later job run or webhook.
      if (providerState !== 'expired') continue;
      gatewayConfirmedExpired = true;
    }
    if (!gatewayConfirmedExpired) continue;

    const currentMetadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
      ? payment.metadata as Record<string, unknown>
      : {};
    const { data: expiredPayment, error: expireError } = await admin.from('payments')
      .update({
        status: 'expired',
        ...(payment.gateway === 'paymongo' ? { metadata: { ...currentMetadata, gateway_terminal_status: 'expired', gateway_terminal_source: 'expiry_api' } as Json } : {}),
      })
      .eq('id', payment.id)
      .eq('status', payment.status)
      .lt('expires_at', expiryCutoff)
      .select('id,registration_id,metadata')
      .maybeSingle();
    if (expireError) throw expireError;
    if (expiredPayment) payments.push(expiredPayment);
  }

  const rpc = admin as unknown as ServerRpcClient;
  await Promise.all(payments.map(async (payment) => {
    const { error } = await rpc.rpc('reverse_promo_redemption', {
      p_payment_id: payment.id,
      p_registration_id: payment.registration_id,
    });
    if (error) throw error;
  }));

  const registrationIds = Array.from(new Set(payments.flatMap((payment) => {
    const metadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
      ? payment.metadata as Record<string, unknown>
      : {};
    const groupedIds = Array.isArray(metadata.registration_ids)
      ? metadata.registration_ids.filter((id): id is string => typeof id === 'string')
      : [];
    return [payment.registration_id, ...groupedIds];
  })));
  if (registrationIds.length) {
    const { error: registrationError } = await admin
      .from('registrations')
      .update({ status: 'expired' })
      .in('id', registrationIds)
      .eq('status', 'pending_payment');
    if (registrationError) throw registrationError;
  }

  // Only now release stale holds. The RPC must also preserve holds belonging
  // to any PayMongo session that was not confirmed expired above.
  const { data: holdsExpired, error: holdError } = await admin.rpc('expire_stale_holds');
  if (holdError) throw holdError;

  return { holds_expired: typeof holdsExpired === 'number' ? holdsExpired : 0, payments_expired: payments?.length ?? 0 };
}
