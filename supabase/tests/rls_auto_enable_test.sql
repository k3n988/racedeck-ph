BEGIN;
SELECT plan(1);

CREATE TABLE public.__supabase_test_rls_auto_enable (id bigint);

SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.__supabase_test_rls_auto_enable'::regclass),
  'new public tables have row level security enabled automatically'
);

DROP TABLE public.__supabase_test_rls_auto_enable;
SELECT * FROM finish();
ROLLBACK;
