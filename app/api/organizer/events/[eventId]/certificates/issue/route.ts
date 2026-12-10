import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { isSafeCertificateAssetUrl } from '@/lib/certificates/asset-url';
import { readCertificateLayout } from '@/lib/certificates/layout';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const PAGE_SIZE = 300;

function certificateToken() { return randomBytes(32).toString('hex'); }
function certificateReference() { return `RD-CERT-${randomBytes(8).toString('hex').toUpperCase()}`; }
function isEmailAddress(value: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()); }

type EligibleRegistration = {
  id: string;
  registration_number: string;
  user_id: string | null;
  email: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  category_id: string;
  category_name: string;
  result: null | { id: string; bib_id: string | null; bib_code: string | null; gun_time: string | null; overall_rank: number | null; participant_display_name: string };
};

async function loadEligibleRegistrations(admin: ReturnType<typeof createAdminClient>, eventId: string, organizationId: string, settings: {
  eligibility_mode: 'finished_all' | 'finished_selected_categories' | 'organizer_defined'; category_ids?: string[];
}): Promise<{ registrations: EligibleRegistration[] | null; error: unknown }> {
  if (settings.eligibility_mode === 'organizer_defined') {
    const registrations: EligibleRegistration[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await admin.from('registrations')
        .select('id,registration_number,user_id,email,first_name,middle_name,last_name,category_id,race_categories!inner(name)')
        .eq('event_id', eventId).eq('status', 'confirmed').order('id')
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) return { registrations: null, error };
      const rows = (data ?? []) as unknown as Array<Omit<EligibleRegistration, 'category_name' | 'result'> & { race_categories: { name: string } }>;
      registrations.push(...rows.map((row) => ({ ...row, category_name: row.race_categories.name, result: null })));
      if (rows.length < PAGE_SIZE) break;
    }
    return { registrations, error: null };
  }

  const { data: batches, error: batchesError } = await admin.from('result_batches').select('id,published_at')
    .eq('event_id', eventId).eq('organization_id', organizationId).eq('publication_status', 'published')
    .order('published_at', { ascending: false });
  if (batchesError) return { registrations: null, error: batchesError };
  const batchIds = (batches ?? []).map((batch) => batch.id);
  if (!batchIds.length) return { registrations: [], error: null };
  const resultRows: Array<{ id: string; result_batch_id: string; registration_id: string | null; participant_display_name: string | null; race_category_id: string | null; category_name: string | null; bib_id: string | null; bib_code: string | null; gun_time: string | null; overall_rank: number | null }> = [];
  const batchPriority = new Map((batches ?? []).map((batch, index) => [batch.id, index]));
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = admin.from('results').select('id,result_batch_id,registration_id,participant_display_name,race_category_id,category_name,bib_id,bib_code,gun_time,overall_rank')
      .eq('event_id', eventId).eq('organization_id', organizationId).in('result_batch_id', batchIds)
      .eq('validation_status', 'valid').eq('result_status', 'finished').not('registration_id', 'is', null)
      .order('id').range(offset, offset + PAGE_SIZE - 1);
    if (settings.eligibility_mode === 'finished_selected_categories') {
      if (!settings.category_ids?.length) return { registrations: [], error: null };
      query = query.in('race_category_id', settings.category_ids);
    }
    const { data, error } = await query;
    if (error) return { registrations: null, error };
    resultRows.push(...(data ?? []) as typeof resultRows);
    if ((data?.length ?? 0) < PAGE_SIZE) break;
  }
  const distinctResults = new Map<string, typeof resultRows[number]>();
  for (const result of resultRows) {
    if (result.registration_id && result.participant_display_name && result.race_category_id && result.category_name) {
      const current = distinctResults.get(result.registration_id);
      if (!current || (batchPriority.get(result.result_batch_id) ?? Number.MAX_SAFE_INTEGER) < (batchPriority.get(current.result_batch_id) ?? Number.MAX_SAFE_INTEGER)) {
        distinctResults.set(result.registration_id, result);
      }
    }
  }
  const eligibleResults = Array.from(distinctResults.values());
  if (!eligibleResults.length) return { registrations: [], error: null };
  const ids = eligibleResults.map((result) => result.registration_id as string);
  const { data: registrations, error } = await admin.from('registrations')
    .select('id,registration_number,user_id,email,first_name,middle_name,last_name,category_id,status')
    .eq('event_id', eventId).eq('status', 'confirmed').in('id', ids);
  if (error) return { registrations: null, error };
  const byId = new Map((registrations ?? []).map((registration) => [registration.id, registration]));
  return {
    registrations: eligibleResults.flatMap((result) => {
      const registration = byId.get(result.registration_id as string);
      if (!registration) return [];
      return [{ ...registration, category_id: result.race_category_id as string, category_name: result.category_name as string, result: {
        id: result.id,
        bib_id: result.bib_id,
        bib_code: result.bib_code,
        gun_time: result.gun_time,
        overall_rank: result.overall_rank,
        participant_display_name: result.participant_display_name as string,
      } }];
    }),
    error: null,
  };
}

