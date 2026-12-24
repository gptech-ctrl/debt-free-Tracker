-- Garage, policies and renewals (spec 2026-12-29, stage Garage).

create table public.vehicles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  type        text not null check (type in ('two_wheeler', 'four_wheeler', 'commercial', 'other')),
  nickname    text not null check (length(trim(nickname)) between 1 and 40),
  maker       text check (length(maker) <= 40),
  model       text check (length(model) <= 40),
  variant     text check (length(variant) <= 40),
  year        int check (year between 1950 and 2100),
  fuel        text check (fuel in ('petrol', 'diesel', 'ev', 'cng', 'hybrid')),
  reg_no      text check (length(reg_no) <= 20),
  stage       text check (stage in ('bs4', 'bs6', 'bs6_2')),
  engine_no   text check (length(engine_no) <= 40),
  chassis_no  text check (length(chassis_no) <= 40),
  resale      numeric(14,2) check (resale >= 0 and resale <= 10000000000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.odometer_readings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  vehicle_id  uuid not null references public.vehicles (id) on delete cascade,
  read_on     date not null default today_ist() check (read_on between date '2000-01-01' and today_ist() + 1),
  km          int not null check (km between 0 and 10000000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- One table for vehicle documents and other policies, so one reminder rule covers both.
create table public.renewals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  vehicle_id  uuid references public.vehicles (id) on delete cascade,
  type        text not null check (type in ('insurance', 'pucc', 'fc', 'road_tax', 'warranty',
                                            'health', 'life', 'home', 'license')),
  name        text check (length(name) <= 60),
  provider    text check (length(provider) <= 60),
  ref_no      text check (length(ref_no) <= 40),
  cover       text check (cover in ('third_party', 'comprehensive', 'own_damage')),
  tested_on   date,
  expires_on  date not null check (expires_on between date '2000-01-01' and date '2100-01-01'),
  amount      numeric(12,2) check (amount >= 0),
  account_id  uuid references public.accounts (id) on delete set null,
  project_id  uuid references public.bpt_projects (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.vehicle_links (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  source      text not null check (source in ('expenses', 'bpt_expenses')),
  source_id   uuid not null,
  vehicle_id  uuid not null references public.vehicles (id) on delete cascade,
  sub         text check (sub in ('fuel', 'service', 'insurance', 'pucc', 'tyres', 'tolls',
                                  'parking', 'accessories', 'challan')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, source, source_id)
);

create index vehicles_user_idx on public.vehicles (user_id);
create index odometer_user_idx on public.odometer_readings (user_id, vehicle_id);
create index renewals_user_idx on public.renewals (user_id, expires_on);
create index vehicle_links_vehicle_idx on public.vehicle_links (vehicle_id);

alter table public.debts add column vehicle_id uuid references public.vehicles (id) on delete set null;

create function public.owns_vehicle(p_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select p_id is null or exists (select 1 from vehicles where id = p_id and user_id = auth.uid()) $$;
revoke execute on function public.owns_vehicle(uuid) from public, anon;
grant execute on function public.owns_vehicle(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['vehicles', 'odometer_readings', 'renewals', 'vehicle_links'] loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create policy vehicles_own on public.vehicles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy odometer_own on public.odometer_readings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_vehicle(vehicle_id));
create policy renewals_own on public.renewals for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_vehicle(vehicle_id) and public.owns_account(account_id)
              and (project_id is null or public.is_bpt_member(project_id)));
create policy vehicle_links_own on public.vehicle_links for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_vehicle(vehicle_id));

-- ================================================================= Your data: with the garage
create or replace function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'role' - 'disabled' - 'is_demo' from profiles p where id = uid),
    'settings', (select to_jsonb(s) from user_settings s where user_id = uid),
    'debts', coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at) from debts d where user_id = uid), '[]'),
    'debt_payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_on) from debt_payments x where user_id = uid), '[]'),
    'investments', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from investments i where user_id = uid), '[]'),
    'investment_payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.due_date) from investment_payments x where user_id = uid), '[]'),
    'goals', coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at) from goals g where user_id = uid), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.spent_on, e.created_at) from expenses e where user_id = uid), '[]'),
    'recurring_bills', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from recurring_bills x where user_id = uid), '[]'),
    'spend_events', coalesce((select jsonb_agg(to_jsonb(x) order by x.start_date) from spend_events x where user_id = uid), '[]'),
    'credit_tabs', coalesce((select jsonb_agg(to_jsonb(x) order by x.opened_on) from credit_tabs x where user_id = uid), '[]'),
    'tab_payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_on) from tab_payments x where user_id = uid), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from app_notifications x where user_id = uid), '[]'),
    'vehicles', coalesce((select jsonb_agg(to_jsonb(x)) from vehicles x where user_id = uid), '[]'),
    'odometer_readings', coalesce((select jsonb_agg(to_jsonb(x)) from odometer_readings x where user_id = uid), '[]'),
    'renewals', coalesce((select jsonb_agg(to_jsonb(x)) from renewals x where user_id = uid), '[]'),
    'vehicle_links', coalesce((select jsonb_agg(to_jsonb(x)) from vehicle_links x where user_id = uid), '[]'),
    'assets', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from assets x where user_id = uid), '[]'),
    'accounts', coalesce((select jsonb_agg(to_jsonb(x) - 'business' order by x.created_at) from accounts x where user_id = uid), '[]'),
    'account_moves', coalesce((select jsonb_agg(to_jsonb(x) order by x.moved_on) from account_moves x where user_id = uid), '[]'),
    'account_links', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from account_links x where user_id = uid), '[]'),
    'incomes', coalesce((select jsonb_agg(to_jsonb(i) order by i.received_on) from incomes i where user_id = uid), '[]'),
    'split_groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group', to_jsonb(g),
        'members', (select jsonb_agg(to_jsonb(m)) from split_members m where m.group_id = g.id),
        'expenses', (select jsonb_agg(to_jsonb(e) || jsonb_build_object('shares',
                        (select jsonb_agg(to_jsonb(s)) from split_expense_shares s where s.expense_id = e.id)))
                     from split_expenses e where e.group_id = g.id),
        'settlements', (select jsonb_agg(to_jsonb(s)) from split_settlements s where s.group_id = g.id)))
      from split_groups g where exists (select 1 from split_members m where m.group_id = g.id and m.user_id = uid)), '[]'),
    'business', coalesce((
      select jsonb_agg(jsonb_build_object(
        'project', to_jsonb(p),
        'partners', (select jsonb_agg(to_jsonb(x) - 'last_seen_at') from bpt_partners x where x.project_id = p.id),
        'products', (select jsonb_agg(to_jsonb(x)) from bpt_products x where x.project_id = p.id),
        'expenses', (select jsonb_agg(to_jsonb(x)) from bpt_expenses x where x.project_id = p.id),
        'expense_payments', (select jsonb_agg(to_jsonb(x)) from bpt_expense_payments x where x.project_id = p.id),
        'recurring_bills', (select jsonb_agg(to_jsonb(x)) from recurring_bills x where x.project_id = p.id),
        'orders', (select jsonb_agg(to_jsonb(o) || jsonb_build_object('lines',
                      (select jsonb_agg(to_jsonb(l)) from bpt_order_lines l where l.order_id = o.id)))
                   from bpt_orders o where o.project_id = p.id),
        'payments', (select jsonb_agg(to_jsonb(x)) from bpt_payments x where x.project_id = p.id),
        'payouts', (select jsonb_agg(to_jsonb(x)) from bpt_payouts x where x.project_id = p.id),
        'capital', (select jsonb_agg(to_jsonb(x)) from bpt_capital x where x.project_id = p.id),
        'invoices', (select jsonb_agg(to_jsonb(x)) from bpt_invoices x where x.project_id = p.id),
        'business', (select data from bpt_business x where x.project_id = p.id)))
      from bpt_projects p where exists (select 1 from bpt_partners m where m.project_id = p.id and m.user_id = uid)), '[]')
  );
