-- Phase 10: admin app support.

-- The admin sign-in page says "There are no accounts yet…" before anyone signs up (§8.1).
-- Returns only a yes/no, so it leaks nothing about who has an account.
create function public.has_accounts() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where not is_demo);
$$;
grant execute on function public.has_accounts() to anon, authenticated;

-- admin-user-action (service role) changes protected profile columns and writes the audit log.
grant select, update on public.profiles to service_role;
grant select, insert on public.admin_audit to service_role;
grant select, insert, update, delete on public.debts, public.investments, public.goals,
  public.login_events, public.usage_daily to service_role;
