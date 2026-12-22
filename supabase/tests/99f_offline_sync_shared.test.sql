-- Offline sync, shared RPCs (spec 2026-12-24): Split and Business saves with ids made on the
-- phone, safe to send twice, and a base version (updated_at) that refuses a stale edit (PT409).

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset
select tests.create_user('cara@example.com', '{"full_name":"Cara"}') as cara \gset

create function tests.throws_code(p_sql text, p_msg text, p_state text, p_hint text default null) returns void
language plpgsql as $$
declare st text; h text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, h = pg_exception_hint;
  end;
  if st is null then raise exception 'FAIL: % (statement succeeded)', p_msg; end if;
  if st <> p_state or (p_hint is not null and h is distinct from p_hint) then
    raise exception 'FAIL: % (got % / %)', p_msg, st, h;
  end if;
  raise notice 'ok - %', p_msg;
end $$;
-- A whole test runs in one transaction, where now() never moves: push a row's updated_at into
-- the past, as if the phone read it a while ago.
create function tests.backdate(p_table text, p_id uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  execute format('update public.%I set updated_at = updated_at - interval ''1 hour'' where id = $1', p_table) using p_id;
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select gen_random_uuid() as g, gen_random_uuid() as m_owner, gen_random_uuid() as m_ben, gen_random_uuid() as m_anu,
       gen_random_uuid() as m_new, gen_random_uuid() as e1 \gset

-- ================================================================= split_save_group
select tests.login_as(:'asha');
select split_save_group(:'g', 'Goa', :'m_owner',
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B', 'invite_email', 'BEN@example.com'),
                    jsonb_build_object('id', :'m_anu', 'display_name', 'Anu', 'invite_phone', null)), null) as r \gset
select tests.ok((select id from split_members where group_id = :'g' and role = 'owner') = :'m_owner'::uuid,
                'the owner row has the id the phone made');
select tests.ok((select count(*) = 3 from split_members where group_id = :'g')
                and exists (select 1 from split_members where id = :'m_anu' and display_name = 'Anu')
                and (select user_id from split_members where id = :'m_ben') = :'ben'::uuid,
                'members are saved with their ids, and an invite links an account');
select tests.ok((:'r'::jsonb ->> 'id')::uuid = :'g'::uuid
                and (:'r'::jsonb ->> 'updated_at')::timestamptz = (select updated_at from split_groups where id = :'g'),
                'returns the id and updated_at');
select split_save_group(:'g', 'Goa', :'m_owner',
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B', 'invite_email', 'BEN@example.com'),
                    jsonb_build_object('id', :'m_anu', 'display_name', 'Anu')), null);
select tests.ok((select count(*) = 1 from split_groups where id = :'g')
                and (select count(*) = 3 from split_members where group_id = :'g'), 'a repeat makes no new rows');
select tests.ok(current_setting('dft.owner_member_id', true) is not distinct from '', 'the owner id setting is cleared');

insert into split_groups (name) values ('Plain') returning id as plain \gset
select tests.ok((select count(*) = 1 from split_members where group_id = :'plain' and role = 'owner' and id <> :'m_owner'),
                'a plain insert still makes an owner row, with its own id');

-- base version
select updated_at as g_base from split_groups where id = :'g' \gset
select tests.backdate('split_groups', :'g');
select updated_at as g_old from split_groups where id = :'g' \gset
update split_groups set name = 'Goa 2026' where id = :'g';   -- another phone
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, %L)', :'g', 'Mine', '[]', :'g_old'),
                         'a stale base answers PT409', 'PT409', 'changed');
select tests.ok((select name from split_groups where id = :'g') = 'Goa 2026'
                and (select count(*) = 3 from split_members where group_id = :'g'), 'and nothing changed');
select split_save_group(:'g', 'Mine', null,
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B'),
                    jsonb_build_object('id', :'m_anu', 'display_name', 'Anu M')), null);
select tests.ok((select name from split_groups where id = :'g') = 'Mine'
                and (select display_name from split_members where id = :'m_anu') = 'Anu M', 'with no base the save applies (Keep mine)');

