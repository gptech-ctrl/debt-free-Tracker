-- Split from an account: full amount out, my share in Spending, settlements are not income.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.login_as(:'asha');
insert into accounts (name, kind, opening, opened_on) values ('Savings', 'savings', 1000, today_ist() - 10)
  returning id as acc \gset
insert into split_groups (name, created_by) values ('Trip', :'asha') returning id as g \gset
select id as me from split_members where group_id = :'g' and user_id = auth.uid() \gset
insert into split_members (group_id, display_name) values (:'g', 'B') returning id as b \gset
insert into split_members (group_id, display_name) values (:'g', 'C') returning id as c \gset
insert into split_expenses (group_id, title, amount, paid_by, category, spent_on)
values (:'g', 'Dinner', 900, :'me', 'food', today_ist()) returning id as x \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount)
values (:'x', :'me', 1, 300), (:'x', :'b', 1, 300), (:'x', :'c', 1, 300);
select tests.ok((select count(*) = 0 from expenses), 'no account: Split behaves as before');

insert into account_links (source, source_id, account_id) values ('split_expenses', :'x', :'acc');
select tests.ok((select sum(amount) from account_movements()) = -900, 'full amount leaves the account');
select tests.ok((select count(*) = 1 and sum(amount) = 300 from expenses), 'only my share is spent');

update split_expense_shares set share_amount = 450, value = 450 where expense_id = :'x' and member_id = :'me';
select tests.ok((select amount from expenses) = 450, 'the share follows an edit');

insert into split_settlements (group_id, from_member, to_member, amount, paid_on)
values (:'g', :'b', :'me', 300, today_ist()) returning id as s \gset
insert into account_links (source, source_id, account_id) values ('split_settlements', :'s', :'acc');
select tests.ok((select sum(amount) from account_movements()) = -600, 'money settled with me comes in');
select tests.ok((select count(*) from incomes) = 0, 'and is not income');

delete from account_links where source = 'split_expenses';
select tests.ok((select count(*) = 0 from expenses), 'unlinking removes the share');
insert into account_links (source, source_id, account_id) values ('split_expenses', :'x', :'acc');
delete from accounts where id = :'acc';
select tests.ok((select count(*) = 1 from expenses), 'deleting the account keeps the spending history');
delete from split_expenses where id = :'x';
select tests.ok((select count(*) = 0 from expenses), 'deleting the split expense removes the share');
select tests.logout();
