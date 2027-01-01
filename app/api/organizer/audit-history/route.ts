import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadAuthContext } from '@/lib/auth/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { safeAuditSnapshot } from '@/lib/audit/organization-audit';

const pageSize = 25;
const modules = ['team_management', 'event_management', 'participant_management', 'payments', 'race_kit_management', 'bib_management', 'race_results', 'organization_settings', 'reports', 'system'] as const;

const moduleLabel: Record<string, string> = {
  team_management: 'Team Management', event_management: 'Events', participant_management: 'Registrations',
  payments: 'Payments', race_kit_management: 'Race Kits', bib_management: 'Bib Management',
  race_results: 'Race Results', organization_settings: 'Settings', reports: 'Reports', system: 'System',
};

const sensitiveField = /(^|_)(id|name|email|phone|address|account|bank|swift|bic|password|token|secret|key|ip|user_agent)(_|$)/i;

function auditSchemaNotApplied(error: { code?: string; message?: string } | null) {
  return Boolean(error && (error.code === '42703' || error.code === 'PGRST204'));
}

function legacyModule(resourceType: string) {
  if (['organization', 'platform_setting'].includes(resourceType)) return 'organization_settings';
  if (['event', 'race_category'].includes(resourceType)) return 'event_management';
  if (['registration', 'certificate'].includes(resourceType)) return 'participant_management';
  if (['payment', 'refund', 'payout', 'payment_profile'].includes(resourceType)) return 'payments';
  if (resourceType === 'bib') return 'bib_management';
  if (resourceType === 'race_kit_claim') return 'race_kit_management';
  if (['result', 'result_batch'].includes(resourceType)) return 'race_results';
  if (['team_member', 'role_permission'].includes(resourceType)) return 'team_management';
  return 'system';
}

function formatRole(role: string) {
  if (role === 'owner') return 'Organizer Owner';
  if (role === 'system') return 'System';
  return role.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function humanizeAction(action: string) {
  const label = action.replaceAll('_', ' ').trim();
  return label ? `${label[0].toUpperCase()}${label.slice(1)}` : 'Activity recorded';
}

function dateBoundary(date: string, timeZone: string, endOfDay = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const [year, month, day] = date.split('-').map(Number);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() + 1 !== month || calendar.getUTCDate() !== day) return undefined;
  try {
    const offsetProbe = new Date(Date.UTC(year, month - 1, day, 12));
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(offsetProbe);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const offset = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second)) - offsetProbe.getTime();
    const target = Date.UTC(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
    return new Date(target - offset).toISOString();
  } catch {
    return dateBoundary(date, 'Asia/Manila', endOfDay);
  }
}

function localDateOffset(date: string, offset: number) {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + offset));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function currentDateInZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function readableChanges(previous: unknown, next: unknown) {
  const oldValues = safeAuditSnapshot(previous);
  const newValues = safeAuditSnapshot(next);
  const oldObject = oldValues && typeof oldValues === 'object' && !Array.isArray(oldValues) ? oldValues : {};
  const newObject = newValues && typeof newValues === 'object' && !Array.isArray(newValues) ? newValues : {};
  const keys = new Set<string>([...Object.keys(oldObject), ...Object.keys(newObject)]);
  return Array.from(keys).flatMap((key) => {
    if (sensitiveField.test(key)) return [];
    const before = oldObject[key]; const after = newObject[key];
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [{
      field: key.replaceAll('_', ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase()),
      previous: before === undefined ? null : before,
      next: after === undefined ? null : after,
    }];
  });
}

