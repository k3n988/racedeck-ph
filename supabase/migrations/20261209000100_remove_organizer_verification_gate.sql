-- Keep existing admin review records, but remove organizer verification as a
-- prerequisite for submitting, approving, or publishing events.
do $migration$
declare
  v_definition text;
  v_signature regprocedure;
  v_old_condition text;
begin
  v_signature := to_regprocedure('public.submit_event_for_review(uuid)');
  if v_signature is null then
    raise exception 'submit_event_for_review(uuid) was not found';
  end if;
  select pg_get_functiondef(v_signature) into v_definition;
  v_old_condition := 'v_organization.verification_status <> ''approved'' or ';
  if position(v_old_condition in v_definition) = 0 then
    raise exception 'Expected organizer verification gate was not found in submit_event_for_review';
  end if;
  v_definition := replace(v_definition, v_old_condition, '');
  v_definition := replace(v_definition, 'Organization must be approved and active', 'Organization account must be active');
  execute v_definition;

  v_signature := to_regprocedure('public.review_event(uuid,public.event_review_status,text)');
  if v_signature is null then
    raise exception 'review_event(uuid,event_review_status,text) was not found';
  end if;
  select pg_get_functiondef(v_signature) into v_definition;
  v_old_condition := 'verification_status = ''approved'' and ';
  if position(v_old_condition in v_definition) = 0 then
    raise exception 'Expected organizer verification gate was not found in review_event';
  end if;
  v_definition := replace(v_definition, v_old_condition, '');
  v_definition := replace(v_definition, 'Organizer is not approved and active', 'Organizer account is not active');
  execute v_definition;

  v_signature := to_regprocedure('public.publish_event(uuid)');
  if v_signature is null then
    raise exception 'publish_event(uuid) was not found';
  end if;
  select pg_get_functiondef(v_signature) into v_definition;
  v_old_condition := 'verification_status = ''approved'' and ';
  if position(v_old_condition in v_definition) = 0 then
    raise exception 'Expected organizer verification gate was not found in publish_event';
  end if;
  v_definition := replace(v_definition, v_old_condition, '');
  v_definition := replace(v_definition, 'Organizer is not approved and active', 'Organizer account is not active');
  execute v_definition;
end;
$migration$;

notify pgrst, 'reload schema';
