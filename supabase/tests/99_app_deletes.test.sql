-- Every delete the app makes (packages/api), run as a signed-in person on rows that have
-- things attached, the way real data looks. The browser tests use a stand-in server, so this
-- is where a delete the real database refuses is caught.

select tests.create_user('deletes@example.com', '{"full_name":"Asha"}') as me \gset
select tests.login_as(:'me');

-- ---------------------------------------------------------------- debts, savings, spending
insert into debts (type, name, balance, interest_rate, emi, due_day) values ('loan', 'Car loan', 300000, 9, 10000, 5) returning id as d1 \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'d1', current_date, 10000) returning id as dp1 \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'d1', current_date - 30, 10000);
delete from debt_payments where id = :'dp1';
select tests.ok(not exists (select 1 from debt_payments where id = :'dp1'), 'delete a debt payment');
select record_debt_payment(gen_random_uuid(), :'d1', 10000, current_date) as dpr \gset
select (:'dpr'::jsonb ->> 'id')::uuid as dp2 \gset
select delete_debt_payment(:'dp2');
select tests.ok(not exists (select 1 from debt_payments where id = :'dp2')
                and (select count(*) = 1 from debt_payments where debt_id = :'d1'), 'delete_debt_payment on a debt with 2 payments');

insert into debts (type, name, balance, interest_rate, emi, due_day, statement_day)
  values ('card', 'HDFC card', 20000, 42, 0, 5, 20) returning id as card \gset
insert into expenses (amount, jar, category, paid_with) values (500, 'wants', 'eat_out', :'card') returning id as ex1 \gset
delete from debts where id = :'card';
select tests.ok(not exists (select 1 from debts where id = :'card'), 'delete a card that paid for spends');
select tests.ok((select paid_with is null from expenses where id = :'ex1'), 'its spends stay, paid from savings / bank');
delete from debts where id = :'d1';
select tests.ok(not exists (select 1 from debts where id = :'d1'), 'delete a debt that has payments');

insert into investments (kind, name, amount, freq, start_date) values ('rd', 'RD', 5000, 'monthly', '2026-01-10') returning id as i1 \gset
insert into investment_payments (investment_id, due_date) values (:'i1', '2026-11-10') returning id as ip1 \gset
insert into investment_payments (investment_id, due_date) values (:'i1', '2026-12-10');
delete from investment_payments where id = :'ip1';
select tests.ok(not exists (select 1 from investment_payments where id = :'ip1'), 'undo a marked investment payment');
delete from investments where id = :'i1';
select tests.ok(not exists (select 1 from investments where id = :'i1'), 'delete an investment that has payments');

insert into goals (name, monthly_amount, target_amount, start_month) values ('Goa', 3000, 25000, '2026-12-01') returning id as gl \gset
delete from goals where id = :'gl';
select tests.ok(not exists (select 1 from goals where id = :'gl'), 'delete a goal');

delete from expenses where id = :'ex1';
select tests.ok(not exists (select 1 from expenses where id = :'ex1'), 'delete a spend');

