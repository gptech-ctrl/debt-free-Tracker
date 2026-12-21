-- More › Your data (spec 2026-12-21): erase all data, the view-only lock it leaves on shared
-- groups and projects, and restore from a backup file.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset
select tests.create_user('chitra@example.com', '{"full_name":"Chitra"}') as chitra \gset

-- ================================================================= Ben's own data
select tests.login_as(:'ben');
insert into debts (type, name, balance, interest_rate, emi, due_day, statement_day)
  values ('card', 'Ben card', 1000, 40, 0, 5, 20) returning id as ben_card \gset
insert into credit_tabs (shop) values ('Ben shop') returning id as ben_tab \gset
insert into expenses (amount, jar, category) values (90, 'needs', 'groceries');
-- Ben's group, Asha and Chitra join.
insert into split_groups (name) values ('Ben trip') returning id as g_ben \gset
select id as gb_ben from split_members where group_id = :'g_ben' and user_id = :'ben' \gset
insert into split_members (group_id, display_name, invite_email) values (:'g_ben', 'A', 'asha@example.com') returning id as gb_asha \gset
insert into split_members (group_id, display_name, invite_email) values (:'g_ben', 'C', 'chitra@example.com');
-- Ben's project, Asha is a partner.
insert into bpt_projects (name) values ('Ben cakes') returning id as p_ben \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'p_ben', 'A', 'asha@example.com') returning id as pb_asha \gset

-- ================================================================= Asha's data
select tests.login_as(:'asha');
insert into debts (type, name, balance, interest_rate, emi, due_day, statement_day)
  values ('card', 'Asha card', 20000, 42, 0, 5, 20) returning id as card \gset
insert into debts (type, name, balance, interest_rate, emi, due_day, split_group_id)
  values ('lent', 'Ben trip share', 500, 0, 0, 5, :'g_ben') returning id as lent \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'card', current_date, 1000);
insert into investments (kind, name, amount, freq, start_date) values ('rd', 'RD', 5000, 'monthly', '2026-01-10') returning id as inv \gset
insert into investment_payments (investment_id, due_date) values (:'inv', '2026-11-10');
insert into goals (name, monthly_amount, target_amount, start_month) values ('Goa', 3000, 25000, '2026-12-01');
insert into expenses (amount, jar, category, paid_with) values (500, 'wants', 'eat_out', :'card') returning id as ex_card \gset
insert into credit_tabs (shop) values ('Ravi Paints') returning id as tab \gset
insert into expenses (amount, jar, category, tab_id) values (3000, 'needs', 'home', :'tab');
insert into tab_payments (tab_id, amount) values (:'tab', 1000);
-- A closed tab with a purchase on it (restore has to put the purchase back).
insert into credit_tabs (shop) values ('Old shop') returning id as tab_old \gset
insert into expenses (amount, jar, category, tab_id) values (200, 'needs', 'home', :'tab_old');
update credit_tabs set closed_at = now() where id = :'tab_old';
insert into incomes (amount, source, bpt_project_id) values (4000, 'Cake profit', :'p_ben');
insert into incomes (amount, source) values (1000, 'Gift');
update user_settings set budget = budget || '{"preset":"custom"}', strategy = 'snowball' where user_id = :'asha';
-- Spends in Ben's group and bills in Ben's project, added by Asha.
insert into split_expenses (group_id, title, amount, paid_by) values (:'g_ben', 'Fuel', 900, :'gb_asha') returning id as ge_asha \gset
insert into bpt_expenses (project_id, title, amount, paid_by) values (:'p_ben', 'Flour', 600, :'pb_asha') returning id as be_asha \gset

-- Owned, not shared: a group and a project with only a placeholder.
insert into split_groups (name) values ('Solo') returning id as g_solo \gset
insert into split_members (group_id, display_name, invite_email) values (:'g_solo', 'Dina', 'dina@example.com');
insert into bpt_projects (name) values ('Solo shop') returning id as p_solo \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'p_solo', 'Dina', 'dina@example.com');

