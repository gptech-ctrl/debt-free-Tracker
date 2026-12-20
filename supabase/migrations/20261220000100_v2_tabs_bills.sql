-- v2.0 (20 Dec 2026): shop tabs, business bills paid later or in parts, the bell inbox.
-- Spec: docs/superpowers/specs/2026-12-20-v2-tabs-bills-reports-design.md (§3, §4, §5).

-- ================================================================= shop tabs (personal)
-- Things bought on credit from one shop and paid off later. Purchases are ordinary spends
-- (expenses.tab_id) so jars and funds stay right; payments to the shop are not spends.
create table public.credit_tabs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  shop        text not null check (length(trim(shop)) between 1 and 60),
  purpose     text check (purpose is null or char_length(purpose) <= 80),
  clear_by    date check (clear_by is null or clear_by between date '2000-01-01' and date '2100-01-01'),
  opened_on   date not null default today_ist() check (opened_on between date '2000-01-01' and today_ist() + 1),
  closed_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index credit_tabs_user_idx on public.credit_tabs (user_id);

create table public.tab_payments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  tab_id      uuid not null references public.credit_tabs (id) on delete cascade,
  amount      numeric(14,2) not null check (amount > 0 and amount <= 1000000000),
  paid_on     date not null default today_ist() check (paid_on between date '2000-01-01' and today_ist() + 1),
  mode        text check (mode is null or mode in ('upi', 'cash', 'bank', 'card')),
  note        text check (note is null or char_length(note) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index tab_payments_tab_idx on public.tab_payments (tab_id);

alter table public.expenses
  add column tab_id uuid references public.credit_tabs (id) on delete set null,
  add constraint expenses_card_or_tab check (tab_id is null or paid_with is null);
create index expenses_tab_idx on public.expenses (tab_id) where tab_id is not null;

create function public.owns_tab(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from credit_tabs where id = t and user_id = auth.uid());
$$;
revoke execute on function public.owns_tab(uuid) from public, anon;
grant execute on function public.owns_tab(uuid) to authenticated;

-- Up to 30 open tabs; a payment belongs to the payer's own tab.
create function public.guard_credit_tab() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and (select count(*) from credit_tabs where user_id = new.user_id and closed_at is null) >= 30 then
    raise exception 'Up to 30 open tabs.' using errcode = '22023', hint = 'tab_limit';
  end if;
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  return new;
end $$;
create trigger guard_credit_tab before insert or update on public.credit_tabs
  for each row execute function public.guard_credit_tab();

-- A purchase can be put on a tab only while it is open (editing an old purchase is fine).
create function public.guard_expense_tab() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.tab_id is not null and (tg_op = 'INSERT' or new.tab_id is distinct from old.tab_id)
     and exists (select 1 from credit_tabs where id = new.tab_id and closed_at is not null) then
    raise exception 'That tab is closed.' using errcode = '22023', hint = 'tab_closed';
  end if;
  return new;
end $$;
create trigger guard_expense_tab before insert or update of tab_id on public.expenses
  for each row execute function public.guard_expense_tab();

create trigger set_updated_at before update on public.credit_tabs
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.tab_payments
  for each row execute function public.set_updated_at();

alter table public.credit_tabs enable row level security;
alter table public.tab_payments enable row level security;
create policy credit_tabs_select on public.credit_tabs for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy credit_tabs_insert on public.credit_tabs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy credit_tabs_update on public.credit_tabs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy credit_tabs_delete on public.credit_tabs for delete to authenticated
  using (user_id = (select auth.uid()));
create policy tab_payments_select on public.tab_payments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy tab_payments_insert on public.tab_payments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_tab(tab_id));
create policy tab_payments_update on public.tab_payments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.owns_tab(tab_id));
create policy tab_payments_delete on public.tab_payments for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.credit_tabs, public.tab_payments from anon;
revoke truncate, references, trigger on public.credit_tabs, public.tab_payments from authenticated;
-- send-reminders adds open tab dues to the month-end reminder.
grant select on public.credit_tabs, public.tab_payments to service_role;

drop policy expenses_insert on public.expenses;
drop policy expenses_update on public.expenses;
create policy expenses_insert on public.expenses for insert to authenticated
  with check (user_id = (select auth.uid())
              and (paid_with is null or public.owns_card(paid_with))
              and (tab_id is null or public.owns_tab(tab_id)));
create policy expenses_update on public.expenses for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and (paid_with is null or public.owns_card(paid_with))
              and (tab_id is null or public.owns_tab(tab_id)));

