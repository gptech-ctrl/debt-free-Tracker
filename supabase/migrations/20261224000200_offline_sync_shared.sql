-- Offline sync, shared data (spec 2026-12-24, D2-D4): Split and Business saves in one step each.
-- Ids are made on the phone, so a send whose answer was lost can be sent again without making
-- anything twice. p_base is the updated_at the phone last saw: if the row has changed since, the
-- save is refused with errcode PT409 (HTTP 409), message and hint 'changed' ('deleted' when an
-- edited row is gone); null skips the check ("Keep mine"). All run with the caller's rights, so row security and every guard still apply;
-- a group or project the caller isn't in answers 42501, the same as one that doesn't exist.

-- ================================================================= owner rows take a given id
-- The RPCs below set dft.owner_member_id to the id the phone made for the owner's row, and clear
-- it straight after the insert. A plain insert (no setting) gets a new id as before.
create or replace function public.add_group_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.created_by is not null then
    select full_name into v_name from profiles where id = new.created_by;
    insert into split_members (id, group_id, user_id, display_name, role, joined_at)
    values (coalesce(nullif(current_setting('dft.owner_member_id', true), '')::uuid, gen_random_uuid()),
            new.id, new.created_by, coalesce(v_name, 'Owner'), 'owner', now());
  end if;
  return new;
end $$;

create or replace function public.add_bpt_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.created_by is not null then
    select full_name into v_name from profiles where id = new.created_by;
    insert into bpt_partners (id, project_id, user_id, display_name, role, joined_at, last_seen_at)
    values (coalesce(nullif(current_setting('dft.owner_member_id', true), '')::uuid, gen_random_uuid()),
            new.id, new.created_by, coalesce(v_name, 'Owner'), 'owner', now(), now());
  end if;
  return new;
end $$;

-- ================================================================= Split
-- A group and its members (p_members: members to add or update, [{id, display_name,
-- invite_email, invite_phone}]). Only members whose id is in p_removed are removed, so someone
-- another member added meanwhile is never dropped by accident; one with entries can't be (hint
-- member_used) and nothing is saved. Row security decides the rest: only the owner renames the
-- group or removes members (a member's p_removed is ignored); any member adds people and edits
-- placeholders.
create function public.split_save_group(p_id uuid, p_name text, p_owner_member uuid, p_members jsonb, p_base timestamptz,
                                        p_removed uuid[] default '{}')
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v split_groups;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) > 100 then
    raise exception 'Up to 100 members' using errcode = '22023';
  end if;
  -- A new group only when there's no base: an edit never brings back a deleted group.
  if p_base is null then
    perform set_config('dft.owner_member_id', coalesce(p_owner_member::text, ''), true);
    insert into split_groups (id, name) values (p_id, trim(p_name)) on conflict (id) do nothing;
    perform set_config('dft.owner_member_id', '', true);
  end if;
  select * into v from split_groups where id = p_id;
  if not found or not public.is_group_member(p_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v.locked_at is not null then
    raise exception 'This group is view-only.' using errcode = '42501', hint = 'group_locked';
  end if;
  if public.is_group_owner(p_id) then
    -- Locks the row, so two saves queue up; every owner save moves updated_at.
    update split_groups set name = trim(p_name) where id = p_id and (p_base is null or updated_at = p_base);
    if not found then raise exception 'changed' using errcode = 'PT409', hint = 'changed'; end if;
  elsif p_base is not null and v.updated_at is distinct from p_base then
    raise exception 'changed' using errcode = 'PT409', hint = 'changed';
  end if;

  begin
    delete from split_members t where t.group_id = p_id and t.role <> 'owner' and t.id = any(p_removed);
  exception when foreign_key_violation then
    raise exception 'That member has entries.' using errcode = '23503', hint = 'member_used';
  end;
  update split_members t
     set display_name = trim(x.display_name), invite_email = x.invite_email, invite_phone = x.invite_phone
    from jsonb_to_recordset(p_members) as x(id uuid, display_name text, invite_email text, invite_phone text)
   where t.id = x.id and t.group_id = p_id and t.user_id is null
     and (t.display_name, t.invite_email, t.invite_phone)
         is distinct from (trim(x.display_name), nullif(lower(trim(x.invite_email)), ''), x.invite_phone);
  insert into split_members (id, group_id, display_name, invite_email, invite_phone)
  select x.id, p_id, trim(x.display_name), x.invite_email, x.invite_phone
    from jsonb_to_recordset(p_members) as x(id uuid, display_name text, invite_email text, invite_phone text)
   where not exists (select 1 from split_members t where t.id = x.id)
  on conflict (id) do nothing;

  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from split_groups where id = p_id));
