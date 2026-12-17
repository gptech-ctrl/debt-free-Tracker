-- RPC functions (spec §9.6, §16, §18).

-- ================================================================= user side

-- Resolve the sign-in identifier to an email. A mobile number is looked up; an email is
-- returned as typed (lower-cased). Unknown numbers return null. Rate-limited per IP and
-- per identifier (HTTP 429).
create function public.email_for_identifier(p_id text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v text := lower(trim(coalesce(p_id, '')));
  ph text;
  e text;
begin
  perform enforce_rate_limit('email_for_identifier:ip', request_ip(), 30, interval '10 minutes');
  if v ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then return v; end if;
  ph := normalize_phone(v);
  if ph !~ '^[6-9][0-9]{9}$' then return null; end if;
  perform enforce_rate_limit('email_for_identifier:id', ph, 10, interval '10 minutes');
  select email into e from profiles where phone = ph and not is_demo;
  return e;
end $$;
grant execute on function public.email_for_identifier(text) to anon, authenticated;

-- Sign-up check: "An account with this mobile number already exists." Rate-limited.
create function public.phone_available(p_phone text) returns boolean
language plpgsql security definer set search_path = public as $$
declare ph text := normalize_phone(p_phone);
begin
  perform enforce_rate_limit('phone_available:ip', request_ip(), 30, interval '10 minutes');
  if ph !~ '^[6-9][0-9]{9}$' then return false; end if;
  return not exists (select 1 from profiles where phone = ph);
end $$;
grant execute on function public.phone_available(text) to anon, authenticated;

-- Record a sign-in (§10.2, §16).
create function public.log_login(p_app text, p_user_agent text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_app not in ('user','admin') then raise exception 'Unknown app' using errcode = '22023'; end if;
  if p_app = 'admin' and not is_admin() then
    raise exception 'This account does not have admin access.' using errcode = '42501';
  end if;
  insert into login_events (user_id, app, user_agent) values (uid, p_app, left(p_user_agent, 400));
  update profiles
     set last_login_at = now(), last_active_at = now(), login_count = login_count + 1
   where id = uid;
end $$;
revoke execute on function public.log_login(text, text) from anon;

-- Count a screen view and update last_active_at (§16).
create function public.log_screen(p_screen text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_screen not in ('home','debts','plan','breakdown','cards','invest','goals','retire','compare',
                      'budget','split','calendar','profile','password','emi','prepay','data','reminders') then
    raise exception 'Unknown screen' using errcode = '22023';
  end if;
  insert into usage_daily as u (user_id, screen, day, count)
  values (uid, p_screen, today_ist(), 1)
  on conflict (user_id, screen, day) do update set count = u.count + 1;
  update profiles set last_active_at = now() where id = uid;
end $$;
revoke execute on function public.log_screen(text) from anon;

-- Clear the user's own must-change flag after they set a new password (§9.4).
create function public.clear_must_change() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  update profiles set must_change_password = false where id = auth.uid();
end $$;
revoke execute on function public.clear_must_change() from anon;

-- "Your data" → download JSON of all the user's rows (§18).
create function public.export_my_data() returns jsonb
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
    'split_groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group', to_jsonb(g),
        'members', (select jsonb_agg(to_jsonb(m)) from split_members m where m.group_id = g.id),
        'expenses', (select jsonb_agg(to_jsonb(e) || jsonb_build_object('shares',
                        (select jsonb_agg(to_jsonb(s)) from split_expense_shares s where s.expense_id = e.id)))
                     from split_expenses e where e.group_id = g.id),
        'settlements', (select jsonb_agg(to_jsonb(s)) from split_settlements s where s.group_id = g.id)))
      from split_groups g where exists (select 1 from split_members m where m.group_id = g.id and m.user_id = uid)), '[]')
  );
end $$;
revoke execute on function public.export_my_data() from anon;

-- ================================================================= admin side

create function public.require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'This account does not have admin access.' using errcode = '42501';
  end if;
end $$;

