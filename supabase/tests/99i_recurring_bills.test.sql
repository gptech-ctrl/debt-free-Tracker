-- Rent and utility bills (spec 2026-12-26).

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
  if st is distinct from p_state or (p_hint is not null and h is distinct from p_hint) then
    raise exception 'FAIL: % (got % / %)', p_msg, coalesce(st, 'success'), h;
  end if;
  raise notice 'ok - %', p_msg;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ================================================================= the table
select tests.login_as(:'asha');
insert into bpt_projects (name) values ('Cakes') returning id as p \gset
select id as pa from bpt_partners where project_id = :'p' and user_id = :'asha' \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'p', 'Ben', 'ben@example.com') returning id as pb \gset
insert into recurring_bills (kind, name, amount, every_months, start_date)
values ('rent', 'Flat rent', 15000, 1, '2026-01-31') returning id as flat \gset
insert into recurring_bills (user_id, project_id, kind, name, amount, every_months, start_date)
values (null, :'p', 'electricity', 'Shop power', 900, 2, '2026-11-05') returning id as shop \gset

select tests.throws_code(format('insert into recurring_bills (user_id, project_id, kind, name, details, amount, every_months, start_date)
  values (%s)', v), msg, '23514') from (values
  ($$ auth.uid(), null, 'tv', 'x', null, 1, 1, '2026-01-01' $$, 'another type is refused'),
  ($$ auth.uid(), null, 'other', 'x', ' ', 1, 1, '2026-01-01' $$, 'Others needs details'),
  ($$ auth.uid(), null, 'rent', ' ', null, 1, 1, '2026-01-01' $$, 'a blank name is refused'),
  ($$ auth.uid(), null, 'rent', 'x', null, 0, 1, '2026-01-01' $$, 'a zero amount is refused'),
  ($$ auth.uid(), null, 'rent', 'x', null, 1, 6, '2026-01-01' $$, 'another frequency is refused'),
  (format($$ auth.uid(), %L, 'rent', 'x', null, 1, 1, '2026-01-01' $$, :'p'), 'a bill is a person''s or a project''s, not both')) t(v, msg);
select tests.throws_code(format('update recurring_bills set paid_count = 1201 where id = %L', :'flat'),
                         'more than 1200 paid periods is refused', '23514');

-- ================================================================= pay and undo: personal
select gen_random_uuid() as e1, gen_random_uuid() as e2, gen_random_uuid() as e3, gen_random_uuid() as e4, gen_random_uuid() as pay \gset
select bill_pay(:'flat', 0, :'e1', 15500, null, '2026-02-01') as r \gset
select tests.ok((select (amount, jar, category, note, spent_on, paid_with is null, user_id)
                      = (15500, 'needs', 'rent', 'Flat rent', date '2026-02-01', true, :'asha'::uuid) from expenses where id = :'e1'),
                'personal: a Needs spend in Rent, from savings / bank');
select tests.ok((select (paid_count, amount) = (1, 15500) from recurring_bills where id = :'flat'),
                'the bill moves on and keeps the paid amount');
select tests.ok(:'r'::jsonb = jsonb_build_object(:'flat', (select updated_at from recurring_bills where id = :'flat')),
                'answers the bill''s version');
select bill_pay(:'flat', 0, :'e1', 15500, null, '2026-02-01');
select tests.ok((select paid_count = 1 from recurring_bills where id = :'flat') and (select count(*) = 1 from expenses),
                'pay sent again does nothing');
select tests.throws_code(format('select bill_pay(%L, 0, %L, 15500)', :'flat', :'e2'), 'the same period can''t be paid twice', 'PT409', 'changed');
select tests.ok(not exists (select 1 from expenses where id = :'e2'), 'the refused payment left no spend');

select bill_unpay(:'flat', 0, :'e1', 15000);
select tests.ok((select (paid_count, amount) = (0, 15000) from recurring_bills where id = :'flat')
                and not exists (select 1 from expenses), 'undo: the spend goes, the count and amount are back');
select bill_pay(:'flat', 0, :'e2', 15000);
select bill_unpay(:'flat', 0, :'e1', 1);
select tests.ok((select (paid_count, amount) = (1, 15000) from recurring_bills where id = :'flat')
                and exists (select 1 from expenses where id = :'e2'), 'undo sent again doesn''t undo a later payment');
select bill_pay(:'flat', 1, :'e3', 15000);
select tests.throws_code(format('select bill_unpay(%L, 0, %L, 15000)', :'flat', :'e2'), 'undo after a later payment is refused', 'PT409', 'changed');
select tests.ok(exists (select 1 from expenses where id = :'e2'), 'and the spend stays');
select tests.throws_code(format('select bill_pay(%L, 0, %L, 1)', gen_random_uuid(), gen_random_uuid()), 'a deleted bill', 'PT409', 'deleted');

delete from expenses where id = :'e3';
select bill_unpay(:'flat', 1, :'e3', 15000);
select bill_unpay(:'flat', 1, :'e3', 15000);
select tests.ok((select paid_count = 1 from recurring_bills where id = :'flat'),
                'undo when the spend was deleted by hand steps the bill back, once');
insert into expenses (amount, jar, category) values (70, 'wants', 'tea') returning id as tea \gset
select tests.throws_code(format('select bill_unpay(%L, 0, %L, 1)', :'flat', :'tea'), 'undo with another spend''s id is refused', 'PT409', 'changed');
select tests.ok(exists (select 1 from expenses where id = :'tea'), 'and that spend stays');
-- Phone B changes the date and pays the new first period; then phone A's late undo arrives.
insert into recurring_bills (kind, name, amount, every_months, start_date) values ('gas', 'Gas', 500, 1, '2026-01-01') returning id as gas \gset
select gen_random_uuid() as ga, gen_random_uuid() as gb \gset
select bill_pay(:'gas', 0, :'ga', 500);
update recurring_bills set start_date = '2026-02-01' where id = :'gas';
select bill_pay(:'gas', 0, :'gb', 510);
select tests.throws_code(format('select bill_unpay(%L, 0, %L, 500)', :'gas', :'ga'), 'a late undo doesn''t undo another phone''s payment', 'PT409', 'changed');
select tests.ok((select count(*) = 2 from expenses where id in (:'ga', :'gb'))
                and (select (paid_count, amount) = (1, 510) from recurring_bills where id = :'gas'), 'and nothing changes');
delete from expenses where id in (:'ga', :'gb', :'tea');
delete from recurring_bills where id = :'gas';

update recurring_bills set name = 'Home rent', amount = 16000 where id = :'flat';
select tests.ok((select paid_count = 1 from recurring_bills where id = :'flat'), 'a new name or amount keeps the count');
update recurring_bills set start_date = '2026-03-01' where id = :'flat';
select tests.ok((select paid_count = 0 from recurring_bills where id = :'flat'), 'a new date starts counting again');
select bill_pay(:'flat', 0, gen_random_uuid(), 16000);
update recurring_bills set every_months = 3 where id = :'flat';
select tests.ok((select paid_count = 0 from recurring_bills where id = :'flat'), 'a new frequency starts counting again');
insert into recurring_bills (kind, name, amount, every_months, start_date) values ('water', 'Water', 300, 2, '2026-01-01') returning id as water \gset
select bill_pay(:'water', 0, :'e1', 320);
select tests.ok((select category = 'bills' from expenses where id = :'e1'), 'a utility bill is a Bills spend');

-- ================================================================= partner and strangers
select tests.login_as(:'ben');
select tests.ok((select array_agg(id) = array[:'shop'::uuid] from recurring_bills), 'a partner sees the project''s bills, not personal ones');
select bill_pay(:'shop', 0, :'e2', 950, :'pb', '2026-11-04', :'pay') as r \gset
select tests.ok((select (title, note, amount, category, spent_on) = ('Shop power', 'Shop power', 950, 'other', date '2026-11-04')
                   from bpt_expenses where id = :'e2' and project_id = :'p')
                and (select (amount, paid_by, paid_on, expense_id) = (950, :'pb'::uuid, date '2026-11-04', :'e2'::uuid)
                       from bpt_expense_payments where id = :'pay'), 'project: a fully paid expense in Others, by the partner');
select tests.ok(:'r'::jsonb ? :'shop' and :'r'::jsonb ? :'e2', 'answers the versions of the bill and the expense');
select bill_pay(:'shop', 0, :'e2', 950, :'pb', '2026-11-04', :'pay');
select tests.ok((select count(*) = 1 from bpt_expenses) and (select paid_count = 1 from recurring_bills), 'project: pay sent again does nothing');
select tests.throws_code(format('select bill_pay(%L, 0, %L, 950, %L)', :'shop', gen_random_uuid(), :'pb'),
                         'project: two partners can''t pay the same period', 'PT409', 'changed');
select bill_unpay(:'shop', 0, :'e2', 900);
select tests.ok(not exists (select 1 from bpt_expenses) and not exists (select 1 from bpt_expense_payments)
                and (select (paid_count, amount) = (0, 900) from recurring_bills), 'project: undo takes the expense and its payment');
select tests.throws_code(format('update recurring_bills set project_id = null, user_id = auth.uid() where id = %L', :'shop'),
                         'a project''s bill can''t be taken out of it', '42501');

select tests.login_as(:'cara');
select tests.ok(not exists (select 1 from recurring_bills), 'a stranger sees no bills');
update recurring_bills set amount = 1;
delete from recurring_bills;
select tests.throws_code(format('select bill_pay(%L, 0, %L, 1)', b, gen_random_uuid()), 'a stranger can''t pay', 'PT409', 'deleted'),
       tests.throws_code(format('select bill_unpay(%L, 0, %L, 1)', b, gen_random_uuid()), 'a stranger can''t undo', 'PT409', 'deleted')
  from unnest(array[:'flat', :'shop']::uuid[]) b;
select tests.throws_code(format('insert into recurring_bills (user_id, project_id, kind, name, amount, every_months, start_date)
  values (%L, %L, ''rent'', ''x'', 1, 1, ''2026-01-01'')', u, pr), 'a stranger can''t add one for ' || who, '42501')
  from (values (:'asha'::uuid, null::uuid, 'someone else'), (null, :'p'::uuid, 'the project')) t(u, pr, who);
select tests.logout();
select tests.ok((select count(*) = 3 and min(amount) > 1 from recurring_bills), 'a stranger changed nothing');
select tests.login_anon();
select tests.throws_code($$ select bill_pay(null, 0, null, 1) $$, 'anon can''t pay', '42501');
select tests.throws_code($$ select bill_unpay(null, 0, null, 1) $$, 'anon can''t undo', '42501');
select tests.throws_code($$ select * from recurring_bills $$, 'anon can''t read', '42501');
select tests.ok(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'),
                f || ' is only for its trigger') from unnest(array['restart_bill_count()', 'guard_recurring_bill()']) f;

-- ================================================================= closed project
select tests.login_as(:'asha');
select bill_pay(:'shop', 0, :'e4', 900, :'pa');
update bpt_projects set status = 'closed' where id = :'p';
select tests.throws_code(q, 'closed: ' || msg, '42501', 'project_closed') from (values
  (format('insert into recurring_bills (user_id, project_id, kind, name, amount, every_months, start_date)
           values (null, %L, ''rent'', ''x'', 1, 1, ''2026-01-01'')', :'p'), 'no new bill'),
  (format('update recurring_bills set amount = 1 where id = %L', :'shop'), 'no edit'),
  (format('delete from recurring_bills where id = %L', :'shop'), 'no delete'),
  (format('select bill_pay(%L, 1, %L, 1, %L)', :'shop', gen_random_uuid(), :'pa'), 'no payment'),
  (format('select bill_unpay(%L, 0, %L, 1)', :'shop', :'e4'), 'no undo')) t(q, msg);
select tests.logout();
update bpt_projects set locked_at = now() where id = :'p';
select tests.login_as(:'ben');
select tests.throws_code(format('select bill_pay(%L, 1, %L, 1, %L)', :'shop', gen_random_uuid(), :'pb'), 'locked: no payment', '42501', 'project_closed');
select tests.throws_code(format('update recurring_bills set amount = 1 where id = %L', :'shop'), 'locked: no edit', '42501', 'project_closed');
select tests.logout();
update bpt_projects set status = 'active', locked_at = null where id = :'p';

-- ================================================================= partners of other projects, and former ones
select tests.login_as(:'asha');
insert into bpt_projects (name) values ('Candles') returning id as p2 \gset
select id as pa2 from bpt_partners where project_id = :'p2' \gset
select tests.throws_code(format('select bill_pay(%L, 1, %L, 1, %L)', :'shop', gen_random_uuid(), :'pa2'),
                         'a payer from another project is refused', '22023');
insert into bpt_partners (project_id, display_name, invite_email) values (:'p', 'Cara', 'cara@example.com') returning id as pc \gset
delete from bpt_partners where id = :'pc';
select tests.login_as(:'cara');
select tests.ok(not exists (select 1 from recurring_bills), 'a former partner sees no bills');
select tests.throws_code(format('select bill_pay(%L, 1, %L, 1, %L)', :'shop', gen_random_uuid(), :'pc'), 'a former partner can''t pay', 'PT409', 'deleted');
select tests.login_as(:'asha');

-- ================================================================= your data
select export_my_data() as x \gset
select tests.ok((select array_agg(b ->> 'id' order by b ->> 'id') from jsonb_array_elements(:'x'::jsonb -> 'recurring_bills') b)
                = (select array_agg(id::text order by id::text) from recurring_bills where user_id = :'asha'),
                'the export has my own bills');
select tests.ok((select array_agg(b ->> 'id') = array[:'shop'] from jsonb_array_elements(:'x'::jsonb -> 'business') p,
                   jsonb_array_elements(nullif(p -> 'recurring_bills', 'null')) b), 'and a project''s bills with the project');
update recurring_bills set name = 'Changed' where id = :'flat';
select restore_my_data(:'x');
select tests.ok(:'x'::jsonb -> 'recurring_bills' = export_my_data() -> 'recurring_bills'
                and exists (select 1 from recurring_bills where id = :'shop'), 'restore puts my bills back and leaves the project''s');
select restore_my_data(:'x'::jsonb - 'recurring_bills');
select tests.ok((select count(*) = 2 from recurring_bills where user_id = :'asha'), 'an older backup without bills restores, and mine stay');

-- ================================================================= at most 50 per person, and 50 per project
insert into recurring_bills (kind, name, amount, every_months, start_date)
select 'gas', 'B' || g, 1, 1, '2026-01-01' from generate_series(1, 48) g;  -- 2 already + 48 = 50
select tests.throws_code($$ insert into recurring_bills (kind, name, amount, every_months, start_date)
  values ('gas', 'x', 1, 1, '2026-01-01') $$, 'my 51st bill is refused', '22023', 'bill_limit');
select tests.throws_code(format($$ insert into recurring_bills (id, kind, name, amount, every_months, start_date)
  values (%L, 'gas', 'x', 1, 1, '2026-01-01') $$, :'flat'), 'at 50, one sent again is known as already saved', '23505');
select restore_my_data(export_my_data());
select tests.ok((select count(*) = 50 from recurring_bills where user_id = :'asha'), 'a backup of 50 bills restores');
insert into recurring_bills (user_id, project_id, kind, name, amount, every_months, start_date)
select null, :'p2', 'gas', 'B' || g, 1, 1, '2026-01-01' from generate_series(1, 50) g;
select tests.throws_code(format($$ insert into recurring_bills (user_id, project_id, kind, name, amount, every_months, start_date)
  values (null, %L, 'gas', 'x', 1, 1, '2026-01-01') $$, :'p2'), 'a project''s 51st bill is refused', '22023', 'bill_limit');

select erase_my_data();
select tests.logout();
select tests.ok((select array_agg(id) = array[:'shop'::uuid] from recurring_bills), 'erase takes my bills; the shared project keeps its own');
delete from bpt_projects where id = :'p';
select tests.ok(not exists (select 1 from recurring_bills), 'a project''s bills go with it');
insert into recurring_bills (user_id, kind, name, amount, every_months, start_date) values (:'ben', 'rent', 'x', 1, 1, '2026-01-01');
delete from auth.users where id = :'ben';
select tests.ok(not exists (select 1 from recurring_bills), 'my bills go with the account');
