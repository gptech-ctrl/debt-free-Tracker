-- Sign-up trigger, protected profile columns, last-admin rule and user RPCs (§9.4, §9.6).

-- ---------------------------------------------------------------- handle_new_user
select tests.create_user('First.Admin@example.com',
  '{"full_name":"Anand","phone":"+91 98765 43210","dob":"1990-06-01","annual_income":"1020000","lang":"ml"}') as admin_id \gset
select tests.create_user('anu@example.com', '{"full_name":"Anu","phone":"09876500001","annual_income":"600000"}') as anu \gset
select tests.create_user('rahul@example.com', '{"full_name":"Rahul","phone":"9876500002"}') as rahul \gset

select tests.ok((select role from profiles where id = :'admin_id') = 'admin', 'allowlisted email becomes admin (case-insensitive)');

-- An allowlisted email that isn't confirmed yet stays a member until confirmation (audit L4).
insert into admin_allowlist (email) values ('second.admin@example.com');
insert into auth.users (email, raw_user_meta_data)
  values ('second.admin@example.com', '{"full_name":"Second","dob":"1991-01-01"}') returning id as admin2 \gset
select tests.ok((select role from profiles where id = :'admin2') = 'user', 'unconfirmed allowlisted email is not an admin yet');
update auth.users set email_confirmed_at = now() where id = :'admin2';
select tests.ok((select role from profiles where id = :'admin2') = 'admin', 'allowlisted email becomes admin once confirmed');
update profiles set role = 'user' where id = :'admin2';
delete from admin_allowlist where email = 'second.admin@example.com';

-- is_demo can only come from app metadata, never from what the user signs up with (audit L3).
select tests.create_user('fake.demo@example.com', '{"is_demo":true}') as fakedemo \gset
select tests.ok(not (select is_demo from profiles where id = :'fakedemo'), 'sign-up metadata cannot mark an account as demo');
insert into auth.users (email, raw_user_meta_data, raw_app_meta_data)
  values ('real.demo@example.com', '{"dob":"1990-01-01"}', '{"is_demo":true}') returning id as realdemo \gset
select tests.ok((select is_demo from profiles where id = :'realdemo'), 'app metadata (service role) marks demo accounts');
select tests.ok((select role from profiles where id = :'anu') = 'user', 'other users are members');
select tests.ok((select email from profiles where id = :'admin_id') = 'first.admin@example.com', 'email stored lower-case');
select tests.ok((select phone from profiles where id = :'admin_id') = '9876543210', '+91 phone normalised');
select tests.ok((select phone from profiles where id = :'anu') = '9876500001', 'leading-0 phone normalised');
select tests.ok((select monthly_income from profiles where id = :'admin_id') = 85000, 'monthly income = annual ÷ 12 (₹10,20,000 → ₹85,000)');
select tests.ok((select lang from profiles where id = :'admin_id') = 'ml', 'language from sign-up');
select tests.ok((select (budget ->> 'income')::numeric from user_settings where user_id = :'admin_id') = 85000, 'budget income = annual ÷ 12');
select tests.ok((select budget ->> 'preset' from user_settings where user_id = :'admin_id') = 'jars', 'new accounts start on the salary jars split');
select tests.ok((select (retirement ->> 'age')::int from user_settings where user_id = :'admin_id')
                = extract(year from age(today_ist(), date '1990-06-01'))::int, 'retirement age = age from dob');
select tests.ok((select (retirement ->> 'ret_age')::int from user_settings where user_id = :'admin_id') = 60, 'retirement defaults');

select tests.throws($$ select tests.create_user('dup@example.com', '{"phone":"98765 43210"}') $$,
  'duplicate mobile is rejected', 'mobile number already exists');
select tests.throws($$ insert into auth.users (email, raw_user_meta_data) values ('nodob@example.com', '{"full_name":"X"}') $$,
  'date of birth is required', 'Date of birth');
select tests.throws($$ select tests.create_user('badphone@example.com', '{"phone":"12345"}') $$,
  'invalid mobile is rejected by the check constraint', 'check constraint');

-- email changes in auth flow into profiles
update auth.users set email = 'Rahul.N@example.com' where id = :'rahul';
select tests.ok((select email from profiles where id = :'rahul') = 'rahul.n@example.com', 'email change syncs to profile');

-- ---------------------------------------------------------------- protected columns
select tests.login_as(:'anu');
update profiles set full_name = 'Anu M', lang = 'en', currency = 'AED', install_prompt_seen = true where id = auth.uid();
select tests.ok((select full_name || currency from profiles where id = auth.uid()) = 'Anu MAED', 'user updates own name, language, currency');
select tests.throws($$ update profiles set role = 'admin' where id = auth.uid() $$, 'user cannot make themselves admin', 'change this field');
select tests.throws($$ update profiles set disabled = true where id = auth.uid() $$, 'user cannot change disabled', 'change this field');
select tests.throws($$ update profiles set is_demo = true where id = auth.uid() $$, 'user cannot change is_demo', 'change this field');
select tests.throws($$ update profiles set login_count = 999 where id = auth.uid() $$, 'user cannot change login count', 'change this field');
select tests.throws($$ update profiles set email = 'x@y.com' where id = auth.uid() $$, 'user cannot change email directly', 'change this field');
update profiles set full_name = 'Hacked' where id = :'rahul';
select tests.ok((select count(*) from profiles where full_name = 'Hacked') = 0, 'user cannot update someone else''s profile');
select tests.ok(tests.count('select * from profiles') = 1, 'user sees only their own profile');
select tests.throws($$ insert into profiles (id, full_name, email, dob) values (gen_random_uuid(), 'x', 'x@x.com', '2000-01-01') $$,
  'clients cannot insert profiles');
