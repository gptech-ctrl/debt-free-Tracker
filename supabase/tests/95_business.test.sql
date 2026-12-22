-- Business tracker (spec 2026-12-18 §4): sharing, roles, closed lock, activity, invoices, incomes.

select tests.create_user('anu@example.com', '{"full_name":"Anu"}') as anu \gset
select tests.create_user('riya@example.com', '{"full_name":"Riya"}') as riya \gset
select tests.create_user('out@example.com', '{"full_name":"Outsider"}') as outsider \gset

select tests.ok((select (value ->> 'business')::boolean from app_config where key = 'features'), 'business flag seeded on');

-- ---------------------------------------------------------------- create + invite
select tests.login_as(:'anu');
insert into bpt_projects (name, split_mode, created_by, start_date)
  values ('Christmas plum cake 2026', 'percent', :'riya', '2026-12-01') returning id as p \gset
select tests.ok((select created_by from bpt_projects where id = :'p') = :'anu'::uuid, 'created_by forced to the creator');
select id as m_anu from bpt_partners where project_id = :'p' and user_id = :'anu' \gset
select tests.ok((select role from bpt_partners where id = :'m_anu') = 'owner', 'creator is the owner partner');
update bpt_partners set share_pct = 50 where id = :'m_anu';
select tests.ok((select share_pct from bpt_partners where id = :'m_anu') = 50, 'owner sets own share');

insert into bpt_partners (project_id, display_name, invite_email, share_pct)
  values (:'p', 'R', ' RIYA@example.com ', 50) returning id as m_riya \gset
insert into bpt_partners (project_id, display_name, invite_email, user_id, role)
  values (:'p', 'Sam', 'sam@example.com', :'outsider', 'owner') returning id as m_sam \gset
select tests.ok((select user_id from bpt_partners where id = :'m_riya') = :'riya'::uuid, 'invite by email links an existing account');
select tests.ok((select display_name from bpt_partners where id = :'m_riya') = 'Riya', 'linked partner takes the account name');
select tests.ok((select user_id is null and role = 'partner' from bpt_partners where id = :'m_sam'),
  'clients cannot set user_id or role');
select tests.logout();

select tests.create_user('Sam@Example.com', '{"full_name":"Sam K"}') as sam \gset
select tests.ok((select user_id from bpt_partners where id = :'m_sam') = :'sam'::uuid, 'invite linked when the invited email signs up');

-- ---------------------------------------------------------------- partner rights
select tests.login_as(:'riya');
select tests.ok(tests.count(format('select * from bpt_projects where id = %L', :'p')) = 1, 'partner sees the project');
insert into bpt_products (project_id, name, price, unit_cost) values (:'p', 'Plum cake 1 kg', 900, 520) returning id as kg \gset
insert into bpt_expenses (project_id, title, amount, paid_by, category) values (:'p', 'Cake boxes', 2400, :'m_riya', 'packing') returning id as e1 \gset
insert into bpt_orders (project_id, customer_name) values (:'p', 'Meera Nair') returning id as o1 \gset
insert into bpt_order_lines (order_id, product_id, name, qty, unit_price, unit_cost) values (:'o1', :'kg', 'Plum cake 1 kg', 5, 900, 520);
insert into bpt_payments (project_id, order_id, amount, received_by) values (:'p', :'o1', 3500, :'m_anu') returning id as pay1 \gset
insert into bpt_payouts (project_id, from_partner, to_partner, amount) values (:'p', :'m_riya', :'m_anu', 100);
insert into bpt_business (project_id, data) values (:'p', '{"name":"Anu''s Kitchen"}');
select tests.ok(tests.count(format('select * from bpt_expenses where project_id = %L', :'p')) = 1, 'partner adds money records');

-- Orders are saved with their items in one step.
select bpt_save_order(:'p', null, '{"customer_name":"Asha","order_date":"2026-12-10","status":"to_make"}',
  '[{"name":"Plum cake 1 kg","qty":2,"unit_price":900},{"name":"Box","qty":1,"unit_price":50}]') ->> 'id' as o9 \gset
