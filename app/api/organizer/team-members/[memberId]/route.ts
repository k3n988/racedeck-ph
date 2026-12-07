import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';

const updateSchema = z.object({ role: z.string().trim().min(1).optional(), restricted_event_ids: z.array(z.string().uuid()).max(500).nullable().optional(), is_active: z.boolean().optional() }).strict().refine((value) => Object.keys(value).length > 0);

async function manager() {
  const context = await loadAuthContext(); if (!context) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) } as const;
  const membership = context.memberships[0]; if (!membership) return { response: NextResponse.json({ error: 'Organization access required' }, { status: 403 }) } as const;
  if (membership.role !== 'owner' && !membership.permissions.includes('manage_team')) return { response: NextResponse.json({ error: 'Team management permission required' }, { status: 403 }) } as const;
  return { context, membership } as const;
}

export async function PATCH(request: Request, { params }: { params: { memberId: string } }) {
  const access = await manager(); if ('response' in access) return access.response;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: 'Invalid member changes' }, { status: 400 });
  if (!z.string().uuid().safeParse(params.memberId).success) return NextResponse.json({ error: 'Member not found in this organization' }, { status: 404 });
  if (parsed.data.role === 'owner') return NextResponse.json({ error: 'Owner access cannot be assigned through staff management' }, { status: 400 });
  const admin = createAdminClient(); const { data: target, error: targetError } = await admin.from('organization_members').select('id,user_id,role,is_active,restricted_event_ids').eq('id', params.memberId).eq('organization_id', access.membership.organization_id).maybeSingle();
  if (targetError) { console.error('Staff member lookup failed', targetError); return NextResponse.json({ error: 'Staff access could not be checked. Try again.' }, { status: 500 }); }
  if (!target) return NextResponse.json({ error: 'Member not found in this organization' }, { status: 404 });
  if (target.user_id === access.context.user.id && (parsed.data.role !== undefined || parsed.data.restricted_event_ids !== undefined)) return NextResponse.json({ error: 'You cannot change your own role or event access.' }, { status: 400 });
  const isOwner = target.role === 'owner'; const actorIsOwner = access.membership.role === 'owner';
  if (target.user_id === access.context.user.id && parsed.data.is_active === false) return NextResponse.json({ error: 'You cannot deactivate yourself' }, { status: 400 });
  if (isOwner && !actorIsOwner && (parsed.data.is_active === false || (parsed.data.role && parsed.data.role !== 'owner'))) return NextResponse.json({ error: 'Only an owner may change an owner membership' }, { status: 403 });
  if (isOwner && (parsed.data.is_active === false || (parsed.data.role && parsed.data.role !== 'owner'))) {
    const { count, error: ownerCountError } = await admin.from('organization_members').select('id', { count: 'exact', head: true }).eq('organization_id', access.membership.organization_id).eq('role', 'owner').eq('is_active', true);
    if (ownerCountError) { console.error('Active owner count could not be checked', ownerCountError); return NextResponse.json({ error: 'Owner access could not be verified. Try again.' }, { status: 500 }); }
    if ((count ?? 0) <= 1) return NextResponse.json({ error: 'The last active owner cannot be deactivated or demoted' }, { status: 400 });
  }
  if (parsed.data.role) { const { data: role, error: roleError } = await admin.from('organization_roles').select('role').eq('role', parsed.data.role as never).maybeSingle(); if (roleError) { console.error('Staff role validation failed', roleError); return NextResponse.json({ error: 'Staff role could not be verified. Try again.' }, { status: 500 }); } if (!role) return NextResponse.json({ error: 'Invalid organization role' }, { status: 400 }); }
  if (parsed.data.restricted_event_ids !== undefined) {
    const requestedEvents = parsed.data.restricted_event_ids;
    if (access.membership.role !== 'owner' && access.membership.restricted_event_ids !== null) {
      if (requestedEvents === null || requestedEvents.some((eventId) => !access.membership.restricted_event_ids?.includes(eventId))) return NextResponse.json({ error: 'You can only assign staff to events within your own access.' }, { status: 403 });
    }
    if (requestedEvents?.length) { const { data: events, error } = await admin.from('events').select('id').eq('organization_id', access.membership.organization_id).in('id', requestedEvents); if (error) { console.error('Staff event scope validation failed', error); return NextResponse.json({ error: 'Event access could not be verified. Try again.' }, { status: 500 }); } if ((events?.length ?? 0) !== new Set(requestedEvents).size) return NextResponse.json({ error: 'Selected events must belong to this organization' }, { status: 400 }); }
  }
  const { error } = await admin.from('organization_members').update(parsed.data as never).eq('id', target.id).eq('organization_id', access.membership.organization_id); if (error) { console.error('Staff member update failed', error); return NextResponse.json({ error: 'Member changes could not be saved' }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
