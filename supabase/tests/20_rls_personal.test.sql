-- Personal data isolation (§9.5, §18): a user can't read or write another user's rows;
-- admins can read but not write; signed-out visitors get nothing.

select tests.create_user('first.admin@example.com', '{"full_name":"Admin"}') as adm \gset
select tests.create_user('a@example.com', '{"full_name":"A"}') as a \gset
select tests.create_user('b@example.com', '{"full_name":"B"}') as b \gset

-- A creates data
select tests.login_as(:'a');
insert into debts (type, name, balance, interest_rate, emi, due_day) values ('loan', 'Car loan', 300000, 9, 10000, 5) returning id as a_debt \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'a_debt', current_date, 10000);
insert into investments (kind, name, amount, freq, start_date) values ('rd', 'RD', 5000, 'monthly', '2026-01-10') returning id as a_inv \gset
insert into investment_payments (investment_id, due_date) values (:'a_inv', '2026-12-10');
insert into goals (name, monthly_amount, target_amount, start_month) values ('Goa', 3000, 25000, '2026-12-01');
insert into push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/abc', 'k', 's');
select tests.ok((select user_id from debts where id = :'a_debt') = auth.uid(), 'user_id defaults to the signed-in user');
select tests.ok((select user_id from debt_payments where debt_id = :'a_debt') = auth.uid(), 'payment owner set from the debt');
update user_settings set extra_monthly = 5000, strategy = 'snowball' where user_id = auth.uid();
select tests.ok((select extra_monthly from user_settings where user_id = auth.uid()) = 5000, 'user updates own settings');
select tests.throws($$ insert into debts (type, name, balance, interest_rate) values ('loan', 'x', 1, 61) $$, 'rate above 60% rejected', 'check constraint');
select tests.throws($$ insert into debts (type, name, balance, due_day) values ('loan', 'x', 1, 32) $$, 'due day above 31 rejected', 'check constraint');
select tests.throws($$ insert into goals (name, monthly_amount, target_amount, start_month) values ('x', 1, 10, '2026-12-05') $$,
  'goal start month must be the 1st', 'check constraint');
select tests.logout();

-- B cannot see or touch A's rows
select tests.login_as(:'b');
select tests.ok(tests.count('select * from debts') = 0, 'B sees no debts of A');
select tests.ok(tests.count('select * from debt_payments') = 0, 'B sees no payments of A');
select tests.ok(tests.count('select * from investments') = 0, 'B sees no investments of A');
select tests.ok(tests.count('select * from investment_payments') = 0, 'B sees no investment payments of A');
select tests.ok(tests.count('select * from goals') = 0, 'B sees no goals of A');
select tests.ok(tests.count('select * from user_settings') = 1, 'B sees only their own settings');
select tests.ok(tests.count('select * from push_subscriptions') = 0, 'B sees no push subscriptions of A');
update debts set balance = 0 where id = :'a_debt';
delete from goals;
select tests.throws(format($$ insert into debts (user_id, type, name, balance) values (%L, 'card', 'x', 1) $$, :'a'),
  'B cannot insert a debt for A', 'row-level security');
select tests.throws(format($$ insert into debt_payments (debt_id, paid_on, amount) values (%L, current_date, 1) $$, :'a_debt'),
  'B cannot add a payment to A''s debt', 'row-level security');
select tests.throws(format($$ insert into investment_payments (investment_id, due_date) values (%L, '2027-01-10') $$, :'a_inv'),
  'B cannot mark A''s investment due paid', 'row-level security');
insert into debts (type, name, balance) values ('card', 'B card', 1000) returning id as b_debt \gset
select tests.throws(format($$ update debts set user_id = %L where id = %L $$, :'a', :'b_debt'),
  'B cannot hand a debt to A', 'row-level security');
select tests.throws($$ insert into user_settings (user_id) values (auth.uid()) $$, 'settings rows are created by the trigger only');
select tests.logout();
select tests.ok((select balance from debts where id = :'a_debt') = 300000, 'A''s debt unchanged after B''s update attempt');
select tests.ok((select count(*) from goals where user_id = :'a') = 1, 'A''s goal survived B''s delete attempt');

-- Admin reads everything, writes nothing
select tests.login_as(:'adm');
select tests.ok(tests.count(format('select * from debts where user_id = %L', :'a')) = 1, 'admin can read A''s debts');
select tests.ok(tests.count(format('select * from profiles where id = %L', :'a')) = 1, 'admin can read A''s profile');
select tests.ok(tests.count('select * from push_subscriptions') = 0, 'admin cannot read push subscriptions');
update debts set balance = 1 where id = :'a_debt';
delete from debts where id = :'a_debt';
update profiles set full_name = 'Changed by admin' where id = :'a';
select tests.logout();
select tests.ok((select balance from debts where id = :'a_debt') = 300000, 'admin cannot edit A''s debt (read-only)');
select tests.ok((select full_name from profiles where id = :'a') = 'A', 'admin cannot edit A''s profile directly');

-- Anonymous visitors
select tests.login_anon();
select tests.throws($$ select * from debts $$, 'anon cannot read debts', 'permission denied');
select tests.throws($$ select * from user_settings $$, 'anon cannot read settings', 'permission denied');
select tests.throws($$ select * from member_profiles $$, 'anon cannot read member_profiles', 'permission denied');
select tests.ok(tests.count('select * from app_config') = 3, 'anon can read app_config (registration flag)');
select tests.logout();

-- Service-only tables are closed to every client
select tests.login_as(:'adm');
select tests.throws($$ select * from recovery_codes $$, 'recovery_codes closed to clients (even admins)', 'permission denied');
select tests.throws($$ select * from notifications_log $$, 'notifications_log closed to clients', 'permission denied');
select tests.throws($$ select * from rate_limits $$, 'rate_limits closed to clients', 'permission denied');
select tests.throws($$ select * from admin_allowlist $$, 'admin_allowlist closed to clients', 'permission denied');
select tests.throws($$ select * from admin_user_stats $$, 'admin_user_stats view closed to clients', 'permission denied');
select tests.logout();

-- Closing a debt stamps closed_at; reopening clears it
update debts set closed = true where id = :'a_debt';
select tests.ok((select closed_at is not null from debts where id = :'a_debt'), 'closing sets closed_at');
update debts set closed = false where id = :'a_debt';
select tests.ok((select closed_at is null from debts where id = :'a_debt'), 'reopening clears closed_at');

-- Every public table has RLS on
select tests.ok(not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity), 'RLS enabled on every public table');

-- Account deletion cascades the user's data
delete from auth.users where id = :'a';
select tests.ok((select count(*) from debts where user_id = :'a') + (select count(*) from investments where user_id = :'a')
              + (select count(*) from goals where user_id = :'a') + (select count(*) from user_settings where user_id = :'a') = 0,
  'deleting the auth user removes all their data');