insert into push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/del', 'k', 's');
delete from push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/del';
select tests.ok(not exists (select 1 from push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/del'), 'turn off reminders on a phone');

-- ---------------------------------------------------------------- shop tabs (v2)
insert into credit_tabs (shop) values ('Ravi Paints') returning id as tb \gset
insert into expenses (amount, jar, category, tab_id) values (3000, 'needs', 'home', :'tb') returning id as tex \gset
insert into tab_payments (tab_id, amount) values (:'tb', 1000) returning id as tbp \gset
insert into tab_payments (tab_id, amount) values (:'tb', 500);
delete from tab_payments where id = :'tbp';
select tests.ok(not exists (select 1 from tab_payments where id = :'tbp'), 'delete a tab payment');
delete from credit_tabs where id = :'tb';
select tests.ok(not exists (select 1 from credit_tabs where id = :'tb'), 'delete a tab with purchases and payments');
select tests.ok((select tab_id is null from expenses where id = :'tex'), 'its purchases stay as spends');
insert into credit_tabs (shop) values ('Kumar Hardware') returning id as tb2 \gset
insert into expenses (amount, jar, category, tab_id) values (100, 'needs', 'home', :'tb2') returning id as tex2 \gset
delete from expenses where id = :'tex2';
select tests.ok(not exists (select 1 from expenses where id = :'tex2'), 'delete a purchase on a tab');

-- ---------------------------------------------------------------- events
insert into spend_events (name, kind) values ('Goa trip', 'travel') returning id as evt \gset
insert into expenses (amount, jar, category, event_id) values (500, 'wants', 'eat_out', :'evt') returning id as evx \gset
delete from spend_events where id = :'evt';
select tests.ok(not exists (select 1 from spend_events where id = :'evt'), 'delete an event with spends');
select tests.ok((select event_id is null from expenses where id = :'evx'), 'its spends stay, unlinked');

-- ---------------------------------------------------------------- Split
insert into split_groups (name, created_by) values ('Goa trip', :'me') returning id as g \gset
select id as gm_me from split_members where group_id = :'g' and user_id = :'me' \gset
insert into split_members (group_id, display_name) values (:'g', 'Ravi') returning id as gm_r \gset
insert into split_members (group_id, display_name) values (:'g', 'Anu') returning id as gm_a \gset
insert into split_members (group_id, display_name) values (:'g', 'Temp') returning id as gm_t \gset
insert into split_expenses (group_id, title, amount, paid_by, mode) values (:'g', 'Hotel', 3000, :'gm_r', 'equal') returning id as se1 \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values
  (:'se1', :'gm_me', 1, 1000), (:'se1', :'gm_r', 1, 1000), (:'se1', :'gm_a', 1, 1000);
insert into split_expenses (group_id, title, amount, paid_by, mode) values (:'g', 'Taxi', 600, :'gm_me', 'equal') returning id as se2 \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values
  (:'se2', :'gm_me', 1, 300), (:'se2', :'gm_a', 1, 300);
insert into split_settlements (group_id, from_member, to_member, amount) values (:'g', :'gm_a', :'gm_r', 500) returning id as ss \gset
-- Tracked in Debts ("track in Debts" makes a lent / borrowed debt linked to the group).
insert into debts (type, name, balance, interest_rate, emi, due_day, split_group_id)
  values ('lent', 'Ravi', 1000, 0, 0, 1, :'g') returning id as gd \gset

delete from split_members where id = :'gm_t';
select tests.ok(not exists (select 1 from split_members where id = :'gm_t'), 'remove a member who is in no expense');
delete from split_expense_shares where expense_id = :'se2';
select tests.ok(not exists (select 1 from split_expense_shares where expense_id = :'se2'), 'editing an expense replaces its shares');
delete from split_expenses where id = :'se2';
select tests.ok(not exists (select 1 from split_expenses where id = :'se2'), 'delete an expense');
delete from split_settlements where id = :'ss';
select tests.ok(not exists (select 1 from split_settlements where id = :'ss'), 'delete a settlement');
-- Shared rows are deleted with the version the phone saw (offline sync, compare and delete).
insert into split_settlements (group_id, from_member, to_member, amount) values (:'g', :'gm_a', :'gm_r', 300)
  returning id as ss2, updated_at as ss2_at \gset
delete from split_settlements where id = :'ss2' and updated_at = :'ss2_at';
select tests.ok(not exists (select 1 from split_settlements where id = :'ss2'), 'delete a settlement with its base version');
insert into split_settlements (group_id, from_member, to_member, amount) values (:'g', :'gm_a', :'gm_r', 200);
delete from split_groups where id = :'g';
select tests.ok(not exists (select 1 from split_groups where id = :'g'), 'delete a group with expenses, shares and settlements');
select tests.ok((select split_group_id is null from debts where id = :'gd'), 'the debt it made stays in Debts');

-- ---------------------------------------------------------------- Business
insert into bpt_projects (name, created_by, start_date) values ('Plum cakes', :'me', '2026-12-01') returning id as p \gset
select id as bp_me from bpt_partners where project_id = :'p' and user_id = :'me' \gset
insert into bpt_partners (project_id, display_name) values (:'p', 'Riya') returning id as bp_r \gset
insert into bpt_partners (project_id, display_name) values (:'p', 'Temp') returning id as bp_t \gset
insert into bpt_products (project_id, name, price, unit_cost) values (:'p', 'Cake 1 kg', 900, 520) returning id as pr \gset
insert into bpt_expenses (project_id, title, amount, paid_by, category) values (:'p', 'Boxes', 2400, :'bp_r', 'packing') returning id as be \gset
insert into bpt_orders (project_id, customer_name) values (:'p', 'Meera') returning id as o1 \gset
insert into bpt_order_lines (order_id, product_id, name, qty, unit_price, unit_cost) values (:'o1', :'pr', 'Cake 1 kg', 5, 900, 520);
insert into bpt_payments (project_id, order_id, amount, received_by) values (:'p', :'o1', 3500, :'bp_me') returning id as pay \gset
select bpt_save_invoice(:'p', :'o1', null, 'invoice', null, true, '{"a":1}', null) ->> 'id' as inv \gset
select bpt_save_invoice(:'p', :'o1', :'pay', 'receipt', null, true, '{"a":1}', null) ->> 'id' as rcpt \gset
insert into bpt_payouts (project_id, from_partner, to_partner, amount) values (:'p', :'bp_r', :'bp_me', 100) returning id as po \gset
insert into incomes (amount, source, bpt_project_id) values (3500, 'Plum cakes', :'p') returning id as inc \gset

delete from bpt_partners where id = :'bp_t';
select tests.ok(not exists (select 1 from bpt_partners where id = :'bp_t'), 'remove a partner with nothing recorded');
delete from bpt_products where id = :'pr';
select tests.ok(not exists (select 1 from bpt_products where id = :'pr'), 'delete a product that is on an order');
select tests.ok((select name from bpt_order_lines where order_id = :'o1') = 'Cake 1 kg', 'the order keeps its line');
insert into bpt_products (project_id, name, price) values (:'p', 'Cupcake', 60) returning id as pr2, updated_at as pr2_at \gset
delete from bpt_products where id = :'pr2' and updated_at = :'pr2_at';
select tests.ok(not exists (select 1 from bpt_products where id = :'pr2'), 'delete a product with its base version');
select bpt_save_expense(:'p', null, '{"title":"Gas","amount":1600}', jsonb_build_object('amount', 600, 'paid_by', :'bp_r')) ->> 'id' as bill \gset
insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (:'p', :'bill', 400, :'bp_me') returning id as billp \gset
delete from bpt_expense_payments where id = :'billp';
select tests.ok(not exists (select 1 from bpt_expense_payments where id = :'billp'), 'delete a bill payment');
delete from bpt_expenses where id = :'bill';
select tests.ok(not exists (select 1 from bpt_expenses where id = :'bill'), 'delete a bill that has payments');
delete from bpt_expenses where id = :'be';
select tests.ok(not exists (select 1 from bpt_expenses where id = :'be'), 'delete a business expense');
delete from bpt_payouts where id = :'po';
select tests.ok(not exists (select 1 from bpt_payouts where id = :'po'), 'delete a payout');
delete from bpt_payments where id = :'pay';
select tests.ok(not exists (select 1 from bpt_payments where id = :'pay'), 'delete a payment that has a receipt');
delete from bpt_invoices where id = :'rcpt';
select tests.ok(not exists (select 1 from bpt_invoices where id = :'rcpt'), 'delete a saved receipt');
delete from bpt_orders where id = :'o1';
select tests.ok(not exists (select 1 from bpt_orders where id = :'o1'), 'delete an order that has lines and an invoice');
select tests.ok((select order_id is null from bpt_invoices where id = :'inv'), 'its invoice stays');
delete from bpt_invoices where id = :'inv';
select tests.ok(not exists (select 1 from bpt_invoices where id = :'inv'), 'delete a saved invoice');
delete from incomes where id = :'inc';
select tests.ok(not exists (select 1 from incomes where id = :'inc'), 'remove a business income');

-- Delete an open project with everything in it (not only a closed one).
insert into bpt_expenses (project_id, title, amount, paid_by, category) values (:'p', 'Flour', 800, :'bp_r', 'packing');
select bpt_save_expense(:'p', null, '{"title":"Sugar","amount":500}', jsonb_build_object('amount', 200, 'paid_by', :'bp_r'));
insert into bpt_orders (project_id, customer_name) values (:'p', 'Joseph') returning id as o2 \gset
insert into bpt_payments (project_id, order_id, amount, received_by) values (:'p', :'o2', 900, :'bp_r') returning id as pay2 \gset
select bpt_save_invoice(:'p', :'o2', :'pay2', 'receipt', null, true, '{"a":1}', null) ->> 'id' as rcpt2 \gset
insert into bpt_payouts (project_id, from_partner, to_partner, amount) values (:'p', :'bp_r', :'bp_me', 50);
insert into incomes (amount, source, bpt_project_id) values (900, 'Plum cakes', :'p') returning id as inc2 \gset
delete from bpt_projects where id = :'p';
select tests.ok(not exists (select 1 from bpt_projects where id = :'p'), 'delete an open project with everything in it');
select tests.ok((select bpt_project_id is null from incomes where id = :'inc2'), 'income added from it stays');

-- ---------------------------------------------------------------- Clear samples / Erase my data
insert into debts (type, name, balance, interest_rate, emi, due_day, is_sample) values ('loan', 'Sample loan', 1000, 9, 100, 5, true) returning id as sd \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'sd', current_date, 100);
insert into split_groups (name, created_by, is_sample) values ('Sample trip', :'me', true) returning id as sg \gset
select id as sg_me from split_members where group_id = :'sg' and user_id = :'me' \gset
insert into split_members (group_id, display_name) values (:'sg', 'Ravi') returning id as sg_r \gset
insert into split_expenses (group_id, title, amount, paid_by, mode) values (:'sg', 'Dinner', 800, :'sg_r', 'equal') returning id as sge \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values (:'sge', :'sg_me', 1, 400), (:'sge', :'sg_r', 1, 400);
insert into split_settlements (group_id, from_member, to_member, amount) values (:'sg', :'sg_me', :'sg_r', 400);
insert into bpt_projects (name, created_by, start_date, is_sample) values ('Sample cakes', :'me', '2026-12-01', true) returning id as sp \gset
select id as sp_me from bpt_partners where project_id = :'sp' and user_id = :'me' \gset
insert into bpt_expenses (project_id, title, amount, paid_by, category) values (:'sp', 'Boxes', 100, :'sp_me', 'packing');
insert into bpt_orders (project_id, customer_name) values (:'sp', 'Meera') returning id as so \gset
insert into bpt_payments (project_id, order_id, amount, received_by) values (:'sp', :'so', 100, :'sp_me');
select bpt_save_expense(:'sp', null, '{"title":"Sample bill","amount":300}', jsonb_build_object('amount', 300, 'paid_by', :'sp_me'));
insert into credit_tabs (shop) values ('Sample shop') returning id as stb \gset
insert into tab_payments (tab_id, amount) values (:'stb', 10);

-- clearSample (packages/api/src/sample.ts and its clearers)
delete from split_groups where is_sample = true;
delete from bpt_projects where is_sample = true;
delete from debts where is_sample = true;
select tests.ok(not exists (select 1 from split_groups where id = :'sg'), 'Clear samples removes the sample group with its expenses');
select tests.ok(not exists (select 1 from bpt_projects where id = :'sp'), 'Clear samples removes the sample project with its orders');
select tests.ok(not exists (select 1 from debts where id = :'sd'), 'Clear samples removes sample debts with payments');

-- eraseMyData (packages/api/src/account.ts)
insert into debts (type, name, balance, interest_rate, emi, due_day) values ('loan', 'Mine', 1000, 9, 100, 5) returning id as md \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'md', current_date, 100);
insert into split_groups (name, created_by) values ('Mine', :'me') returning id as mg \gset
select id as mg_me from split_members where group_id = :'mg' and user_id = :'me' \gset
insert into split_members (group_id, display_name) values (:'mg', 'Ravi') returning id as mg_r \gset
insert into split_expenses (group_id, title, amount, paid_by, mode) values (:'mg', 'Fuel', 200, :'mg_me', 'equal') returning id as mge \gset
insert into split_expense_shares (expense_id, member_id, value, share_amount) values (:'mge', :'mg_me', 1, 100), (:'mge', :'mg_r', 1, 100);
insert into debts (type, name, balance, interest_rate, emi, due_day, statement_day)
  values ('card', 'Mine card', 1000, 40, 0, 5, 20) returning id as mcard \gset
