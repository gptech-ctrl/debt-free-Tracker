-- Regression tests for the 14 Dec 2026 security audit: each block replays an attack.

select tests.create_user('first.admin@example.com', '{"full_name":"Admin"}') as adm \gset
select tests.create_user('owner@example.com', '{"full_name":"Owner"}') as owner \gset
select tests.create_user('member@example.com', '{"full_name":"Member"}') as member \gset
select tests.create_user('victim@example.com', '{"full_name":"Victim Name","phone":"9000000077"}') as victim \gset

-- ---------------------------------------------------------------- M1: members can't promote themselves
select tests.login_as(:'owner');
insert into split_groups (name) values ('Flat') returning id as g \gset
select (select id from split_members where group_id = :'g' and user_id = auth.uid()) as m_owner \gset
select tests.logout();
-- Member joins (linked by the service role, as an invite acceptance would be).
insert into split_members (group_id, display_name, user_id, role, joined_at)
  values (:'g', 'Member', :'member', 'member', now());

select tests.login_as(:'member');
update split_members set user_id = null where id = :'m_owner';
select tests.logout();
select tests.ok((select role from split_members where group_id = :'g' and user_id = :'member') = 'member',
  'a member cannot trigger the owner hand-off to promote themselves');
select tests.ok((select user_id = :'owner'::uuid and role = 'owner' from split_members where id = :'m_owner'),
  'the owner row is unchanged');
select tests.ok((select count(*) from split_members where group_id = :'g' and role = 'owner') = 1, 'still exactly one owner');

-- The real hand-off (owner's account deleted) still works.
delete from auth.users where id = :'owner';
select tests.ok((select role from split_members where group_id = :'g' and user_id = :'member') = 'owner',
  'deleting the owner account still hands the group to the next member');

-- ---------------------------------------------------------------- M3: no linking by phone
select tests.login_as(:'member');
insert into split_members (group_id, display_name, invite_phone) values (:'g', 'By phone', '9000000077')
  returning id as m_phone \gset
select tests.ok((select user_id is null from split_members where id = :'m_phone'), 'an invite by phone does not link the account');
select tests.ok((select display_name from split_members where id = :'m_phone') = 'By phone', 'and does not copy the account name');

-- ---------------------------------------------------------------- M2: invite lookups are rate-limited
insert into split_members (group_id, display_name, invite_email)
  select :'g', 'P' || n, 'nobody' || n || '@example.com' from generate_series(1, 30) n;
select tests.throws(format($$ insert into split_members (group_id, display_name, invite_email) values (%L, 'X', 'x@example.com') $$, :'g'),
  'more than 30 invite lookups an hour are refused', 'Too many attempts');
select tests.logout();

-- ---------------------------------------------------------------- L1: push endpoints
select tests.login_as(:'member');
select tests.throws($$ insert into push_subscriptions (endpoint, p256dh, auth) values ('https://evil.example/hook', 'k', 's') $$,
  'push endpoints outside browser push services are refused', 'push_endpoint_known');
select tests.throws($$ insert into push_subscriptions (endpoint, p256dh, auth) values ('http://fcm.googleapis.com/x', 'k', 's') $$,
  'plain http endpoints are refused', 'push_endpoint_known');
insert into push_subscriptions (endpoint, p256dh, auth) values
  ('https://fcm.googleapis.com/fcm/send/a1', 'k', 's'),
  ('https://updates.push.services.mozilla.com/wpush/v2/a2', 'k', 's'),
  ('https://web.push.apple.com/a3', 'k', 's'),
  ('https://wns2-par02p.notify.windows.com/w/?token=a4', 'k', 's');
select tests.ok(tests.count('select * from push_subscriptions') = 4, 'Chrome, Firefox, Safari and Edge endpoints are accepted');
select tests.logout();

-- ---------------------------------------------------------------- L6: session revocation
insert into auth.sessions (user_id) values (:'victim'), (:'victim'), (:'member');
select tests.login_as(:'victim');
select tests.throws(format($$ select revoke_user_sessions(%L) $$, :'member'), 'clients cannot revoke sessions', 'permission denied');
select tests.logout();
select revoke_user_sessions(:'victim');
select tests.ok((select count(*) from auth.sessions where user_id = :'victim') = 0, 'revoke_user_sessions signs the user out everywhere');
select tests.ok((select count(*) from auth.sessions where user_id = :'member') = 1, 'other users keep their sessions');

-- ---------------------------------------------------------------- L5: avatar listing
insert into storage.objects (bucket_id, name) values ('avatars', :'victim' || '/avatar.jpg'), ('avatars', :'member' || '/avatar.jpg');
select tests.login_anon();
select tests.ok(tests.count('select * from storage.objects') = 0, 'signed-out visitors cannot list avatars');
select tests.logout();
select tests.login_as(:'member');
select tests.ok(tests.count('select * from storage.objects') = 1, 'users can list only their own avatar folder');
select tests.logout();

-- ---------------------------------------------------------------- M4: reset lookup limits
select tests.login_anon();
select set_config('request.headers', '{"x-forwarded-for":"198.51.100.9"}', false);
select tests.ok(email_for_reset('9000000077') = 'victim@example.com', 'reset lookup finds the account for a mobile');
select tests.ok(email_for_reset('9000000000') is null, 'reset lookup: unknown mobile returns null');
select email_for_reset('9000000077') from generate_series(1, 4);
select tests.throws($$ select email_for_reset('9000000077') $$, 'reset lookups per mobile are limited to 5 an hour', 'Too many attempts');
select tests.logout();

-- ---------------------------------------------------------------- input limits (direct API calls)
select tests.login_as(:'member');
select tests.throws($$ insert into debts (type, name, balance, notes) values ('loan', 'x', 1, repeat('a', 1001)) $$,
  'debt notes over 1000 characters are rejected', 'check constraint');
select tests.throws($$ insert into debts (type, name, balance, lender) values ('loan', 'x', 1, repeat('a', 121)) $$,
  'debt lender over 120 characters is rejected', 'check constraint');
insert into debts (type, name, balance, lender, notes) values ('loan', 'ok', 1, repeat('a', 120), repeat('a', 1000));
select tests.ok(tests.count('select * from debts where name = ''ok''') = 1, 'debt text at the limit is accepted');
select tests.throws($$ insert into investments (kind, name, amount, freq, start_date, notes) values ('rd', 'x', 1, 'monthly', '2026-01-10', repeat('a', 1001)) $$,
  'investment notes over 1000 characters are rejected', 'check constraint');
select tests.throws(format($$ update profiles set avatar_path = %L where id = auth.uid() $$, :'victim' || '/avatar.jpg'),
  'a profile cannot point at another user''s avatar', 'check constraint');
update profiles set avatar_path = auth.uid()::text || '/avatar.jpg' where id = auth.uid();
select tests.ok((select avatar_path from profiles where id = auth.uid()) = auth.uid()::text || '/avatar.jpg', 'own avatar path is accepted');
select tests.throws($$ update user_settings set budget = jsonb_build_object('x', repeat('a', 40000)) where user_id = auth.uid() $$,
  'settings blobs over 32 KB are rejected', 'check constraint');
select tests.logout();