end $$;
revoke execute on function public.split_save_group(uuid, text, uuid, jsonb, timestamptz, uuid[]) from public, anon;
grant execute on function public.split_save_group(uuid, text, uuid, jsonb, timestamptz, uuid[]) to authenticated;

-- An expense and a full replace of its shares ([{member_id, value, share_amount}]). Undo after a
-- delete is this again with the old id and no base.
create function public.split_save_expense(p_id uuid, p_group uuid, p_expense jsonb, p_shares jsonb, p_base timestamptz)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  e    split_expenses := jsonb_populate_record(null::split_expenses, p_expense);
  v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_shares) is distinct from 'array' or jsonb_array_length(p_shares) > 100 then
    raise exception 'Up to 100 shares' using errcode = '22023';
  end if;
  if not public.is_group_member(p_group) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select updated_at into v_at from split_expenses where id = p_id and group_id = p_group for update;
  if p_base is not null and v_at is null then
    raise exception 'deleted' using errcode = 'PT409', hint = 'deleted';
  end if;
  if p_base is not null and v_at is distinct from p_base then
    raise exception 'changed' using errcode = 'PT409', hint = 'changed';
  end if;
  if v_at is not null then
    update split_expenses
       set title = e.title, amount = e.amount, paid_by = e.paid_by, spent_on = coalesce(e.spent_on, spent_on),
           category = coalesce(e.category, category), mode = coalesce(e.mode, mode)
     where id = p_id;
  else
    insert into split_expenses (id, group_id, title, amount, paid_by, spent_on, category, mode)
    values (p_id, p_group, e.title, e.amount, e.paid_by, coalesce(e.spent_on, current_date),
            coalesce(e.category, 'other'), coalesce(e.mode, 'equal'))
    on conflict (id) do nothing;
    if not found then
      -- Another tab sent the same new expense at the same moment: it landed once.
      select updated_at into v_at from split_expenses where id = p_id and group_id = p_group;
      if found then return jsonb_build_object('id', p_id, 'updated_at', v_at); end if;
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end if;
  delete from split_expense_shares where expense_id = p_id;
  insert into split_expense_shares (expense_id, member_id, value, share_amount)
  select p_id, x.member_id, x.value, x.share_amount
    from jsonb_to_recordset(p_shares) as x(member_id uuid, value numeric, share_amount numeric);
  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from split_expenses where id = p_id));
