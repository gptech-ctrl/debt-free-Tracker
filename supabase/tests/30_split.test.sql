-- Shared groups (§7.13, §9.4, §9.5, §10.5).

select tests.create_user('first.admin@example.com', '{"full_name":"Admin"}') as adm \gset
select tests.create_user('you@example.com', '{"full_name":"You","phone":"9000000001"}') as you \gset
select tests.create_user('rahul@example.com', '{"full_name":"Rahul","phone":"9000000002"}') as rahul \gset
select tests.create_user('outsider@example.com', '{"full_name":"Outsider"}') as outsider \gset

-- ---------------------------------------------------------------- create group
select tests.login_as(:'you');
insert into split_groups (name, created_by) values ('Munnar trip', :'rahul') returning id as g \gset
select tests.ok((select created_by from split_groups where id = :'g') = auth.uid(), 'created_by is forced to the creator');
select tests.ok((select role from split_members where group_id = :'g' and user_id = auth.uid()) = 'owner', 'creator becomes the owner member');
select tests.ok((select display_name from split_members where group_id = :'g' and user_id = auth.uid()) = 'You', 'owner display name from profile');

-- invite an existing account by email (links now), by phone (links now), and an unknown email (placeholder)
insert into split_members (group_id, display_name, invite_email) values (:'g', 'R', ' RAHUL@example.com ') returning id as m_rahul \gset
insert into split_members (group_id, display_name, invite_email) values (:'g', 'Anu', 'anu@example.com') returning id as m_anu \gset
insert into split_members (group_id, display_name, invite_phone, user_id, role)
  values (:'g', 'Joseph', '+91 90000 00009', :'outsider', 'owner') returning id as m_joseph \gset
select tests.ok((select user_id from split_members where id = :'m_rahul') = :'rahul'::uuid, 'invite by email links an existing account');
select tests.ok((select display_name from split_members where id = :'m_rahul') = 'Rahul', 'linked member takes the account name');
select tests.ok((select user_id is null from split_members where id = :'m_anu'), 'unknown email stays a placeholder');
select tests.ok((select user_id is null and role = 'member' and invite_phone = '9000000009' from split_members where id = :'m_joseph'),
  'clients cannot set user_id or role on a member; phone normalised');
select (select id from split_members where group_id = :'g' and user_id = auth.uid()) as m_you \gset
update split_members set user_id = :'outsider', role = 'owner' where id = :'m_anu';
select tests.ok((select user_id is null and role = 'member' from split_members where id = :'m_anu'), 'clients cannot claim a placeholder or change roles');
select tests.logout();

-- the invited email signs up later and is linked automatically
select tests.create_user('Anu@Example.com', '{"full_name":"Anu Menon"}') as anu \gset
select tests.ok((select user_id from split_members where id = :'m_anu') = :'anu'::uuid, 'invite linked when the invited email signs up');
select tests.ok((select display_name from split_members where id = :'m_anu') = 'Anu Menon', 'display name updated on join');

-- ---------------------------------------------------------------- expenses (Munnar sample)
select tests.login_as(:'rahul');
select tests.ok(tests.count(format('select * from split_groups where id = %L', :'g')) = 1, 'joined member sees the group');
insert into split_expenses (group_id, title, amount, paid_by, mode) values (:'g', 'Dinner', 2400, :'m_rahul', 'equal') returning id as e1 \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values
  (:'e1', :'m_you', 1, 800), (:'e1', :'m_rahul', 1, 800), (:'e1', :'m_anu', 1, 800);
insert into split_settlements (group_id, from_member, to_member, amount) values (:'g', :'m_rahul', :'m_anu', 1000);
select tests.ok(tests.count(format('select * from split_expense_shares where expense_id = %L', :'e1')) = 3, 'member adds an expense with shares');
select tests.ok(tests.count('select * from member_profiles') = 3, 'member_profiles shows joined co-members (self, You, Anu)');
select tests.throws($$ select dob from member_profiles $$, 'member_profiles exposes no private columns', 'does not exist');
update split_groups set name = 'Renamed' where id = :'g';
select tests.ok((select name from split_groups where id = :'g') = 'Munnar trip', 'only the owner can rename the group');
select tests.logout();

