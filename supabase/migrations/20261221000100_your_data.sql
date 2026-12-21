-- More › Your data (21 Dec 2026): erase all data, restore from a backup, and the view-only lock
-- that erase leaves on shared groups and projects.
-- Spec: docs/superpowers/specs/2026-12-21-your-data-backup-restore-erase-design.md
--
-- Adds columns and functions only; no existing row changes.

-- ================================================================= view-only lock
-- Set only by erase_my_data(), when the owner of a group or project others have joined erases
-- their data. The others keep seeing everything; nobody can change it any more.
alter table public.split_groups add column locked_at timestamptz;
alter table public.bpt_projects add column locked_at timestamptz;

-- Split: clients can't write to a locked group, and can't set or clear the lock.
create function public.split_lock_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  r       record;
  v_group uuid;
begin
  if not public.is_client_role() then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'split_groups' then
    if tg_op = 'INSERT' then
      new.locked_at := null;
      return new;
    end if;
    if old.locked_at is not null then
      raise exception 'This group is view-only.' using errcode = '42501', hint = 'group_locked';
    end if;
    if tg_op = 'UPDATE' then
      new.locked_at := old.locked_at;
      return new;
    end if;
    return old;
  end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'split_expense_shares' then
    select group_id into v_group from split_expenses where id = r.expense_id;
  else
    v_group := r.group_id;
  end if;
  if exists (select 1 from split_groups where id = v_group and locked_at is not null) then
    raise exception 'This group is view-only.' using errcode = '42501', hint = 'group_locked';
  end if;
  return r;
end $$;

do $$
declare t text;
begin
  foreach t in array array['split_groups','split_members','split_expenses','split_expense_shares','split_settlements'] loop
    execute format('create trigger split_05_lock before insert or update or delete on public.%I
                    for each row execute function public.split_lock_guard()', t);
  end loop;
end $$;

-- Business: a locked project is also closed, so guard_bpt_child already refuses every change to
-- its records. Here: clients can't reopen, edit or delete it, and can't set or clear the lock.
create function public.bpt_lock_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if not public.is_client_role() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    new.locked_at := null;
    return new;
  end if;
  if old.locked_at is not null then
    raise exception 'This project is view-only.' using errcode = '42501', hint = 'project_locked';
  end if;
  if tg_op = 'UPDATE' then
    new.locked_at := old.locked_at;
    return new;
  end if;
  return old;
end $$;
create trigger bpt_project_05_lock before insert or update or delete on public.bpt_projects
  for each row execute function public.bpt_lock_guard();

-- A locked group or project is never handed to another member (it stays owner-less, so nobody
-- can reopen it). Otherwise unchanged from 20261207000300_triggers.sql and
-- 20261218000100_business_tracker.sql.
create or replace function public.reassign_group_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and old.user_id is not null and new.user_id is null
     and not exists (select 1 from split_groups where id = new.group_id and locked_at is not null) then
    new.role := 'member';
    update split_members set role = 'owner'
     where id = (select id from split_members
                  where group_id = new.group_id and user_id is not null and id <> new.id
                  order by joined_at nulls last, created_at limit 1);
  end if;
  return new;
end $$;

create or replace function public.reassign_bpt_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and old.user_id is not null and new.user_id is null
     and not exists (select 1 from bpt_projects where id = new.project_id and locked_at is not null) then
    new.role := 'partner';
    update bpt_partners set role = 'owner'
     where id = (select id from bpt_partners
                  where project_id = new.project_id and user_id is not null and id <> new.id
                  order by joined_at nulls last, created_at limit 1);
  end if;
  return new;
end $$;

-- ================================================================= erase all data
-- Everything of the caller's, in one step. Shared groups and projects follow the owner's rules:
--   * no one else has joined  → deleted (the app removes receipt files first);
--   * others joined, caller owns it → kept for them, view-only (locked; a project also closed);
--   * caller only a member/partner → the caller leaves; the others carry on.
-- The caller's name stays on the entries they were part of. The account itself (profile,
-- sign-in, avatar, language, currency, push devices) and the security logs stay.
create function public.erase_my_data() returns void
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
  delete from credit_tabs where user_id = uid;          -- tab payments cascade
  delete from tab_payments where user_id = uid;
  delete from debts where user_id = uid;                -- payments cascade
  delete from debt_payments where user_id = uid;
  delete from investments where user_id = uid;          -- payments cascade
  delete from investment_payments where user_id = uid;
  delete from goals where user_id = uid;
  delete from incomes where user_id = uid;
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
revoke execute on function public.erase_my_data() from public, anon;
grant execute on function public.erase_my_data() to authenticated;

