import 'server-only';

import { NextResponse } from 'next/server';
import { redirect } from 'next/navigation';
import {
  hasInternalRole,
  hasPermission,
  loadAuthContext,
  type AuthContext,
  type InternalRole,
  type PermissionKey,
} from '@/lib/auth/permissions';

export async function requireAuth(): Promise<AuthContext> {
  const context = await loadAuthContext();
  if (!context) redirect('/login');
  return context;
}

export async function requireOrganizationContext(organizationId?: string) {
  const context = await requireAuth();
  const membership = organizationId
    ? context.memberships.find((item) => item.organization_id === organizationId)
    : context.memberships[0];
  if (!membership) redirect('/login?error=organization_access_required');
  return { context, membership };
}

export async function requireOrganizationPermission(
  organizationId: string,
  permission: PermissionKey,
  eventId?: string,
) {
  if (!(await hasPermission(organizationId, permission, eventId))) {
    redirect('/login?error=forbidden');
  }
  return true;
}

export async function requireInternalRole(role: InternalRole) {
  if (!(await hasInternalRole(role))) redirect('/login?error=forbidden');
  return true;
}

export async function requireInternalAccess() {
  const context = await requireAuth();
  if (!context.internalRoles.length) {
    redirect('/login?error=forbidden');
  }
  return context;
}

/** Enforce internal-role access in a server page/layout before privileged queries run. */
export async function requireInternalRoles(allowedRoles: readonly InternalRole[]) {
  const context = await requireAuth();
  if (!context.internalRoles.some((role) => allowedRoles.includes(role))) {
    redirect('/login?error=forbidden');
  }
  return context;
}

/** API route guard for internal roles. Unlike page guards, this returns JSON
 * errors instead of redirecting a fetch request to the login page. */
export async function requireInternalApiRoles(allowedRoles: readonly InternalRole[]) {
  const context = await loadAuthContext();
  if (!context) {
    return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) } as const;
  }
  if (!context.internalRoles.some((role) => allowedRoles.includes(role))) {
    return { response: NextResponse.json({ error: 'Permission required' }, { status: 403 }) } as const;
  }
  return { context } as const;
}

export async function requireInternalRoleManagement() {
  return requireInternalRoles(['admin', 'super_admin']);
}
