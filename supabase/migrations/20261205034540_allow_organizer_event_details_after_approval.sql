-- Keep event detail content editable after approval. Only an active review
-- freezes the reviewed configuration while the admin is examining it.
create or replace function public.guard_event_review_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_id uuid;
  v_event public.events%rowtype;
begin
  if tg_op = 'DELETE' then
    v_event_id := old.event_id;
  elsif tg_op = 'UPDATE' then
    if old.event_id <> new.event_id then
      raise exception 'Moving event configuration between events is not allowed';
    end if;
    v_event_id := new.event_id;
  else
    v_event_id := new.event_id;
  end if;

  select * into v_event
  from public.events
  where id = v_event_id
  for update;

  if v_event.review_status = 'pending_review' then
    raise exception 'Event configuration is locked during review';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
