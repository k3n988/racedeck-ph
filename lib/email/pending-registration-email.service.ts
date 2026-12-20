import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { buildConfirmationAdditionalNotes } from '@/lib/email/confirmation-notes';

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {};
}

/** Queue one idempotent pending-payment email per participant after checkout is safely persisted. */
export async function queuePendingRegistrationEmails(paymentId: string, checkoutUrl?: string | null): Promise<number> {
  const admin = createAdminClient();
  const { data: payment, error: paymentError } = await admin.from('payments')
    .select('id,registration_id,event_id,organization_id,amount_due,currency,status,expires_at,metadata')
    .eq('id', paymentId).maybeSingle();
  if (paymentError) throw paymentError;
  if (!payment || payment.status !== 'pending') return 0;

  const metadata = asObject(payment.metadata);
  const ids = Array.isArray(metadata.registration_ids)
    ? metadata.registration_ids.filter((id): id is string => typeof id === 'string')
    : [payment.registration_id];
  if (!ids.length) return 0;
  const [{ data: event, error: eventError }, { data: registrations, error: registrationError }, { data: organization }] = await Promise.all([
    admin.from('events').select('id,name,event_date,venue,banner_url,banner_position_x,banner_position_y,banner_zoom,assembly_time,start_time').eq('id', payment.event_id).maybeSingle(),
    admin.from('registrations').select('id,user_id,email,first_name,last_name,registration_number,category_id').in('id', ids).eq('event_id', payment.event_id),
    admin.from('organizations').select('contact_email,contact_phone').eq('id', payment.organization_id).maybeSingle(),
  ]);
  if (eventError) throw eventError;
  if (registrationError) throw registrationError;
  if (!event || !registrations?.length) return 0;
  const categoryIds = Array.from(new Set(registrations.map((registration) => registration.category_id)));
  const { data: categories, error: categoryError } = await admin.from('race_categories').select('id,name').in('id', categoryIds);
  if (categoryError) throw categoryError;
  const categoryById = new Map((categories ?? []).map((category) => [category.id, category.name]));
  const [pagesResult, kitsResult, remindersResult, schedulesResult] = await Promise.all([
    admin.from('event_content_pages').select('page_key,title,content').eq('event_id', event.id),
    admin.from('race_kit_configs').select('race_kit_items(item_name,is_active,details)').eq('event_id', event.id).eq('status', 'active'),
    admin.from('event_reminder_settings').select('reminder_type,custom_schedule_at,instructions').eq('event_id', event.id).eq('enabled', true),
    admin.from('event_schedules').select('label,scheduled_at,notes').eq('event_id', event.id),
  ]);
  const additionalNotes = buildConfirmationAdditionalNotes({
    pages: pagesResult.data ?? [], kits: kitsResult.data ?? [], reminders: remindersResult.data ?? [], schedules: schedulesResult.data ?? [],
  });
  const money = (value: unknown) => `PHP ${Math.max(0, Number(value) || 0).toFixed(2)}`;
  const registrationAmount = Number(metadata.category_amount ?? metadata.registration_amount ?? 0);
  const discountAmount = Number(metadata.discount_amount ?? 0);
  const adminFee = Number(metadata.platform_fee ?? 0);
  const processingFee = Number(metadata.processing_fee ?? 0);
  const deliveryAmount = Number(metadata.delivery_amount ?? 0);
  const merchandiseAmount = Number(metadata.merchandise_amount ?? 0);
  const total = Number(payment.amount_due ?? metadata.total_amount ?? 0);
  const paymentLink = typeof checkoutUrl === 'string' && /^https:\/\//i.test(checkoutUrl) ? checkoutUrl : null;
  const expiresAt = payment.expires_at ? new Date(payment.expires_at).toISOString() : null;
  const paymentBreakdown = {
    registration_fee: money(registrationAmount),
    promotion_discount: discountAmount ? `-${money(discountAmount)}` : null,
    administration_fee: money(adminFee),
    processing_fee: processingFee ? money(processingFee) : null,
    merchandise: merchandiseAmount ? money(merchandiseAmount) : null,
    delivery: deliveryAmount ? money(deliveryAmount) : null,
    total: money(total),
  };
  const eventDate = event.event_date ? new Date(`${event.event_date}T12:00:00+08:00`).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed';
  const rows = registrations.filter((registration) => registration.email?.trim()).map((registration) => ({
    recipient_email: registration.email!.trim().toLowerCase(),
    recipient_user_id: registration.user_id,
    organization_id: payment.organization_id,
    event_id: event.id,
    registration_id: registration.id,
    payment_id: payment.id,
    email_type: 'registration_pending_payment' as const,
    template_version: 1,
    template_snapshot: {
      type: 'registration_pending',
      body: `Your registration for ${event.name} has been received and is awaiting payment.`,
      participant_name: `${registration.first_name} ${registration.last_name}`,
      registration_reference: registration.registration_number,
      event_name: event.name,
      event_date: eventDate,
      event_time: event.assembly_time ?? event.start_time,
      venue: event.venue,
      banner_url: event.banner_url,
      banner_position_x: event.banner_position_x,
      banner_position_y: event.banner_position_y,
      banner_zoom: event.banner_zoom,
      category_name: categoryById.get(registration.category_id) ?? 'Race category',
      registration_status: 'Pending',
      payment_breakdown: paymentBreakdown,
      payment_scope: registrations.length > 1 ? `This amount is the shared checkout total for ${registrations.length} participants.` : 'This amount is the total for this registration.',
      payment_link: paymentLink,
      payment_deadline: expiresAt,
      currency: payment.currency,
      ...(organization?.contact_email ? { organizer_email: organization.contact_email } : {}),
      ...(organization?.contact_phone ? { organizer_phone: organization.contact_phone } : {}),
      ...(additionalNotes ? { additional_notes: additionalNotes } : {}),
    },
    subject: `Order Confirmation — Pending Payment: ${event.name}`,
    status: 'queued' as const,
    idempotency_key: `registration-pending:${registration.id}`,
  }));
  if (!rows.length) return 0;
  const { data, error } = await admin.from('email_messages').upsert(rows, { onConflict: 'idempotency_key', ignoreDuplicates: true }).select('id');
  if (error) throw error;
  return data?.length ?? 0;
}