-- removing a member who has entries
select split_save_expense(:'e1', :'g', jsonb_build_object('title', 'Dinner', 'amount', 900, 'paid_by', :'m_owner', 'mode', 'equal'),
  jsonb_build_array(jsonb_build_object('member_id', :'m_owner', 'value', 1, 'share_amount', 300),
                    jsonb_build_object('member_id', :'m_ben', 'value', 1, 'share_amount', 300),
                    jsonb_build_object('member_id', :'m_anu', 'value', 1, 'share_amount', 300)), null) as er \gset
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, null, %L)', :'g', 'Renamed',
                                jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B')), '{' || :'m_anu' || '}'),
                         'removing a member with a share answers member_used', '23503', 'member_used');
select tests.ok((select name from split_groups where id = :'g') = 'Mine'
                and exists (select 1 from split_members where id = :'m_anu'), 'and nothing changed (atomic)');
select split_save_group(:'g', 'Mine', null,
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B'),
                    jsonb_build_object('id', :'m_anu', 'display_name', 'Anu M'),
                    jsonb_build_object('id', :'m_new', 'display_name', 'Temp')), null);
select split_save_group(:'g', 'Mine', null,
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B')), null);
select tests.ok((select count(*) = 4 from split_members where group_id = :'g'), 'members left out of the list stay');
select split_save_group(:'g', 'Mine', null, '[]', null, array[:'m_new']::uuid[]);
select tests.ok(not exists (select 1 from split_members where id = :'m_new'), 'a member in p_removed with no entries is removed (no base)');

-- a member (not the owner) adds someone; a stale base is still refused
select tests.login_as(:'ben');
select split_save_group(:'g', 'Mine', null,
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B'),
                    jsonb_build_object('id', :'m_anu', 'display_name', 'Anu M'),
                    jsonb_build_object('id', :'m_new', 'display_name', 'Joseph')), null);
select tests.ok(exists (select 1 from split_members where id = :'m_new' and group_id = :'g'), 'a member can add someone');
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, %L)', :'g', 'Mine', '[]', :'g_old'),
                         'a member with a stale base gets PT409', 'PT409', 'changed');
-- Refused out loud since form parity (99g); it used to be dropped without a word.
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, null, %L)', :'g', 'Mine', '[]', '{' || :'m_new' || '}'),
                         'a member (not the owner) can''t remove anyone', '42501', 'owner_only');
select tests.ok(exists (select 1 from split_members where id = :'m_new'), 'and nobody is removed');

-- the owner removes only who they chose, whoever added them and when
select tests.login_as(:'asha');
select tests.backdate('split_groups', :'g');
select updated_at as g_b2 from split_groups where id = :'g' \gset
select gen_random_uuid() as m_x \gset
select tests.login_as(:'ben');
select split_save_group(:'g', 'Mine', null, jsonb_build_array(jsonb_build_object('id', :'m_x', 'display_name', 'Xavier')), null);
select tests.login_as(:'asha');
select split_save_group(:'g', 'Mine', null,
  jsonb_build_array(jsonb_build_object('id', :'m_ben', 'display_name', 'B'),
                    jsonb_build_object('id', :'m_anu', 'display_name', 'Anu M')), :'g_b2', array[:'m_new']::uuid[]);
select tests.ok(exists (select 1 from split_members where id = :'m_x'), 'a member added after the owner''s base, not removed, stays');
select tests.ok(not exists (select 1 from split_members where id = :'m_new'),
                'a member Ben added after the base, removed by the owner with that base, is removed');

-- ================================================================= split_save_expense
select tests.login_as(:'asha');
select tests.ok((:'er'::jsonb ->> 'id')::uuid = :'e1'::uuid and (select count(*) = 3 from split_expense_shares where expense_id = :'e1'),
                'an expense is saved with its id and shares');
