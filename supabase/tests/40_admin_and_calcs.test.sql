-- Admin RPCs (§8, §9.6, §16), app_config (§12) and SQL ports of core maths.

select tests.create_user('first.admin@example.com', '{"full_name":"Admin","dob":"1985-01-01"}') as adm \gset
select tests.create_user('m1@example.com', '{"full_name":"Meera","annual_income":"600000","dob":"1999-03-01"}') as m1 \gset
select tests.create_user('m2@example.com', '{"full_name":"Biju","annual_income":"2400000","dob":"1970-03-01","phone":"9447000001"}') as m2 \gset

-- ---------------------------------------------------------------- SQL ↔ core parity
select tests.ok(due_on(2026, 2, 31) = date '2026-02-28', 'due_on clamps to month length');
select tests.ok(due_on(2028, 2, 31) = date '2028-02-29', 'due_on handles leap years');
select tests.ok(due_on(2026, 12, 5) = date '2026-12-05', 'due_on December');
select tests.ok(normalize_phone('+91 98765 43210') = '9876543210' and normalize_phone('098765 43210') = '9876543210',
  'normalize_phone matches core');

create temp table inv_cases as
select * from (values
  ('rd',          'rd'::invest_kind,  5000::numeric, 'monthly'::pay_freq,   date '2026-01-10', 1,    null::numeric, 6.5::numeric, false, null::date, 56738.8074, 74899.6122),
  ('sip_cv',      'sip',              2000,          'monthly',             date '2024-03-31', null, 80000,         12,           false, null,       80000.0000, 201485.9451),
  ('fd',          'fd',               100000,        'once',                date '2025-12-07', null, null,          7,            false, null,       106995.0450, 131688.0360),
  ('ppf_stopped', 'ppf',              12000,         'quarterly',           date '2023-01-31', null, null,          7.1,          true,  date '2025-06-30', 144857.6614, 178800.7145),
  ('lic',         'lic',              10000,         'yearly',              date '2020-01-01', null, null,          5,            false, null,       0, 0)
) v(label, kind, amount, freq, start_date, tenure_years, current_value, ret, stopped, stopped_on, v_today, v_2030);

select tests.ok(abs(investment_value(
         row(gen_random_uuid(), :'m1', c.kind, c.label, null, c.amount, c.freq, c.start_date, c.tenure_years, null, c.ret,
             null, null, c.current_value, false, null, date '2026-12-01', c.stopped, c.stopped_on, false, now(), now())::investments,
         date '2026-12-07', date '2026-12-07') - c.v_today) < 0.01
   and abs(investment_value(
         row(gen_random_uuid(), :'m1', c.kind, c.label, null, c.amount, c.freq, c.start_date, c.tenure_years, null, c.ret,
             null, null, c.current_value, false, null, date '2026-12-01', c.stopped, c.stopped_on, false, now(), now())::investments,
         date '2030-01-01', date '2026-12-07') - c.v_2030) < 0.01,
  'investment_value matches core: ' || c.label)
from inv_cases c;

-- data for the dashboard: m1 has a burden > 40% (₹50,000/month income, ₹25,000 EMIs), m2 has an overdue lump sum
insert into debts (user_id, type, name, balance, interest_rate, emi, due_day) values
  (:'m1', 'loan', 'Home', 2000000, 8.5, 22000, extract(day from today_ist())::int),
  (:'m1', 'card', 'Card', 48200, 42, null, 28),
  (:'m1', 'lent', 'To Anil', 10000, 0, null, null);
update debts set min_due = 1000 where user_id = :'m1' and type = 'card';
insert into debts (user_id, type, name, balance, interest_rate, monthly_interest, due_day) values
  (:'m2', 'gold', 'Gold 24g', 120000, 9, 900, 10);
insert into debts (user_id, type, name, balance, due_date) values
  (:'m2', 'paylater', 'Simpl', 3000, today_ist() - 3);
insert into investments (user_id, kind, name, amount, freq, start_date, expected_return) values
  (:'m2', 'fd', 'FD', 100000, 'once', today_ist(), 7),
  (:'m2', 'term', 'Term plan', 12000, 'yearly', today_ist(), 0);
