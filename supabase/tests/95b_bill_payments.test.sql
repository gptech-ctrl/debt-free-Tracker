-- Business bills paid later or in parts (v2 §4).
select tests.create_user('anu.b@example.com', '{"full_name":"Anu"}') as anu \gset
select tests.create_user('riya.b@example.com', '{"full_name":"Riya"}') as riya \gset
select tests.create_user('out.b@example.com', '{"full_name":"Out"}') as outsider \gset

select tests.login_as(:'anu');
insert into bpt_projects (name, created_by, start_date) values ('Plum cakes', :'anu', '2026-12-01') returning id as p \gset
select id as a from bpt_partners where project_id = :'p' and user_id = :'anu' \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'p', 'Riya', 'riya.b@example.com') returning id as r \gset
insert into bpt_projects (name, created_by, start_date) values ('Other', :'anu', '2026-12-01') returning id as p2 \gset
select id as a2 from bpt_partners where project_id = :'p2' and user_id = :'anu' \gset

-- A bill saved as not paid, with a supplier and a due date.
select bpt_save_expense(:'p', null, '{"title":"Dry fruits","amount":8400,"category":"materials","supplier":"Kerala Dry Fruits","due_date":"2026-12-26"}', null) ->> 'id' as df \gset
select tests.ok((select paid_by is null and supplier = 'Kerala Dry Fruits' and due_date = '2026-12-26' from bpt_expenses where id = :'df'), 'unpaid bill saved with supplier and due date');
select tests.ok(not exists (select 1 from bpt_expense_payments where expense_id = :'df'), 'no payment yet');

-- A bill saved part paid in one go.
select bpt_save_expense(:'p', null, '{"title":"Oven gas","amount":1600}', jsonb_build_object('amount', 600, 'paid_by', :'r', 'mode', 'upi')) ->> 'id' as gas \gset
select tests.ok((select sum(amount) from bpt_expense_payments where expense_id = :'gas') = 600, 'first payment saved with the bill');

select tests.throws(format($$insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (%L, %L, 1001, %L)$$, :'p', :'gas', :'a'),
  'can''t pay more than is left', 'more than is left');
insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (:'p', :'gas', 1000, :'a') returning id as gp2 \gset
select tests.throws(format($$update bpt_expenses set amount = 1500 where id = %L$$, :'gas'),
  'a bill can''t go below what is paid', 'already paid');
select tests.throws(format($$update bpt_expense_payments set amount = 1100 where id = %L$$, :'gp2'),
  'editing a payment can''t overpay either', 'more than is left');
update bpt_expenses set amount = 1700 where id = :'gas';
select tests.ok((select amount from bpt_expenses where id = :'gas') = 1700, 'raising the bill is fine');

-- References stay inside the project.
select tests.throws(format($$insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (%L, %L, 10, %L)$$, :'p', :'df', :'a2'),
  'the payer must be a partner in this project', 'another project');
select tests.throws(format($$insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (%L, %L, 10, %L)$$, :'p2', :'df', :'a2'),
  'the bill must be in this project', 'another project');

-- Activity says who paid.
select tests.ok(exists (select 1 from bpt_activity where project_id = :'p' and kind = 'bill_pay_add' and detail ->> 'title' = 'Oven gas'), 'activity logs the bill payment');

-- Partners can pay; outsiders can't see or pay.
select tests.login_as(:'riya');
insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (:'p', :'df', 4000, :'r');
select tests.ok((select count(*) from bpt_expense_payments where project_id = :'p') = 3, 'a partner sees and adds bill payments');
select tests.login_as(:'outsider');
select tests.ok(tests.count('select 1 from bpt_expense_payments') = 0, 'outsiders see none');
select tests.throws(format($$insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (%L, %L, 10, %L)$$, :'p', :'df', :'r'),
  'outsiders can''t pay', 'row-level security');
select tests.login_anon();
select tests.throws('select * from bpt_expense_payments', 'signed-out visitors can''t read', 'permission denied');

-- Closed projects are read-only.
select tests.login_as(:'anu');
update bpt_projects set status = 'closed' where id = :'p';
select tests.throws(format($$insert into bpt_expense_payments (project_id, expense_id, amount, paid_by) values (%L, %L, 10, %L)$$, :'p', :'df', :'a'),
  'no payments on a closed project', 'closed');
update bpt_projects set status = 'active' where id = :'p';

-- Removing a partner who paid a bill is refused (like other money records).
select tests.throws(format($$delete from bpt_partners where id = %L$$, :'r'), 'a partner who paid a bill stays', 'foreign key');

select tests.ok((select count(*) from jsonb_array_elements(export_my_data() -> 'business') b
                  where jsonb_typeof(b -> 'expense_payments') = 'array') = 1, 'Your data includes bill payments');
select tests.logout();
