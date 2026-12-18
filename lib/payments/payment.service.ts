import { createAdminClient } from '@/lib/supabase/admin';
import { calculatePaymentTotal } from '@/lib/payments/pricing.service';
import { buildConfirmationAdditionalNotes } from '@/lib/email/confirmation-notes';

export async function createPostPaymentArtifacts(paymentId: string) {
  const admin = createAdminClient();
  const { data: payment } = await admin.from('payments').select('*').eq('id', paymentId).maybeSingle();
  if (!payment || payment.status !== 'succeeded') return;

  const { data: primary } = await admin.from('registrations').select('id,registration_number,event_id,category_id,user_id,first_name,last_name,email,checkout_group_id').eq('id', payment.registration_id).maybeSingle();
  const { data: event } = await admin.from('events').select('id,organization_id,name,event_date,venue,assembly_time,start_time,banner_url,banner_position_x,banner_position_y,banner_zoom').eq('id', payment.event_id).maybeSingle();
  const { data: organization } = await admin.from('organizations').select('name,address,invoice_mode,contact_email,contact_phone').eq('id', payment.organization_id).maybeSingle();
  if (!primary || !event || !organization) return;

  const metadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata) ? payment.metadata as Record<string, unknown> : {};
  const registrationIds = Array.isArray(metadata.registration_ids) ? metadata.registration_ids.filter((id): id is string => typeof id === 'string') : [primary.id];
  const { data: groupedRows } = primary.checkout_group_id
    ? await admin.from('registrations').select('id,registration_number,event_id,category_id,user_id,first_name,last_name,email,checkout_group_id').eq('checkout_group_id', primary.checkout_group_id).eq('event_id', event.id)
    : { data: [primary] };
  const participants = (groupedRows ?? []).filter((row) => registrationIds.includes(row.id));
  if (!participants.length || !participants.some((row) => row.id === primary.id)) return;
  const categoryIds = Array.from(new Set(participants.map((row) => row.category_id)));
  const { data: categoryRows } = await admin.from('race_categories').select('id,name,registration_fee').in('id', categoryIds);
  const categories = new Map((categoryRows ?? []).map((row) => [row.id, row]));
  const [{ data: transaction }, { data: bibRows }, { data: activityRows }, { data: contentPages }, { data: kitConfigs }, { data: claimingReminders }, { data: eventSchedules }] = await Promise.all([
    admin.from('payment_transactions').select('gateway_transaction_id,gateway,amount,currency,processed_at').eq('payment_id', payment.id).eq('status', 'succeeded').order('processed_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('bibs').select('registration_id,bib_number,bib_code').in('registration_id', participants.map((row) => row.id)).eq('status', 'active'),
    admin.from('registration_activity').select('registration_id,metadata,created_at').in('registration_id', participants.map((row) => row.id)).eq('action', 'created').order('created_at', { ascending: false }),
    // Confirmation email notes are operational instructions, not public page
    // visibility content. Include them even when the organizer hides the tab
    // from the public event page.
    admin.from('event_content_pages').select('page_key,title,content,is_visible').eq('event_id', event.id),
    admin.from('race_kit_configs').select('race_kit_items(item_name,is_active,details)').eq('event_id', event.id).eq('status', 'active'),
    admin.from('event_reminder_settings').select('reminder_type,custom_schedule_at,instructions').eq('event_id', event.id).eq('enabled', true),
    admin.from('event_schedules').select('label,scheduled_at,notes').eq('event_id', event.id),
  ]);
  const bibs = new Map((bibRows ?? []).map((row) => [row.registration_id, row]));
  const activityByRegistration = new Map((activityRows ?? []).map((row) => [row.registration_id, row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : {}]));
  const additionalNotes = buildConfirmationAdditionalNotes({
    pages: contentPages ?? [], kits: kitConfigs ?? [], reminders: claimingReminders ?? [], schedules: eventSchedules ?? [],
  });
  const primaryCategory = categories.get(primary.category_id);
  if (!primaryCategory) return;

  // Documents use payment-time snapshots rather than today's category prices.
  const registrationAmount = Number(metadata.registration_amount ?? payment.amount_due);
  const pricing = calculatePaymentTotal({ registrationAmount, processingFee: Number(metadata.processing_fee ?? 0), platformFee: Number(metadata.platform_fee ?? 0), discountAmount: Number(metadata.discount_amount ?? 0) });
  const processingFee = pricing.processingFee ?? 0;
  const platformFee = pricing.platformFee ?? 0;
  const discount = pricing.discountAmount ?? 0;
  const paymentBreakdown = {
    registration_fee: `${payment.currency} ${Number(metadata.category_amount ?? registrationAmount - Number(metadata.merchandise_amount ?? 0) - Number(metadata.delivery_amount ?? 0)).toFixed(2)}`,
    administration_fee: `${payment.currency} ${platformFee.toFixed(2)}`,
    ...(processingFee > 0 ? { processing_fee: `${payment.currency} ${processingFee.toFixed(2)}` } : {}),
    ...(Number(metadata.merchandise_amount ?? 0) > 0 ? { merchandise: `${payment.currency} ${Number(metadata.merchandise_amount).toFixed(2)}` } : {}),
    ...(Number(metadata.delivery_amount ?? 0) > 0 ? { delivery: `${payment.currency} ${Number(metadata.delivery_amount).toFixed(2)}` } : {}),
    ...(discount > 0 ? { discount: `-${payment.currency} ${discount.toFixed(2)}` } : {}),
    total: `${payment.currency} ${Number(payment.amount_paid ?? payment.amount_due).toFixed(2)}`,
  };
  const participantName = participants.map((row) => `${row.first_name} ${row.last_name}`).join(', ');
  const categoryNames = Array.from(new Set(participants.map((row) => categories.get(row.category_id)?.name).filter((name): name is string => Boolean(name)))).join(', ');
  const { data: receipt } = await admin.from('payment_receipts').upsert({
    payment_id: payment.id, registration_id: primary.id, event_id: event.id, organization_id: payment.organization_id,
    receipt_reference: `RCT-${primary.registration_number}`, organization_name: organization.name,
    participant_name: participantName, participant_email: primary.email, event_name: event.name,
    race_category_name: categoryNames || primaryCategory.name, registration_number: primary.registration_number,
    registration_amount: registrationAmount, processing_fee: processingFee, platform_fee: platformFee,
    discount_amount: discount, total_paid: pricing.totalAmount, currency: payment.currency,
    payment_method: String(metadata.payment_method ?? payment.gateway),
    gateway_transaction_reference: String(metadata.gateway_transaction_reference ?? payment.gateway_payment_id ?? ''),
    payment_date: payment.paid_at ?? new Date().toISOString(), payment_status: payment.status,
  }, { onConflict: 'payment_id' }).select('id,receipt_reference').single();

  const merchandiseItems = Array.isArray(metadata.merchandise_items) ? metadata.merchandise_items.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
  const groupLines = participants.map((participant) => {
    const snapshot = Array.isArray(metadata.participants) ? metadata.participants.find((item) => Boolean(item) && typeof item === 'object' && (item as Record<string, unknown>).registration_id === participant.id) as Record<string, unknown> | undefined : undefined;
    return { description: `${categories.get(participant.category_id)?.name ?? 'Race category'} — ${participant.first_name} ${participant.last_name}`, amount: Number(snapshot?.category_amount ?? categories.get(participant.category_id)?.registration_fee ?? 0) };
  });
  const merchLines = merchandiseItems.map((item) => ({ description: `${String(item.item_name ?? 'Additional merchandise')}${item.variant ? ` (${String(item.variant)})` : ''} × ${Number(item.quantity ?? 1)}`, amount: Number(item.line_total ?? 0) }));
  const invoiceItems = participants.length > 1 ? [...groupLines, ...merchLines] : [{ description: primaryCategory.name, amount: Number(metadata.category_amount ?? registrationAmount) }, ...merchLines];
  if (receipt && organization.invoice_mode === 'receipt_and_sales_invoice') {
    await admin.from('invoices').upsert({
      invoice_reference: `INV-${primary.registration_number}`, payment_id: payment.id, registration_id: primary.id,
      event_id: event.id, organization_id: payment.organization_id, issuance_mode: 'receipt_and_sales_invoice',
      issuer_organization_name: organization.name, issuer_address: organization.address ?? 'Not configured',
      participant_name: participantName, participant_email: primary.email, event_name: event.name,
      registration_number: primary.registration_number, line_items: invoiceItems, registration_amount: registrationAmount,
      processing_fee: processingFee, platform_fee: platformFee, discount_amount: discount,
      subtotal_amount: pricing.subtotalAmount, tax_amount: 0, total_amount: pricing.totalAmount,
      currency: payment.currency, status: 'issued', issued_at: new Date().toISOString(),
    }, { onConflict: 'payment_id' });
  }

  await Promise.all(participants.map(async (participant) => {
    if (!participant.email) return;
    const category = categories.get(participant.category_id);
    const bib = bibs.get(participant.id);
    const activity = activityByRegistration.get(participant.id) ?? {};
    const kitSelections = Array.isArray(activity.race_kit_selections) ? activity.race_kit_selections.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
    const claimingSelection = kitSelections.find((item) => String(item.item_name ?? '').trim().toLocaleLowerCase() === 'race kit claiming');
    const pickupLocation = typeof claimingSelection?.variant === 'string' ? claimingSelection.variant : '';
    const rawDelivery = activity.delivery_details && typeof activity.delivery_details === 'object' && !Array.isArray(activity.delivery_details) ? activity.delivery_details as Record<string, unknown> : null;
    const deliveryDetails = rawDelivery ? {
      ...(typeof rawDelivery.contactPerson === 'string' ? { contactPerson: rawDelivery.contactPerson } : {}),
      ...(typeof rawDelivery.mobileNumber === 'string' ? { mobileNumber: rawDelivery.mobileNumber } : {}),
      ...(typeof rawDelivery.locality === 'string' ? { locality: rawDelivery.locality } : {}),
      ...(typeof rawDelivery.address === 'string' ? { address: rawDelivery.address } : {}),
      ...(typeof rawDelivery.instructions === 'string' ? { instructions: rawDelivery.instructions } : {}),
    } : null;
    const rawRate = activity.delivery_rate && typeof activity.delivery_rate === 'object' && !Array.isArray(activity.delivery_rate) ? activity.delivery_rate as Record<string, unknown> : null;
    const deliveryRate = rawRate ? {
      ...(typeof rawRate.id === 'string' ? { id: rawRate.id } : {}),
      ...(typeof rawRate.name === 'string' ? { name: rawRate.name } : {}),
      ...(typeof rawRate.description === 'string' ? { description: rawRate.description } : {}),
      ...(typeof rawRate.amount === 'number' ? { amount: rawRate.amount } : {}),
    } : null;
    const paymentMethod = typeof metadata.payment_method === 'string' ? metadata.payment_method : '';
    const paymentProvider = String(transaction?.gateway ?? payment.gateway ?? '').toLocaleLowerCase();
    const providerLabel = paymentProvider.includes('dragon') ? 'Dragon Pay' : paymentProvider.includes('paymongo') ? 'PayMongo' : paymentProvider ? paymentProvider.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Payment provider';
    const paymentMethodKey = paymentMethod.toLocaleLowerCase();
    const paymentChannel = paymentMethodKey.includes('gcash') ? 'GCash'
      : paymentMethodKey.includes('qrph') ? 'QR Ph'
        : paymentMethodKey.includes('maya') || paymentMethodKey.includes('paymaya') ? 'Maya'
          : paymentMethodKey.includes('card') ? 'Debit/Credit Card'
            : paymentMethod ? paymentMethod.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : undefined;
    await admin.from('email_messages').upsert({
      recipient_email: participant.email, recipient_user_id: participant.user_id,
      organization_id: payment.organization_id, event_id: event.id, registration_id: participant.id,
      payment_id: payment.id, receipt_id: receipt?.id ?? null, email_type: 'registration_confirmed',
      template_version: 1, template_snapshot: {
        type: 'registration_confirmed',
        body: `Your registration for ${event.name} is confirmed.`,
        participant_name: `${participant.first_name} ${participant.last_name}`,
        event_name: event.name,
        event_date: event.event_date,
        event_time: event.assembly_time ?? event.start_time,
        venue: event.venue,
        banner_url: event.banner_url,
        banner_position_x: event.banner_position_x,
        banner_position_y: event.banner_position_y,
        banner_zoom: event.banner_zoom,
        category_name: category?.name ?? 'Race category',
        registration_reference: participant.registration_number,
        payment_reference: transaction?.gateway_transaction_id ?? payment.gateway_payment_id,
        payment_amount: Number(payment.amount_paid ?? payment.amount_due),
        currency: payment.currency,
        payment_breakdown: paymentBreakdown,
        payment_scope: participants.length > 1 ? `Total paid covers the shared checkout for ${participants.length} participants.` : 'This amount is the total paid for this registration.',
        registration_status: 'Confirmed',
        bib_number: bib?.bib_code ?? (bib?.bib_number ? String(bib.bib_number) : null),
        organizer_name: organization.name,
        organizer_email: organization.contact_email,
        organizer_phone: organization.contact_phone,
        ...(pickupLocation ? { pickup_location: pickupLocation } : {}),
        ...(deliveryDetails ? { delivery_details: deliveryDetails } : {}),
        ...(deliveryRate ? { delivery_rate: deliveryRate } : {}),
        payment_details: {
          provider: providerLabel,
          ...(paymentChannel ? { channel: paymentChannel } : {}),
          reference: transaction?.gateway_transaction_id ?? payment.gateway_payment_id ?? null,
          amount: Number(payment.amount_paid ?? payment.amount_due),
          currency: payment.currency,
          description: `${event.name} registration`,
          ...(typeof metadata.payment_instructions === 'string' && metadata.payment_instructions.trim() ? { instructions: metadata.payment_instructions.trim() } : {}),
          paid_at: transaction?.processed_at ? new Date(transaction.processed_at).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : payment.paid_at ? new Date(payment.paid_at).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' }) : null,
        },
        ...(additionalNotes ? { additional_notes: additionalNotes } : {}),
      },
      subject: `Registration Confirmed – ${event.name}`,
      status: 'queued', idempotency_key: `registration-confirmed:${participant.id}`,
    }, { onConflict: 'idempotency_key' });
  }));
}