export async function GET(request: Request) {
  const context = await loadAuthContext();
  if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const organizationId = params.get('organization_id');
  const membership = organizationId ? context.memberships.find((item) => item.organization_id === organizationId) : null;
  if (!membership) return NextResponse.json({ error: 'Organization access required' }, { status: 403 });
  if (membership.role !== 'owner') return NextResponse.json({ error: 'Only the organization owner can view audit history' }, { status: 403 });

  const admin = createAdminClient() as unknown as SupabaseClient;
  const recordId = params.get('record');
  if (recordId) {
    let { data, error } = await admin.from('audit_logs')
      .select('id,actor_user_id,actor_name,actor_role,actor_role_context,module,action,resource_type,resource_id,entity_label,description,event_id,occurred_at,previous_values,new_values,metadata')
      .eq('id', recordId).eq('organization_id', membership.organization_id).maybeSingle();
    if (auditSchemaNotApplied(error)) {
      const fallback = await admin.from('audit_logs')
        .select('id,actor_user_id,actor_role_context,action,resource_type,resource_id,event_id,occurred_at,previous_values,new_values,metadata')
        .eq('id', recordId).eq('organization_id', membership.organization_id).maybeSingle();
      data = fallback.data as typeof data;
      error = fallback.error;
      if (data?.actor_user_id) {
        const { data: profile } = await admin.from('user_profiles').select('first_name,last_name,avatar_path').eq('id', data.actor_user_id).maybeSingle();
        const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
        (data as typeof data & { actor_name?: string | null }).actor_name = name || null;
      }
      if (data) {
        const compatible = data as typeof data & { module?: string; actor_role?: string; entity_label?: string; description?: string };
        compatible.module = legacyModule(compatible.resource_type);
        compatible.actor_role = compatible.actor_role_context;
        compatible.entity_label = compatible.resource_type === 'role_permission' ? 'Staff member' : compatible.resource_type.replaceAll('_', ' ');
        compatible.description = compatible.action.replaceAll('_', ' ');
      }
    }
    if (error) {
      console.error('Organization audit record could not be loaded', error);
      return NextResponse.json({ error: 'Activity details could not be loaded' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: 'Activity not found' }, { status: 404 });
    let actorAvatarUrl: string | null = null;
    if (data.actor_user_id) {
      const { data: profile } = await admin.from('user_profiles').select('first_name,last_name,avatar_path').eq('id', data.actor_user_id).maybeSingle();
      const avatarPath = profile?.avatar_path?.startsWith(`${data.actor_user_id}/`) ? profile.avatar_path : null;
      if (avatarPath) {
        const { data: signedAvatar } = await admin.storage.from('profile-avatars').createSignedUrl(avatarPath, 3600);
        actorAvatarUrl = signedAvatar?.signedUrl ?? null;
      }
      if (!data.actor_name) {
        data.actor_name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() || null;
      }
    }
    let eventName: string | null = null;
    if (data.event_id) {
      const { data: event } = await admin.from('events').select('name').eq('id', data.event_id).eq('organization_id', membership.organization_id).maybeSingle();
      eventName = event?.name ?? 'Archived event';
    }
    const metadata = data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata) ? data.metadata as Record<string, unknown> : {};
    const currentValues = data.new_values && typeof data.new_values === 'object' && !Array.isArray(data.new_values) ? data.new_values as Record<string, unknown> : {};
    const reason = [metadata.reason, currentValues.reason].find((value) => typeof value === 'string' && value.trim()) as string | undefined;
    return NextResponse.json({ record: {
      id: data.id, actorName: data.actor_name ?? (data.actor_user_id ? 'Unknown user' : 'System activity'), actorAvatarUrl, actorRole: formatRole(data.actor_role ?? data.actor_role_context ?? (data.actor_user_id ? 'Unknown role' : 'System')),
      module: moduleLabel[data.module === 'system' ? legacyModule(data.resource_type) : data.module] ?? 'System', action: data.action, entityType: data.resource_type,
      entityLabel: data.entity_label ?? (data.resource_type === 'event' ? eventName ?? '' : data.resource_type.replaceAll('_', ' ')), description: data.description ?? humanizeAction(data.action),
      eventName, occurredAt: data.occurred_at, reason: reason?.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500) ?? null,
      changes: readableChanges(data.previous_values, data.new_values),
    } });
  }

  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const timeZone = membership.organization?.timezone || 'Asia/Manila';
  const querySize = pageSize;
  const search = (params.get('search') ?? '').trim().slice(0, 100).replace(/[,%()'"*\\]/g, ' ');
  const [matchingProfiles, matchingEvents] = search ? await Promise.all([
    admin.from('user_profiles').select('id').or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%`).limit(500),
    admin.from('events').select('id').eq('organization_id', membership.organization_id).ilike('name', `%${search}%`).limit(5000),
  ]) : [{ data: [] as { id: string }[] }, { data: [] as { id: string }[] }];
  const matchingActorIds = (matchingProfiles.data ?? []).map((profile) => profile.id).filter((id): id is string => Boolean(id));
  const matchingEventIds = (matchingEvents.data ?? []).map((event) => event.id).filter((id): id is string => Boolean(id));
  let query = admin.from('audit_logs')
    .select('id,actor_user_id,actor_name,actor_role,actor_role_context,module,action,resource_type,entity_label,description,event_id,occurred_at', { count: 'exact' })
    .eq('organization_id', membership.organization_id);
  if (search) {
    const alternatives = [`actor_name.ilike.%${search}%`, `description.ilike.%${search}%`, `entity_label.ilike.%${search}%`, `action.ilike.%${search}%`, `resource_type.ilike.%${search}%`];
    if (matchingActorIds.length) alternatives.push(`actor_user_id.in.(${matchingActorIds.join(',')})`);
    if (matchingEventIds.length) alternatives.push(`event_id.in.(${matchingEventIds.join(',')})`);
    query = query.or(alternatives.join(','));
  }
  const actorFilter = params.get('actor') ?? 'all';
  if (actorFilter === 'owner') query = query.or('actor_role.eq.owner,actor_role_context.eq.owner');
  else if (actorFilter === 'system') query = query.is('actor_user_id', null);
  else if (actorFilter !== 'all') query = query.eq('actor_user_id', actorFilter);
  const eventFilter = params.get('event') ?? 'all';
  if (eventFilter === 'organization') query = query.is('event_id', null);
  else if (eventFilter !== 'all') query = query.eq('event_id', eventFilter);
  const selectedModule = params.get('module');
  if (selectedModule && (modules as readonly string[]).includes(selectedModule)) {
    const resourceTypes: Record<string, string[]> = {
      team_management: ['team_member', 'role_permission'], event_management: ['event', 'race_category'],
      participant_management: ['registration', 'certificate'], payments: ['payment', 'refund', 'payout', 'payment_profile'],
      race_kit_management: ['race_kit_claim'], bib_management: ['bib'], race_results: ['result', 'result_batch'],
      organization_settings: ['organization', 'platform_setting'],
    };
    const matchingTypes = resourceTypes[selectedModule] ?? [];
    if (matchingTypes.length) query = query.or(`module.eq.${selectedModule},resource_type.in.(${matchingTypes.join(',')})`);
    else query = query.eq('module', selectedModule);
  }
  const dateRange = params.get('date_range') ?? 'all';
  const currentDate = currentDateInZone(timeZone);
  const from = params.get('from');
  const to = params.get('to');
  let fromDate: string | null = null;
  let toDate: string | null = null;
  if (dateRange === 'today') { fromDate = currentDate; }
  else if (dateRange === 'yesterday') { fromDate = localDateOffset(currentDate, -1); toDate = fromDate; }
  else if (dateRange === 'last7') { fromDate = localDateOffset(currentDate, -6); }
  else if (dateRange === 'last30') { fromDate = localDateOffset(currentDate, -29); }
  else if (dateRange === 'custom') {
    fromDate = from;
    toDate = to;
    if (!fromDate || !toDate || fromDate > toDate) return NextResponse.json({ error: 'Choose a valid custom date range.' }, { status: 400 });
  } else if (dateRange !== 'all') return NextResponse.json({ error: 'Choose a valid date range.' }, { status: 400 });
  const fromBoundary = fromDate ? dateBoundary(fromDate, timeZone) : null;
  if (fromDate && !fromBoundary) return NextResponse.json({ error: 'Choose a valid start date.' }, { status: 400 });
  if (fromBoundary) query = query.gte('occurred_at', fromBoundary);
  const toBoundary = toDate ? dateBoundary(toDate, timeZone, true) : dateRange === 'today' || dateRange === 'last7' || dateRange === 'last30' ? new Date().toISOString() : null;
  if (toDate && !toBoundary) return NextResponse.json({ error: 'Choose a valid end date.' }, { status: 400 });
  if (fromBoundary && toBoundary && fromBoundary > toBoundary) return NextResponse.json({ error: 'The start date must be on or before the end date.' }, { status: 400 });
  if (toBoundary) query = query.lte('occurred_at', toBoundary);
  let { data, error, count } = await query.order('occurred_at', { ascending: false }).order('id', { ascending: false }).range((page - 1) * querySize, page * querySize - 1);
  let legacySchema = false;
  if (auditSchemaNotApplied(error)) {
    legacySchema = true;
    let fallback = admin.from('audit_logs')
      .select('id,actor_user_id,actor_role_context,action,resource_type,resource_id,event_id,occurred_at', { count: 'exact' })
      .eq('organization_id', membership.organization_id);
    if (search) {
      const alternatives = [`action.ilike.%${search}%`, `resource_type.ilike.%${search}%`];
      if (matchingActorIds.length) alternatives.push(`actor_user_id.in.(${matchingActorIds.join(',')})`);
      if (matchingEventIds.length) alternatives.push(`event_id.in.(${matchingEventIds.join(',')})`);
      fallback = fallback.or(alternatives.join(','));
    }
    if (actorFilter === 'owner') fallback = fallback.eq('actor_role_context', 'owner');
    else if (actorFilter === 'system') fallback = fallback.is('actor_user_id', null);
    else if (actorFilter !== 'all') fallback = fallback.eq('actor_user_id', actorFilter);
    if (eventFilter === 'organization') fallback = fallback.is('event_id', null);
    else if (eventFilter !== 'all') fallback = fallback.eq('event_id', eventFilter);
    if (selectedModule && (modules as readonly string[]).includes(selectedModule)) {
      const resourceTypes: Record<string, string[]> = {
        team_management: ['team_member', 'role_permission'], event_management: ['event', 'race_category'],
        participant_management: ['registration', 'certificate'], payments: ['payment', 'refund', 'payout', 'payment_profile'],
        race_kit_management: ['race_kit_claim'], bib_management: ['bib'], race_results: ['result', 'result_batch'],
        organization_settings: ['organization', 'platform_setting'],
      };
      const matchingTypes = resourceTypes[selectedModule] ?? [];
      if (matchingTypes.length) fallback = fallback.in('resource_type', matchingTypes);
    }
    if (fromBoundary) fallback = fallback.gte('occurred_at', fromBoundary);
    if (toBoundary) fallback = fallback.lte('occurred_at', toBoundary);
    const legacyResult = await fallback.order('occurred_at', { ascending: false }).order('id', { ascending: false }).range((page - 1) * querySize, page * querySize - 1);
    data = legacyResult.data as typeof data;
    error = legacyResult.error;
    count = legacyResult.count;
  }
  if (error) {
    console.error('Organization audit history could not be loaded', error);
    return NextResponse.json({ error: 'Audit history could not be loaded' }, { status: 500 });
  }

  const [eventsResult, actorsResult, membersResult, historicalEventsResult] = await Promise.all([
    admin.from('events').select('id,name').eq('organization_id', membership.organization_id).order('name').limit(5000),
    legacySchema
      ? admin.from('audit_logs').select('actor_user_id,actor_role_context').eq('organization_id', membership.organization_id).not('actor_user_id', 'is', null).order('occurred_at', { ascending: false }).limit(1000)
      : admin.from('audit_logs').select('actor_user_id,actor_name,actor_role').eq('organization_id', membership.organization_id).not('actor_user_id', 'is', null).order('occurred_at', { ascending: false }).limit(1000),
    admin.from('organization_members').select('user_id,role,is_active').eq('organization_id', membership.organization_id),
    legacySchema
      ? admin.from('audit_logs').select('event_id,resource_type,resource_id').eq('organization_id', membership.organization_id).not('event_id', 'is', null).order('occurred_at', { ascending: false }).limit(5000)
      : admin.from('audit_logs').select('event_id,resource_type,resource_id,entity_label,new_values').eq('organization_id', membership.organization_id).not('event_id', 'is', null).order('occurred_at', { ascending: false }).limit(5000),
  ]);
  const actorMap = new Map<string, { id: string; name: string; role: string; avatarUrl: string | null }>();
  const profileIds = new Set<string>((membersResult.data ?? []).filter((member) => member.role !== 'owner').map((member) => member.user_id));
  const pageActorIds = new Set<string>();
  for (const row of data ?? []) if (row.actor_user_id) { profileIds.add(row.actor_user_id); pageActorIds.add(row.actor_user_id); }
  const historicRoles = new Map<string, string>();
  if (legacySchema) {
    for (const rawActor of actorsResult.data ?? []) {
      const actor = rawActor as { actor_user_id: string | null; actor_role_context?: string | null };
      if (!actor.actor_user_id) continue;
      if (actor.actor_role_context) historicRoles.set(actor.actor_user_id, actor.actor_role_context);
      if (actor.actor_role_context !== 'owner') profileIds.add(actor.actor_user_id);
    }
  } else {
    for (const actor of actorsResult.data ?? []) {
      const row = actor as { actor_user_id: string | null; actor_name?: string | null; actor_role?: string | null };
      if (row.actor_user_id && row.actor_role !== 'owner') {
        profileIds.add(row.actor_user_id);
        if (row.actor_name && !actorMap.has(row.actor_user_id)) actorMap.set(row.actor_user_id, { id: row.actor_user_id, name: row.actor_name, role: row.actor_role ?? 'Staff', avatarUrl: null });
      }
    }
  }
  const allProfileIds = Array.from(profileIds);
  for (let offset = 0; offset < allProfileIds.length; offset += 500) {
    const { data: profiles } = await admin.from('user_profiles').select('id,first_name,last_name,avatar_path').in('id', allProfileIds.slice(offset, offset + 500));
    const validAvatarPaths = (profiles ?? []).flatMap((profile) => pageActorIds.has(profile.id) && profile.avatar_path?.startsWith(`${profile.id}/`) ? [profile.avatar_path] : []);
    const { data: signedAvatars } = validAvatarPaths.length
      ? await admin.storage.from('profile-avatars').createSignedUrls(validAvatarPaths, 3600)
      : { data: [] };
    const signedAvatarMap = new Map((signedAvatars ?? []).flatMap((item) => item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : []));
    for (const profile of profiles ?? []) {
      const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
      const existing = actorMap.get(profile.id);
      const membershipRole = membersResult.data?.find((member) => member.user_id === profile.id)?.role;
      const avatarPath = profile.avatar_path?.startsWith(`${profile.id}/`) ? profile.avatar_path : null;
      const avatarUrl = avatarPath ? signedAvatarMap.get(avatarPath) ?? null : null;
      actorMap.set(profile.id, { id: profile.id, name: existing?.name || name || 'Former staff member', role: existing?.role ?? historicRoles.get(profile.id) ?? membershipRole ?? 'Staff', avatarUrl });
    }
  }
  for (const id of Array.from(profileIds)) {
    if (actorMap.has(id)) continue;
    const member = membersResult.data?.find((item) => item.user_id === id);
    actorMap.set(id, { id, name: 'Former staff member', role: historicRoles.get(id) ?? member?.role ?? 'Staff', avatarUrl: null });
  }
  const eventMap = new Map<string, string>((eventsResult.data ?? []).map((event) => [event.id, event.name]));
  for (const reference of historicalEventsResult.data ?? []) {
    if (!reference.event_id || eventMap.has(reference.event_id)) continue;
    const row = reference as { event_id: string | null; resource_type: string; resource_id: string | null; entity_label?: string | null; new_values?: Record<string, unknown> | null };
    const newValues = row.new_values && typeof row.new_values === 'object' ? row.new_values : {};
    const label = (row.resource_type === 'event' ? row.entity_label : null)
      || (typeof newValues.event_name === 'string' ? newValues.event_name : null)
      || (row.resource_type === 'event' && typeof newValues.name === 'string' ? newValues.name : null)
      || 'Archived event';
    eventMap.set(row.event_id as string, label);
  }
  return NextResponse.json({
    records: (data ?? []).map((row) => ({
      id: row.id,
      actorName: row.actor_name ?? (row.actor_user_id ? actorMap.get(row.actor_user_id)?.name ?? 'Unknown user' : 'System activity'),
      actorAvatarUrl: row.actor_user_id ? actorMap.get(row.actor_user_id)?.avatarUrl ?? null : null,
      actorRole: formatRole(row.actor_role ?? row.actor_role_context ?? (row.actor_user_id ? actorMap.get(row.actor_user_id)?.role ?? 'Unknown role' : 'System')),
      module: moduleLabel[legacySchema || row.module === 'system' ? legacyModule(row.resource_type) : row.module] ?? 'System', moduleKey: legacySchema || row.module === 'system' ? legacyModule(row.resource_type) : row.module, action: row.action,
      entityType: row.resource_type,
      entityLabel: row.resource_type === 'event' ? '' : row.entity_label ?? (row.resource_type === 'role_permission' ? '' : row.resource_type.replaceAll('_', ' ')),
      description: row.description ?? humanizeAction(row.action), eventId: row.event_id, occurredAt: row.occurred_at,
    })),
    total: count ?? 0, page, pageSize: querySize,
    events: Array.from(eventMap, ([id, name]) => ({ id, name })).sort((left, right) => left.name.localeCompare(right.name)),
    actors: Array.from(actorMap.values(), ({ id, name, role }) => ({ id, name, role })).sort((a, b) => a.name.localeCompare(b.name)),
    modules: modules.filter((value) => value !== 'system').map((value) => ({ value, label: moduleLabel[value] })),
  });
}
