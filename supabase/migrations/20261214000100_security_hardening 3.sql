-- Security hardening from the 14 Dec 2026 audit. Earlier migrations stay as they were
-- (they are already applied to hosted projects); this file changes behaviour on top.

-- ================================================================= split groups
-- 1. Owner hand-off must run AFTER the client guard. BEFORE triggers fire in name order,
--    and "reassign_group_owner" sorted before "split_member_10_guard", so a member could
--    send user_id = null for the owner's row and get promoted before the guard undid it.
drop trigger reassign_group_owner on public.split_members;
create trigger split_member_30_reassign
  before update of user_id on public.split_members
  for each row execute function public.reassign_group_owner();

-- 2. Invites link existing accounts by EMAIL only. Phone numbers are not verified, so
--    linking by phone let anyone who typed someone else's number into their profile
--    receive that person's invites. Lookups are rate-limited per inviter.
create or replace function public.link_split_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and new.invite_email is not null then
    if auth.uid() is not null then
      perform enforce_rate_limit('split_invite:user', auth.uid()::text, 30, interval '1 hour');
    end if;
    select p.id, p.full_name into v_uid, v_name from profiles p
     where p.email = new.invite_email
       and not exists (select 1 from split_members x
                        where x.group_id = new.group_id and x.user_id = p.id and x.id <> new.id)
     limit 1;
    if v_uid is not null then
      new.user_id := v_uid; new.display_name := v_name; new.joined_at := now();
    end if;
  end if;
  return new;
end $$;

-- ================================================================= new users
-- 3. handle_new_user:
--    - is_demo comes from app metadata (service role only), not from sign-up metadata,
--      so people can't hide themselves from admin counts or get swept up by remove_demo.
--    - Allowlisted admins are promoted only once the email is confirmed (here if the
--      account is created already confirmed, otherwise in promote_confirmed_admin()).
--    - Waiting split invites are linked by email only (see 2).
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

  -- Link split invites waiting for this email.
  update split_members m
     set user_id = new.id, display_name = v_name, joined_at = now()
   where m.user_id is null
     and lower(m.invite_email) = v_email
     and not exists (select 1 from split_members x where x.group_id = m.group_id and x.user_id = new.id);
  return new;
end $$;

-- Promote an allowlisted admin when their email is confirmed.
create function public.promote_confirmed_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update profiles set role = 'admin'
   where id = new.id
     and role <> 'admin'
     and exists (select 1 from admin_allowlist where email = lower(new.email));
  return new;
end $$;

create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.promote_confirmed_admin();

-- ================================================================= sign in with mobile
-- 4. email_for_identifier() gave anyone the email behind any mobile number. Replace it
--    with a lookup that only answers when the password is right too, so it reveals
--    nothing an attacker doesn't already have. Same per-IP and per-number limits; the
--    per-number limit caps password guessing at 10 per 10 minutes.
drop function public.email_for_identifier(text);

create function public.email_for_phone_login(p_phone text, p_password text) returns text
language plpgsql security definer set search_path = public as $$
declare
  ph     text := normalize_phone(p_phone);
  v_mail text;
  v_hash text;
begin
  perform enforce_rate_limit('phone_login:ip', request_ip(), 30, interval '10 minutes');
  if ph !~ '^[6-9][0-9]{9}$' or coalesce(p_password, '') = '' then return null; end if;
  perform enforce_rate_limit('phone_login:id', ph, 10, interval '10 minutes');
  select p.email, u.encrypted_password into v_mail, v_hash
    from profiles p join auth.users u on u.id = p.id
   where p.phone = ph and not p.is_demo;
  if v_hash is null then
    -- Same work as a real check, so timing doesn't tell whether the number exists.
    perform extensions.crypt(p_password, extensions.gen_salt('bf', 10));
    return null;
  end if;
  if extensions.crypt(p_password, v_hash) is distinct from v_hash then return null; end if;
  return v_mail;