select split_save_expense(:'e1', :'g', jsonb_build_object('title', 'Dinner', 'amount', 600, 'paid_by', :'m_owner', 'mode', 'equal'),
  jsonb_build_array(jsonb_build_object('member_id', :'m_owner', 'value', 1, 'share_amount', 300),
                    jsonb_build_object('member_id', :'m_ben', 'value', 1, 'share_amount', 300)), null);
select split_save_expense(:'e1', :'g', jsonb_build_object('title', 'Dinner', 'amount', 600, 'paid_by', :'m_owner', 'mode', 'equal'),
  jsonb_build_array(jsonb_build_object('member_id', :'m_owner', 'value', 1, 'share_amount', 300),
                    jsonb_build_object('member_id', :'m_ben', 'value', 1, 'share_amount', 300)), null);
select tests.ok((select count(*) = 1 from split_expenses where id = :'e1')
                and (select amount = 600 from split_expenses where id = :'e1')
                and (select count(*) = 2 from split_expense_shares where expense_id = :'e1')
                and not exists (select 1 from split_expense_shares where expense_id = :'e1' and member_id = :'m_anu'),
                'the shares are replaced fully, and a repeat is idempotent');
select tests.backdate('split_expenses', :'e1');
select updated_at as e_old from split_expenses where id = :'e1' \gset
update split_expenses set title = 'Dinner (Ben)' where id = :'e1';
select tests.throws_code(format('select split_save_expense(%L, %L, %L, %L, %L)', :'e1', :'g',
                                jsonb_build_object('title', 'X', 'amount', 600, 'paid_by', :'m_owner'), '[]', :'e_old'),
                         'a stale expense base answers PT409', 'PT409', 'changed');
delete from split_expenses where id = :'e1';
select tests.throws_code(format('select split_save_expense(%L, %L, %L, %L, %L)', :'e1', :'g',
                                jsonb_build_object('title', 'X', 'amount', 600, 'paid_by', :'m_owner'), '[]', :'e_old'),
                         'an edit of a deleted expense answers PT409 deleted', 'PT409', 'deleted');
select split_save_expense(:'e1', :'g', jsonb_build_object('title', 'Dinner', 'amount', 600, 'paid_by', :'m_owner'),
  jsonb_build_array(jsonb_build_object('member_id', :'m_owner', 'value', 1, 'share_amount', 600)), null);
select tests.ok(exists (select 1 from split_expenses where id = :'e1'), 'Undo after a delete: the same id again brings it back');
select tests.backdate('split_expenses', :'e1');
select updated_at as e_b from split_expenses where id = :'e1' \gset
select split_save_expense(:'e1', :'g', jsonb_build_object('title', 'Dinner 2', 'amount', 600, 'paid_by', :'m_owner'), '[]', :'e_b');
select tests.throws_code(format('select split_save_expense(%L, %L, %L, %L, %L)', :'e1', :'g',
                                jsonb_build_object('title', 'Dinner 2', 'amount', 600, 'paid_by', :'m_owner'), '[]', :'e_b'),
                         'a landed edit repeated with its old base answers PT409 changed (the phone sees the echo)', 'PT409', 'changed');
select gen_random_uuid() as mo_other \gset
select split_save_group(gen_random_uuid(), 'Other', :'mo_other', '[]', null) ->> 'id' as g_other \gset
select tests.throws_code(format('select split_save_expense(%L, %L, %L, %L, null)', :'e1', :'g_other',
                                jsonb_build_object('title', 'X', 'amount', 1, 'paid_by', :'mo_other'), '[]'),
                         'an expense id from another group is refused', '42501');

select tests.logout();
update split_groups set locked_at = now() where id = :'g';
select tests.login_as(:'asha');
select tests.throws_code(format('select split_save_expense(%L, %L, %L, %L, null)', gen_random_uuid(), :'g',
                                jsonb_build_object('title', 'X', 'amount', 10, 'paid_by', :'m_owner'), '[]'),
                         'a locked group answers group_locked', '42501', 'group_locked');
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, null)', :'g', 'X', '[]'),
                         'saving a locked group answers group_locked', '42501', 'group_locked');

