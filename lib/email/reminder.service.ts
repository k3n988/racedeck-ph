import 'server-only';

import { decodeReminderContent, encodeReminderContent } from '@/lib/email/reminder-content';
import {
  formatEventReminderDate,
  formatEventReminderTime,
  publicEventDetailsUrl,
  reminderDaysBeforeFromLeadTime,
  renderConfiguredEventReminder,
  renderEventReminderEmail,
} from '@/lib/email/event-reminder-template';
import { createAdminClient } from '@/lib/supabase/admin';

type ReminderSetting = {
  id: string;
  event_id: string;
  organization_id: string;
  reminder_key: string;
  reminder_type: 'race_reminder' | 'race_tomorrow' | 'race_kit_claiming_deadline' | 'custom';
  lead_time_minutes: number;
  custom_schedule_at: string | null;
  instructions: string | null;
  events: { id: string; slug: string; name: string; event_date: string; assembly_time: string | null; gun_start_time: string | null; venue: string | null; lifecycle_status: string } | null;
};

type ReminderPayment = { status: string; amount_paid: number; amount_refunded: number };

type Registration = {
  id: string;
  user_id: string | null;
  email: string | null;
  first_name?: string | null;
  last_name?: string | null;
  race_categories?: { name?: string | null; gun_start_time?: string | null } | null;
  payments?: ReminderPayment | ReminderPayment[] | null;
};
const SETTING_PAGE_SIZE = 100;
const REGISTRATION_PAGE_SIZE = 500;

export function isEligibleReminderRegistration(registration: Registration): boolean {
  if (!registration.email?.trim()) return false;
  const relation = registration.payments;
  const payments = Array.isArray(relation) ? relation : relation && typeof relation === 'object' ? [relation] : [];
  return !payments.some((payment) =>
    payment.status === 'refunded' || (payment.amount_paid > 0 && payment.amount_refunded >= payment.amount_paid),
  );
}

function dueAt(setting: ReminderSetting): Date {
  if (setting.custom_schedule_at) return new Date(setting.custom_schedule_at);
  const raceDayStart = new Date(`${setting.events?.event_date ?? 'invalid'}T00:00:00+08:00`);
  return new Date(raceDayStart.getTime() - setting.lead_time_minutes * 60_000);
}

async function loadAllEnabledSettings(batchSize: number): Promise<ReminderSetting[]> {
  const admin = createAdminClient();
  const rows: ReminderSetting[] = [];
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await admin.from('event_reminder_settings')
      .select('id,event_id,organization_id,reminder_key,reminder_type,lead_time_minutes,custom_schedule_at,instructions,events(id,slug,name,event_date,assembly_time,gun_start_time,venue,lifecycle_status)')
      .eq('enabled', true)
      .eq('reminder_key', 'organizer_event_reminder')
      .order('id')
      .range(offset, offset + batchSize - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as ReminderSetting[];
    rows.push(...page);
    if (page.length < batchSize) return rows;
  }
}

