-- Shop tabs (v2 §3): owner-only, purchases are spends on an open tab, payments, limits.
select tests.create_user('tabs@example.com', '{"full_name":"Anu"}') as me \gset
select tests.create_user('other@example.com', '{"full_name":"Bo"}') as other \gset

select tests.login_as(:'me');
insert into credit_tabs (shop, purpose, clear_by) values ('Ravi Paints', 'Home painting', '2027-01-15') returning id as tab \gset
insert into expenses (amount, jar, category, tab_id, spent_on) values (30000, 'needs', 'home', :'tab', '2026-11-28') returning id as e1 \gset
insert into expenses (amount, jar, category, tab_id) values (5200, 'needs', 'home', :'tab');
insert into tab_payments (tab_id, amount, mode) values (:'tab', 15000, 'upi') returning id as tp \gset
select tests.ok((select sum(amount) from expenses where tab_id = :'tab') - (select sum(amount) from tab_payments where tab_id = :'tab') = 20200, 'bought − paid = due');

insert into debts (type, name, balance, interest_rate, emi, due_day) values ('card', 'HDFC', 1000, 42, 0, 5) returning id as card \gset
select tests.throws(format($$insert into expenses (amount, jar, category, tab_id, paid_with) values (10, 'needs', 'home', %L, %L)$$, :'tab', :'card'),
  'a purchase is on a card or a tab, not both', 'expenses_card_or_tab');
select tests.throws($$insert into tab_payments (tab_id, amount) values ('00000000-0000-0000-0000-000000000000', 10)$$,
  'no payment to a tab that is not mine');

-- Closing: no new purchases, but old ones can still be edited and payments still recorded.
update credit_tabs set closed_at = now() where id = :'tab';
select tests.throws(format($$insert into expenses (amount, jar, category, tab_id) values (10, 'needs', 'home', %L)$$, :'tab'),
  'no new purchase on a closed tab', 'closed');
update expenses set note = 'Paint, 4 colours' where id = :'e1';
select tests.ok((select note from expenses where id = :'e1') = 'Paint, 4 colours', 'an old purchase can still be edited');
insert into tab_payments (tab_id, amount) values (:'tab', 100);
update credit_tabs set closed_at = null where id = :'tab';

-- Up to 30 open tabs.
insert into credit_tabs (shop) select 'Shop ' || g from generate_series(1, 29) g;
select tests.throws($$insert into credit_tabs (shop) values ('One too many')$$, '31st open tab refused', 'Up to 30');
update credit_tabs set closed_at = now() where shop = 'Shop 1';
insert into credit_tabs (shop) values ('After closing one');
update credit_tabs set user_id = (select id from profiles where email = 'other@example.com') where shop = 'Shop 2';
select tests.ok((select user_id = auth.uid() from credit_tabs where shop = 'Shop 2'), 'a tab can''t be given to someone else');

-- Someone else sees nothing and can't use my tab.
select tests.login_as(:'other');
select tests.ok(tests.count('select 1 from credit_tabs') = 0, 'another user sees no tabs');
select tests.ok(tests.count('select 1 from tab_payments') = 0, 'another user sees no tab payments');
select tests.throws(format($$insert into expenses (amount, jar, category, tab_id) values (10, 'needs', 'home', %L)$$, :'tab'),
  'can''t put a purchase on someone else''s tab', 'row-level security');
select tests.throws(format($$insert into tab_payments (tab_id, amount) values (%L, 10)$$, :'tab'),
  'can''t pay someone else''s tab', 'row-level security');
select tests.login_anon();
select tests.throws('select * from credit_tabs', 'signed-out visitors can''t read tabs', 'permission denied');

-- Export includes tabs.
select tests.login_as(:'me');
select tests.ok(jsonb_array_length(export_my_data() -> 'credit_tabs') = 31, 'Your data includes tabs');
select tests.ok(jsonb_array_length(export_my_data() -> 'tab_payments') = 2, 'Your data includes tab payments');
select tests.logout();