end $$;

create or replace function public.erase_my_data() returns void
language plpgsql security definer set search_path = public as $$
declare
  uid     uuid := auth.uid();
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub   text := current_setting('request.jwt.claim.sub', true);
  v_inc   numeric;
  v_age   int;
  r       record;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  -- Run the rest without a signed-in caller, so the activity triggers don't log the erase
  -- itself as edits by this person (bpt_log skips changes with no caller). Put back at the end.
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);

  -- ---------------------------------------------------------------- personal data
  delete from expenses where user_id = uid;
  delete from spend_events where user_id = uid;
  delete from credit_tabs where user_id = uid;          -- tab payments cascade
  delete from tab_payments where user_id = uid;
  delete from debts where user_id = uid;                -- payments cascade
  delete from debt_payments where user_id = uid;
  delete from investments where user_id = uid;          -- payments cascade
  delete from investment_payments where user_id = uid;
  delete from goals where user_id = uid;
  delete from incomes where user_id = uid;
  delete from accounts where user_id = uid;             -- moves and links cascade
  delete from assets where user_id = uid;
  delete from renewals where user_id = uid;
  delete from vehicles where user_id = uid;             -- readings and links cascade
  delete from recurring_bills where user_id = uid;
  delete from app_notifications where user_id = uid;
  delete from notifications_log where user_id = uid;

  -- Settings back to the sign-up defaults (handle_new_user), keeping the row.
  select annual_income, coalesce(extract(year from age(today_ist(), dob))::int, 30)
    into v_inc, v_age from profiles where id = uid;
  update user_settings set
    strategy = default, extra_monthly = default, last_savings_tab = null, reminders = default,
    budget = jsonb_build_object(
      'income', round(coalesce(v_inc, 0) / 12),
      'preset', 'jars',
      'custom', jsonb_build_object('ess', 50, 'fun', 5, 'debt', 20, 'goals', 10, 'inv', 15),
      'housing', null,
      'essentials', 0,
      'emergency', 0,
      'invested_now', 0,
      'real_return', 5,
      'withdrawal_rate', 4),
    retirement = jsonb_build_object(
      'age', v_age, 'ret_age', greatest(60, v_age), 'life', greatest(85, v_age + 1), 'exp', 45000,
      'infl', 6, 'pre', 10, 'post', 7, 'step', 10, 'other', 0, 'use_inv', true),
    npv = jsonb_build_object('rate', 10, 'round', true, 'options', '[]'::jsonb)
  where user_id = uid;

  -- ---------------------------------------------------------------- Split groups
  for r in
    select m.id, m.group_id, m.role,
           exists (select 1 from split_members o
                    where o.group_id = m.group_id and o.user_id is not null and o.id <> m.id) as shared
      from split_members m where m.user_id = uid
  loop
    if not r.shared then
      delete from split_groups where id = r.group_id;
    else
      if r.role = 'owner' then
        -- Lock first, so the owner hand-off trigger leaves the group owner-less.
        update split_groups set locked_at = coalesce(locked_at, now()) where id = r.group_id;
        update split_members set invite_email = null, invite_phone = null
         where group_id = r.group_id and user_id is null;
      end if;
      update split_members set user_id = null, invite_email = null, invite_phone = null where id = r.id;
    end if;
  end loop;

  -- ---------------------------------------------------------------- Business projects
  for r in
    select m.id, m.project_id, m.role,
           exists (select 1 from bpt_partners o
                    where o.project_id = m.project_id and o.user_id is not null and o.id <> m.id) as shared
      from bpt_partners m where m.user_id = uid
  loop
    if not r.shared then
      delete from bpt_projects where id = r.project_id;
    else
      if r.role = 'owner' then
        update bpt_projects set status = 'closed', locked_at = coalesce(locked_at, now()) where id = r.project_id;
        update bpt_partners set invite_email = null, invite_phone = null
         where project_id = r.project_id and user_id is null;
      end if;
      update bpt_partners set user_id = null, invite_email = null, invite_phone = null where id = r.id;
    end if;
  end loop;

  -- ---------------------------------------------------------------- no link to the account
  -- Same as "on delete set null" when an account is deleted. Also stops the creator from
  -- still seeing a group or project they left (the select policies allow the creator).
  update split_groups set created_by = null where created_by = uid;
  update split_expenses set created_by = null where created_by = uid;
  update split_settlements set created_by = null where created_by = uid;
  update bpt_projects set created_by = null where created_by = uid;
  update bpt_expenses set created_by = null where created_by = uid;
  update bpt_expense_payments set created_by = null where created_by = uid;
  update bpt_orders set created_by = null where created_by = uid;
  update bpt_payments set created_by = null where created_by = uid;
  update bpt_payouts set created_by = null where created_by = uid;
  update bpt_capital set created_by = null where created_by = uid;
  update bpt_invoices set created_by = null where created_by = uid;
  update bpt_business set updated_by = null where updated_by = uid;
  update bpt_activity set actor = null where actor = uid;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
