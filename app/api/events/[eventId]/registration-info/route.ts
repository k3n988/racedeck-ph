import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { SupabaseClient } from '@supabase/supabase-js';
import { effectiveAvailability } from '@/lib/public/events';
import { getCategoryPricing } from '@/lib/events/category-pricing';
import { getRaceCategoryRows } from '@/lib/events/race-category-query';
import { categoryRegistrationAvailabilityReason, effectiveCategoryAvailability } from '@/lib/events/registration-availability';
import { parseVariantOptions } from '@/lib/events/variant-options';
import { loadVariantUsage, variantUsageKey } from '@/lib/events/variant-inventory';
import { DEFAULT_PERSONAL_INFORMATION_FIELDS } from '@/lib/registration-form/personal-information-fields';
import { getEnabledCheckoutMethods, getSavedPaymentFeeConfig } from '@/lib/payments/fee-configuration.repository';
import { restrictCheckoutUntilMerchantApproval } from '@/lib/payments/checkout-readiness';
import { readRaceKitDeliveryRates } from '@/lib/events/race-kit-delivery';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const jsonNoStore = (body: unknown, init?: ResponseInit) => NextResponse.json(body, {
  ...init,
  headers: { 'Cache-Control': 'no-store, max-age=0', ...init?.headers },
});

const bannerFrameColumns = ['banner_position_x', 'banner_position_y', 'banner_zoom'] as const;
type RegistrationEvent = {
  id: string;
  organization_id: string;
  name: string;
  banner_url: string | null;
  banner_position_x?: number | null;
  banner_position_y?: number | null;
  banner_zoom?: number | null;
  appearance_settings?: unknown;
  event_date: string;
  assembly_time: string | null;
  venue: string | null;
  address: string | null;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  registration_availability: string;
  registration_personal_fields: string[];
  overall_capacity: number | null;
};

function isMissingBannerFrameColumn(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message?.toLowerCase() ?? '';
  return (error.code === '42703' || error.code === 'PGRST204') &&
    bannerFrameColumns.some((column) => message.includes(column));
}

