import crypto from 'node:crypto';
import type { CheckoutRequest, CheckoutResult, PaymentGateway, RefundGateway, RefundRequest, RefundResult, VerifiedRefundWebhook, VerifiedWebhook } from './gateway.interface';

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord { return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}; }
function text(value: unknown): string | undefined { return typeof value === 'string' && value.trim() ? value : undefined; }
function amountInPesos(value: unknown): number | undefined { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value / 100 : undefined; }
function boolean(value: unknown): boolean | undefined { return typeof value === 'boolean' ? value : undefined; }

/** Supports legacy `/v1` and current Hosted Checkout webhook envelopes. */
export function parsePayMongoWebhookPayload(body: JsonRecord): VerifiedWebhook {
  const envelope = record(body.data); const legacyAttributes = record(envelope.attributes);
  const eventType = text(legacyAttributes.type) ?? text(envelope.type) ?? text(body.type);
  const resource = record(legacyAttributes.data ?? envelope.data ?? legacyAttributes); const resourceAttributes = record(resource.attributes);
  const payments = Array.isArray(resourceAttributes.payments) ? resourceAttributes.payments : [];
  const paymentRecords = payments.map((item) => ({ resource: record(item), attributes: record(record(item).attributes) }));
  const latestPaymentRecord = [...paymentRecords].reverse().find(({ attributes }) => attributes.status === 'paid' || attributes.status === 'succeeded') ?? paymentRecords.at(-1);
  const latestPayment = latestPaymentRecord?.resource ?? {}; const latestPaymentAttributes = latestPaymentRecord?.attributes ?? {};
  const paymentResource = Object.keys(latestPayment).length ? latestPayment : resource;
  const paymentAttributes = Object.keys(latestPayment).length ? latestPaymentAttributes : resourceAttributes;
  const source = record(paymentAttributes.source);
  const rawMethod = (text(source.type) ?? text(paymentAttributes.payment_method_type) ?? text(paymentAttributes.source_type))?.toLowerCase();
  const methodAliases: Record<string, string> = { grab_pay: 'grabpay', grabpay: 'grabpay', shopee_pay: 'shopeepay', shopeepay: 'shopeepay', paymaya: 'maya', dob: 'direct_online_banking', online_banking: 'direct_online_banking' };
  const paymentMethod = rawMethod ? methodAliases[rawMethod] ?? (['gcash', 'qrph', 'maya', 'card', 'billease'].includes(rawMethod) ? rawMethod : undefined) : undefined;
  // RaceDeck stores the Checkout Session (`cs_…`) as gateway_payment_id. The
  // resulting `pay_…` is retained as the immutable transaction reference.
  const checkoutSessionId = text(resource.id) ?? text(resourceAttributes.checkout_session_id) ?? text(paymentAttributes.checkout_session_id);
  const paymentId = checkoutSessionId ?? text(paymentResource.id) ?? text(paymentAttributes.payment_intent_id);
  const eventId = text(envelope.id) ?? text(body.id) ?? checkoutSessionId;
  if (!eventId || !paymentId || !eventType) throw new Error('Invalid payment webhook payload');
  const normalizedType = eventType.toLowerCase();
  const status: VerifiedWebhook['status'] = /paid|succeeded|completed/.test(normalizedType) ? 'succeeded' : /expired/.test(normalizedType) ? 'expired' : /failed/.test(normalizedType) ? 'failed' : 'cancelled';
  const paidAtRaw = paymentAttributes.paid_at;
  const paidAt = typeof paidAtRaw === 'string' ? paidAtRaw : typeof paidAtRaw === 'number' && Number.isFinite(paidAtRaw) ? new Date(paidAtRaw * 1000).toISOString() : undefined;
  return {
    eventId, eventType, paymentId, status,
    amount: amountInPesos(paymentAttributes.amount),
    grossAmount: amountInPesos(paymentAttributes.amount_charged ?? resourceAttributes.amount_charged ?? paymentAttributes.amount),
    currency: text(paymentAttributes.currency)?.toUpperCase(),
    actualFee: amountInPesos(paymentAttributes.fee),
    netAmount: amountInPesos(paymentAttributes.net_amount),
    paidAt,
    balanceTransactionId: text(paymentAttributes.balance_transaction_id),
    livemode: boolean(paymentAttributes.livemode),
    gatewayTransactionId: text(paymentResource.id) ?? text(paymentAttributes.external_reference_number),
    paymentMethod, raw: body,
  };
}