select tests.ok(tests.count(format('select * from bpt_order_lines where order_id = %L', :'o9')) = 2, 'a new order is saved with its items');
select bpt_save_order(:'p', :'o9', '{"customer_name":"Asha K","order_date":"2026-12-10","status":"ready","discount":10}',
  '[{"name":"Plum cake 1 kg","qty":3,"unit_price":900,"unit_cost":520}]');
select tests.ok((select customer_name = 'Asha K' and status = 'ready' and discount = 10 from bpt_orders where id = :'o9'), 'an edit updates the order');
select tests.ok((select count(*) = 1 and sum(qty) = 3 from bpt_order_lines where order_id = :'o9'), 'an edit replaces the items');
select tests.throws(format($$ select bpt_save_order(%L, %L, '{"customer_name":"Asha K","order_date":"2026-12-10","status":"ready"}', '[{"name":"Bad","qty":0,"unit_price":1}]') $$, :'p', :'o9'),
  'a bad item is refused', 'check');
select tests.ok((select count(*) = 1 and sum(qty) = 3 from bpt_order_lines where order_id = :'o9'), 'a refused edit keeps the old items');
delete from bpt_orders where id = :'o9';

update bpt_partners set share_pct = 90 where id = :'m_riya';
select tests.ok((select share_pct from bpt_partners where id = :'m_riya') = 50, 'partner cannot change shares');
select tests.throws(format($$ insert into bpt_partners (project_id, display_name) values (%L, 'X') $$, :'p'),
  'partner cannot add partners', 'row-level security');
update bpt_projects set name = 'Renamed', status = 'closed' where id = :'p';
select tests.ok((select name = 'Christmas plum cake 2026' and status = 'active' from bpt_projects where id = :'p'),
  'partner cannot change the project or close it');
select tests.ok((select next_invoice from bpt_projects where id = :'p') = 1, 'counter untouched');
select tests.logout();

-- ---------------------------------------------------------------- references stay in the project
select tests.login_as(:'outsider');
insert into bpt_projects (name) values ('Other') returning id as p2 \gset
select id as m_out from bpt_partners where project_id = :'p2' \gset
select tests.throws(format($$ insert into bpt_expenses (project_id, title, amount, paid_by) values (%L, 'x', 1, %L) $$, :'p2', :'m_anu'),
  'paid_by must be a partner of the same project', 'another project');
select tests.throws(format($$ insert into bpt_payments (project_id, order_id, amount, received_by) values (%L, %L, 1, %L) $$, :'p2', :'o1', :'m_out'),
  'payment order must be in the same project', 'another project');
select tests.throws(format($$ select bpt_save_order(%L, %L, '{"customer_name":"X","order_date":"2026-12-10","status":"to_make"}', '[]') $$, :'p', :'o1'),
  'outsider cannot save an order in the project', 'not allowed');
select tests.throws(format($$ select bpt_save_order(%L, %L, '{"customer_name":"X","order_date":"2026-12-10","status":"to_make"}', '[]') $$, :'p2', :'o1'),
  'an order id from another project is refused', 'not found');
select tests.ok(tests.count(format('select * from bpt_projects where id = %L', :'p')) = 0, 'outsider cannot see the project');
select tests.ok(tests.count(format('select * from bpt_partners where project_id = %L', :'p')) = 0, 'outsider cannot see partners');
select tests.ok(tests.count('select * from bpt_expenses') = 0, 'outsider cannot see expenses');
select tests.ok(tests.count('select * from bpt_orders') = 0, 'outsider cannot see orders');
select tests.ok(tests.count('select * from bpt_order_lines') = 0, 'outsider cannot see order lines');
select tests.ok(tests.count('select * from bpt_payments') = 0, 'outsider cannot see payments');
select tests.ok(tests.count('select * from bpt_payouts') = 0, 'outsider cannot see payouts');
select tests.ok(tests.count('select * from bpt_business') = 0, 'outsider cannot see business details');
select tests.ok(tests.count(format('select * from bpt_activity where project_id = %L', :'p')) = 0, 'outsider cannot see activity');
select tests.throws(format($$ insert into bpt_expenses (project_id, title, amount, paid_by) values (%L, 'x', 1, %L) $$, :'p', :'m_anu'),
  'outsider cannot add expenses', 'row-level security');
