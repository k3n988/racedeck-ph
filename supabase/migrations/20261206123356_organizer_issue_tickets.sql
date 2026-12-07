-- Organizer issue tickets. API routes use the server-derived organization and
-- service client after ownership checks; RLS is retained for direct access.

alter type public.email_type add value if not exists 'issue_report';

create sequence public.issue_report_ticket_no_seq start with 1001;

create table public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  ticket_no bigint not null unique default nextval('public.issue_report_ticket_no_seq'),
  organizer_id uuid not null references public.organizations(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  event_id uuid references public.events(id) on delete set null,
  event_name_snapshot text,
  category text not null check (category in ('registration','payments','event_setup','reports_data','account','other')),
  impact text not null default 'minor' check (impact in ('minor','blocking','urgent')),
  title text not null check (char_length(btrim(title)) between 5 and 80),
  description text not null check (char_length(btrim(description)) between 20 and 5000),
  status text not null default 'open' check (status in ('open','in_review','waiting_on_organizer','resolved')),
  admin_priority text check (admin_priority is null or admin_priority in ('low','normal','high','urgent')),
  diagnostics jsonb check (
    diagnostics is null or (
      jsonb_typeof(diagnostics) = 'object'
      and diagnostics - array['pageUrl','userAgent','viewport','timezone','capturedAt','appVersion','eventId']::text[] = '{}'::jsonb
      and (diagnostics->>'pageUrl' is null or diagnostics->>'pageUrl' !~ '[?#]')
    )
  ),
  contact_email text not null,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  last_admin_reply_at timestamptz,
  organizer_last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint issue_reports_organizer_idempotency_unique unique (organizer_id, idempotency_key)
);

alter sequence public.issue_report_ticket_no_seq owned by public.issue_reports.ticket_no;

create table public.issue_report_messages (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.issue_reports(id) on delete cascade,
  author_role text not null check (author_role in ('organizer','admin')),
  author_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  created_at timestamptz not null default now(),
  constraint issue_report_messages_idempotency_unique unique (report_id, author_role, idempotency_key),
  constraint issue_report_messages_id_report_unique unique (id, report_id)
);

create table public.issue_report_attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.issue_reports(id) on delete cascade,
  message_id uuid,
  client_upload_id uuid not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/png','image/jpeg','image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  constraint issue_report_attachment_idempotency_unique unique (report_id, client_upload_id),
  constraint issue_report_attachment_message_same_report foreign key (message_id, report_id)
    references public.issue_report_messages(id, report_id) on delete cascade
);

create index issue_reports_organizer_created_idx on public.issue_reports (organizer_id, created_at desc);
create index issue_reports_status_created_idx on public.issue_reports (status, created_at desc);
create index issue_report_messages_report_created_idx on public.issue_report_messages (report_id, created_at);
create index issue_report_attachments_report_created_idx on public.issue_report_attachments (report_id, created_at);

create or replace function private.touch_issue_report_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger issue_reports_touch_updated_at
before update on public.issue_reports
for each row execute function private.touch_issue_report_updated_at();

-- Serialize new ticket submissions per organizer before enforcing both limits.
create or replace function private.enforce_issue_report_rate_limit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  recent_hour integer;
  recent_day integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.organizer_id::text, 0));
  if exists (select 1 from public.issue_reports r where r.organizer_id = new.organizer_id and r.idempotency_key = new.idempotency_key) then
    return new;
  end if;
  select count(*) filter (where created_at >= now() - interval '1 hour'), count(*)
    into recent_hour, recent_day
    from public.issue_reports
    where organizer_id = new.organizer_id and created_at >= now() - interval '24 hours';
  if recent_hour >= 5 or recent_day >= 20 then
    raise exception using errcode = 'P0001', message = 'ISSUE_REPORT_RATE_LIMIT';
  end if;
  return new;
end;
$$;

create trigger issue_reports_rate_limit
before insert on public.issue_reports
for each row execute function private.enforce_issue_report_rate_limit();

create or replace function private.enforce_issue_attachment_limit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  current_count integer;
begin
  perform 1 from public.issue_reports where id = new.report_id for update;
  select count(*) into current_count from public.issue_report_attachments where report_id = new.report_id;
  if current_count >= 3 then
    raise exception using errcode = 'P0001', message = 'ISSUE_REPORT_ATTACHMENT_LIMIT';
  end if;
  return new;
end;
$$;

create trigger issue_report_attachment_limit
before insert on public.issue_report_attachments
for each row execute function private.enforce_issue_attachment_limit();

alter table public.issue_reports enable row level security;
alter table public.issue_report_messages enable row level security;
alter table public.issue_report_attachments enable row level security;

