import { createAdminClient } from '@/lib/supabase/admin';
import { createPostPaymentArtifacts } from '@/lib/payments/payment.service';
import type { VerifiedWebhook } from '@/lib/payments/gateway.interface';
import type { Database, Json } from '@/types/database.types';

type PaymentAdmin = ReturnType<typeof createAdminClient>;
type ServerRpcClient = { rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> };

const successfulPaymentStatuses = ['succeeded', 'partially_refunded', 'refunded'];
const failedPaymentStatuses = ['failed', 'expired', 'cancelled'];

export class PermanentWebhookError extends Error {}

export async function processPayMongoWebhook(admin: PaymentAdmin, webhook: VerifiedWebhook): Promise<'processed' | 'ignored'> {
  const { data: payment } = await admin.from('payments').select('*').eq('gateway', 'paymongo').eq('gateway_payment_id', webhook.paymentId).maybeSingle();
  if (!payment) {
    await admin.from('payment_webhook_events').update({ status: 'ignored', processed_at: new Date().toISOString(), error_message: 'No matching RaceDeck payment' }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
    return 'ignored';
  }
  const metadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata) ? payment.metadata as Record<string, unknown> : {};
  const isCheckoutSessionExpired = webhook.status === 'expired' && webhook.eventType.toLowerCase() === 'checkout_session.expired';
  if (webhook.status !== 'succeeded' && !isCheckoutSessionExpired) {
    // A failed/cancelled payment attempt does not close a Hosted Checkout
    // Session. PayMongo lets the participant retry in that same session; only
    // an explicitly expired session or confirmed Expire API result is terminal.
    await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: payment.registration_id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
    return 'processed';
  }
  const passOnFeesRequested = metadata.pass_on_fees_requested === true;
  const processingFeeIncludedInTotal = metadata.processing_fee_included_in_total === true;
  if (webhook.status === 'succeeded' && !webhook.currency) throw new PermanentWebhookError('Successful payment webhook is missing its currency');
  if (webhook.status === 'succeeded' && webhook.currency?.toUpperCase() !== payment.currency.toUpperCase()) throw new PermanentWebhookError('Webhook currency does not match the payment intent');
  if (webhook.status === 'succeeded' && webhook.amount === undefined) throw new PermanentWebhookError('Successful payment webhook is missing its paid amount');
  if (webhook.status === 'succeeded' && webhook.amount !== undefined && Math.round(webhook.amount * 100) !== Math.round(Number(payment.amount_due) * 100)) throw new PermanentWebhookError('Webhook amount does not match the payment intent');
  if (webhook.status === 'succeeded' && !passOnFeesRequested && webhook.grossAmount !== undefined && Math.round(webhook.grossAmount * 100) !== Math.round(Number(payment.amount_due) * 100)) throw new PermanentWebhookError('Webhook gross amount does not match the payment intent');
  const requestedRegistrationIds = Array.isArray(metadata.registration_ids) ? metadata.registration_ids.filter((id): id is string => typeof id === 'string') : [payment.registration_id];
  const registrationIds = Array.from(new Set([payment.registration_id, ...requestedRegistrationIds]));
  const { data: groupRegistrations } = await admin.from('registrations').select('id,event_id,user_id,checkout_group_id,hold_id,status').in('id', registrationIds).eq('event_id', payment.event_id);
  const registration = (groupRegistrations ?? []).find((row) => row.id === payment.registration_id) ?? null;
  if (!registration || (groupRegistrations ?? []).length !== registrationIds.length) throw new PermanentWebhookError('Payment registrations do not match the payment event');
  if (groupRegistrations?.some((row) => row.user_id !== registration.user_id || row.checkout_group_id !== registration.checkout_group_id)) throw new PermanentWebhookError('Grouped registrations do not share the same account and checkout');
  const paymentStatus = webhook.status === 'succeeded' ? 'succeeded' : webhook.status === 'expired' ? 'expired' : webhook.status === 'failed' ? 'failed' : 'cancelled';
  if (webhook.status !== 'succeeded' && successfulPaymentStatuses.includes(payment.status)) {
    await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: registration?.id ?? null, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
    return 'processed';
  }
  if (webhook.status !== 'succeeded' && payment.status === paymentStatus) {
    // The reversal RPC locks the redemption row and only reverses applied rows;
    // acknowledge a repeated terminal failure without invoking it again.
    await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: registration.id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
    return 'processed';
  }
  if (webhook.status === 'succeeded' && ['partially_refunded', 'refunded'].includes(payment.status)) {
    await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: registration.id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
    return 'processed';
  }
  if (webhook.status === 'succeeded' && failedPaymentStatuses.includes(payment.status)) {
    throw new PermanentWebhookError('Late payment success received after the payment was marked failed; manual reconciliation is required');
  }
  const transactionStatus = webhook.status === 'succeeded' ? 'succeeded' : webhook.status === 'expired' ? 'failed' : webhook.status;
  const currentMetadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
    ? payment.metadata as Record<string, unknown>
    : {};
  const update: Database['public']['Tables']['payments']['Update'] = {
    status: paymentStatus,
    amount_paid: webhook.status === 'succeeded' ? (webhook.grossAmount ?? webhook.amount ?? payment.amount_due) : payment.amount_paid,
    paid_at: webhook.status === 'succeeded' ? (webhook.paidAt && Number.isFinite(Date.parse(webhook.paidAt)) ? new Date(webhook.paidAt).toISOString() : new Date().toISOString()) : payment.paid_at,
    failure_message: webhook.status === 'succeeded' ? null : `Gateway payment ${paymentStatus}`,
    ...(webhook.status !== 'succeeded' ? { metadata: {
      ...currentMetadata,
      gateway_terminal_status: paymentStatus,
      ...(isCheckoutSessionExpired ? { gateway_terminal_source: 'webhook' } : {}),
      gateway_terminal_event_id: webhook.eventId,
    } as Json } : {}),
    ...(webhook.status === 'succeeded' ? { metadata: {
      ...currentMetadata,
      ...(webhook.paymentMethod ? { payment_method: webhook.paymentMethod } : {}),
      ...(webhook.balanceTransactionId ? { balance_transaction_id: webhook.balanceTransactionId } : {}),
      ...(webhook.livemode !== undefined ? { gateway_livemode: webhook.livemode } : {}),
      ...(webhook.actualFee !== undefined ? { actual_processing_fee: webhook.actualFee, processing_fee: passOnFeesRequested ? webhook.actualFee : currentMetadata.processing_fee ?? 0 } : {}),
      ...(passOnFeesRequested ? { processing_fee_borne_by_customer: true, total_amount: webhook.grossAmount ?? webhook.amount ?? payment.amount_due, gateway_gross_amount: webhook.grossAmount ?? webhook.amount ?? payment.amount_due } : {}),
    } as Json } : {}),
  };
  if (webhook.status === 'succeeded') {
    const grossCents = Math.round((webhook.grossAmount ?? webhook.amount ?? Number(payment.amount_due)) * 100);
    const orderCents = Math.round((webhook.amount ?? Number(payment.amount_due)) * 100);
    const paymentSnapshot = payment as unknown as Record<string, unknown>;
    const legacyPlatformFee = currentMetadata.platform_fee;
    const storedServiceFee = paymentSnapshot.fee_configuration_version == null && legacyPlatformFee !== undefined
      ? legacyPlatformFee
      : paymentSnapshot.racedeck_service_fee;
    const serviceFeeCents = Math.round(Number(storedServiceFee ?? 0) * 100);
    const actualFeeCents = webhook.actualFee === undefined ? null : Math.round(webhook.actualFee * 100);
    const organizerAbsorbs = currentMetadata.fee_allocation === 'organizer_absorbs';
    // Legacy native pass-on sessions have a provider-added fee outside the
    // RaceDeck order amount. New sessions include our estimate in the line-item
    // total, so exclude the actual provider fee from organizer proceeds while
    // retaining the immutable estimate for reconciliation.
    const revenueBasisCents = passOnFeesRequested
      ? orderCents
      : processingFeeIncludedInTotal
        ? Math.max(0, grossCents - (actualFeeCents ?? Math.round(Number(paymentSnapshot.estimated_processing_fee ?? metadata.estimated_processing_fee ?? 0) * 100)))
        : grossCents;
    const financialSnapshot = {
      gross_amount_paid: grossCents / 100,
      payment_method: webhook.paymentMethod ?? null,
      actual_processing_fee: actualFeeCents === null ? null : actualFeeCents / 100,
      actual_net_amount: webhook.netAmount ?? (actualFeeCents === null ? null : (grossCents - actualFeeCents) / 100),
      organizer_payable_amount: organizerAbsorbs && actualFeeCents === null
        ? null
        : Math.max(0, revenueBasisCents - serviceFeeCents - (organizerAbsorbs ? actualFeeCents ?? 0 : 0)) / 100,
      racedeck_gross_revenue: serviceFeeCents / 100,
      racedeck_net_revenue: !passOnFeesRequested && !processingFeeIncludedInTotal && !organizerAbsorbs && actualFeeCents === null
        ? null
        : (serviceFeeCents - (!passOnFeesRequested && !processingFeeIncludedInTotal && !organizerAbsorbs ? actualFeeCents ?? 0 : 0)) / 100,
      fee_settlement_status: actualFeeCents === null ? 'pending' : 'reconciled',
    };
    Object.assign(update, financialSnapshot);
  }
  // Use the status read above as a compare-and-set guard. A success and a failure
  // webhook can arrive together with different event IDs; without this predicate,
  // the later stale write can downgrade a paid payment after registration confirm.
  let expectedStatus = payment.status;
  // Success events are safe to reapply against the current succeeded state so
  // late signed fee/net details can reconcile without downgrading payment status.
  let statusApplied = false;
  for (let attempt = 0; !statusApplied && attempt < 2; attempt += 1) {
    const { data: updatedPayment, error: paymentError } = await admin.from('payments')
      .update(update)
      .eq('id', payment.id)
      .eq('status', expectedStatus)
      .select('id')
      .maybeSingle();
    if (paymentError) throw new Error(`Payment status could not be updated: ${paymentError.message}`);
    if (updatedPayment) {
      statusApplied = true;
      break;
    }

    const { data: latestPayment, error: reloadError } = await admin.from('payments').select('status').eq('id', payment.id).maybeSingle();
    if (reloadError) throw new Error(`Payment status could not be reloaded: ${reloadError.message}`);
    const latestStatus = latestPayment?.status;
    if (!latestStatus) throw new Error('Payment status could not be reloaded after a concurrent update');
    if (webhook.status !== 'succeeded' && successfulPaymentStatuses.includes(latestStatus)) {
      await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: registration.id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
      return 'processed';
    }
    if (webhook.status === 'succeeded' && latestStatus === 'succeeded') {
      // Another success event won the race. Continue idempotent confirmation and
      // artifact work for this event, but do not issue another payment update.
      statusApplied = true;
      break;
    }
    if (webhook.status === 'succeeded' && ['partially_refunded', 'refunded'].includes(latestStatus)) {
      await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: registration.id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
      return 'processed';
    }
    if (webhook.status === 'succeeded' && failedPaymentStatuses.includes(latestStatus)) {
      throw new PermanentWebhookError('Late payment success received after the payment was marked failed; manual reconciliation is required');
    }
    if (webhook.status !== 'succeeded' && latestStatus === paymentStatus) {
      // The same terminal failure was already persisted by a concurrent event.
      await admin.from('payment_webhook_events').update({ status: 'processed', payment_id: payment.id, registration_id: registration.id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
      return 'processed';
    }
    expectedStatus = latestStatus;
  }
  if (!statusApplied) throw new Error('Payment status changed repeatedly while processing the webhook');

  const transactionGrossAmount = webhook.grossAmount ?? webhook.amount ?? payment.amount_due;
  const { data: transaction, error: transactionError } = await admin.from('payment_transactions').upsert({ payment_id: payment.id, registration_id: payment.registration_id, event_id: payment.event_id, organization_id: payment.organization_id, attempt_number: 1, gateway: 'paymongo', gateway_transaction_id: webhook.gatewayTransactionId ?? webhook.paymentId, idempotency_key: `webhook:${webhook.eventId}`, transaction_type: 'payment', status: transactionStatus, amount: transactionGrossAmount, currency: payment.currency, processed_at: new Date().toISOString(), gateway_response: webhook.raw as unknown as Database['public']['Tables']['payment_transactions']['Insert']['gateway_response'] }, { onConflict: 'gateway,idempotency_key' }).select('id').single();
  if (transactionError) throw new Error(`Payment transaction could not be recorded: ${transactionError.message}`);
  if (webhook.status === 'succeeded') {
    const snapshot = payment as unknown as Record<string, unknown>;
    const serviceFee = Number(snapshot.racedeck_service_fee ?? 0);
    if (serviceFee > 0) {
      const { error: platformFeeError } = await admin.from('platform_fees').upsert({
        payment_id: payment.id, transaction_id: transaction.id, event_id: payment.event_id,
        organization_id: payment.organization_id, fee_type: 'platform', amount: serviceFee,
        currency: payment.currency, status: 'collected', collected_at: webhook.paidAt ?? new Date().toISOString(),
        metadata: { fee_configuration_version: snapshot.fee_configuration_version ?? null } as Json,
      }, { onConflict: 'payment_id,fee_type' });
      if (platformFeeError) throw new Error(`RaceDeck service fee could not be recorded: ${platformFeeError.message}`);
    }
    if (webhook.actualFee !== undefined && webhook.actualFee > 0) {
      const { error: processingFeeError } = await admin.from('platform_fees').upsert({
        payment_id: payment.id, transaction_id: transaction.id, event_id: payment.event_id,
        organization_id: payment.organization_id, fee_type: 'processing', amount: webhook.actualFee,
        currency: payment.currency, status: 'accrued', collected_at: null,
        metadata: { fee_source: 'signed_paymongo_webhook', allocation: currentMetadata.fee_allocation ?? 'merchant_absorbs' } as unknown as Json,
      }, { onConflict: 'payment_id,fee_type' });
      if (processingFeeError) throw new Error(`PayMongo processing fee could not be recorded: ${processingFeeError.message}`);
    }
  }
  if (webhook.status !== 'succeeded') await (admin as unknown as ServerRpcClient).rpc('reverse_promo_redemption', { p_payment_id: payment.id, p_registration_id: payment.registration_id });
  if (!registration) {
    await admin.from('payment_webhook_events').update({ status: 'ignored', payment_id: payment.id, event_id: payment.event_id, organization_id: payment.organization_id, processed_at: new Date().toISOString(), next_retry_at: null, error_message: 'Payment registration no longer exists' }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
    return 'ignored';
  }
  await admin.from('payment_webhook_events').update({ status: 'processing', payment_id: payment.id, transaction_id: transaction?.id ?? null, registration_id: registration.id, event_id: registration.event_id, organization_id: payment.organization_id }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
  if (webhook.status === 'succeeded') {
    for (const member of groupRegistrations ?? []) {
      // Complete any members left pending by a transient group-confirmation
      // failure while keeping already-confirmed webhook retries idempotent.
      if (payment.status !== 'succeeded' || member.status === 'pending_payment') {
        if (member.status !== 'confirmed') {
          const { data: confirmed, error: confirmationError } = await admin.rpc('confirm_registration', { p_registration_id: member.id });
          if (confirmationError || !confirmed) throw new Error('Payment received but a grouped registration could not be confirmed');
        }
      }
      if (member.hold_id) {
        const { error: holdError } = await admin.from('registration_holds').update({ status: 'converted' }).eq('id', member.hold_id).eq('status', 'active');
        if (holdError) throw new Error('Payment was confirmed but the registration hold could not be converted');
      }
    }
    await createPostPaymentArtifacts(payment.id);
  }
  await admin.from('payment_webhook_events').update({ status: 'processed', processed_at: new Date().toISOString(), next_retry_at: null, error_message: null }).eq('gateway', 'paymongo').eq('gateway_event_id', webhook.eventId);
  return 'processed';
}

export function retryDelay(attempt: number) { return Math.min(60 * 60_000, Math.max(60_000, 2 ** Math.min(attempt, 10) * 60_000)); }