end $$;
revoke execute on function public.split_save_expense(uuid, uuid, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.split_save_expense(uuid, uuid, jsonb, jsonb, timestamptz) to authenticated;

-- ================================================================= Business
-- A project and its partners (p_partners: [{id, display_name, invite_email, invite_phone,
-- share_pct, fixed_fee}], the owner's row included for its share). Partners not in the list are
-- removed; one with entries can't be (hint partner_used) and nothing is saved. Owner only.
create function public.bpt_save_project(p_id uuid, p_project jsonb, p_owner_partner uuid, p_partners jsonb, p_base timestamptz)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v bpt_projects;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_partners) is distinct from 'array' or jsonb_array_length(p_partners) > 100 then
    raise exception 'Up to 100 partners' using errcode = '22023';
  end if;
  if p_base is null then
    perform set_config('dft.owner_member_id', coalesce(p_owner_partner::text, ''), true);
    insert into bpt_projects (id, name, description, start_date, end_date, split_mode, rest_mode, is_sample)
    values (p_id, trim(p_project ->> 'name'), nullif(trim(p_project ->> 'description'), ''),
            coalesce(nullif(p_project ->> 'start_date', '')::date, today_ist()), nullif(p_project ->> 'end_date', '')::date,
            coalesce(p_project ->> 'split_mode', 'equal'), coalesce(p_project ->> 'rest_mode', 'equal'),
            coalesce((p_project ->> 'is_sample')::boolean, false))
    on conflict (id) do nothing;
    perform set_config('dft.owner_member_id', '', true);
  end if;
  if not public.is_bpt_owner(p_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into v from bpt_projects where id = p_id for update;
  if v.status = 'closed' then
    raise exception 'This project is closed.' using errcode = '42501', hint = 'project_closed';
  end if;
  if p_base is not null and v.updated_at is distinct from p_base then
    raise exception 'changed' using errcode = 'PT409', hint = 'changed';
  end if;
  update bpt_projects set
    name = trim(p_project ->> 'name'), description = nullif(trim(p_project ->> 'description'), ''),
    start_date = coalesce(nullif(p_project ->> 'start_date', '')::date, start_date),
    end_date = nullif(p_project ->> 'end_date', '')::date,
    split_mode = coalesce(p_project ->> 'split_mode', split_mode), rest_mode = coalesce(p_project ->> 'rest_mode', rest_mode)
  where id = p_id;

  begin
    delete from bpt_partners t where t.project_id = p_id and t.role <> 'owner'
       and not exists (select 1 from jsonb_array_elements(p_partners) m where (m ->> 'id')::uuid = t.id);
  exception when foreign_key_violation then
    raise exception 'That partner has entries.' using errcode = '23503', hint = 'partner_used';
  end;
  update bpt_partners t set share_pct = coalesce(x.share_pct, 0), fixed_fee = coalesce(x.fixed_fee, 0)
    from jsonb_to_recordset(p_partners) as x(id uuid, share_pct numeric, fixed_fee numeric)
   where t.id = x.id and t.project_id = p_id
     and (t.share_pct, t.fixed_fee) is distinct from (coalesce(x.share_pct, 0), coalesce(x.fixed_fee, 0));
  -- Only a placeholder's name and invite change (an invite links an account, rate limited).
  update bpt_partners t
     set display_name = trim(x.display_name), invite_email = x.invite_email, invite_phone = x.invite_phone
    from jsonb_to_recordset(p_partners) as x(id uuid, display_name text, invite_email text, invite_phone text)
   where t.id = x.id and t.project_id = p_id and t.user_id is null
     and (t.display_name, t.invite_email, t.invite_phone)
         is distinct from (trim(x.display_name), nullif(lower(trim(x.invite_email)), ''), x.invite_phone);
  insert into bpt_partners (id, project_id, display_name, invite_email, invite_phone, share_pct, fixed_fee)
  select x.id, p_id, trim(x.display_name), x.invite_email, x.invite_phone, coalesce(x.share_pct, 0), coalesce(x.fixed_fee, 0)
    from jsonb_to_recordset(p_partners)
         as x(id uuid, display_name text, invite_email text, invite_phone text, share_pct numeric, fixed_fee numeric)
   where not exists (select 1 from bpt_partners t where t.id = x.id)
  on conflict (id) do nothing;

  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from bpt_projects where id = p_id));
end $$;
revoke execute on function public.bpt_save_project(uuid, jsonb, uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.bpt_save_project(uuid, jsonb, uuid, jsonb, timestamptz) to authenticated;

-- A new project (p_id) with the same split rule, partners, products and business details as
-- p_from; no money entries. The caller's own share carries over to their owner row.
create function public.bpt_copy_project(p_from uuid, p_id uuid, p_name text, p_owner_partner uuid)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_bpt_member(p_from) then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform set_config('dft.owner_member_id', coalesce(p_owner_partner::text, ''), true);
  insert into bpt_projects (id, name, description, split_mode, rest_mode)
  select p_id, trim(p_name), description, split_mode, rest_mode from bpt_projects where id = p_from
  on conflict (id) do nothing;
  get diagnostics v_n = row_count;
  perform set_config('dft.owner_member_id', '', true);
  if v_n = 1 then
    update bpt_partners o set share_pct = s.share_pct, fixed_fee = s.fixed_fee
      from bpt_partners s
     where o.project_id = p_id and o.role = 'owner' and s.project_id = p_from and s.user_id = auth.uid();
    insert into bpt_partners (project_id, display_name, invite_email, invite_phone, share_pct, fixed_fee)
    select p_id, display_name, invite_email, invite_phone, share_pct, fixed_fee
      from bpt_partners where project_id = p_from and user_id is distinct from auth.uid() order by created_at;
    insert into bpt_products (project_id, name, price, unit_cost, spec, sort)
    select p_id, name, price, unit_cost, spec, sort from bpt_products where project_id = p_from;
    insert into bpt_business (project_id, data) select p_id, data from bpt_business where project_id = p_from;
  elsif not public.is_bpt_owner(p_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from bpt_projects where id = p_id));