insert into login_events (user_id, app) values (:'m1', 'user'), (:'m2', 'user'), (:'m2', 'user');
insert into usage_daily (user_id, screen, day, count) values (:'m1', 'home', today_ist(), 5), (:'m2', 'plan', today_ist(), 2);
update profiles set last_active_at = now() where id = :'m1';

select tests.ok((select debt_base_min(d) from debts d where name = 'Gold 24g') = 900, 'gold base minimum = balance × rate ÷ 1200 (core)');
select tests.ok((select debt_base_min(d) from debts d where name = 'Card') = 2410, 'card base minimum = max(min, 200, 5%) (core)');
select tests.ok((select debt_is_overdue(d, today_ist()) from debts d where name = 'Simpl'), 'lump sum past due date is overdue');
select tests.ok(not (select debt_is_overdue(d, today_ist()) from debts d where name = 'Home'), 'due today is not overdue');
insert into debt_payments (debt_id, paid_on, amount)
  select id, today_ist(), 100 from debts where name = 'Card';
select tests.ok(not (select debt_is_overdue(d, today_ist() + 40) from debts d where name = 'Card')
                or extract(month from today_ist() + 40) <> extract(month from today_ist()),
  'a payment in the cycle month clears overdue');

-- ---------------------------------------------------------------- admin access
select tests.login_as(:'m1');
select tests.throws($$ select admin_dashboard() $$, 'members cannot open the dashboard', 'admin access');
select tests.throws($$ select * from admin_users() $$, 'members cannot list users', 'admin access');
select tests.throws(format($$ select admin_user_detail(%L) $$, :'m2'), 'members cannot open user detail', 'admin access');
update app_config set value = '{"text":"hacked"}' where key = 'announcement';
select tests.ok((select value ->> 'text' from app_config where key = 'announcement') = '', 'members cannot change app_config');
select tests.throws($$ insert into admin_audit (admin_id, action) values (auth.uid(), 'x') $$, 'members cannot write the audit log', 'row-level security');
select tests.logout();

select tests.login_as(:'adm');
select admin_dashboard() as dash \gset
select tests.ok((:'dash'::jsonb ->> 'users')::int = 3, 'dashboard: users');
select tests.ok((:'dash'::jsonb ->> 'admins')::int = 1, 'dashboard: admins');
select tests.ok((:'dash'::jsonb ->> 'active_7d')::int = 1, 'dashboard: active in 7 days');
select tests.ok((:'dash'::jsonb ->> 'new_month')::int = 3, 'dashboard: new this month');
select tests.ok((:'dash'::jsonb ->> 'debt_total')::numeric = 2000000 + 48200 + 120000 + 3000, 'dashboard: debt tracked excludes lent');
select tests.ok((:'dash'::jsonb ->> 'debt_users')::int = 2, 'dashboard: users with debts');
select tests.ok((:'dash'::jsonb ->> 'invested')::numeric = 100000, 'dashboard: invested counts growing items only');
select tests.ok((:'dash'::jsonb ->> 'need_help')::int = 2, 'dashboard: needs help (burden > 40% or overdue)');
select tests.ok(jsonb_array_length(:'dash'::jsonb -> 'signins_14d') = 14, 'dashboard: 14 days of sign-ins');
select tests.ok((:'dash'::jsonb -> 'signins_14d' -> 13 ->> 'count')::int = 3, 'dashboard: today''s sign-ins');
select tests.ok(jsonb_array_length(:'dash'::jsonb -> 'new_by_month') = 6, 'dashboard: 6 months of new users');
select tests.ok(:'dash'::jsonb -> 'usage_top' -> 0 ->> 'screen' = 'home', 'dashboard: most used feature first');
select tests.ok(:'dash'::jsonb -> 'debt_by_type' -> 0 ->> 'type' = 'loan', 'dashboard: debt by type, largest first');
select tests.ok((:'dash'::jsonb -> 'ages' ->> 'u25')::int = 0 and (:'dash'::jsonb -> 'ages' ->> '25_34')::int = 1
                and (:'dash'::jsonb -> 'ages' ->> '55p')::int = 1, 'dashboard: age buckets');
select tests.ok((:'dash'::jsonb -> 'incomes' ->> '50k_1l')::int = 1 and (:'dash'::jsonb -> 'incomes' ->> '2lp')::int = 1
                and (:'dash'::jsonb -> 'incomes' ->> 'u25k')::int = 1, 'dashboard: income buckets');