end $$;
revoke execute on function public.email_for_phone_login(text, text) from public;
grant execute on function public.email_for_phone_login(text, text) to anon, authenticated;

-- "Forgot password" by mobile still needs the email to send the code, so it keeps a
-- lookup, with much tighter limits than sign-in had: 10 an hour per IP, 5 an hour per
-- number, and 300 an hour in total, since resets are rare. Email resets are unaffected.
create function public.email_for_reset(p_phone text) returns text
language plpgsql security definer set search_path = public as $$
declare ph text := normalize_phone(p_phone); v_mail text;
begin
  perform enforce_rate_limit('reset_lookup:ip', request_ip(), 10, interval '1 hour');
  if ph !~ '^[6-9][0-9]{9}$' then return null; end if;
  perform enforce_rate_limit('reset_lookup:id', ph, 5, interval '1 hour');
  perform enforce_rate_limit('reset_lookup:all', 'all', 300, interval '1 hour');
  select email into v_mail from profiles where phone = ph and not is_demo;
  return v_mail;
end $$;
revoke execute on function public.email_for_reset(text) from public;
grant execute on function public.email_for_reset(text) to anon, authenticated;

-- ================================================================= temporary passwords
-- 5. clear_must_change() could be called without changing the password, which defeated
--    admin temporary passwords. Keep the password hash from when the flag was set and
--    only clear the flag once the password is different.
create table public.must_change_snapshots (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  pw_hash  text,
  taken_at timestamptz not null default now()
);
alter table public.must_change_snapshots enable row level security;
revoke all on public.must_change_snapshots from anon, authenticated;

create function public.snapshot_must_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.must_change_password and not coalesce(old.must_change_password, false) then
    insert into must_change_snapshots (user_id, pw_hash)
    select new.id, u.encrypted_password from auth.users u where u.id = new.id
    on conflict (user_id) do update set pw_hash = excluded.pw_hash, taken_at = now();
  end if;
  return new;
end $$;

create trigger snapshot_must_change
  after update of must_change_password on public.profiles
  for each row execute function public.snapshot_must_change();

create or replace function public.clear_must_change() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if exists (select 1 from must_change_snapshots s join auth.users u on u.id = s.user_id
              where s.user_id = auth.uid() and u.encrypted_password is not distinct from s.pw_hash) then
    raise exception 'Set a new password first.' using errcode = '42501';
  end if;
  update profiles set must_change_password = false where id = auth.uid();
  delete from must_change_snapshots where user_id = auth.uid();
end $$;
revoke execute on function public.clear_must_change() from anon;

-- ================================================================= sessions
-- 6. Sign a user out everywhere (used after recovery-code resets, disabling and temporary
--    passwords). Deleting sessions also removes their refresh tokens; access tokens
--    already issued expire within jwt_expiry (1 hour).
create function public.revoke_user_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions where user_id = p_user;
end $$;
revoke execute on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;

-- ================================================================= push and limits
-- 7. Push endpoints must belong to a real browser push service, so the reminders
--    function can't be pointed at arbitrary URLs. NOT VALID: existing rows are kept.
alter table public.push_subscriptions add constraint push_endpoint_known check (
  endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
) not valid;

-- 8. Keep the limiter table small: every so often drop windows older than a day.
create or replace function public.hit_rate_limit(p_bucket text, p_key text, p_max int, p_window interval)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_hits int;
begin
  if random() < 0.01 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;
  insert into rate_limits as r (bucket, key, window_start, hits)
  values (p_bucket, p_key, now(), 1)
  on conflict (bucket, key) do update
    set hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- ================================================================= storage
-- 9. Avatars are served by public URL, which needs no SELECT policy. The old policy let
--    anyone list the bucket (and so every user id); now people can list only their own folder.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    drop policy if exists avatars_read on storage.objects;
    create policy avatars_read_own on storage.objects for select to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;
