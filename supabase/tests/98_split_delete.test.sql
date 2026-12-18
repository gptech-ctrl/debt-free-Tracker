-- The owner deletes a group that has members, expenses, shares and settlements (Edit group →
-- Delete). Seen failing on a phone with "The server had a problem".

select tests.create_user('owner.del@example.com', '{"full_name":"Asha"}') as own \gset

select tests.login_as(:'own');
insert into split_groups (name, created_by) values ('Future mug cakes', :'own') returning id as g \gset
select id as m_own from split_members where group_id = :'g' and user_id = :'own' \gset
insert into split_members (group_id, display_name) values (:'g', 'Jeena') returning id as m_j \gset
insert into split_members (group_id, display_name) values (:'g', 'Ani') returning id as m_a \gset
insert into split_expenses (group_id, title, amount, paid_by, mode)
  values (:'g', 'Mugs', 900, :'m_j', 'equal') returning id as e \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values
  (:'e', :'m_own', 1, 300), (:'e', :'m_j', 1, 300), (:'e', :'m_a', 1, 300);
insert into split_settlements (group_id, from_member, to_member, amount) values (:'g', :'m_a', :'m_j', 300);

delete from split_groups where id = :'g';
select tests.ok(not exists (select 1 from split_groups where id = :'g'), 'the owner deletes a group with expenses and settlements');
select tests.ok(not exists (select 1 from split_members where group_id = :'g'), 'its members go with it');
select tests.ok(not exists (select 1 from split_expenses where group_id = :'g'), 'its expenses go with it');

-- An empty group (just the owner) deletes too.
insert into split_groups (name, created_by) values ('Empty', :'own') returning id as g2 \gset
delete from split_groups where id = :'g2';
select tests.ok(not exists (select 1 from split_groups where id = :'g2'), 'the owner deletes an empty group');
select tests.logout();

-- Removing one member who is in an expense is still refused.
select tests.login_as(:'own');
insert into split_groups (name, created_by) values ('Kept', :'own') returning id as g3 \gset
select id as m3_own from split_members where group_id = :'g3' and user_id = :'own' \gset
insert into split_members (group_id, display_name) values (:'g3', 'Ravi') returning id as m3_r \gset
insert into split_expenses (group_id, title, amount, paid_by, mode)
  values (:'g3', 'Tea', 100, :'m3_r', 'equal') returning id as e3 \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values
  (:'e3', :'m3_own', 1, 50), (:'e3', :'m3_r', 1, 50);
select tests.throws(format($$ delete from split_members where id = %L $$, :'m3_r'),
  'a member in an expense still cannot be removed on their own', 'foreign key');
select tests.logout();
