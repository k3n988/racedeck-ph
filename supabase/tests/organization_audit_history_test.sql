begin;
select plan(9);

select has_column('public', 'audit_logs', 'actor_name', 'Audit records retain the actor name snapshot');
select has_column('public', 'audit_logs', 'actor_role', 'Audit records retain the actor role snapshot');
select has_column('public', 'audit_logs', 'module', 'Audit records have a module filter key');
select ok((select relrowsecurity from pg_class where oid = 'public.audit_logs'::regclass), 'RLS is enabled on audit_logs');
select ok(exists (select 1 from pg_policy where polrelid = 'public.audit_logs'::regclass and polname = 'audit_logs_organization_owner_read'), 'Organization audit read policy exists');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.audit_logs'::regclass and tgname = 'audit_logs_immutable_trigger' and not tgisinternal), 'Audit records remain immutable');
select ok(has_table_privilege('authenticated', 'public.audit_logs', 'SELECT'), 'Authenticated reads are evaluated through RLS');
select ok(not has_table_privilege('authenticated', 'public.audit_logs', 'INSERT'), 'Authenticated users cannot insert audit records');
select ok(not has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE') and not has_table_privilege('authenticated', 'public.audit_logs', 'DELETE'), 'Authenticated users cannot modify or delete audit records');

select * from finish();
rollback;