-- Owned, shared: Ben and Chitra joined; Dina invited, not joined yet.
insert into split_groups (name) values ('Munnar') returning id as g_shared \gset
select id as gs_asha from split_members where group_id = :'g_shared' and user_id = :'asha' \gset
insert into split_members (group_id, display_name, invite_email) values (:'g_shared', 'B', 'ben@example.com') returning id as gs_ben \gset
insert into split_members (group_id, display_name, invite_email) values (:'g_shared', 'C', 'chitra@example.com');
insert into split_members (group_id, display_name, invite_email) values (:'g_shared', 'Dina', 'dina@example.com') returning id as gs_dina \gset
insert into split_expenses (group_id, title, amount, paid_by) values (:'g_shared', 'Stay', 3000, :'gs_asha') returning id as gse \gset
insert into bpt_projects (name) values ('Plum cakes') returning id as p_shared \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'p_shared', 'B', 'ben@example.com');
insert into bpt_partners (project_id, display_name, invite_email) values (:'p_shared', 'Dina', 'dina@example.com') returning id as ps_dina \gset
select id as ps_asha from bpt_partners where project_id = :'p_shared' and user_id = :'asha' \gset
insert into bpt_expenses (project_id, title, amount, paid_by) values (:'p_shared', 'Boxes', 800, :'ps_asha');
select tests.logout();
insert into app_notifications (user_id, kind) values (:'asha', 'test');
insert into notifications_log (user_id, kind, ref_type, ref_id, due_date) values (:'asha', 'due', 'debt', :'card', current_date);

-- Snapshot before the erase, for the restore tests further down.
select tests.login_as(:'asha');
select export_my_data() as snap \gset
select tests.logout();
select count(*) as ben_rows_before from (
  select id from debts where user_id = :'ben' union all select id from credit_tabs where user_id = :'ben'
  union all select id from expenses where user_id = :'ben') x \gset

-- ================================================================= erase
select tests.login_anon();
select tests.throws('select erase_my_data()', 'anon cannot erase', 'permission denied');
select tests.login_as(:'asha');
select erase_my_data();
select tests.logout();

select tests.ok(not exists (select 1 from debts where user_id = :'asha'), 'erase: debts gone');
select tests.ok(not exists (select 1 from debt_payments where user_id = :'asha'), 'erase: debt payments gone');
select tests.ok(not exists (select 1 from investments where user_id = :'asha')
                and not exists (select 1 from investment_payments where user_id = :'asha'), 'erase: savings gone');
select tests.ok(not exists (select 1 from goals where user_id = :'asha'), 'erase: goals gone');
select tests.ok(not exists (select 1 from expenses where user_id = :'asha'), 'erase: spends gone');
select tests.ok(not exists (select 1 from credit_tabs where user_id = :'asha')
                and not exists (select 1 from tab_payments where user_id = :'asha'), 'erase: shop tabs gone');
select tests.ok(not exists (select 1 from incomes where user_id = :'asha'), 'erase: incomes gone');
select tests.ok(not exists (select 1 from app_notifications where user_id = :'asha')
                and not exists (select 1 from notifications_log where user_id = :'asha'), 'erase: notifications gone');
select tests.ok((select budget ->> 'preset' = 'jars' and strategy = 'avalanche' from user_settings where user_id = :'asha'),
  'erase: settings back to the sign-up defaults');
select tests.ok(exists (select 1 from profiles where id = :'asha'), 'erase: the account stays');
select tests.ok((select count(*) from (
  select id from debts where user_id = :'ben' union all select id from credit_tabs where user_id = :'ben'
  union all select id from expenses where user_id = :'ben') x) = :ben_rows_before, 'erase: another user''s data untouched');

-- Owned, not shared → deleted.
select tests.ok(not exists (select 1 from split_groups where id = :'g_solo'), 'owned unshared group deleted');
select tests.ok(not exists (select 1 from bpt_projects where id = :'p_solo'), 'owned unshared project deleted');

