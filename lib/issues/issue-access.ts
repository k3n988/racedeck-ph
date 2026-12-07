import 'server-only';
import { NextResponse } from 'next/server';
import { loadAuthContext, membershipHasPermission } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';

export async function requireIssueOrganizer() {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Sign in to report an issue.' }, { status: 401 }) } as const;
  const membership = context.memberships.find((item) => membershipHasPermission(item, 'view_events'));
  if (!membership) return { response: NextResponse.json({ error: 'Organizer access is required.' }, { status: 403 }) } as const;
  return { context, membership, admin: createAdminClient() } as const;
}

export async function requireIssueAdmin() {
  const context = await loadAuthContext();
  if (!context) return { response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) } as const;
  if (!context.internalRoles.some((role) => ['support', 'admin', 'super_admin'].includes(role))) {
    return { response: NextResponse.json({ error: 'Support staff access is required.' }, { status: 403 }) } as const;
  }
  return { context, admin: createAdminClient() } as const;
}

export function ticketReference(ticketNo: number) {
  return `RD-${ticketNo}`;
}
