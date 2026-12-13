import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { isSafeCertificateAssetUrl, isSafeCertificateOriginalReference } from '@/lib/certificates/asset-url';
import { readCertificateLayout, writeCertificateLayout } from '@/lib/certificates/layout';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { Json } from '@/types/database.types';

const imageReferenceSchema = z.string().trim().max(1000).nullable().refine(
  isSafeCertificateAssetUrl,
  'Certificate images must use the configured RaceDeck/Supabase storage URL.',
);

const schema = z.object({
  enabled: z.boolean(),
  template_id: z.string().uuid().nullable(),
  certificate_title: z.string().trim().max(240).nullable(),
  event_logo_reference: imageReferenceSchema,
  organizer_logo_reference: imageReferenceSchema,
  sponsor_logo_config: z.array(z.unknown()).max(20),
  signature_image_reference: imageReferenceSchema,
  signatory_name: z.string().trim().max(200).nullable(),
  signatory_position: z.string().trim().max(200).nullable(),
  certificate_message: z.string().trim().max(4000).nullable(),
  eligibility_mode: z.enum(['finished_all', 'finished_selected_categories', 'organizer_defined']),
  certificate_type: z.enum(['participation', 'completion']),
  participant_eligibility: z.enum(['confirmed_participants', 'race_kit_claimed', 'verified_finishers', 'manually_selected']),
  participant_ids: z.array(z.string().uuid()).max(5000),
  category_ids: z.array(z.string().uuid()).max(100),
});

async function authorize(eventId: string) {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) } as const;
  const supabase = await createClient();
  const { data: event, error } = await supabase.from('events')
    .select('id,organization_id,name,event_date,venue,logo_url')
    .eq('id', eventId).maybeSingle();
  if (error) return { response: NextResponse.json({ error: 'Event could not be checked' }, { status: 500 }) } as const;
  if (!event) return { response: NextResponse.json({ error: 'Event not found' }, { status: 404 }) } as const;
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership || !(await hasPermission(membership.organization_id, 'manage_certificates', eventId))) {
    return { response: NextResponse.json({ error: 'Certificate permission required' }, { status: 403 }) } as const;
  }
  return { context, event, supabase } as const;
}

