-- Restore also brings back Business projects that are only mine and are gone. A project that
-- still exists, or that another person is in, is never written.

create function public.restore_my_business(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid      uuid := auth.uid();
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub    text := current_setting('request.jwt.claim.sub', true);
  e        jsonb;
  o        jsonb;
  pid      uuid;
  sec      record;
  row_     jsonb;
  cols     text;
  ins      constant text := 'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)';
begin
  if uid is null or jsonb_typeof(p) is distinct from 'array' then return; end if;
  -- No signed-in caller while writing, so these rows aren't logged as new activity.
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);

  for e in select x from jsonb_array_elements(p) x loop
    pid := (e -> 'project' ->> 'id')::uuid;
    continue when pid is null
      or exists (select 1 from bpt_projects where id = pid)
      or exists (select 1 from jsonb_array_elements(e -> 'partners') m
                  where m ->> 'user_id' is not null and m ->> 'user_id' <> uid::text)
      or not exists (select 1 from jsonb_array_elements(e -> 'partners') m
                      where m ->> 'user_id' = uid::text and m ->> 'role' = 'owner');

    for sec in
      select * from (values
        (1, 'bpt_projects', jsonb_build_array((e -> 'project') ||
             '{"created_by": null, "status": "active", "locked_at": null}')),
        (2, 'bpt_partners', e -> 'partners'),
        (3, 'bpt_business', case when jsonb_typeof(e -> 'business') = 'object'
             then jsonb_build_array(jsonb_build_object('data', e -> 'business')) else '[]' end),
        (4, 'bpt_products', e -> 'products'),
        (5, 'bpt_orders', e -> 'orders'),
        (6, 'bpt_order_lines', (select coalesce(jsonb_agg(l || jsonb_build_object('order_id', ord ->> 'id')), '[]')
             from jsonb_array_elements(case when jsonb_typeof(e -> 'orders') = 'array' then e -> 'orders' else '[]' end) ord,
                  jsonb_array_elements(case when jsonb_typeof(ord -> 'lines') = 'array' then ord -> 'lines' else '[]' end) l)),
        (7, 'bpt_expenses', e -> 'expenses'),
        (8, 'bpt_expense_payments', e -> 'expense_payments'),
        (9, 'recurring_bills', e -> 'recurring_bills'),
        (10, 'bpt_payments', e -> 'payments'),
        (11, 'bpt_payouts', e -> 'payouts'),
        (12, 'bpt_capital', e -> 'capital'),
        (13, 'bpt_invoices', e -> 'invoices')
      ) s(n, tbl, list) order by n
    loop
      for row_ in select x from jsonb_array_elements(
                    case when jsonb_typeof(sec.list) = 'array' then sec.list else '[]' end) x loop
        o := row_;
        if sec.tbl <> 'bpt_projects' and sec.tbl <> 'bpt_order_lines' then
          o := o || jsonb_build_object('project_id', pid);
        end if;
        if sec.tbl = 'bpt_partners' then
          -- Invites are dropped: restoring must not link anyone else.
          o := o || '{"invite_email": null, "invite_phone": null}';
        elsif sec.tbl = 'recurring_bills' then
          o := o || jsonb_build_object('user_id', uid, 'event_id', null);
        elsif sec.tbl = 'bpt_expenses' then
          -- Receipt files were removed with the project.
          o := o || '{"receipt_path": null}';
        end if;
        select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
          from pg_attribute a
         where a.attrelid = format('public.%I', sec.tbl)::regclass
           and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and o ? a.attname;
        execute format(ins, sec.tbl, cols) using o;
      end loop;
    end loop;

    -- Nothing may point outside this project.
    if exists (select 1 from bpt_order_lines l join bpt_orders x on x.id = l.order_id
                join bpt_products r on r.id = l.product_id where x.project_id = pid and r.project_id <> pid)
       or exists (select 1 from bpt_expense_payments y join bpt_expenses x on x.id = y.expense_id
                   where y.project_id = pid and x.project_id <> pid)
       or exists (select 1 from bpt_expenses y join bpt_orders x on x.id = y.order_id
                   where y.project_id = pid and x.project_id <> pid)
       or exists (select 1 from bpt_expenses y join bpt_partners m on m.id = y.paid_by
                   where y.project_id = pid and m.project_id <> pid)
       or exists (select 1 from bpt_expense_payments y join bpt_partners m on m.id = y.paid_by
                   where y.project_id = pid and m.project_id <> pid)
       or exists (select 1 from bpt_payments y join bpt_orders x on x.id = y.order_id
                   where y.project_id = pid and x.project_id <> pid)
       or exists (select 1 from bpt_payments y join bpt_partners m on m.id = y.received_by
                   where y.project_id = pid and m.project_id <> pid)
       or exists (select 1 from bpt_payouts y join bpt_partners m on m.id in (y.from_partner, y.to_partner)
                   where y.project_id = pid and m.project_id <> pid)
       or exists (select 1 from bpt_capital y join bpt_partners m on m.id = y.partner_id
                   where y.project_id = pid and m.project_id <> pid)
       or exists (select 1 from bpt_invoices y join bpt_orders x on x.id = y.order_id
                   where y.project_id = pid and x.project_id <> pid) then
      raise exception 'Not a backup' using errcode = '22023';
    end if;

    update bpt_projects
       set created_by = uid,
           status = coalesce(e -> 'project' ->> 'status', 'active'),
           locked_at = (e -> 'project' ->> 'locked_at')::timestamptz
     where id = pid;
  end loop;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
