-- Statements (stage 3): a GST switch per project, the order and GST of an expense, two more
-- categories, and partner capital and drawings. Capital never changes who owes whom.

alter table public.bpt_projects add column gst_on boolean not null default false;

alter table public.bpt_expenses
  add column order_id uuid references public.bpt_orders (id) on delete set null,
  add column gst numeric(12,2),
  add constraint bpt_expenses_gst_check check (gst >= 0 and gst <= amount),
  drop constraint bpt_expenses_category_check,
  add constraint bpt_expenses_category_check check (category in
    ('materials', 'packing', 'printing', 'delivery', 'marketing', 'commission', 'platform', 'other'));
create index bpt_expenses_order_idx on public.bpt_expenses (order_id);

-- Deleting an order unlinks its expenses. That is not an edit of them: their version stays, so
-- a change to one still waiting on the same phone is not read as a clash. Runs after set_updated_at.
create function public.keep_version_on_order_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.bpt_order_project(old.order_id) is null then new.updated_at := old.updated_at; end if;
  return new;
end $$;
create trigger set_updated_at_order_gone before update on public.bpt_expenses
  for each row when (old.order_id is not null and new.order_id is null)
  execute function public.keep_version_on_order_delete();

create table public.bpt_capital (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.bpt_projects (id) on delete cascade,
  partner_id  uuid not null references public.bpt_partners (id) on delete restrict,
  kind        text not null check (kind in ('capital', 'drawing')),
  amount      numeric(14,2) not null check (amount > 0 and amount < 10000000000),
  entry_date  date not null default today_ist() check (entry_date between date '2000-01-01' and date '2100-01-01'),
  mode        text check (mode is null or mode in ('upi', 'cash', 'bank', 'card')),
  note        text check (note is null or length(note) <= 120),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index bpt_capital_project_idx on public.bpt_capital (project_id);

alter table public.bpt_capital enable row level security;
revoke all on public.bpt_capital from anon;
grant select, insert, update, delete on public.bpt_capital to authenticated;
revoke truncate, references, trigger on public.bpt_capital from authenticated;
create policy bpt_capital_select on public.bpt_capital for select to authenticated using (public.is_bpt_member(project_id));
create policy bpt_capital_insert on public.bpt_capital for insert to authenticated with check (public.is_bpt_member(project_id));
create policy bpt_capital_update on public.bpt_capital for update to authenticated
  using (public.is_bpt_member(project_id)) with check (public.is_bpt_member(project_id));
create policy bpt_capital_delete on public.bpt_capital for delete to authenticated using (public.is_bpt_member(project_id));

create trigger set_updated_at before update on public.bpt_capital
  for each row execute function public.set_updated_at();
create trigger bpt_05_child before insert or update or delete on public.bpt_capital
  for each row execute function public.guard_bpt_child();
create trigger bpt_90_log after insert or update or delete on public.bpt_capital
  for each row execute function public.bpt_log();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.bpt_capital;
  end if;
end $$;

-- The functions below are their latest versions plus the lines for the new columns and table.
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
    if new.order_id is not null and public.bpt_order_project(new.order_id) is distinct from v_proj then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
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
  elsif tg_table_name = 'bpt_capital' then
    if not exists (select 1 from bpt_partners where id = new.partner_id and project_id = v_proj) then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
  elsif tg_table_name = 'bpt_payouts' then
    if (select count(*) from bpt_partners where project_id = v_proj and id in (new.from_partner, new.to_partner)) <> 2 then
      raise exception 'That belongs to another project.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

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
    when 'bpt_capital' then
      v_kind := 'capital_' || v_verb;
      v_det := jsonb_build_object('amount', r.amount, 'kind', r.kind,
                                  'name', (select display_name from bpt_partners where id = r.partner_id));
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

create or replace function public.clear_bpt_project() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from bpt_expense_payments where project_id = old.id;
  delete from bpt_payouts where project_id = old.id;
  delete from bpt_capital where project_id = old.id;
  delete from bpt_payments where project_id = old.id;
  delete from bpt_expenses where project_id = old.id;
  return old;
end $$;

create or replace function public.bpt_save_expense(p_project uuid, p_id uuid, p_expense jsonb, p_payment jsonb,
                                                   p_new boolean default false, p_base timestamptz default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_id   uuid := p_id;
  v_at   timestamptz;
  v_pay  boolean := p_payment is not null and jsonb_typeof(p_payment) = 'object';
  v_pid  uuid;
  v_pexp uuid;
  v_pold numeric;
  v_pat  timestamptz;
  v_pbase timestamptz;
  v_done boolean := false;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_bpt_member(p_project) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_pay then
    v_pid := (p_payment ->> 'id')::uuid;
    if v_pid is not null then
      select expense_id, amount, updated_at into v_pexp, v_pold, v_pat
        from bpt_expense_payments where id = v_pid for update;
      if v_pexp is not null and v_pexp is distinct from p_id then
        raise exception 'That payment is on another bill' using errcode = '22023';
      end if;
      v_pbase := nullif(p_payment ->> 'base', '')::timestamptz;
      if v_pbase is not null and v_pat is distinct from v_pbase then
        raise exception 'changed' using errcode = 'PT409', hint = 'changed';
      end if;
    end if;
  end if;
  if v_id is null or p_new then
    insert into bpt_expenses (id, project_id, title, amount, spent_on, category, is_personal, receipt_path, supplier, due_date, note,
                              order_id, gst)
    values (coalesce(p_id, gen_random_uuid()), p_project, p_expense ->> 'title', (p_expense ->> 'amount')::numeric,
            coalesce((p_expense ->> 'spent_on')::date, today_ist()), coalesce(p_expense ->> 'category', 'other'),
            coalesce((p_expense ->> 'is_personal')::boolean, false), nullif(p_expense ->> 'receipt_path', ''),
            nullif(trim(p_expense ->> 'supplier'), ''), nullif(p_expense ->> 'due_date', '')::date,
            nullif(trim(p_expense ->> 'note'), ''),
            -- An order deleted while this waited on a phone: saved without it. Another's is refused.
            case when public.bpt_order_project(nullif(p_expense ->> 'order_id', '')::uuid) is not null
                 then (p_expense ->> 'order_id')::uuid end,
            nullif(p_expense ->> 'gst', '')::numeric)
    on conflict (id) do nothing
    returning id into v_id;
    if v_id is null then
      select updated_at into v_at from bpt_expenses where id = p_id and project_id = p_project;
      if found then
        return jsonb_build_object('id', p_id, 'updated_at', v_at, 'pay_updated_at',
                                  (select updated_at from bpt_expense_payments where id = v_pid and expense_id = p_id));
      end if;
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  else
    select updated_at into v_at from bpt_expenses where id = v_id and project_id = p_project for update;
    if p_base is not null and v_at is null then
      raise exception 'deleted' using errcode = 'PT409', hint = 'deleted';
    end if;
    if p_base is not null and v_at is distinct from p_base then
      raise exception 'changed' using errcode = 'PT409', hint = 'changed';
    end if;
    -- The bill's own payment going down goes first, so the bill never sits below what is paid.
    if v_pexp is not null and (p_payment ->> 'amount')::numeric < v_pold then
      update bpt_expense_payments set amount = (p_payment ->> 'amount')::numeric,
             paid_on = coalesce((p_payment ->> 'paid_on')::date, paid_on),
             paid_by = coalesce((p_payment ->> 'paid_by')::uuid, paid_by), mode = nullif(p_payment ->> 'mode', '')
       where id = v_pid;
      v_done := true;
    end if;
    update bpt_expenses set
      title = p_expense ->> 'title', amount = (p_expense ->> 'amount')::numeric,
      spent_on = coalesce((p_expense ->> 'spent_on')::date, spent_on), category = coalesce(p_expense ->> 'category', category),
      is_personal = coalesce((p_expense ->> 'is_personal')::boolean, is_personal),
      receipt_path = nullif(p_expense ->> 'receipt_path', ''),
      supplier = nullif(trim(p_expense ->> 'supplier'), ''), due_date = nullif(p_expense ->> 'due_date', '')::date,
      note = case when p_expense ? 'note' then nullif(trim(p_expense ->> 'note'), '') else note end,
      -- An older app sends neither: they stay, and GST never ends up above the amount.
      order_id = case when not p_expense ? 'order_id' then order_id
                      when public.bpt_order_project(nullif(p_expense ->> 'order_id', '')::uuid) is not null
                      then (p_expense ->> 'order_id')::uuid end,
      gst = case when p_expense ? 'gst' then nullif(p_expense ->> 'gst', '')::numeric
                 when gst is null then null else least(gst, (p_expense ->> 'amount')::numeric) end
    where id = v_id and project_id = p_project;
    if not found then raise exception 'Expense not found' using errcode = '22023'; end if;
  end if;
  if v_pexp is not null then
    if not v_done then
      update bpt_expense_payments set amount = (p_payment ->> 'amount')::numeric,
             paid_on = coalesce((p_payment ->> 'paid_on')::date, paid_on),
             paid_by = coalesce((p_payment ->> 'paid_by')::uuid, paid_by), mode = nullif(p_payment ->> 'mode', '')
       where id = v_pid;
    end if;
  elsif v_pay then
    insert into bpt_expense_payments (id, project_id, expense_id, amount, paid_on, paid_by, mode)
    values (coalesce(v_pid, gen_random_uuid()), p_project, v_id, (p_payment ->> 'amount')::numeric,
            coalesce((p_payment ->> 'paid_on')::date, today_ist()), (p_payment ->> 'paid_by')::uuid,
            nullif(p_payment ->> 'mode', ''))
    on conflict (id) do nothing;
  end if;
  return jsonb_build_object('id', v_id, 'updated_at', (select updated_at from bpt_expenses where id = v_id),
                            'pay_updated_at', (select updated_at from bpt_expense_payments where id = v_pid and expense_id = v_id));
end $$;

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
