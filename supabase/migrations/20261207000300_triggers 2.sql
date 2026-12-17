-- Triggers (spec §9.4, §10.5).

-- ---------------------------------------------------------------- new user
-- Creates the profile and settings from sign-up metadata, promotes allowlisted
-- admins, and links any split invites waiting for this email or phone.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta    jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name  text := nullif(trim(meta ->> 'full_name'), '');
  v_phone text := nullif(normalize_phone(meta ->> 'phone'), '');
  v_dob   date := nullif(meta ->> 'dob', '')::date;
  v_inc   numeric := nullif(meta ->> 'annual_income', '')::numeric;
  v_lang  text := case when meta ->> 'lang' = 'ml' then 'ml' else 'en' end;
  v_email text := lower(new.email);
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
    case when exists (select 1 from admin_allowlist where email = v_email) then 'admin'::user_role else 'user'::user_role end,
    coalesce((meta ->> 'is_demo')::boolean, false)
  );

  -- Settings: budget income = annual ÷ 12, retirement "your age" = age (§10.1 step 5).
  insert into user_settings (user_id, budget, retirement, npv)
  values (
    new.id,
    jsonb_build_object(
      'income', round(coalesce(v_inc, 0) / 12),
      'preset', 'india',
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

  -- Link split invites (placeholders that haven't joined).
  update split_members m
     set user_id = new.id, display_name = v_name, joined_at = now()
   where m.user_id is null
     and (lower(m.invite_email) = v_email or (v_phone is not null and m.invite_phone = v_phone))
     and not exists (select 1 from split_members x where x.group_id = m.group_id and x.user_id = new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profiles.email in step with auth.users.email.
create function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------------------------------------------------------------- protect profile columns
-- Clients may not change role, disabled, is_demo, must_change_password, email or the
-- login counters. Admin actions go through the admin-user-action Edge Function (service
-- role); clear_must_change() and the log_* RPCs are security definer, so they run as the
-- owner and pass this check.
create function public.protect_profile_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_client_role() then
    if new.role is distinct from old.role
       or new.disabled is distinct from old.disabled
       or new.is_demo is distinct from old.is_demo
       or new.must_change_password is distinct from old.must_change_password
       or new.email is distinct from old.email
       or new.login_count is distinct from old.login_count
       or new.last_login_at is distinct from old.last_login_at
       or new.last_active_at is distinct from old.last_active_at
       or new.id is distinct from old.id then
      raise exception 'You can''t change this field.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger protect_profile_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- ---------------------------------------------------------------- last admin
-- At least one active admin must always remain (§8.4, §10.4, §10.5).
create function public.keep_one_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'admin' and not old.disabled
       and not exists (select 1 from profiles where role = 'admin' and not disabled and id <> old.id) then
      raise exception 'At least one admin must remain.' using errcode = 'P0001', hint = 'last_admin';
    end if;
    return old;
  end if;
  if old.role = 'admin' and not old.disabled and (new.role <> 'admin' or new.disabled)
     and not exists (select 1 from profiles where role = 'admin' and not disabled and id <> old.id) then
    raise exception 'At least one admin must remain.' using errcode = 'P0001', hint = 'last_admin';
  end if;
  return new;
end $$;

create trigger keep_one_admin_update
  before update of role, disabled on public.profiles
  for each row execute function public.keep_one_admin();
create trigger keep_one_admin_delete
  before delete on public.profiles
  for each row execute function public.keep_one_admin();

-- ---------------------------------------------------------------- debts
create function public.set_debt_closed_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.closed and (tg_op = 'INSERT' or not old.closed) then new.closed_at := coalesce(new.closed_at, now());
  elsif not new.closed then new.closed_at := null;
  end if;
  return new;
end $$;

create trigger set_debt_closed_at
  before insert or update of closed on public.debts
  for each row execute function public.set_debt_closed_at();

-- Payment rows always carry their parent's owner.
create function public.set_payment_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'debt_payments' then
    select user_id into new.user_id from debts where id = new.debt_id;
  else
    select user_id into new.user_id from investments where id = new.investment_id;
  end if;
  return new;
end $$;

create trigger set_payment_owner before insert or update of debt_id on public.debt_payments
  for each row execute function public.set_payment_owner();
create trigger set_payment_owner before insert or update of investment_id on public.investment_payments
  for each row execute function public.set_payment_owner();

-- ---------------------------------------------------------------- split groups
-- The creator becomes the owner member.
create function public.add_group_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.created_by is not null then
    select full_name into v_name from profiles where id = new.created_by;
    insert into split_members (group_id, user_id, display_name, role, joined_at)
    values (new.id, new.created_by, coalesce(v_name, 'Owner'), 'owner', now());
  end if;
  return new;
end $$;

create trigger add_group_owner
  after insert on public.split_groups
  for each row execute function public.add_group_owner();

-- Clients can't set a group's creator to someone else.
create function public.guard_split_group() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_client_role() then
    if tg_op = 'INSERT' then new.created_by := auth.uid();
    else new.created_by := old.created_by;
    end if;
  end if;
  return new;
end $$;

create trigger guard_split_group
  before insert or update on public.split_groups
  for each row execute function public.guard_split_group();

-- Members: clients add placeholders only and can't change who a member is. Two triggers,
-- fired in name order: the guard runs as the caller (so is_client_role() sees the client),
-- then the link step runs as definer to resolve invites to existing accounts. New
-- accounts are linked in handle_new_user().
create function public.guard_split_member() returns trigger
language plpgsql set search_path = public as $$
begin
  new.invite_email := nullif(lower(trim(new.invite_email)), '');
  new.invite_phone := nullif(normalize_phone(new.invite_phone), '');
  if public.is_client_role() then
    if tg_op = 'INSERT' then
      new.user_id := null; new.role := 'member'; new.joined_at := null;
    else
      new.user_id := old.user_id; new.role := old.role; new.group_id := old.group_id; new.joined_at := old.joined_at;
    end if;
  end if;
  return new;
end $$;

create function public.link_split_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and (new.invite_email is not null or new.invite_phone is not null) then
    select p.id, p.full_name into v_uid, v_name from profiles p
     where ((new.invite_email is not null and p.email = new.invite_email)
         or (new.invite_phone is not null and p.phone = new.invite_phone))
       and not exists (select 1 from split_members x
                        where x.group_id = new.group_id and x.user_id = p.id and x.id <> new.id)
     order by (p.email = new.invite_email) desc nulls last
     limit 1;
    if v_uid is not null then
      new.user_id := v_uid; new.display_name := v_name; new.joined_at := now();
    end if;
  end if;
  return new;
end $$;

create trigger split_member_10_guard
  before insert or update on public.split_members
  for each row execute function public.guard_split_member();
create trigger split_member_20_link
  before insert or update of invite_email, invite_phone on public.split_members
  for each row execute function public.link_split_invite();

-- When an owner's account is deleted, hand ownership to the earliest joined member.
create function public.reassign_group_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and old.user_id is not null and new.user_id is null then
    new.role := 'member';
    update split_members set role = 'owner'
     where id = (select id from split_members
                  where group_id = new.group_id and user_id is not null and id <> new.id
                  order by joined_at nulls last, created_at limit 1);
  end if;
  return new;
end $$;

create trigger reassign_group_owner
  before update of user_id on public.split_members
  for each row execute function public.reassign_group_owner();

-- Expense payer, share members and settlement members must belong to the same group.
create function public.check_split_members() returns trigger
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if tg_table_name = 'split_expenses' then
    if not exists (select 1 from split_members where id = new.paid_by and group_id = new.group_id) then
      raise exception 'The payer is not in this group.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'split_settlements' then
    if (select count(*) from split_members where id in (new.from_member, new.to_member) and group_id = new.group_id) <> 2 then
      raise exception 'Both people must be in this group.' using errcode = '23514';
    end if;
  else
    select group_id into g from split_expenses where id = new.expense_id;
    if not exists (select 1 from split_members where id = new.member_id and group_id = g) then
      raise exception 'This member is not in the group.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger check_split_members before insert or update on public.split_expenses
  for each row execute function public.check_split_members();
create trigger check_split_members before insert or update on public.split_settlements
  for each row execute function public.check_split_members();
create trigger check_split_members before insert or update on public.split_expense_shares
  for each row execute function public.check_split_members();

-- An expense can't move to another group (its shares would point at foreign members).
create function public.freeze_group_id() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.group_id is distinct from old.group_id then
    raise exception 'An entry can''t move to another group.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger freeze_group_id before update of group_id on public.split_expenses
  for each row execute function public.freeze_group_id();
create trigger freeze_group_id before update of group_id on public.split_settlements
  for each row execute function public.freeze_group_id();
