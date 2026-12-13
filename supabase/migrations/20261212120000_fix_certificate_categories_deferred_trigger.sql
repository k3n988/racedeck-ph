create or replace function private.ensure_certificate_category_selection()
returns trigger
language plpgsql
set search_path = public, private
as $$
declare
  v_settings_id uuid;
begin
  if tg_table_name = 'event_certificate_settings' then
    if tg_op = 'DELETE' then
      v_settings_id := old.id;
    else
      v_settings_id := new.id;
    end if;
  elsif tg_op = 'DELETE' then
    v_settings_id := old.settings_id;
  else
    v_settings_id := new.settings_id;
  end if;

  if exists (
    select 1
    from public.event_certificate_settings s
    where s.id = v_settings_id
      and s.enabled = true
      and s.eligibility_mode = 'finished_selected_categories'
  ) and not exists (
    select 1
    from public.event_certificate_categories c
    where c.settings_id = v_settings_id
  ) then
    raise exception 'Selected-category eligibility requires at least one category';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