insert into expenses (amount, jar, category, paid_with) values (50, 'wants', 'eat_out', :'mcard');
insert into credit_tabs (shop) values ('Mine shop') returning id as mtab \gset
insert into expenses (amount, jar, category, tab_id) values (60, 'needs', 'home', :'mtab');
insert into tab_payments (tab_id, amount) values (:'mtab', 10);
insert into bpt_projects (name) values ('Mine shop') returning id as mp \gset
select id as mp_me from bpt_partners where project_id = :'mp' and user_id = :'me' \gset
select bpt_save_expense(:'mp', null, '{"title":"Bill","amount":300}', jsonb_build_object('amount', 100, 'paid_by', :'mp_me'));
select erase_my_data();
select tests.ok(not exists (select 1 from expenses where user_id = :'me'), 'Erase my data removes spends on cards and tabs');
select tests.ok(not exists (select 1 from bpt_projects where id = :'mp'), 'Erase my data removes a project only I am in, with its bills');
select tests.ok(not exists (select 1 from credit_tabs where user_id = :'me'), 'Erase my data removes shop tabs with payments');
select tests.ok(not exists (select 1 from debts where user_id = :'me'), 'Erase my data removes debts');
select tests.ok(not exists (select 1 from split_groups where id = :'mg'), 'Erase my data removes groups I own, with their expenses');
select tests.logout();