export async function GET(_request: Request, { params }: { params: { eventId: string } }) {
  const result = await authorize(params.eventId);
  if ('response' in result) return result.response;
  // Read through the organizer's authenticated session so certificate settings
  // use the same permission and RLS policies as the rest of the workspace.
  // The service-role client is reserved for writes and certificate issuance.
  const db = result.supabase;
  const [settingsResult, categoriesResult, templatesResult, organizationResult, issuedCountResult] = await Promise.all([
    db.from('event_certificate_settings')
      .select('id,event_id,organization_id,enabled,template_id,certificate_title,event_logo_reference,organizer_logo_reference,sponsor_logo_config,signature_image_reference,signatory_name,signatory_position,certificate_message,eligibility_mode,certificate_type,participant_eligibility,created_at,updated_at,event_certificate_categories(race_category_id),event_certificate_selected_participants(registration_id)')
      .eq('event_id', params.eventId).eq('organization_id', result.event.organization_id).maybeSingle(),
    db.from('race_categories').select('id,name,category_group_name,distance_km').eq('event_id', params.eventId).order('name'),
    db.from('certificate_templates')
      .select('id,name,certificate_title,version,status,is_system_template,organization_id,background_asset_reference,layout_config')
      .eq('status', 'active').or(`is_system_template.eq.true,organization_id.eq.${result.event.organization_id}`).order('name'),
    db.from('organizations').select('logo_url').eq('id', result.event.organization_id).maybeSingle(),
    db.from('certificates').select('id', { count: 'exact', head: true }).eq('event_id', params.eventId).eq('status', 'issued'),
  ]);
  const admin = createAdminClient();
  const { data: participantRows, error: participantError } = await admin.from('registrations')
    .select('id,first_name,middle_name,last_name,status,payments(status,amount_paid,amount_refunded)')
    .eq('event_id', params.eventId).eq('status', 'confirmed').order('last_name').order('first_name').limit(2000);
  const failures = [
    ['certificate settings', settingsResult.error],
    ['event categories', categoriesResult.error],
    ['certificate templates', templatesResult.error],
    ['organizer details', organizationResult.error],
    ['participant eligibility list', participantError],
  ] as const;
  const failedQuery = failures.find(([, queryError]) => queryError);
  if (failedQuery) {
    const [section, queryError] = failedQuery;
    console.error(`Unable to load ${section} for certificate settings`, queryError);
    const code = queryError?.code;
    const migrationIssue = code === '42P01' || code === '42703' || code?.startsWith('PGRST');
    const message = migrationIssue
      ? `The ${section} schema is not available in Supabase. Apply the pending certificate module migrations and try again.`
      : `The ${section} could not be loaded${code ? ` (database error ${code})` : ''}. Try again.`;
    return NextResponse.json({ error: message }, { status: migrationIssue ? 503 : 500 });
  }
  if (issuedCountResult.error) console.warn('Issued certificate count is unavailable', issuedCountResult.error);
  const savedSettings = settingsResult.data;
  return NextResponse.json({
    event: { name: result.event.name, event_date: result.event.event_date, venue: result.event.venue, logo_url: result.event.logo_url, organizer_logo_url: organizationResult.data?.logo_url ?? null },
    settings: savedSettings ? {
      ...savedSettings,
      category_ids: savedSettings.event_certificate_categories.map((item) => item.race_category_id),
      participant_ids: savedSettings.event_certificate_selected_participants.map((item) => item.registration_id),
      participant_eligibility: savedSettings.participant_eligibility ?? (savedSettings.eligibility_mode === 'organizer_defined' ? 'confirmed_participants' : 'verified_finishers'),
      certificate_type: savedSettings.certificate_type ?? 'participation',
    } : null,
    participant_options: (participantRows ?? []).filter((row) => {
      const payments = Array.isArray(row.payments) ? row.payments : row.payments ? [row.payments] : [];
      return !payments.some((payment) => payment.status === 'refunded' || (payment.amount_paid > 0 && payment.amount_refunded >= payment.amount_paid));
    }).map((row) => ({ id: row.id, name: [row.first_name, row.middle_name, row.last_name].filter((part) => typeof part === 'string' && part.trim()).join(' ') })),
    categories: categoriesResult.data ?? [],
    templates: templatesResult.data ?? [],
    issued_count: issuedCountResult.error ? null : issuedCountResult.count ?? 0,
  });
}

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const result = await authorize(params.eventId);
  if ('response' in result) return result.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid certificate settings' }, { status: 400 });

  const categoryIds = Array.from(new Set(parsed.data.category_ids));
  const participantIds = Array.from(new Set(parsed.data.participant_ids));
  const layoutEntry = parsed.data.sponsor_logo_config.find((item): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item) && 'key' in item && item.key === 'racedeck_certificate_layout');
  const rawSignatories = layoutEntry && Array.isArray(layoutEntry.signatories) ? layoutEntry.signatories : [];
  if (rawSignatories.length > 5) return NextResponse.json({ error: 'Add no more than five certificate signatories.' }, { status: 400 });
  if (rawSignatories.some((item) => typeof item !== 'object' || item === null || Array.isArray(item) || !('name' in item) || typeof item.name !== 'string' || !item.name.trim())) {
    return NextResponse.json({ error: 'Enter a name for each certificate signatory.' }, { status: 400 });
  }
  const certificateLayout = readCertificateLayout(parsed.data.sponsor_logo_config);
  if (!isSafeCertificateAssetUrl(certificateLayout.custom_template_reference)) {
    return NextResponse.json({ error: 'Custom certificate templates must use the configured RaceDeck/Supabase storage URL.' }, { status: 400 });
  }
  if (parsed.data.enabled && certificateLayout.template_mode === 'custom' && !certificateLayout.custom_template_reference) {
    return NextResponse.json({ error: 'Upload a custom certificate template before enabling certificates.' }, { status: 400 });
  }
  if (Object.values(certificateLayout.logo_original_references).some((url) => url && !isSafeCertificateOriginalReference(url, result.event.organization_id, params.eventId) && !isSafeCertificateAssetUrl(url))) {
    return NextResponse.json({ error: 'Original logo URLs must use the configured RaceDeck/Supabase storage URL.' }, { status: 400 });
  }
  const requiredCertificateComponents = ['eventName', 'participantName', 'eventDetails', 'verificationFooter'];
  if (certificateLayout.hidden_components.some((component) => requiredCertificateComponents.includes(component))) {
    return NextResponse.json({ error: 'Event name, participant details, and verification footer cannot be removed.' }, { status: 400 });
  }
  if (certificateLayout.signatories.some((signatory) => !signatory.name.trim())) {
    return NextResponse.json({ error: 'Enter a name for each certificate signatory.' }, { status: 400 });
  }
  if (certificateLayout.signatories.some((signatory) => !isSafeCertificateAssetUrl(signatory.signature_image_reference))) {
    return NextResponse.json({ error: 'Signature image URLs must use the configured RaceDeck/Supabase storage URL.' }, { status: 400 });
  }
  const normalizedSettings = {
    ...parsed.data,
    participant_ids: participantIds,
    eligibility_mode: parsed.data.certificate_type === 'completion' || parsed.data.participant_eligibility === 'verified_finishers' ? 'finished_all' as const : 'organizer_defined' as const,
    sponsor_logo_config: writeCertificateLayout(parsed.data.sponsor_logo_config, certificateLayout),
  };
  if (parsed.data.enabled && !parsed.data.template_id) {
    return NextResponse.json({ error: 'Choose a certificate template before enabling certificates' }, { status: 400 });
  }
  if (parsed.data.enabled && parsed.data.participant_eligibility === 'manually_selected' && participantIds.length === 0) return NextResponse.json({ error: 'Select at least one eligible participant' }, { status: 400 });

  const admin = createAdminClient();
  const { data: oldSettings } = await admin.from('event_certificate_settings').select('id,enabled').eq('event_id', params.eventId).maybeSingle();
  if (categoryIds.length) {
    const { count, error } = await admin.from('race_categories').select('id', { count: 'exact', head: true })
      .eq('event_id', params.eventId).in('id', categoryIds);
    if (error) return NextResponse.json({ error: 'Certificate categories could not be checked' }, { status: 500 });
    if (count !== categoryIds.length) return NextResponse.json({ error: 'One or more categories do not belong to this event' }, { status: 400 });
  }
  if (participantIds.length) {
    const { data: participants, error: participantsError } = await admin.from('registrations')
      .select('id,payments(status,amount_paid,amount_refunded)')
      .eq('event_id', params.eventId).eq('status', 'confirmed').in('id', participantIds);
    if (participantsError) return NextResponse.json({ error: 'Selected participants could not be checked' }, { status: 500 });
    const eligibleIds = (participants ?? []).filter((row) => {
      const payments = Array.isArray(row.payments) ? row.payments : row.payments ? [row.payments] : [];
      return !payments.some((payment) => payment.status === 'refunded' || (payment.amount_paid > 0 && payment.amount_refunded >= payment.amount_paid));
    }).map((row) => row.id);
    if (eligibleIds.length !== participantIds.length) return NextResponse.json({ error: 'Selected participants must have confirmed, non-refunded registrations for this event' }, { status: 400 });
  }

  if (parsed.data.template_id) {
    const { data: template, error } = await admin.from('certificate_templates').select('id')
      .eq('id', parsed.data.template_id).eq('status', 'active')
      .or(`is_system_template.eq.true,organization_id.eq.${result.event.organization_id}`).maybeSingle();
    if (error) return NextResponse.json({ error: 'Certificate template could not be checked' }, { status: 500 });
    if (!template) return NextResponse.json({ error: 'Template is not available for this organization' }, { status: 400 });
  }

  const { data: settingsId, error } = await admin.rpc('save_event_certificate_settings', {
    p_event_id: params.eventId,
    p_organization_id: result.event.organization_id,
    p_settings: normalizedSettings as unknown as Json,
    p_category_ids: categoryIds,
    p_registration_ids: participantIds,
  });
  if (error || !settingsId) {
    console.error('Unable to save certificate settings', error);
    const message = error?.message.includes('eligible category') ? 'Select at least one eligible category' : 'Certificate settings could not be saved';
    return NextResponse.json({ error: message }, { status: 500 });
  }
  const enabledChanged = (oldSettings?.enabled ?? false) !== normalizedSettings.enabled;
  let auditRecorded = true;
  if (enabledChanged) {
    const { error: auditError } = await admin.from('audit_logs').insert({
      actor_user_id: result.context.user.id,
      organization_id: result.event.organization_id,
      event_id: params.eventId,
      action: normalizedSettings.enabled ? 'event_certificates_enabled' : 'event_certificates_disabled',
      resource_type: 'event_certificate_settings',
      resource_id: settingsId,
      previous_values: { enabled: oldSettings?.enabled ?? false },
      new_values: { enabled: normalizedSettings.enabled },
    });
    auditRecorded = !auditError;
  }
  return NextResponse.json({ id: settingsId, ...normalizedSettings, category_ids: categoryIds, participant_ids: participantIds, audit_recorded: auditRecorded });
}