export function parsePayMongoRefundWebhookPayload(body: JsonRecord): VerifiedRefundWebhook | null {
  const envelope = record(body.data); const legacyAttributes = record(envelope.attributes);
  const eventType = text(legacyAttributes.type) ?? text(envelope.type) ?? text(body.type);
  if (!eventType || !/^payment\.refund(?:ed|\.updated)$/i.test(eventType)) return null;
  const resource = record(legacyAttributes.data ?? envelope.data ?? legacyAttributes); const attributes = record(resource.attributes);
  const refunds = Array.isArray(attributes.refunds) ? attributes.refunds : [];
  const nested = record(refunds.at(-1)); const nestedAttributes = record(nested.attributes);
  const candidate = Object.keys(nested).length ? nested : resource; const candidateAttributes = Object.keys(nested).length ? nestedAttributes : attributes;
  const gatewayRefundId = text(candidate.id) ?? text(candidateAttributes.id);
  const eventId = text(envelope.id) ?? text(body.id);
  const status = text(candidateAttributes.status);
  if (!eventId || !gatewayRefundId || (status !== 'pending' && status !== 'processing' && status !== 'succeeded' && status !== 'failed')) throw new Error('Invalid refund webhook payload');
  return { eventId, eventType, gatewayRefundId, status, failureCode: text(candidateAttributes.failure_code), failureMessage: text(candidateAttributes.failure_message), raw: body };
}

export class PayMongoProvider implements PaymentGateway, RefundGateway {
  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const key = process.env.PAYMONGO_SECRET_KEY; if (!key) throw new Error('Payment gateway is not configured');
    const paymentMethodTypes = request.paymentMethodTypes?.filter(Boolean) ?? (request.paymentMethod ? [request.paymentMethod] : ['gcash', 'qrph', 'paymaya']);
    if (!paymentMethodTypes.length) throw new Error('No payment methods are enabled for checkout');
    const attributes: Record<string, unknown> = {
      billing: {},
      line_items: [{ currency: request.currency, amount: Math.round(request.amount * 100), description: request.description, quantity: 1 }],
      payment_method_types: paymentMethodTypes,
      description: request.description,
      success_url: request.successUrl,
      cancel_url: request.cancelUrl,
      reference_number: request.reference,
    };
    if (request.passOnFees) attributes.pass_on_fees = true;
    const response = await fetch('https://api.paymongo.com/v2/checkout_sessions', { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`, 'Content-Type': 'application/json', 'PayMongo-Version': '2024-12-15' }, body: JSON.stringify({ data: { attributes } }) });
    if (!response.ok) throw new Error('Payment gateway checkout failed'); const body = await response.json() as { data?: { id?: unknown; attributes?: { checkout_url?: unknown } } }; const checkoutAttributes = body?.data?.attributes;
    if (typeof checkoutAttributes?.checkout_url !== 'string' || typeof body?.data?.id !== 'string') throw new Error('Payment gateway returned an invalid checkout'); return { gatewayPaymentId: body.data.id, checkoutUrl: checkoutAttributes.checkout_url };
  }

  verifyWebhook(rawBody: string, signature: string): VerifiedWebhook {
    const secret = process.env.PAYMONGO_WEBHOOK_SECRET; if (!secret) throw new Error('Payment webhook is not configured');
    const parts = signature.split(',').map((part) => part.trim().split('='));
    const timestamp = parts.find(([key]) => key === 't')?.[1];
    const suppliedSignatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value).filter(Boolean);
    if (!timestamp || suppliedSignatures.length === 0) throw new Error('Invalid payment webhook signature');
    const timestampSeconds = Number(timestamp);
    if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) throw new Error('Expired payment webhook signature');
    const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex'); const expectedBuffer = Buffer.from(expected, 'hex');
    const valid = suppliedSignatures.some((supplied) => {
      if (!/^[a-f0-9]{64}$/i.test(supplied)) return false;
      const suppliedBuffer = Buffer.from(supplied, 'hex');
      return expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
    });
    if (!valid) throw new Error('Invalid payment webhook signature');
    return parsePayMongoWebhookPayload(JSON.parse(rawBody) as JsonRecord);
  }

  async createRefund(request: RefundRequest): Promise<RefundResult> {
    const key = process.env.PAYMONGO_SECRET_KEY;
    if (!key) throw new Error('Payment gateway is not configured');
    const response = await fetch('https://api.paymongo.com/v1/refunds', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': request.idempotencyKey,
      },
      body: JSON.stringify({ data: { attributes: { amount: Math.round(request.amount * 100), payment_id: request.gatewayPaymentId, reason: request.reason === 'requested_by_customer' ? 'others' : request.reason, notes: request.notes.slice(0, 255) } } }),
    });
    const body = await response.json().catch(() => ({})) as { data?: { id?: unknown; attributes?: Record<string, unknown> }; errors?: Array<{ code?: unknown; detail?: unknown }> };
    const attributes = body.data?.attributes ?? {};
    if (!response.ok || typeof body.data?.id !== 'string') {
      const first = body.errors?.[0];
      const detail = typeof first?.detail === 'string' ? first.detail : `Payment gateway refund failed (${response.status})`;
      const error = new Error(detail) as Error & { code?: string };
      error.code = typeof first?.code === 'string' ? first.code : undefined;
      throw error;
    }
    const status = attributes.status;
    if (status !== 'pending' && status !== 'processing' && status !== 'succeeded' && status !== 'failed') throw new Error('Payment gateway returned an invalid refund status');
    return { gatewayRefundId: body.data.id, status, failureCode: typeof attributes.failure_code === 'string' ? attributes.failure_code : undefined, failureMessage: typeof attributes.failure_message === 'string' ? attributes.failure_message : undefined };
  }
}
