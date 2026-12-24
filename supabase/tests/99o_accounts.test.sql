-- Accounts, moves and links (spec 2026-12-29, stage Accounts).

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

create function tests.bal(p_id uuid) returns numeric language plpgsql as
$$ begin return (select a.opening + coalesce((select sum(m.amount) from account_movements() m where m.account_id = a.id), 0) from accounts a where a.id = p_id); end $$;
grant execute on function tests.bal(uuid) to authenticated;

select tests.login_as(:'asha');
insert into accounts (name, kind, opening, opened_on, is_default) values ('HDFC', 'savings', 1000, '2026-01-01', true) returning id as sav \gset
insert into accounts (name, kind, opened_on) values ('Cash', 'cash', '2026-01-01') returning id as cash \gset
insert into debts (type, name, balance) values ('card', 'Regalia', 500) returning id as card \gset
insert into debts (type, name, balance) values ('lent', 'Ravi', 900) returning id as lent \gset
insert into expenses (amount, jar, category, spent_on) values (100, 'needs', 'food', '2026-02-01') returning id as sp \gset
insert into expenses (amount, jar, category, spent_on, paid_with) values (70, 'needs', 'food', '2026-02-01', :'card') returning id as oncard \gset
insert into expenses (amount, jar, category, spent_on) values (60, 'needs', 'food', '2025-12-31') returning id as old \gset
insert into incomes (amount, source, received_on) values (500, 'Salary', '2026-02-01') returning id as inc \gset
insert into debt_payments (debt_id, amount, paid_on) values (:'card', 200, '2026-02-02') returning id as cp \gset
insert into debt_payments (debt_id, amount, paid_on) values (:'lent', 50, '2026-02-02') returning id as lp \gset


insert into account_links (source, source_id, account_id)
select s, i, :'sav' from (values ('expenses', :'sp'::uuid), ('expenses', :'oncard'), ('expenses', :'old'),
  ('incomes', :'inc'), ('debt_payments', :'cp'), ('debt_payments', :'lp')) v(s, i);
select tests.ok(tests.bal(:'sav') = 1000 - 100 + 500 - 200 + 50,
  'spend, income, card payment and money got back; a card spend and one before opening move nothing');

insert into account_moves (from_id, to_id, amount, moved_on, kind) values (:'sav', :'cash', 300, '2026-02-03', 'transfer');
insert into account_moves (to_id, amount, moved_on, kind) values (:'cash', 5, '2026-02-03', 'adjust');
select tests.ok((tests.bal(:'sav'), tests.bal(:'cash')) = (950, 305), 'a transfer moves both sides; an adjustment one');
select tests.throws(format('insert into account_moves (from_id, to_id, amount, kind) values (%L, %L, 1, ''transfer'')', :'sav', :'sav'), 'to itself is refused');
select tests.throws(format('insert into account_moves (from_id, amount, kind) values (%L, 0, ''adjust'')', :'sav'), 'zero is refused');

delete from expenses where id = :'sp';
select tests.ok(tests.bal(:'sav') = 1050, 'a deleted spend gives the money back');

update accounts set is_default = true where id = :'cash';
select tests.ok((select not is_default from accounts where id = :'sav'), 'one default among personal accounts');
insert into accounts (name, kind, is_default) values ('Till', 'biz_cash', true);
select tests.ok((select is_default from accounts where id = :'cash'), 'business has its own default');

insert into accounts (name, kind, opened_on) values ('Old', 'savings', '2026-01-01') returning id as gone \gset
insert into account_moves (from_id, to_id, amount, moved_on, kind) values (:'gone', :'cash', 40, '2026-02-04', 'transfer');
insert into account_moves (to_id, amount, moved_on, kind) values (:'gone', 7, '2026-02-04', 'adjust');
delete from accounts where id = :'gone';
select tests.ok(tests.bal(:'cash') = 345 and (select count(*) = 3 from account_moves),
  'deleting an account keeps the other side of its transfer and drops its own adjustment');
delete from account_moves where from_id is null and to_id = :'cash' and amount = 40;

insert into bpt_projects (name) values ('Cakes') returning id as p \gset
select id as me from bpt_partners where project_id = :'p' \gset
insert into bpt_partners (project_id, display_name) values (:'p', 'Ravi') returning id as ravi \gset
insert into bpt_orders (project_id, customer_name) values (:'p', 'Meera') returning id as o \gset
insert into bpt_payments (project_id, order_id, amount, received_by, paid_on)
  values (:'p', :'o', 80, :'me', '2026-02-05') returning id as got \gset
insert into account_links (source, source_id, account_id) values ('bpt_payments', :'got', :'cash');
select tests.ok(tests.bal(:'cash') = 385, 'money I received counts');
update bpt_payments set received_by = :'ravi' where id = :'got';
select tests.ok(tests.bal(:'cash') = 305, 'money a partner received does not');
delete from account_links where source_id = :'got';

select export_my_data() as x \gset
select tests.ok(jsonb_array_length(:'x'::jsonb -> 'accounts') = 3 and jsonb_array_length(:'x'::jsonb -> 'account_moves') = 2
  and jsonb_array_length(:'x'::jsonb -> 'account_links') = 6, 'export has accounts, moves and links');

select tests.login_as(:'ben');
select tests.ok((select count(*) = 0 from accounts) and (select count(*) = 0 from account_links), 'another person sees none');
select tests.throws(format('insert into account_links (source, source_id, account_id) values (''incomes'', %L, %L)', :'inc', :'sav'), 'no link to someone else''s account');
select tests.throws(format('insert into account_moves (to_id, amount, kind) values (%L, 1, ''adjust'')', :'sav'), 'no move into someone else''s account');

select tests.login_as(:'asha');
select restore_my_data(:'x'::jsonb - 'exported_at' - 'profile' - 'business' - 'split_groups' - 'notifications');
select tests.ok(tests.bal(:'cash') = 305 and (select count(*) = 3 from accounts) and (select count(*) = 6 from account_links),
  'restore puts accounts, moves and links back once');
select erase_my_data();
select tests.ok((select count(*) = 0 from accounts) and (select count(*) = 0 from account_moves) and (select count(*) = 0 from account_links), 'erase leaves none');
select tests.logout();
