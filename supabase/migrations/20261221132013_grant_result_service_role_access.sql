-- Server routes use the service-role client after checking organizer access.
-- Keep these grants scoped to the result tables those routes read and manage.
grant select, insert, update, delete on table public.result_batches, public.results to service_role;
grant select on table public.event_result_audit_logs to service_role;