async function loadAllConfirmedRegistrations(eventId: string): Promise<Registration[]> {
  const admin = createAdminClient();
  const rows: Registration[] = [];
  for (let offset = 0; ; offset += REGISTRATION_PAGE_SIZE) {
    const { data, error } = await admin.from('registrations')
      .select('id,user_id,email,first_name,last_name,race_categories(name,gun_start_time),payments(status,amount_paid,amount_refunded)')
      .eq('event_id', eventId)
      .eq('status', 'confirmed')
      .order('id')
      .range(offset, offset + REGISTRATION_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as Registration[];
    rows.push(...page.filter(isEligibleReminderRegistration));
    if (page.length < REGISTRATION_PAGE_SIZE) return rows;
  }
}

export async function countEligibleReminderRecipients(eventId: string): Promise<number> {
  return (await loadAllConfirmedRegistrations(eventId)).length;
}

export async function dispatchDueReminders(pageSize = SETTING_PAGE_SIZE): Promise<{ settings: number; registrations: number; notifications: number; emails: number }> {
  const admin = createAdminClient();
  const settings = await loadAllEnabledSettings(Math.max(1, Math.min(pageSize, SETTING_PAGE_SIZE)));
  const now = new Date();
  let dueSettings = 0;
  let registrationCount = 0;
  let notificationCount = 0;
  let emailCount = 0;

  for (const setting of settings) {
    if (!setting.events) continue;
    if (setting.events.lifecycle_status === 'cancelled') {
      const { error } = await admin.from('event_reminder_settings').update({ enabled: false })
        .eq('id', setting.id).eq('enabled', true);
      if (error) throw error;
      continue;
    }
    const content = decodeReminderContent(setting.instructions, setting.events.name);
    if (content.dispatched_at) continue;
    const eventStart = new Date(`${setting.events.event_date}T00:00:00+08:00`);
    if (!Number.isFinite(eventStart.getTime()) || eventStart.getTime() <= now.getTime()) {
      const { error: expiredError } = await admin.from('event_reminder_settings').update({ enabled: false })
        .eq('id', setting.id).eq('enabled', true);
      if (expiredError) throw expiredError;
      continue;
    }
    const due = dueAt(setting);
    if (!Number.isFinite(due.getTime()) || due > now) continue;
    const registrations = await loadAllConfirmedRegistrations(setting.event_id);
    if (!registrations.length) {
      const { error: emptyAudienceError } = await admin.from('event_reminder_settings').update({ enabled: false })
        .eq('id', setting.id).eq('enabled', true);
      if (emptyAudienceError) throw emptyAudienceError;
      continue;
    }
    dueSettings += 1;
    registrationCount += registrations.length;
    const notificationType = setting.reminder_type === 'race_tomorrow'
      ? 'race_tomorrow'
      : setting.reminder_type === 'race_kit_claiming_deadline'
        ? 'race_kit_claiming_deadline'
        : 'event_reminder';
    const raceDate = formatEventReminderDate(setting.events.event_date);
    const daysBefore = reminderDaysBeforeFromLeadTime(setting.lead_time_minutes);
    const { data: organizer, error: organizerError } = await admin.from('organizations').select('name').eq('id', setting.organization_id).maybeSingle();
    if (organizerError) throw organizerError;
    const eventUrl = publicEventDetailsUrl(setting.events.slug);

    for (const registration of registrations) {
      const reminderValues = {
        daysBefore,
        participantName: `${registration.first_name ?? ''} ${registration.last_name ?? ''}`.trim(),
        eventName: setting.events.name,
        eventDate: raceDate,
        eventUrl,
        venue: setting.events.venue,
        categoryName: registration.race_categories?.name,
        gunStartTime: formatEventReminderTime(registration.race_categories?.gun_start_time ?? null)
          ?? formatEventReminderTime(setting.events.gun_start_time),
        assemblyTime: formatEventReminderTime(setting.events.assembly_time),
        organizerName: organizer?.name,
      };
      const renderedReminder = renderEventReminderEmail(reminderValues);
      const email = renderConfiguredEventReminder({ subject: content.subject || renderedReminder.subject, message: content.body, values: reminderValues });
      const subject = email.subject;
      const body = email.text;
      const idempotency = `reminder:${setting.id}:${registration.id}`;
      if (registration.user_id) {
        const { data: createdNotification, error: notificationError } = await admin.from('notifications').upsert({
          recipient_user_id: registration.user_id,
          organization_id: setting.organization_id,
          event_id: setting.event_id,
          registration_id: registration.id,
          reminder_setting_id: setting.id,
          notification_type: notificationType,
          title: subject,
          body,
          metadata: { reminder_key: setting.reminder_key },
          idempotency_key: idempotency,
        }, { onConflict: 'reminder_setting_id,registration_id', ignoreDuplicates: true }).select('id,recipient_user_id').maybeSingle();
        if (notificationError) throw notificationError;
        if (createdNotification) notificationCount += 1;
        const notification = createdNotification ?? (await admin.from('notifications')
          .select('id,recipient_user_id')
          .eq('reminder_setting_id', setting.id)
          .eq('registration_id', registration.id)
          .maybeSingle()).data;
        if (!notification) throw new Error('Reminder notification could not be loaded after saving.');
        const { error: deliveryError } = await admin.from('notification_deliveries').upsert({
          notification_id: notification.id,
          recipient_user_id: notification.recipient_user_id,
          channel: 'in_app',
          status: 'queued',
          idempotency_key: `${idempotency}:in_app`,
        }, { onConflict: 'notification_id,channel', ignoreDuplicates: true });
        if (deliveryError) throw deliveryError;
      }

      // Guest registrations still receive their transactional reminder by email.
      if (registration.email) {
        const { data: queuedEmail, error: emailError } = await admin.from('email_messages').upsert({
          recipient_email: registration.email,
          recipient_user_id: registration.user_id,
          organization_id: setting.organization_id,
          event_id: setting.event_id,
          registration_id: registration.id,
          reminder_setting_id: setting.id,
          email_type: 'race_reminder',
          template_version: 2,
          template_snapshot: {
            type: 'event_reminder', body: content.body, body_format: 'text', rendered_text: body,
            participant_name: `${registration.first_name ?? ''} ${registration.last_name ?? ''}`.trim(), days_before: daysBefore,
            event_name: setting.events.name, event_date: raceDate, event_url: eventUrl, venue: setting.events.venue,
            category_name: registration.race_categories?.name ?? null,
            gun_start_time: registration.race_categories?.gun_start_time ?? setting.events.gun_start_time,
            assembly_time: setting.events.assembly_time, organizer_name: organizer?.name ?? null,
          },
          subject,
          status: 'queued',
          idempotency_key: `${idempotency}:email`,
        }, { onConflict: 'reminder_setting_id,registration_id', ignoreDuplicates: true }).select('id').maybeSingle();
        if (emailError) throw emailError;
        if (queuedEmail) emailCount += 1;
      }
    }

    const { error: dispatchedError } = await admin.from('event_reminder_settings')
      .update({ instructions: encodeReminderContent({ ...content, dispatched_at: now.toISOString() }), enabled: false })
      .eq('id', setting.id).eq('enabled', true);
    if (dispatchedError) throw dispatchedError;
  }

  emailCount += await queuePendingPaymentExpiryReminders(admin, now);

  return { settings: dueSettings, registrations: registrationCount, notifications: notificationCount, emails: emailCount };
}

async function queuePendingPaymentExpiryReminders(admin: ReturnType<typeof createAdminClient>, now: Date): Promise<number> {
  const configuredMinutes = Number(process.env.PENDING_PAYMENT_REMINDER_LEAD_TIME_MINUTES ?? '5');
  const leadMinutes = Number.isFinite(configuredMinutes) ? Math.max(1, Math.min(1440, Math.floor(configuredMinutes))) : 5;
  const until = new Date(now.getTime() + leadMinutes * 60_000).toISOString();
  const { data: payments, error } = await admin.from('payments')
    .select('id,event_id,organization_id,registration_id,amount_due,currency,expires_at,checkout_url,metadata')
    .eq('status', 'pending').eq('gateway', 'paymongo').not('expires_at', 'is', null)
    .not('checkout_url', 'is', null).gt('expires_at', now.toISOString()).lte('expires_at', until)
    .order('expires_at').limit(200);
  if (error) throw error;
  let queuedCount = 0;
  for (const payment of payments ?? []) {
    const metadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
      ? payment.metadata as Record<string, unknown> : {};
    const ids = Array.isArray(metadata.registration_ids)
      ? metadata.registration_ids.filter((id): id is string => typeof id === 'string')
      : [payment.registration_id];
    if (!ids.length) continue;
    const [{ data: event, error: eventError }, { data: registrations, error: registrationError }] = await Promise.all([
      admin.from('events').select('id,name,event_date,venue,banner_url,banner_position_x,banner_position_y,banner_zoom,assembly_time,start_time,lifecycle_status').eq('id', payment.event_id).maybeSingle(),
      admin.from('registrations').select('id,user_id,email,first_name,last_name,registration_number,category_id,status').in('id', ids).eq('event_id', payment.event_id).eq('status', 'pending_payment'),
    ]);
    if (eventError) throw eventError;
    if (registrationError) throw registrationError;
    if (!event || event.lifecycle_status === 'cancelled' || !registrations?.length) continue;
    const { data: categories, error: categoryError } = await admin.from('race_categories').select('id,name').in('id', Array.from(new Set(registrations.map((row) => row.category_id))));
    if (categoryError) throw categoryError;
    const categoriesById = new Map((categories ?? []).map((category) => [category.id, category.name]));
    const total = Number(payment.amount_due ?? metadata.total_amount ?? 0);
    const currency = payment.currency || 'PHP';
    const registrationFee = Number(metadata.category_amount ?? metadata.registration_amount ?? 0);
    const amount = (value: unknown) => `${currency} ${Math.max(0, Number(value) || 0).toFixed(2)}`;
    const expiry = new Date(payment.expires_at!).toISOString();
    const emails = registrations.filter((registration) => registration.email?.trim()).map((registration) => ({
      recipient_email: registration.email!.trim().toLowerCase(), recipient_user_id: registration.user_id,
      organization_id: payment.organization_id, event_id: event.id, registration_id: registration.id, payment_id: payment.id,
      email_type: 'registration_pending_payment' as const, template_version: 1,
      template_snapshot: {
        type: 'registration_pending',
        body: `Your payment for ${event.name} is due soon. Complete payment before the checkout expires.`,
        participant_name: `${registration.first_name} ${registration.last_name}`,
        registration_reference: registration.registration_number,
        category_name: categoriesById.get(registration.category_id) ?? 'Race category',
        event_name: event.name,
        event_date: event.event_date ? new Date(`${event.event_date}T12:00:00+08:00`).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : 'To be confirmed',
        event_time: event.assembly_time ?? event.start_time, venue: event.venue, banner_url: event.banner_url,
        banner_position_x: event.banner_position_x, banner_position_y: event.banner_position_y, banner_zoom: event.banner_zoom,
        registration_status: 'Pending',
        payment_breakdown: {
          registration_fee: amount(registrationFee),
          administration_fee: amount(metadata.platform_fee),
          ...(Number(metadata.processing_fee ?? 0) ? { processing_fee: amount(metadata.processing_fee) } : {}),
          ...(Number(metadata.merchandise_amount ?? 0) ? { merchandise: amount(metadata.merchandise_amount) } : {}),
          ...(Number(metadata.delivery_amount ?? 0) ? { delivery: amount(metadata.delivery_amount) } : {}),
          ...(Number(metadata.discount_amount ?? 0) ? { discount: `-${amount(metadata.discount_amount)}` } : {}),
          total: amount(total),
        },
        payment_link: payment.checkout_url, payment_deadline: expiry,
      },
      subject: `Payment due soon - ${event.name}`, status: 'queued' as const,
      idempotency_key: `payment-expiring:${payment.id}:${registration.id}`,
    }));
    if (!emails.length) continue;
    const { data: inserted, error: queueError } = await admin.from('email_messages')
      .upsert(emails, { onConflict: 'idempotency_key', ignoreDuplicates: true }).select('id');
    if (queueError) throw queueError;
    queuedCount += inserted?.length ?? 0;
  }
  return queuedCount;
}
