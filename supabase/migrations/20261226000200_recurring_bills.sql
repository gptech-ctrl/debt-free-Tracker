-- Rent and utility bills to pay (spec 2026-12-26): a person's own, or one business project's.

-- Next due = start_date + paid_count x every_months (billDue in packages/core). A project's bill has
-- no user, so it stays when the partner who added it leaves, and goes with the project.
create table public.recurring_bills (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid default auth.uid() references public.profiles (id) on delete cascade,
  project_id    uuid references public.bpt_projects (id) on delete cascade,
  kind          text not null check (kind in ('rent', 'electricity', 'water', 'gas', 'internet', 'phone', 'other')),
  name          text not null check (length(trim(name)) between 1 and 60),
  details       text check (details is null or char_length(details) <= 120),
  amount        numeric(14,2) not null check (amount > 0 and amount <= 1000000000),
  every_months  smallint not null check (every_months in (1, 2, 3, 12)),
  start_date    date not null check (start_date between date '2000-01-01' and date '2100-01-01'),
  paid_count    int not null default 0 check (paid_count between 0 and 1200),
  last_entry    uuid,  -- the spend or expense the last payment made: all that undo may take back
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint recurring_bills_one_owner check (num_nonnulls(user_id, project_id) = 1),
  constraint recurring_bills_other_details check (kind <> 'other' or length(trim(coalesce(details, ''))) > 0)
);
create index recurring_bills_user_idx on public.recurring_bills (user_id);
create index recurring_bills_project_idx on public.recurring_bills (project_id);

create trigger bpt_05_child before insert or update or delete on public.recurring_bills
  for each row execute function public.guard_bpt_child();
create trigger set_updated_at before update on public.recurring_bills
  for each row execute function public.set_updated_at();

-- Up to 50 bills of one person, and 50 of one project: each unpaid one reminds every day. One sent
-- again (its row is there) goes on to the duplicate key, which the app takes as saved.
create function public.guard_recurring_bill() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from recurring_bills
       where (user_id = new.user_id or project_id = new.project_id) and id <> new.id) >= 50 then
    raise exception 'Up to 50 bills.' using errcode = '22023', hint = 'bill_limit';
  end if;
  return new;
end $$;
revoke execute on function public.guard_recurring_bill() from public, anon, authenticated;
create trigger guard_recurring_bill before insert on public.recurring_bills
  for each row execute function public.guard_recurring_bill();

-- A new date or frequency starts counting again.
create function public.restart_bill_count() returns trigger
language plpgsql set search_path = public as $$
begin
  new.paid_count := 0;
  return new;
end $$;
revoke execute on function public.restart_bill_count() from public, anon, authenticated;
create trigger restart_bill_count before update on public.recurring_bills for each row
  when (new.start_date <> old.start_date or new.every_months <> old.every_months)
  execute function public.restart_bill_count();

alter table public.recurring_bills enable row level security;
create policy recurring_bills_all on public.recurring_bills for all to authenticated
  using (user_id = (select auth.uid()) or public.is_bpt_member(project_id))
  with check (user_id = (select auth.uid()) or public.is_bpt_member(project_id));
revoke all on public.recurring_bills from anon;
revoke truncate, references, trigger on public.recurring_bills from authenticated;
-- A bill never moves between a person and a project (that would also get round a closed project).
revoke update on public.recurring_bills from authenticated;
grant update (kind, name, details, amount, every_months, start_date, paid_count, last_entry)
  on public.recurring_bills to authenticated;
-- send-reminders reminds people of bills to pay.
grant select on public.recurring_bills to service_role;

-- Mark as paid: record the money once, as entry p_entry, and move to the next date. Personal: a
-- spend. Project: a fully paid expense, paid by partner p_paid_by with payment p_pay.
-- p_paid_count is the count the phone saw: when another phone paid first it has moved, and this one is
-- refused. Sent again (p_entry is there) it does nothing. Answers the versions of the rows it wrote.
create function public.bill_pay(p_id uuid, p_paid_count int, p_entry uuid, p_amount numeric, p_paid_by uuid default null,
                                p_paid_on date default today_ist(), p_pay uuid default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  b recurring_bills;
begin
  select * into b from recurring_bills where id = p_id for update;
  if not found then raise exception 'deleted' using errcode = 'PT409', hint = 'deleted'; end if;
  if not exists (select 1 from expenses where id = p_entry)
     and not exists (select 1 from bpt_expenses where id = p_entry) then
    if b.paid_count is distinct from p_paid_count then
      raise exception 'changed' using errcode = 'PT409', hint = 'changed';
    end if;
    if b.project_id is null then
      insert into expenses (id, amount, jar, category, note, spent_on)
      values (p_entry, p_amount, 'needs', case b.kind when 'rent' then 'rent' else 'bills' end, b.name, p_paid_on);
    else
      perform bpt_save_expense(b.project_id, p_entry,
        jsonb_build_object('title', b.name, 'note', b.name, 'amount', p_amount, 'spent_on', p_paid_on, 'category', 'other'),
        jsonb_build_object('id', p_pay, 'amount', p_amount, 'paid_on', p_paid_on, 'paid_by', p_paid_by), true);
    end if;
    update recurring_bills set paid_count = paid_count + 1, amount = p_amount, last_entry = p_entry where id = p_id returning * into b;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    p_id, b.updated_at, p_entry, (select updated_at from bpt_expenses where id = p_entry)));
end $$;
revoke execute on function public.bill_pay(uuid, int, uuid, numeric, uuid, date, uuid) from public, anon;
grant execute on function public.bill_pay(uuid, int, uuid, numeric, uuid, date, uuid) to authenticated;

-- Undo of bill_pay, with the same p_paid_count and p_entry; p_amount is the amount before it. Sent
-- again (the entry is gone) it does nothing. Only the bill's last payment can be undone.
create function public.bill_unpay(p_id uuid, p_paid_count int, p_entry uuid, p_amount numeric) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  b recurring_bills;
begin
  select * into b from recurring_bills where id = p_id for update;
  if not found then raise exception 'deleted' using errcode = 'PT409', hint = 'deleted'; end if;
  if b.last_entry = p_entry and b.paid_count = p_paid_count + 1 then
    if b.project_id is null then
      delete from expenses where id = p_entry;
    else
      delete from bpt_expenses where id = p_entry and project_id = b.project_id;
    end if;
    update recurring_bills set paid_count = p_paid_count, amount = p_amount, last_entry = null
     where id = p_id returning * into b;
  elsif exists (select 1 from expenses where id = p_entry)
     or exists (select 1 from bpt_expenses where id = p_entry) then
    raise exception 'changed' using errcode = 'PT409', hint = 'changed';
  end if;
  return jsonb_build_object(p_id, b.updated_at);
end $$;
revoke execute on function public.bill_unpay(uuid, int, uuid, numeric) from public, anon;
grant execute on function public.bill_unpay(uuid, int, uuid, numeric) to authenticated;

-- ================================================================= Your data
-- export_my_data, erase_my_data, restore_rows and restore_my_data: as 20261222000100_events.sql, plus
-- bills: personal ones are exported, erased and restored; a project's are exported with the project.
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
                     'credit_tabs', 'tab_payments', 'spend_events', 'expenses', 'incomes', 'recurring_bills') then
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
  exception when unique_violation then
    raise exception 'Some records in this backup belong to another account.'
      using errcode = '23505', hint = 'backup_conflict';
  end;
end $$;