-- Owned, shared → view-only for the others.
select tests.ok((select locked_at is not null from split_groups where id = :'g_shared'), 'owned shared group locked');
select tests.ok((select user_id is null and role = 'owner' and display_name = 'Asha' from split_members where id = :'gs_asha'),
  'eraser unlinked from the group, name kept, owner row kept');
select tests.ok((select count(*) from split_members where group_id = :'g_shared' and role = 'owner') = 1
                and (select role from split_members where id = :'gs_ben') = 'member', 'ownership not handed over');
select tests.ok((select invite_email is null and invite_phone is null from split_members where id = :'gs_dina'), 'pending invite cancelled');
select tests.ok((select status = 'closed' and locked_at is not null from bpt_projects where id = :'p_shared'), 'owned shared project closed and locked');
select tests.ok((select user_id is null and role = 'owner' from bpt_partners where id = :'ps_asha'), 'eraser unlinked from the project');
select tests.ok((select invite_email is null from bpt_partners where id = :'ps_dina'), 'pending project invite cancelled');
select tests.ok((select count(*) from bpt_partners where project_id = :'p_shared' and role = 'owner') = 1, 'project ownership not handed over');

-- Member only → simply leaves.
select tests.ok((select user_id is null and display_name = 'Asha' from split_members where id = :'gb_asha'), 'member unlinked, name kept');
select tests.ok((select locked_at is null from split_groups where id = :'g_ben'), 'member-only group not locked');
select tests.ok((select user_id is null from bpt_partners where id = :'pb_asha'), 'partner unlinked');
select tests.ok((select status = 'active' and locked_at is null from bpt_projects where id = :'p_ben'), 'member-only project stays open');

-- No trace of the eraser's account on what stays.
select tests.ok((select created_by is null from split_expenses where id = :'ge_asha'), 'created_by cleared on a group expense');
select tests.ok((select created_by is null from bpt_expenses where id = :'be_asha'), 'created_by cleared on a project bill');
select tests.ok((select created_by is null from split_groups where id = :'g_shared')
                and (select created_by is null from bpt_projects where id = :'p_shared'), 'created_by cleared on the locked group and project');
select tests.ok(not exists (select 1 from bpt_activity where actor = :'asha'), 'no activity names the eraser');
select tests.ok(not exists (select 1 from bpt_activity where project_id = :'p_ben' and actor is null and kind like 'partner%'),
  'erasing writes no activity of its own');

-- The eraser no longer sees any of it.
select tests.login_as(:'asha');
select tests.ok(tests.count('select * from split_groups') = 0, 'eraser sees no groups');
select tests.ok(tests.count('select * from bpt_projects') = 0, 'eraser sees no projects');
select erase_my_data();
select tests.ok(true, 'erasing again is fine');

-- Others: view the locked group and project, change nothing.
select tests.login_as(:'ben');
select tests.ok(tests.count(format('select * from split_expenses where group_id = %L', :'g_shared')) = 1, 'member still sees a locked group''s expenses');
select tests.throws(format($$ insert into split_expenses (group_id, title, amount, paid_by) values (%L, 'x', 10, %L) $$, :'g_shared', :'gs_ben'),
  'locked group: no new expense', 'view-only');
select tests.throws(format($$ update split_members set display_name = 'Bee' where id = %L $$, :'gs_ben'),
  'locked group: no member edits', 'view-only');
select tests.throws(format($$ insert into split_members (group_id, display_name) values (%L, 'New') $$, :'g_shared'),
  'locked group: no new members', 'view-only');
select tests.throws(format($$ delete from split_expenses where id = %L $$, :'gse'),
  'locked group: no deletes', 'view-only');
select tests.throws(format($$ insert into split_settlements (group_id, from_member, to_member, amount) values (%L, %L, %L, 10) $$, :'g_shared', :'gs_ben', :'gs_asha'),
  'locked group: no settle up', 'view-only');