-- Per-user stats shared by the dashboard and the users list (§16).
create view public.admin_user_stats with (security_barrier = true) as
  select
    p.id,
    p.monthly_income,
    coalesce(sum(d.balance) filter (where debt_is_active(d) and d.type <> 'lent'), 0)::numeric(14,2) as owes,
    coalesce(sum(debt_base_min(d)) filter (
      where debt_is_active(d) and d.type not in ('lent','paylater','borrowed')), 0)::numeric(14,2) as emis,
    count(d.id) filter (where debt_is_active(d) and d.type <> 'lent')::int as debt_count,
    count(d.id) filter (where d.type <> 'lent' and debt_is_overdue(d, today_ist()))::int as overdue
  from profiles p
  left join debts d on d.user_id = p.id
  group by p.id;
revoke all on public.admin_user_stats from anon, authenticated;

create function public.admin_dashboard() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  today date := today_ist();
  r jsonb;
begin
  perform require_admin();
  with s as (
    select p.*, st.owes, st.emis, st.overdue,
           case when p.monthly_income > 0 then st.emis / p.monthly_income end as burden,
           extract(year from age(today, p.dob))::int as age_years
      from profiles p join admin_user_stats st on st.id = p.id
  )
  select jsonb_build_object(
    'users',        (select count(*) from s),
    'admins',       (select count(*) from s where role = 'admin'),
    'active_7d',    (select count(*) from s where coalesce(last_active_at, last_login_at) >= now() - interval '7 days'),
    'new_month',    (select count(*) from s where date_trunc('month', created_at at time zone 'Asia/Kolkata') = date_trunc('month', today)),
    'debt_total',   (select coalesce(sum(owes), 0) from s),
    'debt_users',   (select count(*) from s where owes > 0),
    'invested',     (select coalesce(round(sum(investment_value(i, today, today))), 0)
                       from investments i where investment_grows(i.kind)),
    'need_help',    (select count(*) from s where coalesce(burden, 0) > 0.4 or overdue > 0),
    'signins_14d',  (select jsonb_agg(jsonb_build_object('day', d::date, 'count',
                        (select count(*) from login_events e where (e.at at time zone 'Asia/Kolkata')::date = d::date)) order by d)
                       from generate_series(today - 13, today, interval '1 day') d),
    'new_by_month', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'count',
                        (select count(*) from s where date_trunc('month', s.created_at at time zone 'Asia/Kolkata') = m)) order by m)
                       from generate_series(date_trunc('month', today) - interval '5 months', date_trunc('month', today), interval '1 month') m),
    'usage_top',    (select coalesce(jsonb_agg(jsonb_build_object('screen', screen, 'count', n) order by n desc), '[]')
                       from (select screen, sum(count)::int n from usage_daily group by screen order by n desc limit 10) u),
    'debt_by_type', (select coalesce(jsonb_agg(jsonb_build_object('type', type, 'amount', amt) order by amt desc), '[]')
                       from (select d.type, sum(d.balance) amt from debts d
                              where debt_is_active(d) and d.type <> 'lent' group by d.type) t),
    'ages',         (select jsonb_build_object(
                        'u25',   count(*) filter (where age_years < 25),
                        '25_34', count(*) filter (where age_years between 25 and 34),
                        '35_44', count(*) filter (where age_years between 35 and 44),
                        '45_54', count(*) filter (where age_years between 45 and 54),
                        '55p',   count(*) filter (where age_years >= 55)) from s),
    'incomes',      (select jsonb_build_object(
                        'u25k',     count(*) filter (where monthly_income < 25000),
                        '25k_50k',  count(*) filter (where monthly_income >= 25000 and monthly_income < 50000),
                        '50k_1l',   count(*) filter (where monthly_income >= 50000 and monthly_income < 100000),
                        '1l_2l',    count(*) filter (where monthly_income >= 100000 and monthly_income < 200000),
                        '2lp',      count(*) filter (where monthly_income >= 200000)) from s),
    'help_list',    (select coalesce(jsonb_agg(h order by (h ->> 'burden')::numeric desc nulls last), '[]') from (
                       select jsonb_build_object('id', id, 'full_name', full_name, 'email', email,
                                                 'avatar_path', avatar_path,
                                                 'burden', round(burden, 4), 'overdue', overdue) h
                         from s where coalesce(burden, 0) > 0.4 or overdue > 0
                        order by burden desc nulls last limit 8) x)
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_dashboard() from anon;