end $$;
revoke execute on function public.restore_my_business(jsonb) from public, anon;
grant execute on function public.restore_my_business(jsonb) to authenticated;

create or replace function public.restore_my_data(p jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  uid      uuid := auth.uid();
  v_links  jsonb;
  v_closed jsonb;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'Not a backup' using errcode = '22023';
  end if;
  begin
    -- First, so that personal rows pointing at my own projects find them.
    perform public.restore_my_business(p -> 'business');

    if jsonb_typeof(p -> 'settings') = 'object' then
      update user_settings s
         set (strategy, extra_monthly, last_savings_tab, budget, retirement, npv, reminders) =
             (select x.strategy, x.extra_monthly, x.last_savings_tab, x.budget, x.retirement, x.npv, x.reminders
                from jsonb_populate_record(s, p -> 'settings') x)
       where s.user_id = uid;
    end if;

    -- Spends that stay (the file has none) keep their card / tab once those are back.
    if not p ? 'expenses' then
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'paid_with', paid_with, 'tab_id', tab_id, 'event_id', event_id)), '[]')
        into v_links from expenses where user_id = uid and (paid_with is not null or tab_id is not null or event_id is not null);
    end if;

    if p ? 'expenses' then delete from expenses where user_id = uid; end if;
    if p ? 'spend_events' then delete from spend_events where user_id = uid; end if;
    if p ? 'credit_tabs' or p ? 'tab_payments' then delete from credit_tabs where user_id = uid; end if;
    if p ? 'debts' or p ? 'debt_payments' then delete from debts where user_id = uid; end if;
    if p ? 'investments' or p ? 'investment_payments' then delete from investments where user_id = uid; end if;
    if p ? 'goals' then delete from goals where user_id = uid; end if;
    if p ? 'incomes' then delete from incomes where user_id = uid; end if;
    if p ? 'recurring_bills' then delete from recurring_bills where user_id = uid; end if;
    if p ? 'accounts' then delete from accounts where user_id = uid; end if;
    if p ? 'assets' then delete from assets where user_id = uid; end if;
    if p ? 'renewals' then delete from renewals where user_id = uid; end if;
    if p ? 'vehicles' then delete from vehicles where user_id = uid; end if;

    perform public.restore_rows('vehicles', p -> 'vehicles');
    perform public.restore_rows('debts', p -> 'debts');
    perform public.restore_rows('debt_payments', p -> 'debt_payments');
    perform public.restore_rows('investments', p -> 'investments');
    perform public.restore_rows('investment_payments', p -> 'investment_payments');
    perform public.restore_rows('goals', p -> 'goals');
    perform public.restore_rows('credit_tabs', p -> 'credit_tabs');
    perform public.restore_rows('tab_payments', p -> 'tab_payments');
    perform public.restore_rows('spend_events', p -> 'spend_events');

    -- A closed tab takes no purchases, so open closed tabs while spends go back, then close
    -- them again with their own date.
    select coalesce(jsonb_object_agg(id, closed_at), '{}') into v_closed
      from credit_tabs where user_id = uid and closed_at is not null;
    update credit_tabs set closed_at = null where user_id = uid and closed_at is not null;
    -- Events stay closed: while restoring, guard_expense_event lets spends link to them.
    perform set_config('dft.restoring', 'on', true);
    perform public.restore_rows('expenses', p -> 'expenses');
    update expenses x
       set paid_with = case when public.owns_card((l ->> 'paid_with')::uuid) then (l ->> 'paid_with')::uuid end,
           tab_id = case when public.owns_tab((l ->> 'tab_id')::uuid) then (l ->> 'tab_id')::uuid end,
           event_id = case when public.owns_event((l ->> 'event_id')::uuid) then (l ->> 'event_id')::uuid end
      from jsonb_array_elements(coalesce(v_links, '[]')) l
     where x.id = (l ->> 'id')::uuid and x.user_id = uid;
    update credit_tabs t set closed_at = (v_closed ->> t.id::text)::timestamptz
     where t.user_id = uid and v_closed ? t.id::text;
    perform set_config('dft.restoring', '', true);

    perform public.restore_rows('incomes', p -> 'incomes');
    perform public.restore_rows('recurring_bills', p -> 'recurring_bills');
    perform public.restore_rows('accounts', p -> 'accounts');
    perform public.restore_rows('account_moves', p -> 'account_moves');
    perform public.restore_rows('account_links', p -> 'account_links');
    perform public.restore_rows('assets', p -> 'assets');
    perform public.restore_rows('odometer_readings', p -> 'odometer_readings');
    perform public.restore_rows('renewals', p -> 'renewals');
    perform public.restore_rows('vehicle_links', p -> 'vehicle_links');
  exception when unique_violation then
    raise exception 'Some records in this backup belong to another account.'
      using errcode = '23505', hint = 'backup_conflict';
  end;
end $$;