select tests.throws(format($$ select bpt_save_invoice(%L, null, null, 'invoice', null, true, '{}', null) $$, :'p'),
  'outsider cannot save invoices', 'Not a partner');
select tests.logout();

-- ---------------------------------------------------------------- storage
insert into storage.objects (bucket_id, name) values ('bpt-receipts', :'p' || '/r1.jpg'), ('bpt-receipts', :'p2' || '/r2.jpg');
select tests.login_as(:'riya');
select tests.ok(tests.count('select * from storage.objects where bucket_id = ''bpt-receipts''') = 1, 'members see only their projects'' receipts');
select tests.throws($$ insert into storage.objects (bucket_id, name) values ('bpt-receipts', 'not-a-uuid/x.jpg') $$,
  'receipts must go in a project folder', 'row-level security');
select tests.logout();

-- ---------------------------------------------------------------- activity + seen
select tests.login_as(:'anu');
select tests.ok(exists (select 1 from bpt_activity where project_id = :'p' and kind = 'expense_add'
                          and actor = :'riya'::uuid and detail ->> 'title' = 'Cake boxes'), 'activity records who added an expense');
select tests.ok(exists (select 1 from bpt_activity where project_id = :'p' and kind = 'partner_joined'), 'activity records a join');
select bpt_mark_seen(:'p');
select tests.ok((select last_seen_at is not null from bpt_partners where id = :'m_anu'), 'mark seen sets own last_seen_at');
select tests.ok((select last_seen_at is null from bpt_partners where id = :'m_riya'), 'and no one else''s');
select tests.throws($$ insert into bpt_activity (project_id, kind) values ('00000000-0000-0000-0000-000000000000', 'x') $$,
  'clients cannot write activity', 'row-level security');

-- ---------------------------------------------------------------- invoices
select bpt_save_invoice(:'p', :'o1', null, 'invoice', null, true, '{"a":1}', null) ->> 'number' as n1 \gset
select tests.ok(:'n1' = 'INV-2026-001', 'first invoice number');
select bpt_save_invoice(:'p', :'o1', null, 'invoice', null, true, '{"a":2}', null) ->> 'id' as inv2 \gset
select tests.ok((select number from bpt_invoices where id = :'inv2') = 'INV-2026-002', 'next invoice number');
select tests.ok((select bpt_save_invoice(:'p', :'o1', :'pay1', 'receipt', null, true, '{}', null) ->> 'number') = 'RCPT-2026-001',
  'receipts have their own series');
select tests.throws(format($$ select bpt_save_invoice(%L, null, null, 'invoice', 'INV-2026-001', false, '{}', null) $$, :'p'),
  'a typed number that is used is refused', 'already used');
select tests.ok((select bpt_save_invoice(:'p', null, null, 'invoice', 'CAKE-7', false, '{}', null) ->> 'number') = 'CAKE-7',
  'a new typed number is kept');
select bpt_save_invoice(:'p', null, null, 'invoice', 'INV-2026-003', false, '{}', null) ->> 'id' as typed3 \gset
select tests.ok((select bpt_save_invoice(:'p', null, null, 'invoice', null, true, '{}', null) ->> 'number') = 'INV-2026-004',
  'auto numbering skips a number that was typed by hand');
select tests.ok((select bpt_save_invoice(:'p', null, null, 'invoice', null, true, '{}', null) ->> 'number') = 'INV-2026-005',
  'and carries on after it');