select tests.logout();

-- must_change_password: set by service role (admin action), cleared by the user's RPC
update profiles set must_change_password = true where id = :'anu';
select tests.login_as(:'anu');
select tests.throws($$ update profiles set must_change_password = false where id = auth.uid() $$, 'user cannot clear must_change directly', 'change this field');
select tests.throws($$ select clear_must_change() $$, 'clear_must_change() refuses while the temporary password is unchanged', 'new password first');
select tests.logout();
update auth.users set encrypted_password = extensions.crypt('N3w-passw0rd', extensions.gen_salt('bf', 4)) where id = :'anu';
select tests.login_as(:'anu');
select clear_must_change();
select tests.ok(not (select must_change_password from profiles where id = auth.uid()), 'clear_must_change() clears the flag after a new password');
select tests.throws($$ select * from must_change_snapshots $$, 'clients cannot read password snapshots', 'permission denied');
select tests.logout();
select tests.ok(not exists (select 1 from must_change_snapshots where user_id = :'anu'), 'snapshot removed once cleared');

-- ---------------------------------------------------------------- last admin
select tests.throws(format($$ update profiles set role = 'user' where id = %L $$, :'admin_id'), 'last admin cannot be demoted', 'admin must remain');
select tests.throws(format($$ update profiles set disabled = true where id = %L $$, :'admin_id'), 'last admin cannot be disabled', 'admin must remain');
select tests.throws(format($$ delete from auth.users where id = %L $$, :'admin_id'), 'last admin cannot be deleted', 'admin must remain');
update profiles set role = 'admin' where id = :'anu';
update profiles set role = 'user' where id = :'admin_id';
select tests.ok((select count(*) from profiles where role = 'admin') = 1, 'demoting works when another admin remains');
update profiles set role = 'admin' where id = :'admin_id';
update profiles set role = 'user' where id = :'anu';

-- ---------------------------------------------------------------- log_login / log_screen
select tests.login_as(:'rahul');
select log_login('user', 'test-agent');
select log_screen('home');
select log_screen('home');
select log_screen('debts');
select tests.throws($$ select log_login('admin') $$, 'members cannot log an admin sign-in', 'admin access');
select tests.throws($$ select log_screen('nope') $$, 'unknown screens are rejected', 'Unknown screen');
select tests.throws($$ insert into login_events (user_id, app) values (auth.uid(), 'user') $$, 'login_events only via RPC');
select tests.ok(tests.count('select * from usage_daily') = 0, 'members cannot read usage_daily');
select tests.logout();
select tests.ok((select login_count from profiles where id = :'rahul') = 1, 'log_login counts the sign-in');
select tests.ok((select last_active_at is not null and last_login_at is not null from profiles where id = :'rahul'), 'log_login sets timestamps');
select tests.ok((select count from usage_daily where user_id = :'rahul' and screen = 'home') = 2, 'log_screen upserts +1');

-- ---------------------------------------------------------------- email_for_phone_login / phone_available
select tests.login_anon();
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.7, 10.0.0.1"}', false);
select tests.ok(email_for_phone_login('+91 98765 00002', 'Passw0rd!') = 'rahul.n@example.com', 'mobile + right password resolves to email');
select tests.ok(email_for_phone_login('9876500002', 'wrong-password') is null, 'mobile + wrong password reveals nothing (audit M4)');
select tests.ok(email_for_phone_login('9000000000', 'Passw0rd!') is null, 'unknown mobile returns null');
select tests.ok(email_for_phone_login('hello', 'Passw0rd!') is null, 'garbage returns null');
select tests.ok(email_for_phone_login('9876500002', '') is null, 'empty password returns null');
select tests.ok(not exists (select 1 from pg_proc where proname = 'email_for_identifier'), 'old email lookup is gone');
select tests.ok(not phone_available('9876500002'), 'phone_available: taken');
select tests.ok(phone_available('9123456789'), 'phone_available: free');
select tests.throws($$ select * from profiles $$, 'anon cannot read profiles', 'permission denied');
-- per-identifier limit: 10 per 10 minutes
select email_for_phone_login('9876500002', 'guess-' || g) from generate_series(1, 8) g;
select tests.throws($$ select email_for_phone_login('9876500002', 'Passw0rd!') $$, 'password guesses per mobile are rate-limited', 'Too many attempts');
select tests.throws($$ select hit_rate_limit('x', 'y', 1, interval '1 minute') $$, 'rate limiter not callable by clients', 'permission denied');
select tests.logout();
