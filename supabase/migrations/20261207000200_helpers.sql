-- Helper functions (spec §9.2) and SQL ports of the few core calculations the
-- admin RPCs need server-side (§16). Keep these in step with packages/core.

-- ---------------------------------------------------------------- access helpers
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin' and not disabled);
$$;

create function public.is_group_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from split_members where group_id = g and user_id = auth.uid());
$$;

create function public.is_group_owner(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from split_members where group_id = g and user_id = auth.uid() and role = 'owner');
$$;

create function public.expense_group(e uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from split_expenses where id = e;
$$;

create function public.owns_debt(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from debts where id = d and user_id = auth.uid());
$$;

create function public.owns_investment(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from investments where id = i and user_id = auth.uid());
$$;

-- True for roles that act on behalf of a signed-in or anonymous client.
create function public.is_client_role() returns boolean
language sql stable set search_path = '' as $$
  select current_user in ('anon', 'authenticated');
$$;

-- ---------------------------------------------------------------- dates
-- "Today" for business rules. Users are in India first (§1); reminders use their own tz.
create function public.today_ist() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- Clamped due date: month (y, m 1-based) with day min(day, days in month). (§11.1)
create function public.due_on(y int, m int, day int) returns date
language sql immutable set search_path = '' as $$
  select (make_date(y, 1, 1) + make_interval(months => m - 1)
          + make_interval(days => least(day,
              extract(day from (make_date(y, 1, 1) + make_interval(months => m) - interval '1 day'))::int) - 1))::date;
$$;

-- Normalise an Indian mobile number to 10 digits (same as core normalizePhone).
create function public.normalize_phone(s text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(s, ''), '\D', '', 'g');
begin
  if length(d) = 12 and left(d, 2) = '91' then d := substr(d, 3); end if;
  if length(d) = 11 and left(d, 1) = '0' then d := substr(d, 2); end if;
  return d;
end $$;

-- ---------------------------------------------------------------- rate limiting
-- Client IP from PostgREST request headers (first x-forwarded-for hop), or 'unknown'.
create function public.request_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(trim(split_part(
      coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-forwarded-for', ',', 1)), ''),
    'unknown');
$$;

-- Fixed-window limiter. Returns true when the hit is allowed.
create function public.hit_rate_limit(p_bucket text, p_key text, p_max int, p_window interval)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_hits int;
begin
  insert into rate_limits as r (bucket, key, window_start, hits)
  values (p_bucket, p_key, now(), 1)
  on conflict (bucket, key) do update
    set hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;
revoke execute on function public.hit_rate_limit(text, text, int, interval) from public, anon, authenticated;

-- Raise HTTP 429 through PostgREST when the limit is exceeded.
create function public.enforce_rate_limit(p_bucket text, p_key text, p_max int, p_window interval)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hit_rate_limit(p_bucket, p_key, p_max, p_window) then
    raise exception 'Too many attempts. Try again later.' using errcode = 'PT429', hint = 'rate_limited';
  end if;
end $$;
revoke execute on function public.enforce_rate_limit(text, text, int, interval) from public, anon, authenticated;

-- ---------------------------------------------------------------- debt calculations
create function public.debt_is_active(d public.debts) returns boolean
language sql immutable set search_path = '' as $$
  select not d.closed and d.balance > 0.5;
$$;

-- Base minimum (core baseMinimum).
create function public.debt_base_min(d public.debts) returns numeric
language sql immutable set search_path = '' as $$
  select case d.type
    when 'loan'   then coalesce(d.emi, 0)
    when 'gold'   then d.balance * d.interest_rate / 1200
    when 'card'   then greatest(coalesce(d.min_due, 0), 200, d.balance * 0.05)
    when 'chitty' then coalesce(d.instalment, 0)
    else 0 end;
$$;

-- Overdue on `today` (core dueInfo → 'overdue').
create function public.debt_is_overdue(d public.debts, today date) returns boolean
language sql stable set search_path = public as $$
  select case
    when not debt_is_active(d) then false
    when d.type in ('paylater','lent','borrowed') then d.due_date is not null and today > d.due_date
    when d.due_day is null then false
    else today > due_on(extract(year from today)::int, extract(month from today)::int, d.due_day)
         and not exists (
           select 1 from debt_payments p
           where p.debt_id = d.id
             and date_trunc('month', p.paid_on) = date_trunc('month', today))
  end;
$$;

-- ---------------------------------------------------------------- investment value
create function public.investment_grows(k public.invest_kind) returns boolean
language sql immutable set search_path = '' as $$
  select k not in ('term','health','lic','vehicle');
$$;

-- Value of an investment at date `at` (core investmentValue). 0 for non-growing insurance.
create function public.investment_value(x public.investments, at date, today date) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  r      numeric := coalesce(x.expected_return, 0) / 100;
  step   int := case x.freq when 'monthly' then 1 when 'quarterly' then 3 when 'half' then 6 when 'yearly' then 12 else 0 end;
  tm     int := coalesce(x.tenure_years, 0) * 12 + coalesce(x.tenure_months, 0);
  once   boolean := x.freq = 'once';
  n      int;
  enddt  date;
  stopd  date := case when x.stopped and x.stopped_on is not null then x.stopped_on end;
  lim    date;
  k      int := 0;
  i      int := 0;
  p      date;
  v      numeric := 0;
begin
  if not public.investment_grows(x.kind) then return 0; end if;
  n := case when once then 1 when tm = 0 then 2400 else greatest(1, tm / step) end;
  enddt := case when tm > 0 then (x.start_date + make_interval(months => tm))::date end;
  lim := case when stopd is not null and stopd < today then stopd else today end;
  if coalesce(x.current_value, 0) > 0 then
    -- payments made by the schedule so far
    while k < n and (case when once then x.start_date else (x.start_date + make_interval(months => k * step))::date end) <= lim loop
      k := k + 1;
    end loop;
    v := x.current_value * power(1 + r, greatest(0, (at - today) / 365.25));
    i := k;
  end if;
  while i < n loop
    p := case when once then x.start_date else (x.start_date + make_interval(months => i * step))::date end;
    exit when p > at or (stopd is not null and p > stopd);
    exit when enddt is not null and p >= enddt and not once;
    v := v + x.amount * power(1 + r, greatest(0, (at - p) / 365.25));
    i := i + 1;
  end loop;
  return v;
end $$;
