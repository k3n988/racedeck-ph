create index if not exists registrations_event_created_at_idx
  on public.registrations (event_id, created_at);
