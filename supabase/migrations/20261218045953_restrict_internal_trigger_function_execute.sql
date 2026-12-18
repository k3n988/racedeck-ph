-- These SECURITY DEFINER entry points are invoked only by PostgreSQL triggers.
-- Remove default RPC execution without changing trigger behavior.
revoke all on function public.record_bib_assignment_history() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