end $$;

create or replace function public.restore_rows(p_table text, p_rows jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  e    jsonb;
  cols text;
begin
  if p_table not in ('debts', 'debt_payments', 'investments', 'investment_payments', 'goals',
                     'credit_tabs', 'tab_payments', 'spend_events', 'expenses', 'incomes', 'recurring_bills',
                     'accounts', 'account_moves', 'account_links', 'assets',
                     'vehicles', 'odometer_readings', 'renewals', 'vehicle_links') then
    raise exception 'Not a backup section' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Not a backup' using errcode = '22023';
    end if;
    e := e || jsonb_build_object('user_id', auth.uid());
    if p_table = 'renewals' and e ->> 'project_id' is not null
       and not public.is_bpt_member((e ->> 'project_id')::uuid) then
      e := e || '{"project_id": null}';
    end if;
    if p_table = 'debts' and e ->> 'split_group_id' is not null
       and not public.is_group_member((e ->> 'split_group_id')::uuid) then
      e := e || '{"split_group_id": null}';
    end if;
    if p_table = 'incomes' and e ->> 'bpt_project_id' is not null
       and not public.is_bpt_member((e ->> 'bpt_project_id')::uuid) then
      e := e || '{"bpt_project_id": null}';
    end if;
    if p_table = 'accounts' and e ->> 'project_id' is not null
       and not public.is_bpt_member((e ->> 'project_id')::uuid) then
      e := e || '{"project_id": null}';
    end if;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
      from pg_attribute a
     where a.attrelid = format('public.%I', p_table)::regclass
       and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and e ? a.attname;
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)',
                   p_table, cols) using e;
  end loop;
end $$;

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