end $$;
revoke execute on function public.bpt_copy_project(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.bpt_copy_project(uuid, uuid, text, uuid) to authenticated;

-- Bills and orders gain p_new (p_id is a client id to insert; one that exists already is a
-- no-op, so a repeat send changes nothing) and p_base, and now answer {id, updated_at}. A
-- payment or line may carry its own id. An edit with a base of a row that is gone answers
-- PT409 with hint 'deleted'.
-- Otherwise unchanged from 20261220000100_v2_tabs_bills.sql and 20261218000100_business_tracker.sql.
drop function public.bpt_save_expense(uuid, uuid, jsonb, jsonb);
create function public.bpt_save_expense(p_project uuid, p_id uuid, p_expense jsonb, p_payment jsonb,
                                        p_new boolean default false, p_base timestamptz default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid := p_id;
  v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_bpt_member(p_project) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_id is null or p_new then
    insert into bpt_expenses (id, project_id, title, amount, spent_on, category, is_personal, receipt_path, supplier, due_date)
    values (coalesce(p_id, gen_random_uuid()), p_project, p_expense ->> 'title', (p_expense ->> 'amount')::numeric,
            coalesce((p_expense ->> 'spent_on')::date, today_ist()), coalesce(p_expense ->> 'category', 'other'),
            coalesce((p_expense ->> 'is_personal')::boolean, false), nullif(p_expense ->> 'receipt_path', ''),
            nullif(trim(p_expense ->> 'supplier'), ''), nullif(p_expense ->> 'due_date', '')::date)
    on conflict (id) do nothing
    returning id into v_id;
    if v_id is null then
      select updated_at into v_at from bpt_expenses where id = p_id and project_id = p_project;
      if found then return jsonb_build_object('id', p_id, 'updated_at', v_at); end if;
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
    insert into bpt_expense_payments (id, project_id, expense_id, amount, paid_on, paid_by, mode)
    values (coalesce((p_payment ->> 'id')::uuid, gen_random_uuid()), p_project, v_id, (p_payment ->> 'amount')::numeric,
            coalesce((p_payment ->> 'paid_on')::date, today_ist()), (p_payment ->> 'paid_by')::uuid,
            nullif(p_payment ->> 'mode', ''))
    on conflict (id) do nothing;
  end if;
  return jsonb_build_object('id', v_id, 'updated_at', (select updated_at from bpt_expenses where id = v_id));
end $$;
revoke execute on function public.bpt_save_expense(uuid, uuid, jsonb, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.bpt_save_expense(uuid, uuid, jsonb, jsonb, boolean, timestamptz) to authenticated;

drop function public.bpt_save_order(uuid, uuid, jsonb, jsonb);
create function public.bpt_save_order(p_project uuid, p_id uuid, p_order jsonb, p_lines jsonb,
                                      p_new boolean default false, p_base timestamptz default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid := p_id;
  v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 100 then
    raise exception 'Up to 100 items' using errcode = '22023';
  end if;
  if not public.is_bpt_member(p_project) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_id is null or p_new then
    insert into bpt_orders (id, project_id, customer_name)
    values (coalesce(p_id, gen_random_uuid()), p_project, p_order ->> 'customer_name')
    on conflict (id) do nothing
    returning id into v_id;
    if v_id is null then
      select updated_at into v_at from bpt_orders where id = p_id and project_id = p_project;
      if found then return jsonb_build_object('id', p_id, 'updated_at', v_at); end if;
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  else
    select updated_at into v_at from bpt_orders where id = v_id and project_id = p_project for update;
    if p_base is not null and v_at is null then
      raise exception 'deleted' using errcode = 'PT409', hint = 'deleted';
    end if;
    if p_base is not null and v_at is distinct from p_base then
      raise exception 'changed' using errcode = 'PT409', hint = 'changed';
    end if;
    if not found then raise exception 'Order not found' using errcode = '22023'; end if;
  end if;
  update bpt_orders set
    customer_name    = p_order ->> 'customer_name',
    customer_phone   = nullif(trim(p_order ->> 'customer_phone'), ''),
    customer_email   = nullif(trim(p_order ->> 'customer_email'), ''),
    customer_address = nullif(trim(p_order ->> 'customer_address'), ''),
    order_date       = coalesce((p_order ->> 'order_date')::date, today_ist()),
    delivery_date    = nullif(p_order ->> 'delivery_date', '')::date,
    status           = coalesce(p_order ->> 'status', 'to_make'),
    discount         = coalesce((p_order ->> 'discount')::numeric, 0),
    delivery_charge  = coalesce((p_order ->> 'delivery_charge')::numeric, 0),
    notes            = nullif(trim(p_order ->> 'notes'), '')
  where id = v_id;
  if not found then raise exception 'Order not found' using errcode = '22023'; end if;
  delete from bpt_order_lines where order_id = v_id;
  insert into bpt_order_lines (id, order_id, product_id, name, qty, unit_price, unit_cost, sort)
  select coalesce((l ->> 'id')::uuid, gen_random_uuid()), v_id, (l ->> 'product_id')::uuid, l ->> 'name', (l ->> 'qty')::numeric,
         (l ->> 'unit_price')::numeric, (l ->> 'unit_cost')::numeric, (ord - 1)::int
    from jsonb_array_elements(p_lines) with ordinality as t(l, ord)
  on conflict (id) do nothing;
  return jsonb_build_object('id', v_id, 'updated_at', (select updated_at from bpt_orders where id = v_id));
end $$;
revoke execute on function public.bpt_save_order(uuid, uuid, jsonb, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.bpt_save_order(uuid, uuid, jsonb, jsonb, boolean, timestamptz) to authenticated;

-- Invoices gain p_id: a repeat answers with the invoice (and number) the first send made. The
-- number is still given here, when the invoice syncs.
drop function public.bpt_save_invoice(uuid, uuid, uuid, text, text, boolean, jsonb, uuid);
create function public.bpt_save_invoice(
  p_project uuid, p_order uuid, p_payment uuid, p_kind text, p_number text, p_auto boolean,
  p_data jsonb, p_replaces uuid, p_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_proj    bpt_projects;
  v_old     bpt_invoices;
  v_number  text := nullif(trim(p_number), '');
  v_n       int;
  v_id      uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_bpt_member(p_project) then
    raise exception 'Not a partner in this project.' using errcode = '42501';
  end if;
  select * into v_proj from bpt_projects where id = p_project for update;
  select * into v_old from bpt_invoices where id = p_id and project_id = p_project;
  if v_old.id is not null then return jsonb_build_object('id', v_old.id, 'number', v_old.number); end if;
  if v_proj.status = 'closed' then
    raise exception 'This project is closed.' using errcode = '42501', hint = 'project_closed';
  end if;
  if p_kind not in ('invoice', 'receipt') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  if p_order is not null and public.bpt_order_project(p_order) is distinct from p_project then
    raise exception 'That belongs to another project.' using errcode = '22023';
  end if;
  if p_payment is not null and not exists (select 1 from bpt_payments where id = p_payment and project_id = p_project) then
    raise exception 'That belongs to another project.' using errcode = '22023';
  end if;
  if p_replaces is not null then
    select * into v_old from bpt_invoices where id = p_replaces and project_id = p_project and replaced_by is null;
    if v_old.id is null then raise exception 'That invoice was already replaced.' using errcode = '22023'; end if;
    v_number := v_old.number;
  elsif p_auto then
    -- Skip numbers someone typed by hand, so auto numbering never gets stuck.
    v_n := case when p_kind = 'invoice' then v_proj.next_invoice else v_proj.next_receipt end;
    loop
      v_number := format('%s-%s-%s', case when p_kind = 'invoice' then 'INV' else 'RCPT' end,
        extract(year from v_proj.start_date)::int, lpad(v_n::text, 3, '0'));
      exit when not exists (
        select 1 from bpt_invoices where project_id = p_project and number = v_number and replaced_by is null);
      v_n := v_n + 1;
    end loop;
    if p_kind = 'invoice' then
      update bpt_projects set next_invoice = v_n + 1 where id = p_project;
    else
      update bpt_projects set next_receipt = v_n + 1 where id = p_project;
    end if;
  end if;
  if v_number is not null and p_replaces is null and exists (
      select 1 from bpt_invoices where project_id = p_project and number = v_number and replaced_by is null) then
    raise exception 'That number is already used.' using errcode = '23505', hint = 'number_taken';
  end if;
  if p_replaces is not null then
    -- Free the number before the new version takes it.
    update bpt_invoices set replaced_by = p_replaces where id = p_replaces;
  end if;
  insert into bpt_invoices (id, project_id, order_id, payment_id, kind, number, data)
  values (coalesce(p_id, gen_random_uuid()), p_project, p_order, p_payment, p_kind, v_number,
          jsonb_set(p_data, '{number}', coalesce(to_jsonb(v_number), 'null'::jsonb)))
  returning id into v_id;
  if p_replaces is not null then
    update bpt_invoices set replaced_by = v_id where id = p_replaces;
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
revoke execute on function public.bpt_save_invoice(uuid, uuid, uuid, text, text, boolean, jsonb, uuid, uuid) from public, anon;
grant execute on function public.bpt_save_invoice(uuid, uuid, uuid, text, text, boolean, jsonb, uuid, uuid) to authenticated;