select tests.ok(tests.count(format('select * from bpt_expenses where project_id = %L', :'p_shared')) = 1, 'partner still sees a locked project''s bills');
select tests.throws(format($$ insert into bpt_expenses (project_id, title, amount, paid_by) values (%L, 'x', 10, %L) $$, :'p_shared', :'ps_asha'),
  'locked project: no new bills', 'closed');
update bpt_projects set status = 'active' where id = :'p_shared';
select tests.ok((select status = 'closed' from bpt_projects where id = :'p_shared'), 'locked project: partner cannot reopen');

-- Member-only groups keep working.
insert into split_expenses (group_id, title, amount, paid_by) values (:'g_ben', 'Lunch', 300, :'gb_asha');
select tests.ok(tests.count(format('select * from split_expenses where group_id = %L', :'g_ben')) = 2, 'others still add expenses, the eraser''s name usable');
insert into bpt_expenses (project_id, title, amount, paid_by) values (:'p_ben', 'Sugar', 100, :'pb_asha');
select tests.ok(tests.count(format('select * from bpt_expenses where project_id = %L', :'p_ben')) = 2, 'project owner still adds bills');
-- Clients can't set or clear the lock.
update split_groups set locked_at = now() where id = :'g_ben';
select tests.ok((select locked_at is null from split_groups where id = :'g_ben'), 'clients cannot lock a group');
update bpt_projects set locked_at = now() where id = :'p_ben';
select tests.ok((select locked_at is null from bpt_projects where id = :'p_ben'), 'clients cannot lock a project');
select tests.logout();

-- A cancelled invite never links: Dina signs up afterwards.
select tests.create_user('dina@example.com', '{"full_name":"Dina"}') as dina \gset
select tests.ok((select user_id is null from split_members where id = :'gs_dina'), 'cancelled group invite does not link at sign-up');
select tests.ok((select user_id is null from bpt_partners where id = :'ps_dina'), 'cancelled project invite does not link at sign-up');

-- ================================================================= restore
select tests.login_anon();
select tests.throws($$ select restore_my_data('{}') $$, 'anon cannot restore', 'permission denied');
select tests.login_as(:'asha');
select count(*) as split_before from split_members \gset
select restore_my_data(:'snap');
select tests.ok((select count(*) from debts where user_id = :'asha') = jsonb_array_length((:'snap')::jsonb -> 'debts'), 'restore: debts back');
select tests.ok(exists (select 1 from debts where id = :'card'), 'restore: ids kept');
select tests.ok((select count(*) from debt_payments) = jsonb_array_length((:'snap')::jsonb -> 'debt_payments'), 'restore: debt payments back');
select tests.ok((select count(*) from investment_payments) = 1 and (select count(*) from goals) = 1, 'restore: savings and goals back');
select tests.ok((select count(*) from expenses) = 3, 'restore: spends back');
select tests.ok((select paid_with from expenses where id = :'ex_card') = :'card'::uuid, 'restore: Paid from kept');
select tests.ok((select count(*) from credit_tabs) = 2 and (select count(*) from tab_payments) = 1, 'restore: shop tabs back');
select tests.ok((select closed_at is not null from credit_tabs where id = :'tab_old')
                and exists (select 1 from expenses where tab_id = :'tab_old'), 'restore: a closed tab keeps its purchase');
select tests.ok((select budget ->> 'preset' = 'custom' and strategy = 'snowball' from user_settings), 'restore: settings back');
select tests.ok((select split_group_id is null from debts where id = :'lent'), 'restore: link to a group you left is cleared');
select tests.ok((select bpt_project_id is null from incomes where source = 'Cake profit'), 'restore: link to a project you left is cleared');
select tests.ok(not exists (select 1 from app_notifications), 'restore: notifications not restored');
select tests.ok((select count(*) from split_members) = :split_before, 'restore: Split untouched');

