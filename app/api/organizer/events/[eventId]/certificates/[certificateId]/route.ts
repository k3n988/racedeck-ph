import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasPermission, loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const bodySchema = z.object({ reason: z.string().trim().min(5, 'Explain why this certificate is being revoked.').max(500) });

export async function PATCH(request: Request, { params }: { params: { eventId: string; certificateId: string } }) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const supabase = await createClient();
  const { data: event } = await supabase.from('events').select('id,organization_id').eq('id', params.eventId).maybeSingle();
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  const membership = context.memberships.find((item) => item.organization_id === event.organization_id);
  if (!membership) return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  if (!(await hasPermission(membership.organization_id, 'manage_certificates', params.eventId))) {
    return NextResponse.json({ error: 'Certificate permission required' }, { status: 403 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Enter a reason for revoking the certificate.' }, { status: 400 });

  const admin = createAdminClient();
  const now = new Date().toISOString();
  const { data: revoked, error } = await admin.from('certificates').update({
    status: 'revoked', revoked_at: now, revoked_by: context.user.id, revocation_reason: parsed.data.reason,
  }).eq('id', params.certificateId).eq('event_id', params.eventId).eq('organization_id', event.organization_id)
    .eq('status', 'issued').select('id,certificate_reference,participant_name_snapshot,revocation_reason,revoked_at').maybeSingle();
  if (error) {
    console.error('Certificate could not be revoked', error);
    return NextResponse.json({ error: 'Certificate could not be revoked.' }, { status: 500 });
  }
  if (!revoked) return NextResponse.json({ error: 'Certificate not found or is no longer active.' }, { status: 409 });
  const { error: auditError } = await admin.from('audit_logs').insert({
    actor_user_id: context.user.id, organization_id: event.organization_id, event_id: params.eventId,
    action: 'certificate_revoked', resource_type: 'certificate', resource_id: revoked.id,
    new_values: { certificate_reference: revoked.certificate_reference, participant_name: revoked.participant_name_snapshot, reason: parsed.data.reason },
  });
  if (auditError) console.error('Certificate revocation audit record could not be written', auditError);
  return NextResponse.json({ revoked, audit_recorded: !auditError });
}
