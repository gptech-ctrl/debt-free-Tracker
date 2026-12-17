-- Row level security (spec §9.5). Every table in public has RLS on.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Inserts come from handle_new_user(); deletes from the delete-account Edge Function.

-- Co-members of a shared group see each other's name and avatar only.
create view public.member_profiles
with (security_barrier = true) as
  select p.id, p.full_name, p.avatar_path
    from public.profiles p
   where p.id = (select auth.uid())
      or exists (
        select 1 from public.split_members a
        join public.split_members b on b.group_id = a.group_id
        where a.user_id = (select auth.uid()) and b.user_id = p.id);
revoke all on public.member_profiles from anon;
grant select on public.member_profiles to authenticated;

-- ---------------------------------------------------------------- personal data
-- Read: owner, or admin (read-only). Write: owner only.
do $$
declare t text;
begin
  foreach t in array array['user_settings','debts','debt_payments','investments','investment_payments','goals'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to authenticated
        using (user_id = (select auth.uid()) or (select public.is_admin()));
      create policy %1$s_delete on public.%1$I for delete to authenticated
        using (user_id = (select auth.uid()));
    $f$, t);
  end loop;
end $$;

create policy user_settings_update on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- user_settings rows are created by handle_new_user(); no client insert.

create policy debts_insert on public.debts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy debts_update on public.debts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy debt_payments_insert on public.debt_payments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_debt(debt_id));
create policy debt_payments_update on public.debt_payments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.owns_debt(debt_id));

create policy investments_insert on public.investments for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy investments_update on public.investments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy investment_payments_insert on public.investment_payments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_investment(investment_id));
create policy investment_payments_update on public.investment_payments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.owns_investment(investment_id));

create policy goals_insert on public.goals for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy goals_update on public.goals for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- split
create policy split_groups_select on public.split_groups for select to authenticated
  using (public.is_group_member(id) or created_by = (select auth.uid()) or (select public.is_admin()));
create policy split_groups_insert on public.split_groups for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy split_groups_update on public.split_groups for update to authenticated
  using (public.is_group_owner(id)) with check (public.is_group_owner(id));
create policy split_groups_delete on public.split_groups for delete to authenticated
  using (public.is_group_owner(id));

create policy split_members_select on public.split_members for select to authenticated
  using (public.is_group_member(group_id));
create policy split_members_insert on public.split_members for insert to authenticated
  with check (public.is_group_member(group_id));
create policy split_members_update on public.split_members for update to authenticated
  using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
-- Referenced members are protected by foreign keys (on delete restrict).
create policy split_members_delete on public.split_members for delete to authenticated
  using (public.is_group_owner(group_id) and role <> 'owner');

do $$
declare t text;
begin
  foreach t in array array['split_expenses','split_settlements'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to authenticated using (public.is_group_member(group_id));
      create policy %1$s_insert on public.%1$I for insert to authenticated with check (public.is_group_member(group_id));
      create policy %1$s_update on public.%1$I for update to authenticated
        using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
      create policy %1$s_delete on public.%1$I for delete to authenticated using (public.is_group_member(group_id));
    $f$, t);
  end loop;
end $$;

create policy split_expense_shares_select on public.split_expense_shares for select to authenticated
  using (public.is_group_member(public.expense_group(expense_id)));
create policy split_expense_shares_insert on public.split_expense_shares for insert to authenticated
  with check (public.is_group_member(public.expense_group(expense_id)));
create policy split_expense_shares_update on public.split_expense_shares for update to authenticated
  using (public.is_group_member(public.expense_group(expense_id)))
  with check (public.is_group_member(public.expense_group(expense_id)));
create policy split_expense_shares_delete on public.split_expense_shares for delete to authenticated
  using (public.is_group_member(public.expense_group(expense_id)));

-- ---------------------------------------------------------------- config
-- Readable by signed-out visitors too (the `registration` flag is needed before sign-in).
create policy app_config_select on public.app_config for select to anon, authenticated using (true);
create policy app_config_insert on public.app_config for insert to authenticated with check ((select public.is_admin()));
create policy app_config_update on public.app_config for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- analytics (writes via RPC)
create policy login_events_select on public.login_events for select to authenticated using ((select public.is_admin()));
create policy usage_daily_select on public.usage_daily for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------- push
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- admin
create policy admin_audit_select on public.admin_audit for select to authenticated using ((select public.is_admin()));
create policy admin_audit_insert on public.admin_audit for insert to authenticated
  with check ((select public.is_admin()) and admin_id = (select auth.uid()));

-- ---------------------------------------------------------------- billing (read-only for clients)
create policy plans_select on public.plans for select to anon, authenticated using (active);
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- ---------------------------------------------------------------- grants
-- RLS does the filtering; these remove table access the clients never need.
-- Service role only (no policies): recovery_codes, notifications_log, rate_limits, admin_allowlist.
revoke all on public.recovery_codes, public.notifications_log, public.rate_limits, public.admin_allowlist
  from anon, authenticated;
-- Signed-out visitors may only read app_config and active plans.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
           and tablename not in ('app_config','plans') loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke insert, update, delete, truncate on public.app_config, public.plans from anon;
revoke insert, update, delete, truncate on public.login_events, public.usage_daily, public.plans,
  public.subscriptions from authenticated;
revoke update, delete, truncate on public.admin_audit from authenticated;
revoke truncate, references, trigger on all tables in schema public from authenticated;
