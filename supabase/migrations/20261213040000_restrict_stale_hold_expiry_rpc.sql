-- Hold expiry mutates all expired checkout holds and is intended to run only
-- through the server-side cron using the service-role client.
REVOKE EXECUTE ON FUNCTION public.expire_stale_holds() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_holds() TO service_role;

-- The function uses a schema-qualified table reference and built-in now().
ALTER FUNCTION public.expire_stale_holds() SET search_path TO pg_catalog;
