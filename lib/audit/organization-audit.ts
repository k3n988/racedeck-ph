import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Json } from '@/types/database.types';

export type OrganizationAuditModule =
  | 'team_management'
  | 'event_management'
  | 'participant_management'
  | 'payments'
  | 'race_kit_management'
  | 'bib_management'
  | 'race_results'
  | 'organization_settings'
  | 'reports';

type AuditValue = string | number | boolean | null;
type AuditSnapshot = Record<string, AuditValue | AuditValue[]> | null | undefined;

type WriteOrganizationAuditInput = {
  context: AuthContext;
  organizationId: string;
  module: OrganizationAuditModule;
  action: string;
  entityType: string;
  entityId?: string | null;
  entityLabel?: string | null;
  eventId?: string | null;
  description: string;
  oldValues?: AuditSnapshot;
  newValues?: AuditSnapshot;
};

const sensitiveField = /(^|_)(id|name|email|phone|address|account|bank|swift|bic|password|token|secret|key|ip|user_agent)(_|$)/i;

export function safeAuditSnapshot(snapshot: unknown): Json | null {
  if (!snapshot) return null;
  if (typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const output: Record<string, Json> = {};
  for (const [key, value] of Object.entries(snapshot as Record<string, unknown>)) {
    if (sensitiveField.test(key) || value === undefined) continue;
    if (Array.isArray(value)) {
      output[key] = value.filter((item): item is AuditValue => item === null || ['string', 'number', 'boolean'].includes(typeof item));
    } else if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      output[key] = value as Json;
    }
  }
  return Object.keys(output).length ? output : null;
}

export function auditActorName(context: AuthContext) {
  const name = [context.profile?.first_name, context.profile?.last_name].filter(Boolean).join(' ').trim();
  return name || context.user.email?.split('@')[0] || 'Organization owner';
}

export async function writeOrganizationAudit(input: WriteOrganizationAuditInput) {
  const db = createAdminClient() as unknown as SupabaseClient;
  const actorRole = input.context.memberships.find((membership) => membership.organization_id === input.organizationId)?.role ?? 'system';
  const { error } = await db.from('audit_logs').insert({
    actor_user_id: input.context.user.id,
    actor_name: auditActorName(input.context),
    actor_role: actorRole,
    actor_role_context: actorRole,
    organization_id: input.organizationId,
    event_id: input.eventId ?? null,
    module: input.module,
    action: input.action,
    resource_type: input.entityType,
    resource_id: input.entityId ?? null,
    entity_label: input.entityLabel ?? null,
    description: input.description,
    previous_values: safeAuditSnapshot(input.oldValues),
    new_values: safeAuditSnapshot(input.newValues),
  });
  if (!error) return;
  if (error.code !== '42703' && error.code !== 'PGRST204') throw error;

  const legacyResourceType = input.entityType === 'team_member' ? 'role_permission'
    : input.entityType === 'payment_profile' ? 'payment'
      : input.entityType === 'race_category' ? 'event'
        : input.entityType;
  const legacyResult = await db.from('audit_logs').insert({
    actor_user_id: input.context.user.id,
    actor_role_context: actorRole,
    organization_id: input.organizationId,
    event_id: input.eventId ?? null,
    action: input.action,
    resource_type: legacyResourceType,
    resource_id: input.entityId ?? null,
    previous_values: safeAuditSnapshot(input.oldValues),
    new_values: safeAuditSnapshot(input.newValues),
  });
  if (legacyResult.error) throw legacyResult.error;
}

export async function tryWriteOrganizationAudit(input: WriteOrganizationAuditInput) {
  try {
    await writeOrganizationAudit(input);
  } catch (error) {
    console.error('Organization audit record could not be saved', error);
  }
}

export async function writeLegacyTeamAudit(input: {
  context: AuthContext;
  organizationId: string;
  action: string;
  memberId: string;
  oldValues?: AuditSnapshot;
  newValues?: AuditSnapshot;
}) {
  const db = createAdminClient() as unknown as SupabaseClient;
  const actorRole = input.context.memberships.find((membership) => membership.organization_id === input.organizationId)?.role ?? 'system';
  const { error } = await db.from('audit_logs').insert({
    actor_user_id: input.context.user.id,
    actor_role_context: actorRole,
    organization_id: input.organizationId,
    action: input.action,
    resource_type: 'role_permission',
    resource_id: input.memberId,
    previous_values: safeAuditSnapshot(input.oldValues),
    new_values: safeAuditSnapshot(input.newValues),
  });
  if (error) throw error;
}