-- ================================================================= Business
select gen_random_uuid() as p, gen_random_uuid() as p_owner, gen_random_uuid() as p_riya, gen_random_uuid() as p_temp,
       gen_random_uuid() as p2, gen_random_uuid() as p2_owner \gset
select bpt_save_project(:'p', jsonb_build_object('name', 'Plum cakes', 'split_mode', 'percent', 'start_date', '2026-12-01'), :'p_owner',
  jsonb_build_array(jsonb_build_object('id', :'p_owner', 'share_pct', 60),
                    jsonb_build_object('id', :'p_riya', 'display_name', 'Riya', 'invite_email', 'ben@example.com', 'share_pct', 40),
                    jsonb_build_object('id', :'p_temp', 'display_name', 'Temp')), null) as pr \gset
select tests.ok((select id from bpt_partners where project_id = :'p' and role = 'owner') = :'p_owner'::uuid
                and (select share_pct = 60 from bpt_partners where id = :'p_owner'),
                'the owner partner has the id the phone made, with its share');
select tests.ok((select count(*) = 3 from bpt_partners where project_id = :'p')
                and (select user_id from bpt_partners where id = :'p_riya') = :'ben'::uuid
                and (select split_mode = 'percent' and start_date = '2026-12-01' from bpt_projects where id = :'p'),
                'partners and the project are saved');
select tests.ok((:'pr'::jsonb ->> 'updated_at')::timestamptz = (select updated_at from bpt_projects where id = :'p'), 'returns updated_at');
select bpt_save_project(:'p', jsonb_build_object('name', 'Plum cakes', 'split_mode', 'percent'), :'p_owner',
  jsonb_build_array(jsonb_build_object('id', :'p_owner', 'share_pct', 60),
                    jsonb_build_object('id', :'p_riya', 'display_name', 'Riya', 'share_pct', 40)), null);
select tests.ok((select count(*) = 2 from bpt_partners where project_id = :'p') and not exists (select 1 from bpt_partners where id = :'p_temp'),
                'partners are replaced: one with no entries is removed');

insert into bpt_products (project_id, name, price, unit_cost, spec) values (:'p', 'Cake 1 kg', 900, 520, 'eggless');
insert into bpt_business (project_id, data) values (:'p', '{"name":"Asha''s Kitchen"}');
insert into bpt_expenses (project_id, title, amount, paid_by) values (:'p', 'Flour', 300, :'p_riya');
select tests.throws_code(format('select bpt_save_project(%L, %L, null, %L, null)', :'p', jsonb_build_object('name', 'Renamed'),
                                jsonb_build_array(jsonb_build_object('id', :'p_owner'))),
                         'removing a partner with entries answers partner_used', '23503', 'partner_used');
select tests.ok((select name from bpt_projects where id = :'p') = 'Plum cakes', 'and nothing changed (atomic)');
select tests.backdate('bpt_projects', :'p');
select updated_at as p_old from bpt_projects where id = :'p' \gset
update bpt_projects set description = 'Xmas' where id = :'p';
select tests.throws_code(format('select bpt_save_project(%L, %L, null, %L, %L)', :'p', jsonb_build_object('name', 'X'), '[]', :'p_old'),
                         'a stale project base answers PT409', 'PT409', 'changed');

insert into bpt_projects (name) values ('Plain') returning id as pplain \gset
select tests.ok((select count(*) = 1 from bpt_partners where project_id = :'pplain' and role = 'owner' and id <> :'p_owner'),
                'a plain project insert still makes an owner partner, with its own id');

-- bpt_copy_project
select bpt_copy_project(:'p', :'p2', 'Plum cakes 2027', :'p2_owner') as cp \gset
select bpt_copy_project(:'p', :'p2', 'Plum cakes 2027', :'p2_owner');
select tests.ok((:'cp'::jsonb ->> 'id')::uuid = :'p2'::uuid and (select name = 'Plum cakes 2027' and split_mode = 'percent' from bpt_projects where id = :'p2'),
                'a copy has the new id and the split rule');
