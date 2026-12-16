-- Salary jars (16 Dec 2026): new accounts start on the 50 / 30 / 20 split
-- (needs / wants / savings), so the jars fill in as soon as the monthly income is entered.
-- Same function as 20261214000100_security_hardening.sql; only the default preset changes.
-- Existing accounts keep the split they chose.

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
  return new;
end $$;
