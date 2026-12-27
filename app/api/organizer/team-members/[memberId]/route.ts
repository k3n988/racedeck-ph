import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { auditActorName, writeLegacyTeamAudit, writeOrganizationAudit } from '@/lib/audit/organization-audit';

const updateSchema = z.object({ role: z.string().trim().min(1).optional(), restricted_event_ids: z.array(z.string().uuid()).max(500).nullable().optional(), is_active: z.boolean().optional() }).strict().refine((value) => Object.keys(value).length > 0);

function missingAuditRpc(error: { code?: string; message?: string } | null) {
  return Boolean(error && (error.code === 'PGRST202' || error.code === '42883' || error.message?.toLowerCase().includes('could not find the function')));
}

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
  const nextRole = parsed.data.role ?? target.role;
  const nextActive = parsed.data.is_active ?? target.is_active;
  const nextEventIds = parsed.data.restricted_event_ids === undefined ? target.restricted_event_ids : parsed.data.restricted_event_ids;
  const auditedUpdate = admin.rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
  const { error } = await auditedUpdate.call(admin, 'update_organization_member_audited', {
    p_member_id: target.id,
    p_organization_id: access.membership.organization_id,
    p_actor_user_id: access.context.user.id,
    p_actor_name: auditActorName(access.context),
    p_actor_role: access.membership.role,
    p_update_role: parsed.data.role !== undefined,
    p_role: nextRole,
    p_update_event_access: parsed.data.restricted_event_ids !== undefined,
    p_restricted_event_ids: nextEventIds,
    p_update_active: parsed.data.is_active !== undefined,
    p_is_active: nextActive,
  });
  if (error && missingAuditRpc(error)) {
    const roleChanged = nextRole !== target.role;
    const eventAccessChanged = JSON.stringify(nextEventIds) !== JSON.stringify(target.restricted_event_ids);
    const activeChanged = nextActive !== target.is_active;
    if (!roleChanged && !eventAccessChanged && !activeChanged) return NextResponse.json({ ok: true });
    const oldValues: Record<string, string | number> = {};
    const newValues: Record<string, string | number> = {};
    if (roleChanged) { oldValues.role = target.role; newValues.role = nextRole; }
    if (eventAccessChanged) {
      oldValues.event_access = target.restricted_event_ids === null ? 'All events' : 'Selected events';
      oldValues.event_count = target.restricted_event_ids?.length ?? 0;
      newValues.event_access = nextEventIds === null ? 'All events' : 'Selected events';
      newValues.event_count = nextEventIds?.length ?? 0;
    }
    if (activeChanged) { oldValues.status = target.is_active ? 'Active' : 'Inactive'; newValues.status = nextActive ? 'Active' : 'Inactive'; }
    const action = activeChanged ? (nextActive ? 'staff_reactivated' : 'staff_deactivated') : roleChanged ? 'staff_role_updated' : 'staff_event_access_updated';
    const { error: updateError } = await admin.from('organization_members').update({ role: nextRole as never, restricted_event_ids: nextEventIds, is_active: nextActive }).eq('id', target.id).eq('organization_id', access.membership.organization_id);
    if (updateError) {
      console.error('Staff access compatibility update failed', updateError);
      return NextResponse.json({ error: 'Member changes could not be saved' }, { status: 500 });
    }
    try {
      await writeLegacyTeamAudit({ context: access.context, organizationId: access.membership.organization_id, action, memberId: target.id, oldValues, newValues });
    } catch (auditError) {
      console.error('Staff access audit record could not be saved', auditError);
      const { error: rollbackError } = await admin.from('organization_members').update({ role: target.role, restricted_event_ids: target.restricted_event_ids, is_active: target.is_active }).eq('id', target.id).eq('organization_id', access.membership.organization_id);
      if (rollbackError) console.error('Staff access rollback failed after an audit write error', rollbackError);
      return NextResponse.json({ error: 'Member changes could not be saved with their audit record.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }
  if (error) {
    console.error('Staff access and audit record could not be saved', error);
    return NextResponse.json({ error: 'Member changes could not be saved' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: { memberId: string } }) {
  const access = await manager(); if ('response' in access) return access.response;
  if (access.membership.role !== 'owner') return NextResponse.json({ error: 'Only the organizer owner can remove staff access' }, { status: 403 });
  if (!z.string().uuid().safeParse(params.memberId).success) return NextResponse.json({ error: 'Member not found in this organization' }, { status: 404 });
  const admin = createAdminClient();
  const { data: target, error: lookupError } = await admin.from('organization_members').select('user_id,role').eq('id', params.memberId).eq('organization_id', access.membership.organization_id).maybeSingle();
  if (lookupError) {
    console.error('Staff account could not be checked before deletion', lookupError);
    return NextResponse.json({ error: 'Staff account could not be checked. Try again.' }, { status: 500 });
  }
  if (!target) return NextResponse.json({ error: 'Member not found in this organization' }, { status: 404 });
  if (target.role === 'owner') return NextResponse.json({ error: 'Organizer owner accounts cannot be deleted through staff management' }, { status: 403 });
  if (target.user_id === access.context.user.id) return NextResponse.json({ error: 'You cannot delete your own account from staff management' }, { status: 400 });

  const { count: otherMembershipCount, error: membershipError } = await admin.from('organization_members').select('id', { count: 'exact', head: true }).eq('user_id', target.user_id).neq('organization_id', access.membership.organization_id);
  if (membershipError) {
    console.error('Staff account organization memberships could not be checked', membershipError);
    return NextResponse.json({ error: 'The account’s organization access could not be checked. Try again.' }, { status: 500 });
  }
  if ((otherMembershipCount ?? 0) > 0) return NextResponse.json({ error: 'This RaceDeck account belongs to another organization. Its login account cannot be deleted from this organization.' }, { status: 409 });

  const { count: internalRoleCount, error: internalRoleError } = await admin.from('racedeck_internal_user_roles').select('user_id', { count: 'exact', head: true }).eq('user_id', target.user_id);
  if (internalRoleError) {
    console.error('Staff account platform roles could not be checked', internalRoleError);
    return NextResponse.json({ error: 'The account’s platform access could not be checked. Try again.' }, { status: 500 });
  }
  if ((internalRoleCount ?? 0) > 0) return NextResponse.json({ error: 'This account has RaceDeck platform staff access and cannot be deleted from an organizer workspace.' }, { status: 409 });

  const { error: deleteError } = await admin.auth.admin.deleteUser(target.user_id);
  if (deleteError) {
    console.error('Staff RaceDeck account deletion failed', deleteError);
    return NextResponse.json({ error: 'The account could not be permanently deleted. It may still have protected event, legal, or operational records.' }, { status: 409 });
  }

  try {
    await writeOrganizationAudit({
      context: access.context,
      organizationId: access.membership.organization_id,
      module: 'team_management',
      action: 'staff_account_deleted',
      entityType: 'team_member',
      entityId: params.memberId,
      entityLabel: 'Staff member',
      description: 'Permanently deleted a staff RaceDeck account',
      oldValues: { status: 'Account deleted' },
      newValues: { status: 'No longer exists' },
    });
    return NextResponse.json({ ok: true });
  } catch (auditError) {
    console.error('Deleted staff account audit record could not be saved', auditError);
    return NextResponse.json({ ok: true, auditWarning: true });
  }
}