select tests.ok((select id from bpt_partners where project_id = :'p2' and role = 'owner') = :'p2_owner'::uuid
                and (select share_pct = 60 from bpt_partners where id = :'p2_owner')
                and (select count(*) = 2 from bpt_partners where project_id = :'p2'), 'with the source''s partners, once');
select tests.ok((select count(*) = 1 from bpt_products where project_id = :'p2' and spec = 'eggless')
                and (select data ->> 'name' from bpt_business where project_id = :'p2') = 'Asha''s Kitchen',
                'products and business details');
select tests.ok(not exists (select 1 from bpt_expenses where project_id = :'p2'), 'and no money rows');

-- bpt_save_expense
select (select id from bpt_partners where project_id = :'p' and role = 'owner') as p_me, gen_random_uuid() as x1, gen_random_uuid() as x1pay \gset
select bpt_save_expense(:'p', :'x1', '{"title":"Gas","amount":1600}', jsonb_build_object('id', :'x1pay', 'amount', 600, 'paid_by', :'p_me'), true) as x1r \gset
select bpt_save_expense(:'p', :'x1', '{"title":"Gas changed","amount":1600}', jsonb_build_object('id', :'x1pay', 'amount', 600, 'paid_by', :'p_me'), true) as x1r2 \gset
select tests.ok(:'x1r'::jsonb ->> 'id' = :'x1' and :'x1r2'::jsonb ->> 'id' = :'x1'
                and (:'x1r2'::jsonb ->> 'updated_at')::timestamptz = (select updated_at from bpt_expenses where id = :'x1') and (select title = 'Gas' from bpt_expenses where id = :'x1')
                and (select count(*) = 1 from bpt_expense_payments where expense_id = :'x1'), 'p_new with an existing id is a no-op that returns the id');
select bpt_save_expense(:'p', :'x1', '{"title":"Gas","amount":1600}', jsonb_build_object('id', gen_random_uuid(), 'amount', 100, 'paid_by', :'p_me'))
  as x1e \gset
select gen_random_uuid() as x1pay2 \gset
select bpt_save_expense(:'p', :'x1', '{"title":"Gas","amount":1600}', jsonb_build_object('id', :'x1pay2', 'amount', 100, 'paid_by', :'p_me'));
select bpt_save_expense(:'p', :'x1', '{"title":"Gas","amount":1600}', jsonb_build_object('id', :'x1pay2', 'amount', 100, 'paid_by', :'p_me'));
select tests.ok((select count(*) = 1 from bpt_expense_payments where id = :'x1pay2'), 'a payment with the same id twice makes 1 payment');
select tests.backdate('bpt_expenses', :'x1');
select updated_at as x_old from bpt_expenses where id = :'x1' \gset
update bpt_expenses set title = 'Gas (Riya)' where id = :'x1';
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, null, false, %L)', :'p', :'x1', '{"title":"X","amount":1600}', :'x_old'),
                         'a stale bill base answers PT409', 'PT409', 'changed');
select gen_random_uuid() as x2 \gset
select bpt_save_expense(:'p', :'x2', '{"title":"Boxes","amount":100}', null, true);
select updated_at as x2_at from bpt_expenses where id = :'x2' \gset
delete from bpt_expenses where id = :'x2';
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, null, false, %L)', :'p', :'x2', '{"title":"X","amount":100}', :'x2_at'),
                         'an edit of a deleted bill answers PT409 deleted', 'PT409', 'deleted');

-- bpt_save_order
select gen_random_uuid() as o1 \gset
select bpt_save_order(:'p', :'o1', '{"customer_name":"Meera"}',
  jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'Cake', 'qty', 1, 'unit_price', 900)), true) as o1r \gset
select bpt_save_order(:'p', :'o1', '{"customer_name":"Meera"}', '[]', true);
select tests.ok(:'o1r'::jsonb ->> 'id' = :'o1' and (select count(*) = 1 from bpt_order_lines where order_id = :'o1'), 'an order with a client id, once');
select tests.backdate('bpt_orders', :'o1');
select updated_at as o_old from bpt_orders where id = :'o1' \gset
update bpt_orders set status = 'ready' where id = :'o1';
select tests.throws_code(format('select bpt_save_order(%L, %L, %L, %L, false, %L)', :'p', :'o1', '{"customer_name":"M"}', '[]', :'o_old'),
                         'a stale order base answers PT409', 'PT409', 'changed');