-- An old (version 1) file has no spends: spends stay, with their card.
select restore_my_data(jsonb_build_object('debts', (:'snap')::jsonb -> 'debts', 'debt_payments', '[]'::jsonb));
select tests.ok((select count(*) from expenses) = 3, 'v1 restore leaves spends');
select tests.ok((select paid_with from expenses where id = :'ex_card') = :'card'::uuid, 'v1 restore keeps the Paid from card');
select tests.ok((select count(*) from debt_payments) = 0, 'v1 restore replaces debt payments');

-- Doctored files are refused whole.
select count(*) as debts_now from debts \gset
select tests.throws(format($$ select restore_my_data(jsonb_build_object('debts', '[]'::jsonb, 'debt_payments',
  jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'debt_id', %L, 'paid_on', current_date, 'amount', 1)))) $$, :'ben_card'),
  'restore refuses a payment on someone else''s debt', 'row-level security');
select tests.throws(format($$ select restore_my_data(jsonb_build_object('expenses',
  jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'amount', 1, 'jar', 'needs', 'category', 'home', 'paid_with', %L)))) $$, :'ben_card'),
  'restore refuses a spend on someone else''s card', 'row-level security');
select tests.throws(format($$ select restore_my_data(jsonb_build_object('expenses',
  jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'amount', 1, 'jar', 'needs', 'category', 'home', 'tab_id', %L)))) $$, :'ben_tab'),
  'restore refuses a spend on someone else''s tab', 'row-level security');
select tests.throws(format($$ select restore_my_data(jsonb_build_object('credit_tabs', '[]'::jsonb, 'tab_payments',
  jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tab_id', %L, 'amount', 1)))) $$, :'ben_tab'),
  'restore refuses a payment on someone else''s tab', 'row-level security');
select tests.throws(format($$ select restore_my_data(jsonb_build_object('debts',
  jsonb_build_array(jsonb_build_object('id', %L, 'type', 'loan', 'name', 'X', 'balance', 1, 'interest_rate', 1, 'emi', 1, 'due_day', 1)))) $$, :'ben_card'),
  'restore refuses an id that belongs to someone else', 'backup');
select tests.ok((select count(*) from debts) = :debts_now and (select paid_with from expenses where id = :'ex_card') = :'card'::uuid,
  'a refused restore changes nothing');
select tests.logout();
select tests.ok((select name from debts where id = :'ben_card') = 'Ben card', 'the other user''s row untouched');

-- ================================================================= lock guards, directly
-- (A locked project has no linked owner, so these can't happen through the app; the guards
-- still refuse them.)
update bpt_projects set status = 'closed', locked_at = now() where id = :'p_ben';
update split_groups set locked_at = now() where id = :'g_ben';
select tests.login_as(:'ben');
select tests.throws(format($$ update bpt_projects set status = 'active' where id = %L $$, :'p_ben'), 'owner cannot reopen a locked project', 'view-only');
select tests.throws(format($$ delete from bpt_projects where id = %L $$, :'p_ben'), 'owner cannot delete a locked project', 'view-only');
select tests.throws(format($$ delete from split_groups where id = %L $$, :'g_ben'), 'owner cannot delete a locked group', 'view-only');
select tests.throws(format($$ update split_groups set name = 'X' where id = %L $$, :'g_ben'), 'owner cannot rename a locked group', 'view-only');
select tests.ok(public.bpt_folder_member(:'p_ben'::text) and not public.bpt_folder_writable(:'p_ben'::text),
  'receipts of a locked project can be read, not added or removed');
select tests.logout();

-- The last linked people erase → the locked group and project go.
select tests.login_as(:'ben');
select erase_my_data();
select tests.logout();
select tests.ok(exists (select 1 from split_groups where id = :'g_shared'), 'locked group stays while Chitra is still in it');
select tests.ok(not exists (select 1 from bpt_projects where id = :'p_shared'), 'locked project deleted when its last partner erases');
select tests.login_as(:'chitra');
select erase_my_data();
select tests.logout();
select tests.ok(not exists (select 1 from split_groups where id = :'g_shared'), 'locked group deleted when its last member erases');
select tests.logout();