select bpt_save_invoice(:'p', :'o1', null, 'invoice', null, true, '{"a":3}', :'inv2') ->> 'id' as inv3 \gset
select tests.ok((select number from bpt_invoices where id = :'inv3') = 'INV-2026-002', 'a new version keeps the number');
select tests.ok((select replaced_by from bpt_invoices where id = :'inv2') = :'inv3'::uuid, 'the old version is marked replaced');
select tests.ok((select data ->> 'number' from bpt_invoices where id = :'inv3') = 'INV-2026-002', 'the snapshot carries its number');
update bpt_invoices set data = '{"hacked":true}' where id = :'inv3';
select tests.ok((select data ->> 'a' from bpt_invoices where id = :'inv3') = '3', 'saved invoices cannot be edited');
select tests.logout();
select tests.login_as(:'riya');
delete from bpt_invoices where id = :'inv3';
select tests.ok(exists (select 1 from bpt_invoices where id = :'inv3'), 'partners cannot delete invoices');
select tests.logout();
select tests.login_as(:'anu');
delete from bpt_invoices where id = :'inv3';
select tests.ok(not exists (select 1 from bpt_invoices where id = :'inv3'), 'the owner can delete an invoice');

-- ---------------------------------------------------------------- closed lock
update bpt_projects set status = 'closed' where id = :'p';
select tests.ok(exists (select 1 from bpt_activity where project_id = :'p' and kind = 'project_closed'), 'closing is in the activity');
select tests.logout();
select tests.login_as(:'riya');
select tests.throws(format($$ insert into bpt_payments (project_id, order_id, amount, received_by) values (%L, %L, 1, %L) $$, :'p', :'o1', :'m_riya'),
  'no payments on a closed project', 'closed');
select tests.throws(format($$ insert into bpt_payouts (project_id, from_partner, to_partner, amount) values (%L, %L, %L, 1) $$, :'p', :'m_riya', :'m_anu'),
  'no payouts on a closed project', 'closed');
select tests.throws(format($$ update bpt_expenses set amount = 1 where id = %L $$, :'e1'), 'no edits on a closed project', 'closed');
select tests.throws(format($$ delete from bpt_order_lines where order_id = %L $$, :'o1'), 'no line deletes on a closed project', 'closed');
select tests.throws(format($$ select bpt_save_invoice(%L, null, null, 'invoice', null, true, '{}', null) $$, :'p'),
  'no invoices on a closed project', 'closed');
select tests.throws(format($$ select bpt_save_order(%L, %L, '{"customer_name":"X","order_date":"2026-12-10","status":"to_make"}', '[]') $$, :'p', :'o1'),
  'no order edits on a closed project', 'closed');
select tests.logout();
select tests.login_as(:'anu');
update bpt_projects set status = 'active' where id = :'p';
select tests.ok((select status from bpt_projects where id = :'p') = 'active', 'the owner reopens');
select tests.logout();
select tests.login_as(:'riya');
insert into bpt_payments (project_id, order_id, amount, received_by) values (:'p', :'o1', 1000, :'m_riya');
select tests.ok(tests.count(format('select * from bpt_payments where project_id = %L', :'p')) = 2, 'writes work again after reopening');

-- ---------------------------------------------------------------- incomes + export
insert into incomes (amount, source, bpt_project_id) values (3500, 'Christmas plum cake 2026', :'p');
select tests.throws(format($$ insert into incomes (amount, source, bpt_project_id) values (1, 'x', %L) $$, :'p2'),
  'income can only point at own projects', 'row-level security');
select tests.ok((select (export_my_data() -> 'incomes' -> 0 ->> 'amount')::numeric) = 3500, 'export has incomes');
select tests.ok((select jsonb_array_length(export_my_data() -> 'business')) = 1, 'export has business projects');
select tests.logout();
select tests.login_as(:'anu');
select tests.ok(tests.count('select * from incomes') = 0, 'incomes are private');
select log_screen('business');
select tests.logout();
select tests.ok(exists (select 1 from usage_daily where user_id = :'anu' and screen = 'business'), 'business screen counted');

-- ---------------------------------------------------------------- delete
select tests.login_as(:'riya');
delete from bpt_projects where id = :'p';
select tests.ok(exists (select 1 from bpt_projects where id = :'p'), 'partners cannot delete the project');
select tests.logout();
select tests.login_as(:'anu');
update bpt_projects set status = 'closed' where id = :'p';
delete from bpt_projects where id = :'p';
select tests.ok(not exists (select 1 from bpt_projects where id = :'p'), 'the owner deletes a closed project with everything in it');
select tests.logout();
