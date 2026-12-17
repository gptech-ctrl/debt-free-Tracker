-- Phase 4: Edge Function support.
-- verify-recovery-code (service role) uses the shared fixed-window limiter (§18). Supabase's
-- default privileges usually cover this, but state it so it never depends on them.
grant execute on function public.hit_rate_limit(text, text, int, interval) to service_role;
grant select, insert, update, delete on public.recovery_codes, public.rate_limits to service_role;
