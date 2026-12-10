import { NextResponse } from 'next/server';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const PAGE_SIZE = 10;
const EMAIL_STATUSES = ['queued', 'sending', 'delivered', 'failed', 'bounced', 'suppressed'] as const;

export async function GET(request: Request, { params }: { params: { eventId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase.from('events')
    .select('id,organization_id').eq('id', params.eventId).maybeSingle();
  if (eventError || !event) return NextResponse.json({ error: 'Event not found' }, { status: eventError ? 500 : 404 });
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  if (!(await hasPermission(membership.organization_id, 'manage_certificates', params.eventId))) {
    return NextResponse.json({ error: 'Certificate permission required' }, { status: 403 });
  }

  const url = new URL(request.url);
  const requestedPage = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
  const admin = createAdminClient();
  const scopedCertificates = () => admin.from('certificates').select('id', { count: 'exact', head: true })
    .eq('organization_id', event.organization_id).eq('event_id', params.eventId);
  const emailCount = (status: typeof EMAIL_STATUSES[number]) => admin.from('email_messages')
    .select('id', { count: 'exact', head: true }).eq('organization_id', event.organization_id)
    .eq('event_id', params.eventId).eq('email_type', 'e_certificate_available').eq('status', status);

  const [pageResult, ...counts] = await Promise.all([
    admin.from('certificates')
      .select('id,certificate_reference,registration_id,verification_path,status,generated_at,revoked_at,revocation_reason,participant_name_snapshot,category_name_snapshot')
      .eq('organization_id', event.organization_id).eq('event_id', params.eventId)
      .order('generated_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    scopedCertificates().eq('status', 'generated'),
    scopedCertificates().eq('status', 'issued'),
    scopedCertificates().eq('status', 'revoked'),
    ...EMAIL_STATUSES.map(emailCount),
  ]);
  const failedCount = counts.find((result) => result.error);
  if (pageResult.error || failedCount) {
    console.error('Certificate issuance history could not be loaded', pageResult.error ?? failedCount?.error);
    return NextResponse.json({ error: 'Certificate history could not be loaded.' }, { status: 500 });
  }

  const certificates = pageResult.data ?? [];
  const registrationIds = Array.from(new Set(certificates.map((certificate) => certificate.registration_id)));
  const [registrationsResult, emailsResult] = registrationIds.length ? await Promise.all([
    admin.from('registrations').select('id,registration_number,email,first_name,middle_name,last_name').eq('event_id', params.eventId).in('id', registrationIds),
    admin.from('email_messages')
      .select('id,registration_id,status,queued_at,sent_at,delivered_at,failure_reason,retry_count,provider_message_id,provider_metadata,created_at,idempotency_key')
      .eq('organization_id', event.organization_id).eq('event_id', params.eventId)
      .eq('email_type', 'e_certificate_available').in('registration_id', registrationIds)
      .order('created_at', { ascending: false }),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  if (registrationsResult.error || emailsResult.error) {
    console.error('Certificate recipients could not be loaded', registrationsResult.error ?? emailsResult.error);
    return NextResponse.json({ error: 'Certificate recipient and delivery details could not be loaded.' }, { status: 500 });
  }
  const registrations = new Map((registrationsResult.data ?? []).map((registration) => [registration.id, registration]));
  const latestEmailByCertificate = new Map<string, NonNullable<typeof emailsResult.data>[number]>();
  for (const email of emailsResult.data ?? []) {
    const original = email.idempotency_key.match(/^certificate:([0-9a-f-]{36}):email$/i);
    const retry = email.idempotency_key.match(/^certificate-email-retry:([0-9a-f-]{36}):\d+$/i);
    const certificateId = original?.[1] ?? retry?.[1];
    if (certificateId && !latestEmailByCertificate.has(certificateId)) latestEmailByCertificate.set(certificateId, email);
  }

  return NextResponse.json({
    items: certificates.map((certificate) => {
      const email = latestEmailByCertificate.get(certificate.id) ?? null;
      const metadata = typeof email?.provider_metadata === 'object' && email.provider_metadata !== null && !Array.isArray(email.provider_metadata)
        ? email.provider_metadata as Record<string, unknown>
        : {};
      const retries = typeof metadata.manual_retry_count === 'number' ? metadata.manual_retry_count : 0;
      return {
        ...certificate,
        registration: registrations.get(certificate.registration_id) ?? null,
        email,
        retryable: certificate.status === 'issued' && email?.status === 'failed' && Boolean(email.provider_message_id) && retries < 3,
        manual_retry_limit_reached: certificate.status === 'issued' && email?.status === 'failed' && Boolean(email.provider_message_id) && retries >= 3,
      };
    }),
    page,
    page_size: PAGE_SIZE,
    total: pageResult.count ?? 0,
    certificate_counts: { generated: counts[0].count ?? 0, issued: counts[1].count ?? 0, revoked: counts[2].count ?? 0 },
    delivery_counts: Object.fromEntries(EMAIL_STATUSES.map((status, index) => [status, counts[index + 3].count ?? 0])),
  });
}
