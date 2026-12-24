-- Accounts and wallets (spec 2026-12-29). An entry's account is a row in account_links, so no
-- existing table or save function changes, and a deleted entry simply stops counting.
-- Credit cards stay debts: they are not accounts.

create table public.accounts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 60),
  kind        text not null check (kind in ('savings', 'cash', 'upi', 'current', 'biz_cash', 'partner')),
  business    boolean not null generated always as (kind in ('current', 'biz_cash', 'partner')) stored,
  project_id  uuid references public.bpt_projects (id) on delete set null,
  opening     numeric(14,2) not null default 0 check (abs(opening) <= 10000000000),
  opened_on   date not null default today_ist() check (opened_on between date '2000-01-01' and date '2100-01-01'),
  is_default  boolean not null default false,
  closed      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index accounts_user_idx on public.accounts (user_id);

create table public.account_moves (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  from_id     uuid references public.accounts (id) on delete cascade,
  to_id       uuid references public.accounts (id) on delete cascade,
  amount      numeric(14,2) not null check (amount > 0 and amount <= 10000000000),
  moved_on    date not null default today_ist() check (moved_on between date '2000-01-01' and today_ist() + 1),
  kind        text not null check (kind in ('transfer', 'adjust')),
  note        text check (note is null or char_length(note) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (num_nonnulls(from_id, to_id) >= 1 and from_id is distinct from to_id)
);
create index account_moves_user_idx on public.account_moves (user_id);

create table public.account_links (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  source      text not null check (source in ('expenses', 'incomes', 'debt_payments', 'investment_payments',
                                              'tab_payments', 'bpt_payments', 'bpt_expense_payments')),
  source_id   uuid not null,
  account_id  uuid not null references public.accounts (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, source, source_id)
);
create index account_links_account_idx on public.account_links (account_id);

-- Deleting an account keeps the other side of its transfers, so the other balance doesn't change.
create function public.keep_other_side() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from account_moves where (from_id = old.id and to_id is null) or (to_id = old.id and from_id is null);
  update account_moves set from_id = nullif(from_id, old.id), to_id = nullif(to_id, old.id)
   where old.id in (from_id, to_id);
  return old;
end $$;
revoke execute on function public.keep_other_side() from public, anon, authenticated;
create trigger keep_other_side before delete on public.accounts
  for each row execute function public.keep_other_side();

create function public.owns_account(p_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select p_id is null or exists (select 1 from accounts where id = p_id and user_id = auth.uid()) $$;
revoke execute on function public.owns_account(uuid) from public, anon;
grant execute on function public.owns_account(uuid) to authenticated;

-- One default for personal accounts, one for business (per project).
create function public.one_default_account() returns trigger
language plpgsql set search_path = public as $$
begin
  update accounts set is_default = false
   where user_id = new.user_id and id <> new.id and is_default
     and (kind in ('current', 'biz_cash', 'partner')) = (new.kind in ('current', 'biz_cash', 'partner'))
     and project_id is not distinct from new.project_id;
  return new;
end $$;
revoke execute on function public.one_default_account() from public, anon, authenticated;
create trigger one_default_account before insert or update on public.accounts
  for each row when (new.is_default) execute function public.one_default_account();

do $$
declare t text;
begin
  foreach t in array array['accounts', 'account_moves', 'account_links'] loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
create policy accounts_own on public.accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy account_moves_own on public.account_moves for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(from_id) and public.owns_account(to_id));
create policy account_links_own on public.account_links for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_account(account_id));

-- Money in that is the salary: the report already counts the salary, so not again as other income.
alter table public.incomes add column salary boolean not null default false;

-- Every amount that moved one of my accounts, from its opening date on: + in, − out.
create function public.account_movements() returns table (account_id uuid, moved_on date, amount numeric, ref uuid)
language sql stable security invoker set search_path = public as $$
  with m as (
    select l.account_id, x.spent_on as moved_on, -x.amount as amount, l.source_id as ref
      from account_links l join expenses x on x.id = l.source_id
     where l.source = 'expenses' and x.paid_with is null and x.tab_id is null
    union all
    select l.account_id, x.received_on, x.amount, l.source_id from account_links l join incomes x on x.id = l.source_id where l.source = 'incomes'
    union all
    select l.account_id, x.paid_on, case when d.type = 'lent' then x.amount else -x.amount end, l.source_id
      from account_links l join debt_payments x on x.id = l.source_id join debts d on d.id = x.debt_id where l.source = 'debt_payments'
    union all
    select l.account_id, x.paid_on, -coalesce(x.amount, 0), l.source_id
      from account_links l join investment_payments x on x.id = l.source_id where l.source = 'investment_payments'
    union all
    select l.account_id, x.paid_on, -x.amount, l.source_id from account_links l join tab_payments x on x.id = l.source_id where l.source = 'tab_payments'
    union all
    select l.account_id, x.paid_on, x.amount, l.source_id from account_links l join bpt_payments x on x.id = l.source_id
      join bpt_partners p on p.id = x.received_by and p.user_id = auth.uid() where l.source = 'bpt_payments'
    union all
    select l.account_id, x.paid_on, -x.amount, l.source_id
      from account_links l join bpt_expense_payments x on x.id = l.source_id
      join bpt_partners p on p.id = x.paid_by and p.user_id = auth.uid() where l.source = 'bpt_expense_payments'
    union all
    select from_id, t.moved_on, -t.amount, t.id from account_moves t where from_id is not null
    union all
    select to_id, t.moved_on, t.amount, t.id from account_moves t where to_id is not null
  )
  select m.account_id, m.moved_on, m.amount, m.ref from m join accounts a on a.id = m.account_id
   where m.moved_on >= a.opened_on
$$;
revoke execute on function public.account_movements() from public, anon;
grant execute on function public.account_movements() to authenticated;

-- ================================================================= Your data: with accounts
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
                     'accounts', 'account_moves', 'account_links') then
    raise exception 'Not a backup section' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Not a backup' using errcode = '22023';
    end if;
    e := e || jsonb_build_object('user_id', auth.uid());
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
  exception when unique_violation then
    raise exception 'Some records in this backup belong to another account.'
      using errcode = '23505', hint = 'backup_conflict';
  end;
end $$;