export async function GET(_request: Request, { params }: { params: { eventId: string } }) {
  const admin = createAdminClient() as unknown as SupabaseClient;
  const eventColumns = 'id,organization_id,name,banner_url,banner_position_x,banner_position_y,banner_zoom,event_date,assembly_time,venue,address,registration_opens_at,registration_closes_at,registration_availability,registration_personal_fields,overall_capacity,appearance_settings';
  const legacyEventColumns = 'id,organization_id,name,banner_url,event_date,assembly_time,venue,address,registration_opens_at,registration_closes_at,registration_availability,registration_personal_fields,overall_capacity';
  const isEventId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.eventId);
  const loadEvent = (projection: string) => {
    const eventLookup = admin.from('events').select(projection);
    return (isEventId ? eventLookup.eq('id', params.eventId) : eventLookup.eq('slug', params.eventId))
      .eq('lifecycle_status', 'published').eq('review_status', 'approved').maybeSingle();
  };
  let eventResult = await loadEvent(eventColumns);
  if (eventResult.error && /appearance_settings/i.test(eventResult.error.message ?? '') && (eventResult.error.code === '42703' || eventResult.error.code === 'PGRST204')) eventResult = await loadEvent(eventColumns.replace(',appearance_settings', ''));
  if (isMissingBannerFrameColumn(eventResult.error)) {
    console.warn('Registration banner framing columns are not available yet; using centered banner framing.');
    eventResult = await loadEvent(legacyEventColumns);
  }
  const eventError = eventResult.error;
  const eventData = eventResult.data as unknown as RegistrationEvent | null;
  const event = eventData ? {
    ...eventData,
    banner_position_x: Number(eventData.banner_position_x ?? 50),
    banner_position_y: Number(eventData.banner_position_y ?? 50),
    banner_zoom: Number(eventData.banner_zoom ?? 1),
    registration_personal_fields: eventData.registration_personal_fields ?? DEFAULT_PERSONAL_INFORMATION_FIELDS,
  } : null;
  if (eventError) {
    console.error('Unable to load public event for registration', eventError);
    return jsonNoStore({ error: 'Event registration details could not be loaded. Please try again.' }, { status: 500 });
  }
  if (!event) return jsonNoStore({ error: 'Event not found' }, { status: 404 });
  const eventId = event.id;
  const readRegistrationFields = async () => {
    let includeDescription = true;
    let includeSectionKey = true;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const columns = [
        'id',
        'label',
        ...(includeDescription ? ['description'] : []),
        'field_type',
        ...(includeSectionKey ? ['section_key'] : []),
        'is_required',
        'display_order',
        'event_registration_field_options(id,label,value,display_order)',
      ].join(',');
      const fields = await admin.from('event_registration_fields')
        .select(columns)
        .eq('event_id', eventId)
        .eq('is_active', true)
        .order('display_order');

      if (fields.error) {
        const missingColumn = fields.error.code === '42703' || fields.error.code === 'PGRST204';
        const message = fields.error.message.toLowerCase();
        if (missingColumn && includeDescription && message.includes('description')) {
          includeDescription = false;
          continue;
        }
        if (missingColumn && includeSectionKey && message.includes('section_key')) {
          includeSectionKey = false;
          continue;
        }
        return fields;
      }

      if (!includeDescription || !includeSectionKey) {
        console.warn('Loading registration questions with legacy event-registration fields schema.');
      }
      const fieldRows = fields.data as unknown as Array<Record<string, unknown>> | null;
      return {
        ...fields,
        data: fieldRows?.map((field) => ({
          ...field,
          description: includeDescription && typeof field.description === 'string' ? field.description : null,
          section_key: includeSectionKey && typeof field.section_key === 'string' ? field.section_key : 'additional',
        })) ?? null,
      };
    }
    return { data: null, error: { code: 'PGRST204', message: 'Registration field compatibility fallback could not resolve the current schema.' } };
  };
  const readKits = async () => {
    const configs = await admin.from('race_kit_configs').select('id,event_id,category_id,name,status').eq('event_id', eventId).eq('status', 'active').order('created_at');
    if (configs.error || !configs.data?.length) return { data: configs.data, error: configs.error, items: [], itemsError: null };
    const items = await admin.from('race_kit_items').select('id,config_id,item_name,quantity,details,is_required,is_active,display_order').in('config_id', configs.data.map((config) => config.id)).eq('is_active', true).order('display_order');
    return { data: configs.data, error: configs.error, items: items.data, itemsError: items.error };
  };

  const [{ data: organization, error: organizationError }, { data: categories, error: categoriesError }, { data: fields, error: fieldsError }, { data: waiver, error: waiverError }, kitsResult, { data: merchandise, error: merchandiseError }] = await Promise.all([
    admin.from('organizations').select('name').eq('id', event.organization_id).maybeSingle(),
    getRaceCategoryRows(admin, eventId),
    readRegistrationFields(),
    admin.from('event_waivers').select('id,title,version,content,content_storage_reference,effective_at').eq('event_id', eventId).eq('status', 'published').maybeSingle(),
    // Read kit configs and items together as one promise so item loading overlaps
    // with the other event registration queries.
    readKits(),
    admin.from('event_merchandise').select('id,name,description,unit_price,variants,image_urls,display_order').eq('event_id', eventId).eq('is_active', true).order('display_order'),
  ]);
  if (organizationError) return jsonNoStore({ error: 'Event organizer details could not be loaded. Please try again.' }, { status: 500 });
  const kitConfigs = kitsResult.data;
  const kitConfigsError = kitsResult.error;
  const kitItems = kitsResult.items;
  const kitItemsError = kitsResult.itemsError;
  if (categoriesError || fieldsError || waiverError || kitConfigsError || kitItemsError || merchandiseError) {
    console.error('Unable to load registration options', { categoriesError, fieldsError, waiverError, kitConfigsError, kitItemsError, merchandiseError });
    const diagnostics = process.env.NODE_ENV === 'development' ? {
      categories: categoriesError ? { code: categoriesError.code, message: categoriesError.message } : null,
      fields: fieldsError ? { code: fieldsError.code, message: fieldsError.message } : null,
      waiver: waiverError ? { code: waiverError.code, message: waiverError.message } : null,
      kitConfigs: kitConfigsError ? { code: kitConfigsError.code, message: kitConfigsError.message } : null,
      kitItems: kitItemsError ? { code: kitItemsError.code, message: kitItemsError.message } : null,
      merchandise: merchandiseError ? { code: merchandiseError.code, message: merchandiseError.message } : null,
    } : undefined;
    return jsonNoStore({ error: 'Registration options could not be loaded. Please try again.', ...(diagnostics ? { diagnostics } : {}) }, { status: 500 });
  }
  type RegistrationKitItem = { id: string; config_id: string; item_name: string; quantity: number; details: unknown; is_required: boolean; is_active: boolean; display_order: number };
  const itemsByConfig = new Map<string, RegistrationKitItem[]>();
  for (const item of (kitItems ?? []) as RegistrationKitItem[]) {
    const items = itemsByConfig.get(item.config_id) ?? [];
    items.push(item);
    itemsByConfig.set(item.config_id, items);
  }
  const kits = (kitConfigs ?? []).map((config) => ({ ...config, race_kit_items: itemsByConfig.get(config.id) ?? [] }));
  const availability = effectiveAvailability(event);
  const confirmedCategorySlots = (categories ?? []).reduce((sum, category) => sum + (category.confirmed_count ?? 0), 0);
  const overallCapacityReached = event.overall_capacity !== null && confirmedCategorySlots >= event.overall_capacity;
  const publicCategories = (categories ?? []).map((category) => {
    const pricing = getCategoryPricing(category);
    const scheduledCategoryAvailability = effectiveCategoryAvailability(category, event);
    const categoryAvailability = overallCapacityReached && !['closed', 'not_yet_open'].includes(scheduledCategoryAvailability)
      ? 'sold_out'
      : scheduledCategoryAvailability;
    return {
      id: category.id,
      name: category.name,
      category_group_name: category.category_group_name,
      distance_km: category.distance_km,
      registration_fee: pricing.amount,
      regular_registration_fee: pricing.regularFee,
      early_bird_fee: pricing.earlyBirdFee,
      early_bird_deadline: pricing.earlyBirdDeadline,
      registration_opens_at: category.registration_opens_at,
      registration_closes_at: category.registration_closes_at,
      registration_availability: categoryAvailability,
      availability_reason: categoryAvailability === 'sold_out' && overallCapacityReached
        ? 'Event capacity has been reached.'
        : categoryRegistrationAvailabilityReason(category, event),
      max_slots: category.max_slots,
      confirmed_count: category.confirmed_count,
    };
  });
  let bannerUrl = event.banner_url;
  if (!bannerUrl) {
    const { data: poster } = await admin.from('event_content_images')
      .select('image_url')
      .eq('event_id', eventId)
      .order('display_order')
      .order('created_at')
      .limit(1)
      .maybeSingle();
    bannerUrl = poster?.image_url ?? null;
  }
  let variantUsage;
  try {
    variantUsage = await loadVariantUsage(admin, eventId);
  } catch (inventoryError) {
    console.error('Unable to load size availability', inventoryError);
    return jsonNoStore({ error: 'Registration availability could not be checked. Please try again.' }, { status: 500 });
  }
  const publicMerchandise = (merchandise ?? []).map((item) => {
    const variants = parseVariantOptions(item.variants);
    return {
      ...item,
      variants: variants.map((option) => option.name),
      unavailable_variants: variants.filter((option) => option.slots !== null && (variantUsage.merchandise.get(variantUsageKey(item.id, option.name)) ?? 0) >= option.slots).map((option) => option.name),
    };
  });
  const publicKits = kits.map((kit) => ({ ...kit, race_kit_items: kit.race_kit_items.map((item) => {
    const details = item.details && typeof item.details === 'object' && !Array.isArray(item.details) ? item.details as Record<string, unknown> : {};
    const options = parseVariantOptions(details.variants);
    const quantity = Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    return {
      id: item.id,
      config_id: item.config_id,
      item_name: item.item_name,
      is_required: item.is_required,
      is_active: item.is_active,
      display_order: item.display_order,
      unavailable_variants: options.filter((option) => option.slots !== null && (variantUsage.kit.get(variantUsageKey(item.id, option.name)) ?? 0) * quantity >= option.slots).map((option) => option.name),
      details: { ...details, variants: options.map((option) => option.name), delivery_rates: readRaceKitDeliveryRates(details.delivery_rates) },
    };
  }) }));
  const eventRegistrationAvailability = ['closed', 'not_yet_open'].includes(availability)
    ? availability
    : overallCapacityReached ? 'sold_out' : availability;
  const savedFeeConfig = await getSavedPaymentFeeConfig().catch(() => null);
  const livePaymentsEnabled = process.env.PAYMONGO_LIVE_PAYMENTS_ENABLED === 'true' && Boolean(process.env.PAYMONGO_SECRET_KEY?.trim());
  const feeConfig = savedFeeConfig ? restrictCheckoutUntilMerchantApproval(savedFeeConfig, livePaymentsEnabled) : null;
  const feePassThroughEnabled = Boolean(feeConfig?.allocation === 'customer_pass_through'
    && feeConfig.customerPassThroughEnabled
    && Object.values(feeConfig.methods).some((rate) => rate.enabled && rate.customerPassThroughPermitted));
  const configuredMethods = feeConfig ? getEnabledCheckoutMethods(feeConfig) : [];
  const paymentMethodPreview = savedFeeConfig ? getEnabledCheckoutMethods(savedFeeConfig) : [];
  return jsonNoStore({ event: { ...event, banner_url: bannerUrl, poster_fallback: !event.banner_url && Boolean(bannerUrl), organizer_name: organization?.name ?? 'the event organizer', registration_availability: eventRegistrationAvailability }, service_fee_per_paid_participant_cents: feeConfig?.serviceFeePerPaidParticipantCents ?? 3000, payment_processing_fee_passed_through: feePassThroughEnabled, payment_fee_config: feeConfig, available_payment_methods: configuredMethods, payment_method_preview: paymentMethodPreview, categories: publicCategories, fields: fields ?? [], kits: publicKits, merchandise: publicMerchandise, waiver: waiver ?? null });
}