-- ================================================================= restore
-- Puts back the caller's personal data from a backup, all or nothing. Runs as the caller, so
-- row-level security and the usual checks apply to every row: a file can't attach anything to
-- another person's card, tab, debt or savings. Only the sections present in the file are
-- replaced (an old file has no spends, shop tabs or incomes; those stay). Split groups,
-- Business projects, notifications and the profile are never touched.

-- One section's rows: only the columns the row has (missing ones take their defaults), the
-- caller as owner, links to a group or project the caller has left cleared.
create function public.restore_rows(p_table text, p_rows jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  e    jsonb;
  cols text;
begin
  if p_table not in ('debts', 'debt_payments', 'investments', 'investment_payments', 'goals',
                     'credit_tabs', 'tab_payments', 'expenses', 'incomes') then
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
revoke execute on function public.restore_rows(text, jsonb) from public, anon;
grant execute on function public.restore_rows(text, jsonb) to authenticated;

create function public.restore_my_data(p jsonb) returns void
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
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'paid_with', paid_with, 'tab_id', tab_id)), '[]')
        into v_links from expenses where user_id = uid and (paid_with is not null or tab_id is not null);
    end if;

    if p ? 'expenses' then delete from expenses where user_id = uid; end if;
    if p ? 'credit_tabs' or p ? 'tab_payments' then delete from credit_tabs where user_id = uid; end if;
    if p ? 'debts' or p ? 'debt_payments' then delete from debts where user_id = uid; end if;
    if p ? 'investments' or p ? 'investment_payments' then delete from investments where user_id = uid; end if;
    if p ? 'goals' then delete from goals where user_id = uid; end if;
    if p ? 'incomes' then delete from incomes where user_id = uid; end if;

    perform public.restore_rows('debts', p -> 'debts');
    perform public.restore_rows('debt_payments', p -> 'debt_payments');
    perform public.restore_rows('investments', p -> 'investments');
    perform public.restore_rows('investment_payments', p -> 'investment_payments');
    perform public.restore_rows('goals', p -> 'goals');
    perform public.restore_rows('credit_tabs', p -> 'credit_tabs');
    perform public.restore_rows('tab_payments', p -> 'tab_payments');

    -- A closed tab takes no purchases, so open closed tabs while spends go back, then close
    -- them again with their own date.
    select coalesce(jsonb_object_agg(id, closed_at), '{}') into v_closed
      from credit_tabs where user_id = uid and closed_at is not null;
    update credit_tabs set closed_at = null where user_id = uid and closed_at is not null;
    perform public.restore_rows('expenses', p -> 'expenses');
    update expenses x
       set paid_with = case when public.owns_card((l ->> 'paid_with')::uuid) then (l ->> 'paid_with')::uuid end,
           tab_id = case when public.owns_tab((l ->> 'tab_id')::uuid) then (l ->> 'tab_id')::uuid end
      from jsonb_array_elements(coalesce(v_links, '[]')) l
     where x.id = (l ->> 'id')::uuid and x.user_id = uid;
    update credit_tabs t set closed_at = (v_closed ->> t.id::text)::timestamptz
     where t.user_id = uid and v_closed ? t.id::text;

    perform public.restore_rows('incomes', p -> 'incomes');
  exception when unique_violation then
    raise exception 'Some records in this backup belong to another account.'
      using errcode = '23505', hint = 'backup_conflict';
  end;
end $$;
revoke execute on function public.restore_my_data(jsonb) from public, anon;
grant execute on function public.restore_my_data(jsonb) to authenticated;

-- ================================================================= receipts of a locked project
-- Receipt files of a view-only project can be read, not added or removed (the bills that point
-- at them can't change either). Same policies as 20261218000100_business_tracker.sql otherwise.
create function public.bpt_folder_writable(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.bpt_folder_member(folder)
         and not exists (select 1 from bpt_projects where id = folder::uuid and locked_at is not null);
$$;
revoke execute on function public.bpt_folder_writable(text) from public, anon;
grant execute on function public.bpt_folder_writable(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    drop policy if exists bpt_receipts_insert on storage.objects;
    drop policy if exists bpt_receipts_delete on storage.objects;
    create policy bpt_receipts_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'bpt-receipts' and public.bpt_folder_writable((storage.foldername(name))[1]));
    create policy bpt_receipts_delete on storage.objects for delete to authenticated
      using (bucket_id = 'bpt-receipts' and public.bpt_folder_writable((storage.foldername(name))[1]));
  end if;
end $$;
