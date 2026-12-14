-- Make the service-role review timeline query explicit on projects that use
-- restricted default privileges. RLS remains enabled and no client role is
-- granted access to review history.
grant select on public.event_review_history to service_role;

-- Enforce the same poster and per-category inclusion rules at the database
-- boundary so direct calls to review_event cannot bypass the organizer flow.
create or replace function public.guard_admin_event_approval_requirements()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.review_status = 'approved'
     and old.review_status is distinct from 'approved'
     and old.review_status = 'pending_review' then
    if nullif(btrim(new.name), '') is null
       or nullif(btrim(regexp_replace(coalesce(new.description, ''), '<[^>]*>|&nbsp;|&#160;', '', 'gi')), '') is null
       or nullif(btrim(coalesce(new.venue, '')), '') is null
       or nullif(btrim(coalesce(new.address, '')), '') is null then
      raise exception 'Event name, description, venue, and address are required'
        using errcode = 'P0001';
    end if;

    if new.registration_opens_at is null or new.registration_closes_at is null
       or new.registration_opens_at >= new.registration_closes_at
       or new.event_date < (now() at time zone 'Asia/Manila')::date
       or new.registration_closes_at > ((new.event_date + 1)::timestamp at time zone 'Asia/Manila') then
      raise exception 'Event date and registration schedule are invalid'
        using errcode = 'P0001';
    end if;

    if coalesce(new.social_links->>'facebook', '') !~* '^https?://([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)(/|$)' then
      raise exception 'Add a valid Facebook link before approval'
        using errcode = 'P0001';
    end if;

    if not exists (
      select 1 from public.race_categories category where category.event_id = new.id
    ) then
      raise exception 'Add at least one race category before approval'
        using errcode = 'P0001';
    end if;

    if not exists (
      select 1
        from public.event_content_images image
       where image.event_id = new.id
    ) then
      raise exception 'Upload at least one event poster before approval'
        using errcode = 'P0001';
    end if;

    if not exists (select 1 from public.race_categories category where category.event_id = new.id)
       or exists (
         select 1
           from public.race_categories category
          where category.event_id = new.id
            and not exists (
              select 1
                from public.race_kit_configs config
                join public.race_kit_items item on item.config_id = config.id
               where config.event_id = new.id
                 and config.category_id = category.id
                 and config.status = 'active'
                 and item.is_active
                 and nullif(btrim(item.item_name), '') is not null
            )
       ) then
      raise exception 'Add and save at least one inclusion for every race category before approval'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_admin_event_approval_requirements() from public, anon, authenticated;

drop trigger if exists guard_admin_event_approval_requirements on public.events;
create trigger guard_admin_event_approval_requirements
  before update of review_status on public.events
  for each row
  execute function public.guard_admin_event_approval_requirements();

notify pgrst, 'reload schema';
