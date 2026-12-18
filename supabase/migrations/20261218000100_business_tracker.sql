-- Business tracker (18 Dec 2026): small businesses run with partners.
-- Spec: docs/superpowers/specs/2026-12-18-business-tracker-design.md (§4).
--
-- Sharing works like split groups: the creator is the owner partner; other partners are
-- placeholders until an account with the invited email exists (linked at once, or at sign-up).
-- Members read and write the project's money records; only the owner changes the project,
-- partners and shares. A closed project is read-only for clients.

-- ================================================================= tables
create table public.bpt_projects (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) between 1 and 80),
  description   text check (description is null or char_length(description) <= 500),
  start_date    date not null default today_ist() check (start_date between date '2000-01-01' and date '2100-01-01'),
  end_date      date check (end_date is null or end_date between date '2000-01-01' and date '2100-01-01'),
  status        text not null default 'active' check (status in ('active', 'closed')),
  split_mode    text not null default 'equal' check (split_mode in ('equal', 'percent', 'fixed')),
  rest_mode     text not null default 'equal' check (rest_mode in ('equal', 'percent')),
  currency      text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  next_invoice  int not null default 1 check (next_invoice between 1 and 999999),
  next_receipt  int not null default 1 check (next_receipt between 1 and 999999),
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  is_sample     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.bpt_partners (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.bpt_projects (id) on delete cascade,
  user_id       uuid references public.profiles (id) on delete set null,
  display_name  text not null check (length(trim(display_name)) between 1 and 80),
  invite_email  text check (invite_email is null or invite_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  role          text not null default 'partner' check (role in ('owner', 'partner')),
  share_pct     numeric(5,2) not null default 0 check (share_pct between 0 and 100),
  fixed_fee     numeric(14,2) not null default 0 check (fixed_fee >= 0 and fixed_fee < 10000000000),
  joined_at     timestamptz,
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (project_id, user_id)
);
create index bpt_partners_user_idx on public.bpt_partners (user_id);
create index bpt_partners_invite_idx on public.bpt_partners (lower(invite_email)) where user_id is null;

create table public.bpt_products (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.bpt_projects (id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 80),
  price       numeric(14,2) not null check (price >= 0 and price < 10000000000),
  unit_cost   numeric(14,2) check (unit_cost is null or (unit_cost >= 0 and unit_cost < 10000000000)),
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index bpt_products_project_idx on public.bpt_products (project_id);

create table public.bpt_expenses (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.bpt_projects (id) on delete cascade,
  title         text not null check (length(trim(title)) between 1 and 120),
  amount        numeric(14,2) not null check (amount > 0 and amount < 10000000000),
  spent_on      date not null default today_ist() check (spent_on between date '2000-01-01' and date '2100-01-01'),
  category      text not null default 'other'
                  check (category in ('materials', 'packing', 'printing', 'delivery', 'marketing', 'other')),
  paid_by       uuid not null references public.bpt_partners (id) on delete restrict,
  mode          text check (mode is null or mode in ('upi', 'cash', 'bank', 'card')),
  is_personal   boolean not null default false,
  receipt_path  text check (receipt_path is null or receipt_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$'),
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index bpt_expenses_project_idx on public.bpt_expenses (project_id);

create table public.bpt_orders (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references public.bpt_projects (id) on delete cascade,
  customer_name     text not null check (length(trim(customer_name)) between 1 and 80),
  customer_phone    text check (customer_phone is null or char_length(customer_phone) <= 20),
  customer_email    text check (customer_email is null or char_length(customer_email) <= 120),
  customer_address  text check (customer_address is null or char_length(customer_address) <= 300),
  order_date        date not null default today_ist() check (order_date between date '2000-01-01' and date '2100-01-01'),
  delivery_date     date check (delivery_date is null or delivery_date between date '2000-01-01' and date '2100-01-01'),
  status            text not null default 'to_make' check (status in ('to_make', 'ready', 'delivered', 'cancelled')),
  discount          numeric(14,2) not null default 0 check (discount >= 0 and discount < 10000000000),
  delivery_charge   numeric(14,2) not null default 0 check (delivery_charge >= 0 and delivery_charge < 10000000000),
  notes             text check (notes is null or char_length(notes) <= 500),
  created_by        uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index bpt_orders_project_idx on public.bpt_orders (project_id);

create table public.bpt_order_lines (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.bpt_orders (id) on delete cascade,
  product_id  uuid references public.bpt_products (id) on delete set null,
  name        text not null check (length(trim(name)) between 1 and 80),
  qty         numeric(10,2) not null check (qty > 0 and qty < 100000000),
  unit_price  numeric(14,2) not null check (unit_price >= 0 and unit_price < 10000000000),
  unit_cost   numeric(14,2) check (unit_cost is null or (unit_cost >= 0 and unit_cost < 10000000000)),
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index bpt_order_lines_order_idx on public.bpt_order_lines (order_id);

create table public.bpt_payments (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.bpt_projects (id) on delete cascade,
  order_id     uuid not null references public.bpt_orders (id) on delete cascade,
  amount       numeric(14,2) not null check (amount > 0 and amount < 10000000000),
  paid_on      date not null default today_ist() check (paid_on between date '2000-01-01' and date '2100-01-01'),
  received_by  uuid not null references public.bpt_partners (id) on delete restrict,
  mode         text check (mode is null or mode in ('upi', 'cash', 'bank', 'card')),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index bpt_payments_project_idx on public.bpt_payments (project_id);

create table public.bpt_payouts (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.bpt_projects (id) on delete cascade,
  from_partner  uuid not null references public.bpt_partners (id) on delete restrict,
  to_partner    uuid not null references public.bpt_partners (id) on delete restrict,
  amount        numeric(14,2) not null check (amount > 0 and amount < 10000000000),
  paid_on       date not null default today_ist() check (paid_on between date '2000-01-01' and date '2100-01-01'),
  mode          text check (mode is null or mode in ('upi', 'cash', 'bank', 'card')),
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (from_partner <> to_partner)
);
create index bpt_payouts_project_idx on public.bpt_payouts (project_id);

-- Saved invoices and receipts: an immutable snapshot of everything printed (no costs).
create table public.bpt_invoices (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.bpt_projects (id) on delete cascade,
  order_id     uuid references public.bpt_orders (id) on delete set null,
  payment_id   uuid references public.bpt_payments (id) on delete set null,
  kind         text not null check (kind in ('invoice', 'receipt')),
  number       text check (number is null or length(trim(number)) between 1 and 40),
  replaced_by  uuid references public.bpt_invoices (id) on delete set null,
  data         jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1572864),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index bpt_invoices_number_idx on public.bpt_invoices (project_id, number)
  where number is not null and replaced_by is null;
create index bpt_invoices_order_idx on public.bpt_invoices (order_id);

-- The project's business details printed on invoices (shared by all partners).
create table public.bpt_business (
  project_id  uuid primary key references public.bpt_projects (id) on delete cascade,
  data        jsonb not null default '{}'::jsonb
                check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1048576),
  updated_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- What partners did, for the "new" dot and the activity list. Written by triggers only.
create table public.bpt_activity (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.bpt_projects (id) on delete cascade,
  actor       uuid references public.profiles (id) on delete set null,
  kind        text not null check (kind ~ '^[a-z_]{1,30}$'),
  detail      jsonb not null default '{}'::jsonb check (octet_length(detail::text) <= 2048),
  created_at  timestamptz not null default now()
);
create index bpt_activity_project_idx on public.bpt_activity (project_id, created_at desc);

-- One-off income (e.g. a business profit share), counted in the monthly report.
create table public.incomes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  amount          numeric(14,2) not null check (amount > 0 and amount < 10000000000),
  received_on     date not null default today_ist() check (received_on between date '2000-01-01' and today_ist() + 1),
  source          text not null check (length(trim(source)) between 1 and 80),
  bpt_project_id  uuid references public.bpt_projects (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, bpt_project_id)
);
create index incomes_user_idx on public.incomes (user_id, received_on);

do $$
declare t text;
begin
  foreach t in array array['bpt_projects','bpt_partners','bpt_products','bpt_expenses','bpt_orders',
                           'bpt_order_lines','bpt_payments','bpt_payouts','bpt_invoices','bpt_business','incomes'] loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
  end loop;
  foreach t in array array['bpt_projects','bpt_partners','bpt_products','bpt_expenses','bpt_orders',
                           'bpt_order_lines','bpt_payments','bpt_payouts','bpt_invoices','bpt_business',
                           'bpt_activity','incomes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
  end loop;
end $$;

-- ================================================================= helpers
create function public.is_bpt_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from bpt_partners where project_id = p and user_id = auth.uid());
$$;

create function public.is_bpt_owner(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from bpt_partners where project_id = p and user_id = auth.uid() and role = 'owner');
$$;

create function public.bpt_order_project(o uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select project_id from bpt_orders where id = o;
$$;

-- Storage folder names are project ids; anything else is not a member's folder.
create function public.bpt_folder_member(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and public.is_bpt_member(folder::uuid);
$$;

-- ================================================================= triggers
-- Projects: the creator is forced; counters are not client-editable.
create function public.guard_bpt_project() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_client_role() then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid(); new.next_invoice := 1; new.next_receipt := 1;
    else
      new.created_by := old.created_by; new.next_invoice := old.next_invoice; new.next_receipt := old.next_receipt;
    end if;
  end if;
  return new;
end $$;
create trigger guard_bpt_project before insert or update on public.bpt_projects
  for each row execute function public.guard_bpt_project();

-- The creator becomes the owner partner.
create function public.add_bpt_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.created_by is not null then
    select full_name into v_name from profiles where id = new.created_by;
    insert into bpt_partners (project_id, user_id, display_name, role, joined_at, last_seen_at)
    values (new.id, new.created_by, coalesce(v_name, 'Owner'), 'owner', now(), now());
  end if;
  return new;
end $$;
create trigger add_bpt_owner after insert on public.bpt_projects
  for each row execute function public.add_bpt_owner();

-- Partners: clients add placeholders only and can't change who a partner is.
create function public.guard_bpt_partner() returns trigger
language plpgsql set search_path = public as $$
begin
  new.invite_email := nullif(lower(trim(new.invite_email)), '');
  if public.is_client_role() then
    if tg_op = 'INSERT' then
      new.user_id := null; new.role := 'partner'; new.joined_at := null; new.last_seen_at := null;
    else
      new.user_id := old.user_id; new.role := old.role; new.project_id := old.project_id;
      new.joined_at := old.joined_at; new.last_seen_at := old.last_seen_at;
    end if;
  end if;
  return new;
end $$;

-- Invites link existing accounts by email only (phones aren't verified), rate limited.
create function public.link_bpt_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and new.invite_email is not null then
    if auth.uid() is not null then
      perform enforce_rate_limit('bpt_invite:user', auth.uid()::text, 30, interval '1 hour');
    end if;
    select p.id, p.full_name into v_uid, v_name from profiles p
     where p.email = new.invite_email
       and not exists (select 1 from bpt_partners x
                        where x.project_id = new.project_id and x.user_id = p.id and x.id <> new.id)
     limit 1;
    if v_uid is not null then
      new.user_id := v_uid; new.display_name := v_name; new.joined_at := now();
    end if;
  end if;
  return new;
end $$;

-- When the owner's account is deleted, the earliest joined partner becomes owner.
create function public.reassign_bpt_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and old.user_id is not null and new.user_id is null then
    new.role := 'partner';
    update bpt_partners set role = 'owner'
     where id = (select id from bpt_partners
                  where project_id = new.project_id and user_id is not null and id <> new.id
                  order by joined_at nulls last, created_at limit 1);
  end if;
  return new;
end $$;

create trigger bpt_partner_10_guard before insert or update on public.bpt_partners
  for each row execute function public.guard_bpt_partner();
create trigger bpt_partner_20_link before insert or update of invite_email on public.bpt_partners
  for each row execute function public.link_bpt_invite();
create trigger bpt_partner_30_reassign before update of user_id on public.bpt_partners
  for each row execute function public.reassign_bpt_owner();

-- Child rows: closed projects are read-only for clients, and references stay inside the project.
create function public.guard_bpt_child() returns trigger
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
    if not exists (select 1 from bpt_partners where id = new.paid_by and project_id = v_proj) then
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

do $$
declare t text;
begin
  foreach t in array array['bpt_partners','bpt_products','bpt_expenses','bpt_orders','bpt_order_lines',
                           'bpt_payments','bpt_payouts','bpt_invoices','bpt_business'] loop
    execute format('create trigger bpt_05_child before insert or update or delete on public.%I
                    for each row execute function public.guard_bpt_child()', t);
  end loop;
end $$;

-- Activity: one line per change, newest 200 kept per project.
create function public.bpt_log() returns trigger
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

do $$
declare t text;
begin
  foreach t in array array['bpt_expenses','bpt_orders','bpt_payments','bpt_payouts','bpt_partners','bpt_invoices'] loop
    execute format('create trigger bpt_90_log after insert or update or delete on public.%I
                    for each row execute function public.bpt_log()', t);
  end loop;
end $$;
-- bpt_projects has no project_id column: log status changes through a small wrapper.
create function public.bpt_log_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.status is distinct from old.status then
    insert into bpt_activity (project_id, actor, kind, detail)
    values (new.id, auth.uid(), 'project_' || new.status, '{}'::jsonb);
  end if;
  return null;
end $$;
create trigger bpt_90_log after update of status on public.bpt_projects
  for each row execute function public.bpt_log_project();

-- ================================================================= row level security
create policy bpt_projects_select on public.bpt_projects for select to authenticated
  using (public.is_bpt_member(id) or created_by = (select auth.uid()));
create policy bpt_projects_insert on public.bpt_projects for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy bpt_projects_update on public.bpt_projects for update to authenticated
  using (public.is_bpt_owner(id)) with check (public.is_bpt_owner(id));
create policy bpt_projects_delete on public.bpt_projects for delete to authenticated
  using (public.is_bpt_owner(id));

create policy bpt_partners_select on public.bpt_partners for select to authenticated
  using (public.is_bpt_member(project_id));
create policy bpt_partners_insert on public.bpt_partners for insert to authenticated
  with check (public.is_bpt_owner(project_id));
create policy bpt_partners_update on public.bpt_partners for update to authenticated
  using (public.is_bpt_owner(project_id)) with check (public.is_bpt_owner(project_id));
create policy bpt_partners_delete on public.bpt_partners for delete to authenticated
  using (public.is_bpt_owner(project_id) and role <> 'owner');

do $$
declare t text;
begin
  foreach t in array array['bpt_products','bpt_expenses','bpt_orders','bpt_payments','bpt_payouts','bpt_business'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to authenticated using (public.is_bpt_member(project_id));
      create policy %1$s_insert on public.%1$I for insert to authenticated with check (public.is_bpt_member(project_id));
      create policy %1$s_update on public.%1$I for update to authenticated
        using (public.is_bpt_member(project_id)) with check (public.is_bpt_member(project_id));
      create policy %1$s_delete on public.%1$I for delete to authenticated using (public.is_bpt_member(project_id));
    $f$, t);
  end loop;
end $$;

create policy bpt_order_lines_select on public.bpt_order_lines for select to authenticated
  using (public.is_bpt_member(public.bpt_order_project(order_id)));
create policy bpt_order_lines_insert on public.bpt_order_lines for insert to authenticated
  with check (public.is_bpt_member(public.bpt_order_project(order_id)));
create policy bpt_order_lines_update on public.bpt_order_lines for update to authenticated
  using (public.is_bpt_member(public.bpt_order_project(order_id)))
  with check (public.is_bpt_member(public.bpt_order_project(order_id)));
create policy bpt_order_lines_delete on public.bpt_order_lines for delete to authenticated
  using (public.is_bpt_member(public.bpt_order_project(order_id)));

-- Invoices: no client updates (snapshots never change); only the owner deletes.
create policy bpt_invoices_select on public.bpt_invoices for select to authenticated
  using (public.is_bpt_member(project_id));
create policy bpt_invoices_insert on public.bpt_invoices for insert to authenticated
  with check (public.is_bpt_member(project_id) and replaced_by is null);
create policy bpt_invoices_delete on public.bpt_invoices for delete to authenticated
  using (public.is_bpt_owner(project_id));

create policy bpt_activity_select on public.bpt_activity for select to authenticated
  using (public.is_bpt_member(project_id));

create policy incomes_select on public.incomes for select to authenticated
  using (user_id = (select auth.uid()));
create policy incomes_insert on public.incomes for insert to authenticated
  with check (user_id = (select auth.uid())
              and (bpt_project_id is null or public.is_bpt_member(bpt_project_id)));
create policy incomes_update on public.incomes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and (bpt_project_id is null or public.is_bpt_member(bpt_project_id)));
create policy incomes_delete on public.incomes for delete to authenticated
  using (user_id = (select auth.uid()));

-- ================================================================= RPCs
-- Opening a project marks its activity as seen (only the caller's own partner row).
create function public.bpt_mark_seen(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  update bpt_partners set last_seen_at = now()
   where project_id = p_project and user_id = auth.uid();
end $$;
revoke execute on function public.bpt_mark_seen(uuid) from public, anon;
grant execute on function public.bpt_mark_seen(uuid) to authenticated;

-- Save an invoice or receipt. p_auto takes the next INV-/RCPT- number; a typed number must be
-- unused; p_replaces makes a new version that keeps that invoice's number.
create function public.bpt_save_invoice(
  p_project uuid, p_order uuid, p_payment uuid, p_kind text, p_number text, p_auto boolean,
  p_data jsonb, p_replaces uuid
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
  insert into bpt_invoices (project_id, order_id, payment_id, kind, number, data)
  values (p_project, p_order, p_payment, p_kind, v_number, jsonb_set(p_data, '{number}', coalesce(to_jsonb(v_number), 'null'::jsonb)))
  returning id into v_id;
  if p_replaces is not null then
    update bpt_invoices set replaced_by = v_id where id = p_replaces;
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number);
end $$;
revoke execute on function public.bpt_save_invoice(uuid, uuid, uuid, text, text, boolean, jsonb, uuid) from public, anon;
grant execute on function public.bpt_save_invoice(uuid, uuid, uuid, text, text, boolean, jsonb, uuid) to authenticated;

-- Save an order and its items in one transaction, so a failed or doubled save can never leave an
-- order with no items or with every item twice. Runs with the caller's rights: RLS, the closed
-- lock and the guards all still apply. The order row is locked first, so two saves queue up.
create function public.bpt_save_order(p_project uuid, p_id uuid, p_order jsonb, p_lines jsonb)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid := p_id;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 100 then
    raise exception 'Up to 100 items' using errcode = '22023';
  end if;
  if v_id is null then
    insert into bpt_orders (project_id, customer_name) values (p_project, p_order ->> 'customer_name')
    returning id into v_id;
  else
    perform 1 from bpt_orders where id = v_id and project_id = p_project for update;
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
  insert into bpt_order_lines (order_id, product_id, name, qty, unit_price, unit_cost, sort)
  select v_id, (l ->> 'product_id')::uuid, l ->> 'name', (l ->> 'qty')::numeric,
         (l ->> 'unit_price')::numeric, (l ->> 'unit_cost')::numeric, (ord - 1)::int
    from jsonb_array_elements(p_lines) with ordinality as t(l, ord);
  return v_id;
end $$;
revoke execute on function public.bpt_save_order(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.bpt_save_order(uuid, uuid, jsonb, jsonb) to authenticated;

-- ================================================================= sign-up links invites
-- Same function as 20261216000100_salary_jars.sql, plus the business invite step.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta    jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name  text := nullif(trim(meta ->> 'full_name'), '');
  v_phone text := nullif(normalize_phone(meta ->> 'phone'), '');
  v_dob   date := nullif(meta ->> 'dob', '')::date;
  v_inc   numeric := nullif(meta ->> 'annual_income', '')::numeric;
  v_lang  text := case when meta ->> 'lang' = 'ml' then 'ml' else 'en' end;
  v_email text := lower(new.email);
  v_demo  boolean := coalesce((coalesce(new.raw_app_meta_data, '{}'::jsonb) ->> 'is_demo')::boolean, false);
  v_age   int;
begin
  if v_name is null then v_name := split_part(v_email, '@', 1); end if;
  if v_dob is null then
    raise exception 'Date of birth is required' using errcode = '23502';
  end if;
  if v_phone is not null and exists (select 1 from profiles where phone = v_phone) then
    raise exception 'An account with this mobile number already exists.' using errcode = '23505', hint = 'phone_taken';
  end if;
  v_age := extract(year from age(today_ist(), v_dob))::int;

  insert into profiles (id, full_name, email, phone, dob, annual_income, lang, role, is_demo)
  values (
    new.id, v_name, v_email, v_phone, v_dob, v_inc, v_lang,
    case when new.email_confirmed_at is not null
              and exists (select 1 from admin_allowlist where email = v_email)
         then 'admin'::user_role else 'user'::user_role end,
    v_demo
  );

  -- Settings: budget income = annual ÷ 12, retirement "your age" = age (§10.1 step 5).
  insert into user_settings (user_id, budget, retirement, npv)
  values (
    new.id,
    jsonb_build_object(
      'income', round(coalesce(v_inc, 0) / 12),
      'preset', 'jars',
      'custom', jsonb_build_object('ess', 50, 'fun', 5, 'debt', 20, 'goals', 10, 'inv', 15),
      'housing', null,
      'essentials', 0,
      'emergency', 0,
      'invested_now', 0,
      'real_return', 5,
      'withdrawal_rate', 4),
    jsonb_build_object(
      'age', v_age, 'ret_age', greatest(60, v_age), 'life', greatest(85, v_age + 1), 'exp', 45000,
      'infl', 6, 'pre', 10, 'post', 7, 'step', 10, 'other', 0, 'use_inv', true),
    jsonb_build_object('rate', 10, 'round', true, 'options', '[]'::jsonb)
  );

  -- Link split invites waiting for this email.
  update split_members m
     set user_id = new.id, display_name = v_name, joined_at = now()
   where m.user_id is null
     and lower(m.invite_email) = v_email
     and not exists (select 1 from split_members x where x.group_id = m.group_id and x.user_id = new.id);
  -- Link business partner invites waiting for this email.
  update bpt_partners m
     set user_id = new.id, display_name = v_name, joined_at = now()
   where m.user_id is null
     and m.invite_email = v_email
     and not exists (select 1 from bpt_partners x where x.project_id = m.project_id and x.user_id = new.id);
  return new;
end $$;

-- ================================================================= export, usage, flags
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

create or replace function public.log_screen(p_screen text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_screen not in ('home','debts','plan','breakdown','cards','invest','goals','retire','compare',
                      'budget','split','calendar','profile','password','emi','prepay','data','reminders',
                      'business') then
    raise exception 'Unknown screen' using errcode = '22023';
  end if;
  insert into usage_daily as u (user_id, screen, day, count)
  values (uid, p_screen, today_ist(), 1)
  on conflict (user_id, screen, day) do update set count = u.count + 1;
  update profiles set last_active_at = now() where id = uid;
end $$;

update public.app_config
   set value = value || jsonb_build_object('business', true)
 where key = 'features' and not (value ? 'business');

-- ================================================================= realtime + storage
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.bpt_projects, public.bpt_partners, public.bpt_products, public.bpt_expenses,
      public.bpt_orders, public.bpt_order_lines, public.bpt_payments, public.bpt_payouts,
      public.bpt_invoices, public.bpt_business, public.bpt_activity;
  end if;
end $$;

-- Expense receipts: private bucket, one folder per project, members only (signed URLs to view).
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('bpt-receipts', 'bpt-receipts', false, 2097152,
            array['image/jpeg','image/png','image/webp','application/pdf'])
    on conflict (id) do nothing;
    create policy bpt_receipts_read on storage.objects for select to authenticated
      using (bucket_id = 'bpt-receipts' and public.bpt_folder_member((storage.foldername(name))[1]));
    create policy bpt_receipts_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'bpt-receipts' and public.bpt_folder_member((storage.foldername(name))[1]));
    create policy bpt_receipts_delete on storage.objects for delete to authenticated
      using (bucket_id = 'bpt-receipts' and public.bpt_folder_member((storage.foldername(name))[1]));
  end if;
end $$;