-- ================================================================= business bills
alter table public.bpt_expenses
  add column supplier text check (supplier is null or length(trim(supplier)) between 1 and 80),
  add column due_date date check (due_date is null or due_date between date '2000-01-01' and date '2100-01-01'),
  -- Who paid is now on each payment (bpt_expense_payments); kept for apps still open during a deploy.
  alter column paid_by drop not null;

create table public.bpt_expense_payments (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.bpt_projects (id) on delete cascade,
  expense_id  uuid not null references public.bpt_expenses (id) on delete cascade,
  amount      numeric(14,2) not null check (amount > 0 and amount < 10000000000),
  paid_on     date not null default today_ist() check (paid_on between date '2000-01-01' and date '2100-01-01'),
  paid_by     uuid not null references public.bpt_partners (id) on delete restrict,
  mode        text check (mode is null or mode in ('upi', 'cash', 'bank', 'card')),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index bpt_expense_payments_expense_idx on public.bpt_expense_payments (expense_id);
create index bpt_expense_payments_project_idx on public.bpt_expense_payments (project_id);

-- Every bill saved before today was paid in full by the partner it names.
insert into public.bpt_expense_payments (project_id, expense_id, amount, paid_on, paid_by, mode, created_by, created_at)
select e.project_id, e.id, e.amount, e.spent_on, e.paid_by, e.mode, e.created_by, e.created_at
  from public.bpt_expenses e where e.paid_by is not null;

-- A bill can't be paid more than its amount (payments are checked with the bill row locked,
-- so two payments saved at once can't both slip through).
create function public.check_bill_paid() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_amount numeric; v_paid numeric;
begin
  if tg_table_name = 'bpt_expense_payments' then
    select amount into v_amount from bpt_expenses where id = new.expense_id for update;
    select coalesce(sum(amount), 0) into v_paid from bpt_expense_payments
     where expense_id = new.expense_id and id <> new.id;
    if v_paid + new.amount > v_amount then
      raise exception 'That is more than is left to pay on this bill.' using errcode = '22023', hint = 'overpaid';
    end if;
  else
    select coalesce(sum(amount), 0) into v_paid from bpt_expense_payments where expense_id = new.id;
    if new.amount < v_paid then
      raise exception 'The bill can''t be less than what is already paid.' using errcode = '22023', hint = 'below_paid';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.check_bill_paid() from public, anon, authenticated;
create trigger bpt_10_paid before insert or update on public.bpt_expense_payments
  for each row execute function public.check_bill_paid();
create trigger bpt_10_paid before update of amount on public.bpt_expenses
  for each row execute function public.check_bill_paid();

create trigger set_updated_at before update on public.bpt_expense_payments
  for each row execute function public.set_updated_at();
alter table public.bpt_expense_payments enable row level security;
revoke all on public.bpt_expense_payments from anon;
revoke truncate, references, trigger on public.bpt_expense_payments from authenticated;
create policy bpt_expense_payments_select on public.bpt_expense_payments for select to authenticated
  using (public.is_bpt_member(project_id));
create policy bpt_expense_payments_insert on public.bpt_expense_payments for insert to authenticated
  with check (public.is_bpt_member(project_id));
create policy bpt_expense_payments_update on public.bpt_expense_payments for update to authenticated
  using (public.is_bpt_member(project_id)) with check (public.is_bpt_member(project_id));
create policy bpt_expense_payments_delete on public.bpt_expense_payments for delete to authenticated
  using (public.is_bpt_member(project_id));
-- send-reminders reminds partners of bills with a due date.
grant select on public.bpt_expenses, public.bpt_expense_payments, public.bpt_partners, public.bpt_projects to service_role;

create or replace function public.guard_bpt_child() returns trigger
language plpgsql set search_path = public as $$
declare
  r       record;
  v_proj  uuid;
  v_stat  text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if not public.is_client_role() then
    return r;
  end if;
  if tg_table_name = 'bpt_order_lines' then
    v_proj := public.bpt_order_project(r.order_id);
  else
    v_proj := r.project_id;
  end if;
  -- Not a member: let row-level security refuse it, without saying anything about the project.
  if not public.is_bpt_member(v_proj) then return r; end if;
  select status into v_stat from bpt_projects where id = v_proj;
  if v_stat = 'closed' then
    raise exception 'This project is closed.' using errcode = '42501', hint = 'project_closed';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_table_name = 'bpt_order_lines' then
    if tg_op = 'UPDATE' and public.bpt_order_project(new.order_id) is distinct from public.bpt_order_project(old.order_id) then
      raise exception 'Lines stay on their order.' using errcode = '22023';
    end if;
    if new.product_id is not null
       and not exists (select 1 from bpt_products where id = new.product_id and project_id = v_proj) then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'Records stay in their project.' using errcode = '22023';
  end if;
  if tg_table_name = 'bpt_expenses' then
    if new.paid_by is not null
       and not exists (select 1 from bpt_partners where id = new.paid_by and project_id = v_proj) then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
  elsif tg_table_name = 'bpt_expense_payments' then
    if not exists (select 1 from bpt_partners where id = new.paid_by and project_id = v_proj)
       or not exists (select 1 from bpt_expenses where id = new.expense_id and project_id = v_proj) then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
  elsif tg_table_name = 'bpt_payments' then
    if not exists (select 1 from bpt_partners where id = new.received_by and project_id = v_proj)
       or public.bpt_order_project(new.order_id) is distinct from v_proj then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
  elsif tg_table_name = 'bpt_payouts' then
    if (select count(*) from bpt_partners where project_id = v_proj and id in (new.from_partner, new.to_partner)) <> 2 then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

create trigger bpt_05_child before insert or update or delete on public.bpt_expense_payments
  for each row execute function public.guard_bpt_child();

create or replace function public.bpt_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r       record;
  v_proj  uuid;
  v_kind  text;
  v_det   jsonb;
  v_verb  text := case tg_op when 'INSERT' then 'add' when 'UPDATE' then 'edit' else 'del' end;
  v_actor uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  v_proj := r.project_id;
  -- A partner linked at sign-up has no signed-in caller: they are the actor.
  v_actor := auth.uid();
  if v_actor is null and tg_table_name = 'bpt_partners' and tg_op = 'UPDATE' then v_actor := new.user_id; end if;
  if v_actor is null or not exists (select 1 from bpt_projects where id = v_proj) then
    return null;
  end if;
  if tg_table_name = 'bpt_expense_payments' and tg_op = 'DELETE' then
    if not exists (select 1 from bpt_expenses where id = old.expense_id) then
      return null;
    end if;
  end if;
  case tg_table_name
    when 'bpt_expenses' then
      v_kind := 'expense_' || v_verb; v_det := jsonb_build_object('title', r.title, 'amount', r.amount);
    when 'bpt_orders' then
      v_kind := 'order_' || v_verb; v_det := jsonb_build_object('name', r.customer_name);
      if tg_op = 'UPDATE' then
        if new.status is distinct from old.status then
          v_kind := 'order_status'; v_det := v_det || jsonb_build_object('status', r.status);
        end if;
      end if;
    when 'bpt_expense_payments' then
      v_kind := 'bill_pay_' || v_verb;
      v_det := jsonb_build_object('amount', r.amount,
                                  'title', (select title from bpt_expenses where id = r.expense_id),
                                  'name', (select display_name from bpt_partners where id = r.paid_by));
    when 'bpt_payments' then
      v_kind := 'payment_' || v_verb;
      v_det := jsonb_build_object('amount', r.amount,
                                  'name', (select customer_name from bpt_orders where id = r.order_id));
    when 'bpt_payouts' then
      v_kind := 'payout_' || v_verb;
      v_det := jsonb_build_object('amount', r.amount,
                                  'from', (select display_name from bpt_partners where id = r.from_partner),
                                  'to', (select display_name from bpt_partners where id = r.to_partner));
    when 'bpt_partners' then
      if tg_op = 'UPDATE' then
        if new.user_id is null then return null; end if;
        if old.user_id is not null then return null; end if;
        v_kind := 'partner_joined';
      else
        v_kind := 'partner_' || v_verb;
      end if;
      v_det := jsonb_build_object('name', r.display_name);
    when 'bpt_invoices' then
      if tg_op <> 'INSERT' then return null; end if;
      v_kind := r.kind || '_add'; v_det := jsonb_build_object('number', r.number);
  end case;
  insert into bpt_activity (project_id, actor, kind, detail) values (v_proj, v_actor, v_kind, v_det);
  delete from bpt_activity where id in (
    select id from bpt_activity where project_id = v_proj order by created_at desc offset 200);
  return null;
end $$;

create trigger bpt_90_log after insert or update or delete on public.bpt_expense_payments
  for each row execute function public.bpt_log();

-- Deleting a project: payments of bills go first (they point at partners), then as before.
create or replace function public.clear_bpt_project() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from bpt_expense_payments where project_id = old.id;
  delete from bpt_payouts where project_id = old.id;
  delete from bpt_payments where project_id = old.id;
  delete from bpt_expenses where project_id = old.id;
  return old;
end $$;

-- Save a bill and (optionally) its first payment together.
create function public.bpt_save_expense(p_project uuid, p_id uuid, p_expense jsonb, p_payment jsonb)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_id uuid := p_id;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if v_id is null then
    insert into bpt_expenses (project_id, title, amount, spent_on, category, is_personal, receipt_path, supplier, due_date)
    values (p_project, p_expense ->> 'title', (p_expense ->> 'amount')::numeric,
            coalesce((p_expense ->> 'spent_on')::date, today_ist()), coalesce(p_expense ->> 'category', 'other'),
            coalesce((p_expense ->> 'is_personal')::boolean, false), nullif(p_expense ->> 'receipt_path', ''),
            nullif(trim(p_expense ->> 'supplier'), ''), nullif(p_expense ->> 'due_date', '')::date)
    returning id into v_id;
  else
    update bpt_expenses set
      title = p_expense ->> 'title', amount = (p_expense ->> 'amount')::numeric,
      spent_on = coalesce((p_expense ->> 'spent_on')::date, spent_on), category = coalesce(p_expense ->> 'category', category),
      is_personal = coalesce((p_expense ->> 'is_personal')::boolean, is_personal),
      receipt_path = nullif(p_expense ->> 'receipt_path', ''),
      supplier = nullif(trim(p_expense ->> 'supplier'), ''), due_date = nullif(p_expense ->> 'due_date', '')::date
    where id = v_id and project_id = p_project;
    if not found then raise exception 'Expense not found' using errcode = '22023'; end if;
  end if;
  if p_payment is not null and jsonb_typeof(p_payment) = 'object' then
    insert into bpt_expense_payments (project_id, expense_id, amount, paid_on, paid_by, mode)
    values (p_project, v_id, (p_payment ->> 'amount')::numeric,
            coalesce((p_payment ->> 'paid_on')::date, today_ist()), (p_payment ->> 'paid_by')::uuid,
            nullif(p_payment ->> 'mode', ''));
  end if;
  return v_id;
end $$;
revoke execute on function public.bpt_save_expense(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.bpt_save_expense(uuid, uuid, jsonb, jsonb) to authenticated;

-- ================================================================= bell inbox
-- Written by send-reminders and by business activity; the text is built on the device from
-- kind + vars so it follows the app's language.
create table public.app_notifications (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind ~ '^[a-z_]{1,30}$'),
  vars        jsonb not null default '{}'::jsonb check (jsonb_typeof(vars) = 'object' and octet_length(vars::text) <= 2048),
  url         text not null default '/' check (url ~ '^/[A-Za-z0-9/_?=&#.-]{0,200}$'),
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index app_notifications_user_idx on public.app_notifications (user_id, created_at desc);
alter table public.app_notifications enable row level security;
revoke all on public.app_notifications from anon, authenticated;
grant select, delete on public.app_notifications to authenticated;
grant update (read_at) on public.app_notifications to authenticated;
create policy app_notifications_select on public.app_notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy app_notifications_update on public.app_notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy app_notifications_delete on public.app_notifications for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on public.app_notifications to service_role;
grant usage, select on sequence public.app_notifications_id_seq to service_role;
-- Reminder data the server now reads for users without push (bell only).
grant select on public.user_settings, public.profiles, public.expenses to service_role;

-- Other partners hear about money moving in a shared project.
create function public.bpt_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind not in ('bill_pay_add', 'payment_add') or new.actor is null then
    return null;
  end if;
  insert into app_notifications (user_id, kind, vars, url)
  select x.user_id, 'biz_activity',
         jsonb_build_object('what', new.kind,
                            'project', (select name from bpt_projects where id = new.project_id),
                            'who', (select display_name from bpt_partners
                                     where project_id = new.project_id and user_id = new.actor limit 1))
           || coalesce(new.detail, '{}'::jsonb),
         '/business/' || new.project_id
    from bpt_partners x
   where x.project_id = new.project_id and x.user_id is not null and x.user_id <> new.actor;
  return null;
end $$;
revoke execute on function public.bpt_notify() from public, anon, authenticated;
create trigger bpt_notify after insert on public.bpt_activity
  for each row execute function public.bpt_notify();

-- ================================================================= export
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