select bpt_save_order(:'p', :'o1', '{"customer_name":"Meera K"}', '[]', false, null);
select tests.ok((select customer_name from bpt_orders where id = :'o1') = 'Meera K', 'with no base the order save applies');
select gen_random_uuid() as o2 \gset
select bpt_save_order(:'p', :'o2', '{"customer_name":"Joseph"}', '[]', true) ->> 'updated_at' as o2_at \gset
delete from bpt_orders where id = :'o2';
select tests.throws_code(format('select bpt_save_order(%L, %L, %L, %L, false, %L)', :'p', :'o2', '{"customer_name":"J"}', '[]', :'o2_at'),
                         'an edit of a deleted order answers PT409 deleted', 'PT409', 'deleted');

-- bpt_save_invoice
select gen_random_uuid() as inv \gset
select bpt_save_invoice(:'p', :'o1', null, 'invoice', null, true, '{"a":1}', null, :'inv') as i1 \gset
select bpt_save_invoice(:'p', :'o1', null, 'invoice', null, true, '{"a":1}', null, :'inv') as i2 \gset
select tests.ok((select count(*) = 1 from bpt_invoices where project_id = :'p') and :'i1'::jsonb = :'i2'::jsonb
                and (:'i1'::jsonb ->> 'id')::uuid = :'inv'::uuid and (select next_invoice = 2 from bpt_projects where id = :'p'),
                'an invoice with p_id twice makes 1 invoice, with the same number');

-- non-members are refused, the same as missing ones
select tests.login_as(:'cara');
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, null)', :'g', 'X', '[]'), 'non-member: split_save_group', '42501');
select tests.throws_code(format('select split_save_expense(%L, %L, %L, %L, null)', gen_random_uuid(), :'g',
                                jsonb_build_object('title', 'X', 'amount', 10, 'paid_by', :'m_owner'), '[]'), 'non-member: split_save_expense', '42501');
select tests.throws_code(format('select bpt_save_project(%L, %L, null, %L, null)', :'p', jsonb_build_object('name', 'X'), '[]'),
                         'non-member: bpt_save_project', '42501');
select tests.throws_code(format('select bpt_copy_project(%L, %L, %L, null)', :'p', gen_random_uuid(), 'X'), 'non-member: bpt_copy_project', '42501');
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, null, true)', :'p', gen_random_uuid(), '{"title":"X","amount":1}'),
                         'non-member: bpt_save_expense', '42501');
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, null)', :'p', :'x1', '{"title":"X","amount":1}'),
                         'non-member: bpt_save_expense edit', '42501');
select tests.throws_code(format('select bpt_save_order(%L, %L, %L, %L)', :'p', :'o1', '{"customer_name":"X"}', '[]'),
                         'non-member: bpt_save_order', '42501');
select tests.throws_code(format('select bpt_save_invoice(%L, null, null, %L, null, true, %L, null, %L)', :'p', 'invoice', '{}', gen_random_uuid()),
                         'non-member: bpt_save_invoice', '42501');
select tests.ok(not exists (select 1 from bpt_projects where id = :'p') and not exists (select 1 from split_groups where id = :'g'),
                'and they still see nothing');

-- a partner who is not the owner can't save the project
select tests.login_as(:'ben');
select tests.throws_code(format('select bpt_save_project(%L, %L, null, %L, null)', :'p', jsonb_build_object('name', 'X'), '[]'),
                         'a partner (not owner): bpt_save_project', '42501');

-- a closed project
select tests.login_as(:'asha');
update bpt_projects set status = 'closed' where id = :'p';
select tests.throws_code(format('select bpt_save_project(%L, %L, null, %L, null)', :'p', jsonb_build_object('name', 'X'), '[]'),
                         'a closed project answers project_closed', '42501', 'project_closed');
select tests.logout();