export async function POST(request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase.from('events')
    .select('id,organization_id,name,event_date,venue,logo_url').eq('id', params.eventId)
    .maybeSingle();
  if (eventError || !event) return NextResponse.json({ error: 'Event could not be loaded' }, { status: eventError ? 500 : 404 });
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership || !(await hasPermission(membership.organization_id, 'manage_certificates', params.eventId))) {
    return NextResponse.json({ error: 'Certificate permission required' }, { status: 403 });
  }

  const admin = createAdminClient();
  const [{ data: settings, error: settingsError }, { data: organization, error: organizationError }] = await Promise.all([
    admin.from('event_certificate_settings')
      .select('id,enabled,template_id,certificate_title,event_logo_reference,organizer_logo_reference,signature_image_reference,signatory_name,signatory_position,certificate_message,eligibility_mode,sponsor_logo_config,event_certificate_categories(race_category_id)')
      .eq('event_id', params.eventId).eq('organization_id', event.organization_id).maybeSingle(),
    admin.from('organizations').select('name,logo_url').eq('id', event.organization_id).maybeSingle(),
  ]);
  if (settingsError || organizationError) {
    console.error('Certificate issuance settings lookup failed', settingsError ?? organizationError);
    return NextResponse.json({ error: 'Certificate settings could not be loaded. Apply the pending certificate module migrations.' }, { status: 500 });
  }
  if (!settings?.enabled || !settings.template_id) return NextResponse.json({ error: 'Enable certificates and save a template before issuing them.' }, { status: 409 });
  const eligibleSettings = {
    eligibility_mode: settings.eligibility_mode,
    category_ids: settings.eligibility_mode === 'finished_selected_categories'
      ? settings.event_certificate_categories.map((item) => item.race_category_id)
      : [],
  };

  const { data: template, error: templateError } = await admin.from('certificate_templates')
    .select('id,name,certificate_title,version,layout_config,background_asset_reference,event_logo_reference,organizer_logo_reference,signature_image_reference,signatory_name,signatory_position,certificate_message')
    .eq('id', settings.template_id).eq('status', 'active')
    .or(`is_system_template.eq.true,organization_id.eq.${event.organization_id}`).maybeSingle();
  if (templateError || !template) {
    console.error('Certificate template lookup failed', templateError);
    return NextResponse.json({ error: 'The selected certificate template is unavailable.' }, { status: 409 });
  }
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    return NextResponse.json({ error: 'Certificate email delivery is not configured. Contact RaceDeck support before issuing certificates.' }, { status: 503 });
  }

  const layout = readCertificateLayout(settings.sponsor_logo_config);
  const backgroundReference = layout.background_reference ?? template.background_asset_reference;
  const eventLogoReference = settings.event_logo_reference ?? event.logo_url ?? template.event_logo_reference;
  const organizerLogoReference = settings.organizer_logo_reference ?? organization?.logo_url ?? template.organizer_logo_reference;
  const signatories = layout.signatories.length ? layout.signatories : (settings.signatory_name || settings.signatory_position || settings.signature_image_reference || template.signatory_name || template.signatory_position || template.signature_image_reference ? [{
    id: 'primary-signatory',
    name: settings.signatory_name ?? template.signatory_name ?? '',
    position: settings.signatory_position ?? template.signatory_position ?? '',
    signature_image_reference: settings.signature_image_reference ?? template.signature_image_reference,
  }] : []);
  const signatureImageReference = signatories[0]?.signature_image_reference ?? null;
  if ([backgroundReference, eventLogoReference, organizerLogoReference, ...signatories.map((signatory) => signatory.signature_image_reference)].some((reference) => !isSafeCertificateAssetUrl(reference))) {
    return NextResponse.json({ error: 'Certificate image URLs must use the configured RaceDeck/Supabase storage URL.' }, { status: 409 });
  }
  const existingByRegistration = new Map<string, { id: string; verification_token: string; status: 'generated' | 'issued' | 'revoked' }>();
  let previouslyGenerated = 0;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await admin.from('certificates').select('id,registration_id,verification_token,status')
      .eq('event_id', params.eventId).in('status', ['generated', 'issued']).order('id')
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) {
      console.error('Existing event certificates could not be checked', error);
      return NextResponse.json({ error: 'Existing certificates could not be checked.' }, { status: 500 });
    }
    for (const certificate of data ?? []) existingByRegistration.set(certificate.registration_id, certificate);
    if ((data?.length ?? 0) < PAGE_SIZE) break;
  }

  const { registrations: eligibleRegistrations, error: eligibleError } = await loadEligibleRegistrations(admin, params.eventId, event.organization_id, eligibleSettings);
  if (eligibleError || !eligibleRegistrations) {
    console.error('Eligible participants could not be loaded for certificates', eligibleError);
    return NextResponse.json({ error: 'Eligible participants could not be loaded.' }, { status: 500 });
  }
  const participants = eligibleRegistrations.length;
  const withEmail = eligibleRegistrations.filter((registration) => registration.email && isEmailAddress(registration.email));
  if (!withEmail.length) return NextResponse.json({ error: 'No eligible participants have a valid email address. Update participant emails before issuing certificates.' }, { status: 409 });

  const eligibleRegistrationIds = new Set(withEmail.map((registration) => registration.id));
  for (const [registrationId, certificate] of Array.from(existingByRegistration.entries())) {
    if (certificate.status !== 'generated' || !eligibleRegistrationIds.has(registrationId)) continue;
    const { data: issuedCertificate, error: issueError } = await admin.from('certificates').update({
      status: 'issued', verification_path: `/api/certificates/${certificate.verification_token}`,
    }).eq('id', certificate.id).eq('status', 'generated').select('id').maybeSingle();
    if (issueError) {
      console.error('Previously generated eligible certificate could not be issued', issueError);
      return NextResponse.json({ error: 'A previously generated eligible certificate could not be issued.' }, { status: 500 });
    }
    if (!issuedCertificate) {
      const { data: current, error: currentError } = await admin.from('certificates').select('status')
        .eq('id', certificate.id).eq('event_id', params.eventId).maybeSingle();
      if (currentError || current?.status !== 'issued') return NextResponse.json({ error: 'A previously generated certificate changed before it could be issued.' }, { status: 409 });
    } else {
      previouslyGenerated += 1;
    }
    existingByRegistration.set(registrationId, { ...certificate, status: 'issued' });
  }

  let issued = previouslyGenerated;
  let queued = 0;
  const missingEmail = participants - withEmail.length;
  for (let offset = 0; offset < withEmail.length; offset += PAGE_SIZE) {
    const registrations = withEmail.slice(offset, offset + PAGE_SIZE);
    const missing = registrations.filter((registration) => !existingByRegistration.has(registration.id));
    for (let index = 0; index < missing.length; index += 100) {
      const batch = missing.slice(index, index + 100);
      const rows = batch.map((registration) => {
        const token = certificateToken();
        const participant = registration.result?.participant_display_name ?? [registration.first_name, registration.middle_name, registration.last_name].filter((part) => part?.trim()).join(' ');
        const reference = certificateReference();
        const snapshot = {
          participant,
          event: event.name,
          venue: event.venue ?? '',
          category: registration.category_name,
          date: event.event_date ? new Date(`${event.event_date}T12:00:00+08:00`).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Manila' }) : '',
          bib: registration.result?.bib_code ?? '',
          finishTime: registration.result?.gun_time ?? '',
          rank: registration.result?.overall_rank ? String(registration.result.overall_rank) : '',
          reference,
          verification: token,
          organizer: organization?.name ?? '',
          signature: settings.signatory_name ?? template.signatory_name ?? '',
          signaturePosition: settings.signatory_position ?? template.signatory_position ?? '',
          signatories,
          signatoryPositions: layout.signatory_positions,
          elementPositions: layout.element_positions,
          hiddenComponents: layout.hidden_components,
          contentOverrides: layout.content_overrides,
          elementProperties: layout.element_properties,
          title: settings.certificate_title || (settings.eligibility_mode === 'organizer_defined' ? 'Certificate of Participation' : 'Certificate of Completion'),
          presentation: settings.eligibility_mode === 'organizer_defined' ? 'In recognition of your participation in' : 'For successfully completing',
          message: settings.certificate_message ?? template.certificate_message ?? '',
          templateName: template.name,
          templateVersion: template.version,
          backgroundReference,
          eventLogo: eventLogoReference,
          organizerLogo: organizerLogoReference,
          signatureImage: signatureImageReference,
          participantNamePosition: layout.participant_name_position,
        };
        return {
          certificate_reference: reference,
          verification_token: token,
          verification_path: `/api/certificates/${token}`,
          organization_id: event.organization_id,
          event_id: params.eventId,
          registration_id: registration.id,
          participant_id: registration.user_id,
          race_category_id: registration.category_id,
          result_id: registration.result?.id ?? null,
          bib_id: registration.result?.bib_id ?? null,
          participant_name_snapshot: participant,
          event_name_snapshot: event.name,
          category_name_snapshot: registration.category_name,
          event_date_snapshot: event.event_date,
          finish_time_snapshot: registration.result?.gun_time ?? null,
          rank_snapshot: registration.result?.overall_rank ?? null,
          bib_code_snapshot: registration.result?.bib_code ?? null,
          template_id: template.id,
          template_version: template.version,
          template_snapshot: snapshot,
          document_storage_reference: null,
          generated_by: context.user.id,
          generation_metadata: { certificate_type: registration.result ? 'achievement' : 'participation', template_name: template.name },
          status: 'issued' as const,
        };
      });
      const { data: created, error: createError } = await admin.from('certificates').insert(rows)
        .select('id,registration_id,verification_token,status');
      if (createError) {
        // A second organizer request can win the active-registration unique
        // index between our initial read and this insert. Treat that race as
        // success when every registration now has its certificate.
        const { data: raced, error: raceReadError } = await admin.from('certificates')
          .select('id,registration_id,verification_token,status')
          .eq('event_id', params.eventId).in('registration_id', batch.map((registration) => registration.id))
          .in('status', ['generated', 'issued']);
        if (raceReadError || (raced?.length ?? 0) !== batch.length) {
          console.error('Participation certificates could not be created', createError, raceReadError);
          return NextResponse.json({ error: 'Certificates could not be generated. Check the certificate migrations and template settings.' }, { status: 500 });
        }
        for (const certificate of raced ?? []) {
          if (certificate.status === 'generated') {
            const { error: issueError } = await admin.from('certificates').update({
              status: 'issued',
              verification_path: `/api/certificates/${certificate.verification_token}`,
            }).eq('id', certificate.id);
            if (issueError) return NextResponse.json({ error: 'A previously generated certificate could not be issued.' }, { status: 500 });
          }
          existingByRegistration.set(certificate.registration_id, {
            id: certificate.id,
            verification_token: certificate.verification_token,
            status: 'issued',
          });
        }
        issued += raced?.filter((certificate) => certificate.status === 'generated').length ?? 0;
      } else {
        for (const certificate of created ?? []) existingByRegistration.set(certificate.registration_id, {
          id: certificate.id,
          verification_token: certificate.verification_token,
          status: 'issued',
        });
        issued += created?.length ?? 0;
      }
    }

    const emailRows = registrations.flatMap((registration) => {
      const certificate = existingByRegistration.get(registration.id);
      if (!certificate) return [];
      const downloadUrl = new URL(`/api/certificates/${certificate.verification_token}`, request.url).toString();
      return [{
        recipient_email: registration.email.trim(),
        recipient_user_id: registration.user_id,
        organization_id: event.organization_id,
        event_id: params.eventId,
        registration_id: registration.id,
        email_type: 'e_certificate_available' as const,
        template_version: 1,
        template_snapshot: { type: 'certificate_ready', event_name: event.name, download_url: downloadUrl },
        subject: `Your certificate - ${event.name}`,
        status: 'queued' as const,
        idempotency_key: `certificate:${certificate.id}:email`,
      }];
    });
    if (emailRows.length) {
      const { data: queuedEmails, error: emailQueueError } = await admin.from('email_messages')
        .upsert(emailRows, { onConflict: 'idempotency_key', ignoreDuplicates: true }).select('id');
      if (emailQueueError) {
        console.error('Certificate emails could not be queued', emailQueueError);
        return NextResponse.json({ error: 'Certificates were created, but participant emails could not be queued.' }, { status: 500 });
      }
      queued += queuedEmails?.length ?? 0;
    }
  }

  const { error: auditError } = await admin.from('audit_logs').insert({
    actor_user_id: context.user.id,
    organization_id: event.organization_id,
    event_id: params.eventId,
    action: 'certificates_issued',
    resource_type: 'certificate',
    new_values: { eligibility_mode: settings.eligibility_mode, eligible_participants: participants, certificates_issued: issued, emails_queued: queued, missing_email: missingEmail },
  });
  if (auditError) console.error('Certificate issuance audit record could not be written', auditError);
  return NextResponse.json({ participants, certificates_issued: issued, emails_queued: queued, missing_email: missingEmail, already_issued: Math.max(withEmail.length - issued, 0), audit_recorded: !auditError }, { status: 200 });
}