-- Users list (§8.3). p_filter: all | active | admins | disabled | demo.
create function public.admin_users(p_search text default null, p_filter text default 'all')
returns table (
  id uuid, full_name text, email text, phone text, avatar_path text, role public.user_role,
  disabled boolean, is_demo boolean, created_at timestamptz, last_active_at timestamptz,
  login_count int, monthly_income numeric, owes numeric, emis numeric, overdue int, total_count bigint
)
language plpgsql security definer set search_path = public as $$
declare q text := nullif(lower(trim(coalesce(p_search, ''))), '');
begin
  perform require_admin();
  return query
  select p.id, p.full_name, p.email, p.phone, p.avatar_path, p.role, p.disabled, p.is_demo, p.created_at,
         coalesce(p.last_active_at, p.last_login_at), p.login_count, p.monthly_income,
         st.owes, st.emis, st.overdue, (select count(*) from profiles)
    from profiles p join admin_user_stats st on st.id = p.id
   where (q is null or lower(p.full_name) like '%' || q || '%' or p.email like '%' || q || '%'
          or p.phone like '%' || normalize_phone(q) || '%' and normalize_phone(q) <> '')
     and case coalesce(p_filter, 'all')
           when 'active'   then coalesce(p.last_active_at, p.last_login_at) >= now() - interval '7 days'
           when 'admins'   then p.role = 'admin'
           when 'disabled' then p.disabled
           when 'demo'     then p.is_demo
           else true end
   order by coalesce(p.last_active_at, p.last_login_at, p.created_at) desc;
end $$;
revoke execute on function public.admin_users(text, text) from anon;

-- One user's data, read-only (§8.4). Writes an admin_audit 'view_user' entry.
-- Tiles (invested, goals saved…) are computed in the admin app with packages/core.
create function public.admin_user_detail(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform require_admin();
  if not exists (select 1 from profiles where id = p_uid) then return null; end if;
  insert into admin_audit (admin_id, action, target_user) values (auth.uid(), 'view_user', p_uid);
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from profiles p where p.id = p_uid),
    'settings', (select to_jsonb(s) - 'npv' from user_settings s where s.user_id = p_uid),
    'debts', coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object('payments',
                 coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_on) from debt_payments x where x.debt_id = d.id), '[]'))
               order by d.closed, d.created_at) from debts d where d.user_id = p_uid), '[]'),
    'investments', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('paid',
                 coalesce((select jsonb_agg(x.due_date order by x.due_date) from investment_payments x where x.investment_id = i.id), '[]'))
               order by i.created_at) from investments i where i.user_id = p_uid), '[]'),
    'goals', coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at) from goals g where g.user_id = p_uid), '[]'),
    'split_groups', (select count(*) from split_members m where m.user_id = p_uid),
    'activity', jsonb_build_object(
      'sign_ins', (select count(*) from login_events e where e.user_id = p_uid),
      'top_features', coalesce((select jsonb_agg(jsonb_build_object('screen', screen, 'count', n) order by n desc)
                        from (select screen, sum(count)::int n from usage_daily u where u.user_id = p_uid
                              group by screen order by n desc limit 6) t), '[]')),
    'audit', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'at', a.at, 'details', a.details,
                         'admin', (select full_name from profiles where id = a.admin_id)) order by a.at desc)
                       from (select * from admin_audit where target_user = p_uid order by at desc limit 20) a), '[]')
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_user_detail(uuid) from anon;

-- Helpers are not part of the client API.
revoke execute on function public.require_admin() from anon, authenticated;
