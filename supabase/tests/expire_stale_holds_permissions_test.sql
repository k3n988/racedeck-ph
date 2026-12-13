BEGIN;
SELECT plan(4);

SELECT ok(
  NOT has_function_privilege('anon', 'public.expire_stale_holds()', 'EXECUTE'),
  'anon cannot execute the stale hold expiry function'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.expire_stale_holds()', 'EXECUTE'),
  'authenticated users cannot execute the stale hold expiry function'
);
SELECT ok(
  has_function_privilege('service_role', 'public.expire_stale_holds()', 'EXECUTE'),
  'service_role can execute the stale hold expiry function'
);
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.expire_stale_holds()'::regprocedure),
  ARRAY['search_path=pg_catalog'],
  'stale hold expiry function has a pinned search_path'
);

SELECT * FROM finish();
ROLLBACK;