-- RLS policy proof: organizers can read only tickets where an active
-- organization_members row matches auth.uid() and organizer_id. Inserts also
-- require created_by = auth.uid() and force open status / no admin priority.
-- Messages require ownership of the parent ticket and the matching author id;
-- support/admin reads and writes require the existing internal-role helper.
-- No user metadata claim or client-supplied organization identity is trusted.
create policy issue_reports_organizer_read on public.issue_reports for select to authenticated
using (exists (select 1 from public.organization_members m where m.organization_id = issue_reports.organizer_id and m.user_id = (select auth.uid()) and m.is_active));
create policy issue_reports_internal_read on public.issue_reports for select to authenticated
using (private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin'));
create policy issue_reports_organizer_insert on public.issue_reports for insert to authenticated
with check (created_by = (select auth.uid()) and status = 'open' and admin_priority is null and exists (
  select 1 from public.organization_members m where m.organization_id = issue_reports.organizer_id and m.user_id = (select auth.uid()) and m.is_active
) and (event_id is null or exists (
  select 1 from public.events e where e.id = issue_reports.event_id and e.organization_id = issue_reports.organizer_id
    and private.has_org_permission(issue_reports.organizer_id, 'view_events', e.id)
)));
create policy issue_reports_internal_update on public.issue_reports for update to authenticated
using (private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin'))
with check (private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin'));

create policy issue_report_messages_read on public.issue_report_messages for select to authenticated using (
  exists (select 1 from public.issue_reports r where r.id = report_id and (
    exists (select 1 from public.organization_members m where m.organization_id = r.organizer_id and m.user_id = (select auth.uid()) and m.is_active)
    or private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin')
  ))
);
create policy issue_report_messages_organizer_insert on public.issue_report_messages for insert to authenticated with check (
  author_role = 'organizer' and author_id = (select auth.uid()) and exists (
    select 1 from public.issue_reports r join public.organization_members m on m.organization_id = r.organizer_id
    where r.id = report_id and m.user_id = (select auth.uid()) and m.is_active
  )
);
create policy issue_report_messages_admin_insert on public.issue_report_messages for insert to authenticated with check (
  author_role = 'admin' and author_id = (select auth.uid()) and
  (private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin'))
);
create policy issue_report_attachments_read on public.issue_report_attachments for select to authenticated using (
  exists (select 1 from public.issue_reports r where r.id = report_id and (
    exists (select 1 from public.organization_members m where m.organization_id = r.organizer_id and m.user_id = (select auth.uid()) and m.is_active)
    or private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin')
  ))
);
create policy issue_report_attachments_organizer_insert on public.issue_report_attachments for insert to authenticated with check (
  exists (select 1 from public.issue_reports r join public.organization_members m on m.organization_id = r.organizer_id
    where r.id = report_id and m.user_id = (select auth.uid()) and m.is_active)
  and (message_id is null or exists (select 1 from public.issue_report_messages msg where msg.id = message_id and msg.report_id = report_id and msg.author_role = 'organizer' and msg.author_id = (select auth.uid())))
);
create policy issue_report_attachments_admin_insert on public.issue_report_attachments for insert to authenticated with check (
  (private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin'))
  and (message_id is null or exists (select 1 from public.issue_report_messages msg where msg.id = message_id and msg.report_id = report_id and msg.author_role = 'admin' and msg.author_id = (select auth.uid())))
);

grant select on public.issue_reports, public.issue_report_messages, public.issue_report_attachments to authenticated;
grant insert (organizer_id, created_by, event_id, category, impact, title, description, diagnostics, contact_email, idempotency_key) on public.issue_reports to authenticated;
grant insert (report_id, author_role, author_id, body, idempotency_key) on public.issue_report_messages to authenticated;
grant insert (report_id, message_id, client_upload_id, storage_path, mime_type, size_bytes) on public.issue_report_attachments to authenticated;
grant update (status, admin_priority, last_admin_reply_at, resolved_at) on public.issue_reports to authenticated;
grant usage, select on sequence public.issue_report_ticket_no_seq to authenticated;
grant all on public.issue_reports, public.issue_report_messages, public.issue_report_attachments to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('issue-attachments', 'issue-attachments', false, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy issue_attachments_read on storage.objects for select to authenticated using (
  bucket_id = 'issue-attachments' and (
    private.has_internal_role('support') or private.has_internal_role('admin') or private.has_internal_role('super_admin')
    or exists (
      select 1 from public.issue_reports r join public.organization_members m on m.organization_id = r.organizer_id
      where r.id::text = split_part(name, '/', 2) and r.organizer_id::text = split_part(name, '/', 1)
        and m.user_id = (select auth.uid()) and m.is_active
    )
  )
);