-- ---------------------------------------------------------------- outsiders
select tests.login_as(:'outsider');
select tests.ok(tests.count('select * from split_groups') = 0, 'outsider cannot see the group');
select tests.ok(tests.count('select * from split_members') = 0, 'outsider cannot see members');
select tests.ok(tests.count('select * from split_expenses') = 0, 'outsider cannot see expenses');
select tests.ok(tests.count('select * from split_expense_shares') = 0, 'outsider cannot see shares');
select tests.ok(tests.count('select * from split_settlements') = 0, 'outsider cannot see settlements');
select tests.ok(tests.count('select * from member_profiles') = 1, 'outsider sees only themselves in member_profiles');
select tests.throws(format($$ insert into split_members (group_id, display_name) values (%L, 'Me') $$, :'g'),
  'outsider cannot add themselves to the group', 'row-level security');
select tests.throws(format($$ insert into split_expenses (group_id, title, amount, paid_by) values (%L, 'x', 1, %L) $$, :'g', :'m_rahul'),
  'outsider cannot add expenses', 'row-level security');
-- an outsider's own group cannot reference members of another group
insert into split_groups (name) values ('Other') returning id as g2 \gset
select (select id from split_members where group_id = :'g2' and user_id = auth.uid()) as m_out \gset
select tests.throws(format($$ insert into split_expenses (group_id, title, amount, paid_by) values (%L, 'x', 1, %L) $$, :'g2', :'m_rahul'),
  'payer must belong to the group', 'not in this group');
select tests.throws(format($$ insert into split_settlements (group_id, from_member, to_member, amount) values (%L, %L, %L, 5) $$, :'g2', :'m_out', :'m_rahul'),
  'settlement members must belong to the group', 'must be in this group');
select tests.logout();

select tests.login_as(:'rahul');
select tests.throws(format($$ insert into split_expense_shares (expense_id, member_id, value, share_amount) values (%L, %L, 1, 1) $$, :'e1', :'m_out'),
  'share member must belong to the expense''s group', null);
select tests.throws(format($$ update split_expenses set group_id = %L where id = %L $$, :'g2', :'e1'), 'expense cannot move groups', null);
select tests.logout();

-- ---------------------------------------------------------------- deleting members and groups
select tests.login_as(:'you');
select tests.throws(format($$ delete from split_members where id = %L $$, :'m_anu'), 'a member used in expenses cannot be removed', 'foreign key');
delete from split_members where id = :'m_joseph';
select tests.ok(tests.count(format('select * from split_members where id = %L', :'m_joseph')) = 0, 'owner removes an unused member');
select tests.logout();
select tests.login_as(:'rahul');
insert into split_members (group_id, display_name) values (:'g', 'Temp') returning id as m_temp \gset
delete from split_members where id = :'m_temp';
select tests.ok(tests.count(format('select * from split_members where id = %L', :'m_temp')) = 1, 'non-owners cannot remove members');
delete from split_groups where id = :'g';
select tests.ok(tests.count(format('select * from split_groups where id = %L', :'g')) = 1, 'non-owners cannot delete the group');
select tests.logout();

-- ---------------------------------------------------------------- account deletion keeps history
delete from auth.users where id = :'you';
select tests.ok((select user_id is null and display_name = 'You' from split_members where id = :'m_you'), 'deleted account becomes a named placeholder');
select tests.ok((select role from split_members where id = :'m_you') = 'member', 'placeholder loses the owner role');
select tests.ok((select role from split_members where id = :'m_rahul') = 'owner', 'ownership passes to the earliest joined member');
select tests.ok((select count(*) from split_expense_shares where expense_id = :'e1') = 3, 'expense shares survive, so balances still add up');
select tests.ok((select created_by is null from split_groups where id = :'g'), 'group creator reference cleared');

-- admins can see groups exist (for counts) but not their members
select tests.login_as(:'adm');
select tests.ok(tests.count('select * from split_groups') = 2, 'admin can list groups');
select tests.ok(tests.count('select * from split_expenses') = 0, 'admin cannot read group expenses');
select tests.logout();
