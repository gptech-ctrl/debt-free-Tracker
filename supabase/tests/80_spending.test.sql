-- Spending log and habits (§ Phase C): owner-only writes, admin read, export, limits.

select tests.create_user('first.admin@example.com', '{"full_name":"Admin"}') as adm \gset
select tests.create_user('sp.a@example.com', '{"full_name":"A"}') as a \gset
select tests.create_user('sp.b@example.com', '{"full_name":"B"}') as b \gset

select tests.login_as(:'a');
insert into expenses (amount, jar, category) values (15, 'wants', 'tea') returning id as a_exp \gset
insert into expenses (amount, jar, category, note, spent_on) values (227, 'needs', 'fund:0f3c2a10-aaaa-4bbb-8ccc-1234567890ab', 'Petrol', today_ist() - 1);
select tests.ok((select user_id from expenses where id = :'a_exp') = auth.uid(), 'expense owner defaults to the signed-in user');
select tests.ok((select spent_on from expenses where id = :'a_exp') = today_ist(), 'spent_on defaults to today (India time)');
select tests.throws($$ insert into expenses (amount, jar, category) values (0, 'wants', 'tea') $$, 'zero amount rejected', 'check constraint');
select tests.throws($$ insert into expenses (amount, jar, category) values (2000000000, 'wants', 'tea') $$, 'huge amount rejected', 'check constraint');
select tests.throws($$ insert into expenses (amount, jar, category) values (10, 'luxury', 'tea') $$, 'unknown jar rejected', 'check constraint');
select tests.throws($$ insert into expenses (amount, jar, category) values (10, 'wants', 'Tea <b>') $$, 'odd category rejected', 'check constraint');
select tests.throws($$ insert into expenses (amount, jar, category, note) values (10, 'wants', 'tea', repeat('a', 121)) $$, 'long note rejected', 'check constraint');
select tests.throws($$ insert into expenses (amount, jar, category, spent_on) values (10, 'wants', 'tea', today_ist() + 5) $$, 'future date rejected', 'check constraint');
update expenses set amount = 20 where id = :'a_exp';
select tests.ok((select amount from expenses where id = :'a_exp') = 20, 'owner edits own expense');
update user_settings set habits = '{"money_dates": {"2026-12": ["paid"]}}' where user_id = auth.uid();
select tests.ok((select habits -> 'money_dates' -> '2026-12' ->> 0 from user_settings where user_id = auth.uid()) = 'paid', 'owner saves Money Date ticks');
select tests.throws($$ update user_settings set habits = jsonb_build_object('x', repeat('a', 9000)) where user_id = auth.uid() $$,
  'habits over 8 KB rejected', 'check constraint');
select tests.throws($$ update user_settings set habits = '[]' where user_id = auth.uid() $$, 'habits must be an object', 'check constraint');
select tests.ok((select jsonb_array_length(export_my_data() -> 'expenses')) = 2, 'export includes expenses');
select tests.logout();

select tests.login_as(:'b');
select tests.ok(tests.count('select * from expenses') = 0, 'B sees no expenses of A');
update expenses set amount = 1 where id = :'a_exp';
delete from expenses where id = :'a_exp';
select tests.throws(format($$ insert into expenses (user_id, amount, jar, category) values (%L, 5, 'wants', 'tea') $$, :'a'),
  'B cannot add an expense for A', 'row-level security');
select tests.ok((select jsonb_array_length(export_my_data() -> 'expenses')) = 0, 'B''s export has none of A''s expenses');
select tests.logout();

select tests.login_as(:'adm');
select tests.ok(tests.count(format('select * from expenses where user_id = %L', :'a')) = 2, 'admin can read expenses');
update expenses set amount = 1 where id = :'a_exp';
delete from expenses where id = :'a_exp';
select tests.logout();

select tests.login_as(:'a');
select tests.ok((select amount from expenses where id = :'a_exp') = 20, 'others could not change or delete A''s expense');
delete from expenses where id = :'a_exp';
select tests.ok(tests.count('select * from expenses') = 1, 'owner deletes own expense');
-- Offline queue: the phone picks the id, so sending the same expense twice cannot make two rows.
insert into expenses (id, amount, jar, category) values ('30000000-0000-4000-8000-0000000000aa', 99, 'wants', 'shopping');
select tests.ok(tests.count('select * from expenses where id = ''30000000-0000-4000-8000-0000000000aa''') = 1, 'owner may choose the expense id');
select tests.throws($$ insert into expenses (id, amount, jar, category) values ('30000000-0000-4000-8000-0000000000aa', 99, 'wants', 'shopping') $$,
  'the same expense sent twice is refused as a duplicate', 'duplicate key');
select tests.logout();

select tests.ok(tests.count('select 1 from information_schema.role_table_grants where table_name = ''expenses'' and grantee = ''anon''') = 0,
  'signed-out visitors have no access to expenses');