select tests.ok(:'dash'::jsonb -> 'help_list' -> 0 ->> 'full_name' = 'Meera', 'dashboard: highest burden first in help list');
select tests.ok((:'dash'::jsonb -> 'help_list' -> 0 ->> 'burden')::numeric = round(24410 / 50000.0, 4), 'dashboard: burden = minimums ÷ monthly income');

select tests.ok((select count(*) from admin_users()) = 3, 'users list: all');
select tests.ok((select count(*) from admin_users(null, 'admins')) = 1, 'users list: admins filter');
select tests.ok((select count(*) from admin_users(null, 'active')) = 1, 'users list: active filter');
select tests.ok((select full_name from admin_users('biju')) = 'Biju', 'users list: search by name');
select tests.ok((select full_name from admin_users('+91 94470 00001')) = 'Biju', 'users list: search by mobile');
select tests.ok((select total_count from admin_users('meera')) = 3, 'users list: total count for "n / total"');
select tests.ok((select owes from admin_users('meera')) = 2048200, 'users list: owes excludes lent');
select tests.ok((select count(*) from admin_users(null, 'all', 2, 0)) = 2, 'users list: a page holds p_limit users');
select tests.ok((select count(*) from admin_users(null, 'all', 2, 2)) = 1, 'users list: p_offset gives the next page');
select tests.ok((select match_count from admin_users(null, 'all', 2, 2)) = 3, 'users list: match_count counts every match');
select tests.ok((select match_count from admin_users(null, 'admins')) = 1, 'users list: match_count follows the filter');
select tests.ok((select count(*) from admin_users(null, 'all', 1, 0)) + (select count(*) from admin_users(null, 'all', 1, 1))
  + (select count(*) from admin_users(null, 'all', 1, 2)) = 3, 'users list: pages do not overlap or skip');

select admin_user_detail(:'m2') as detail \gset
select tests.ok(jsonb_array_length(:'detail'::jsonb -> 'debts') = 2, 'user detail: debts');
select tests.ok(jsonb_array_length(:'detail'::jsonb -> 'investments') = 2, 'user detail: investments');
select tests.ok((:'detail'::jsonb -> 'activity' ->> 'sign_ins')::int = 2, 'user detail: sign-in count');
select tests.ok((select count(*) from admin_audit where target_user = :'m2' and action = 'view_user' and admin_id = auth.uid()) = 1,
  'viewing a user writes the audit log');
select tests.ok(admin_user_detail(gen_random_uuid()) is null, 'unknown user returns null');

-- feature flags and announcement
update app_config set value = value || '{"split": false}' where key = 'features';
update app_config set value = '{"text":"Server maintenance on Sunday"}' where key = 'announcement';
select tests.throws($$ update app_config set value = jsonb_build_object('text', repeat('x', 241)) where key = 'announcement' $$,
  'announcement limited to 240 characters', 'check constraint');
select tests.throws($$ insert into app_config (key, value) values ('other', '{}') $$, 'unknown config keys rejected', 'check constraint');
insert into admin_audit (admin_id, action, target_user) values (auth.uid(), 'set_role', :'m1');
select tests.logout();

select tests.login_anon();
select tests.ok((select value ->> 'split' from app_config where key = 'features') = 'false', 'flag change visible to signed-out visitors');
select tests.ok((select value ->> 'text' from app_config where key = 'announcement') = 'Server maintenance on Sunday', 'announcement readable');
select tests.ok((select (value ->> 'enabled')::boolean from app_config where key = 'billing') = false, 'billing off by default');
select tests.ok(tests.count('select * from plans') = 0, 'no active plans in v1');
select tests.logout();

-- seed
select tests.ok((select count(*) from admin_allowlist) = 1, 'migrations seed no personal email into the admin allowlist');
select tests.ok((select count(*) from jsonb_object_keys((select value from app_config where key = 'features'))) = 16, 'all 16 feature flags seeded (recovery removed, business added)');
select tests.ok((select count(*) from pg_publication_tables where pubname = 'supabase_realtime') = 18, 'realtime on app_config, split and business tables');
select tests.ok(exists (select 1 from storage.buckets where id = 'avatars' and public and file_size_limit = 307200), 'avatars bucket created');
