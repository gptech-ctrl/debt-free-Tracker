-- Add/Edit parity (spec 2026-12-24): a debt payment edited with the balance worked out again on
-- the server, and a bill's own payment updated by bpt_save_expense. The numbers match the
-- applyPaymentEdit tests in packages/core, so SQL, core and the fake server agree.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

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
grant execute on function tests.throws_code(text, text, text, text) to anon, authenticated, service_role;
-- One transaction, where now() never moves: the payment is pushed into the past, as if this
-- phone read it a while ago, so a save gives it a newer version.
create function tests.backdate_pay(p_id uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.bpt_expense_payments set updated_at = updated_at - interval '1 hour' where id = p_id;
  set local session_replication_role = origin;
end $$;
grant execute on function tests.backdate_pay(uuid) to authenticated;

create function tests.backdate_project(p_id uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.bpt_projects set updated_at = updated_at - interval '1 hour' where id = p_id;
  set local session_replication_role = origin;
end $$;
grant execute on function tests.backdate_project(uuid) to authenticated;

select tests.login_as(:'asha');

-- ---------------------------------------------------------------- loan
insert into debts (type, name, balance, interest_rate) values ('loan', 'Loan', 90000, 9) returning id as loan \gset
insert into debt_payments (debt_id, paid_on, amount, interest_part, principal_part)
  values (:'loan', current_date - 3, 10000, 750, 9250) returning id as lp \gset
select update_debt_payment(:'lp', 12000, current_date - 2) as r \gset
select tests.ok((select balance = 88000 and not closed from debts where id = :'loan'), 'loan: 12000 instead of 10000 leaves 88000');
select tests.ok((select amount = 12000 and paid_on = current_date - 2 and interest_part = 750 and principal_part = 11250
                   from debt_payments where id = :'lp'), 'loan: amount and date saved, interest kept at 750, principal 11250');
select tests.ok((:'r'::jsonb ->> 'balance')::numeric = 88000 and (:'r'::jsonb ->> 'id')::uuid = :'lp'::uuid
                and (:'r'::jsonb ->> 'closed')::boolean = false and (:'r'::jsonb ->> 'debt_updated_at') is not null,
                'returns id, balance, closed and the debt''s updated_at');
select update_debt_payment(:'lp', 12000, current_date - 2) as r2 \gset
select tests.ok((select balance = 88000 from debts where id = :'loan') and (:'r2'::jsonb ->> 'balance')::numeric = 88000
                and (select principal_part = 11250 from debt_payments where id = :'lp'), 'loan: the same edit twice changes nothing');
select delete_debt_payment(:'lp');
select tests.ok((select balance = 99250 from debts where id = :'loan'), 'loan: then deleted, 99250 as before the payment');

insert into debts (type, name, balance, interest_rate) values ('loan', 'Loan small', 90000, 12) returning id as loan2 \gset
insert into debt_payments (debt_id, paid_on, amount, interest_part, principal_part)
  values (:'loan2', current_date, 10000, 1000, 9000) returning id as lp2 \gset
select update_debt_payment(:'lp2', 100.6, current_date);
select tests.ok((select balance = 99000 from debts where id = :'loan2')
                and (select interest_part = 101 and principal_part = 0 from debt_payments where id = :'lp2'),
                'loan: 100.6 against 1000 interest is all interest, nothing goes back on');

-- Interest is counted again from the interest that was due (owner ruling "Recount interest").
insert into debts (type, name, balance, interest_rate) values ('loan', 'Typo loan', 100000, 12) returning id as tl \gset
select record_debt_payment(gen_random_uuid(), :'tl', 100, current_date) ->> 'id' as tp \gset
select tests.ok((select interest_due = 1000 and interest_part = 100 and principal_part = 0 from debt_payments where id = :'tp'),
                'loan: a new payment keeps the 1000 interest that was due');
select update_debt_payment(:'tp', 10000, current_date);
select tests.ok((select interest_part = 1000 and principal_part = 9000 from debt_payments where id = :'tp')
                and (select balance = 91000 from debts where id = :'tl'),
                'loan: 100 against 1000 interest due, edited to 10000: interest 1000, principal 9000, 91000 left');
select update_debt_payment(:'tp', 500, current_date);
select tests.ok((select interest_part = 500 and principal_part = 0 from debt_payments where id = :'tp')
                and (select balance = 100000 from debts where id = :'tl'), 'loan: edited down to 500, all interest');
select update_debt_payment(:'tp', 10000, current_date);
select tests.ok((select balance = 91000 from debts where id = :'tl')
                and (select interest_part = 1000 and interest_due = 1000 from debt_payments where id = :'tp'),
                'loan: down and back up, the balance is where it was');
insert into debts (type, name, balance, monthly_interest) values ('gold', 'Gold', 50000, 600) returning id as gl \gset
select record_debt_payment(gen_random_uuid(), :'gl', 1000, current_date) ->> 'id' as gp \gset
select update_debt_payment(:'gp', 500, current_date);
select update_debt_payment(:'gp', 1000, current_date);
select tests.ok((select balance = 49600 from debts where id = :'gl')
                and (select interest_part = 600 and principal_part = 400 and interest_due = 600 from debt_payments where id = :'gp'),
                'gold: 1000 → 500 → 1000 leaves 49600, 600 interest as recorded');
insert into debts (type, name, balance) values ('card', 'No interest', 5000) returning id as ni \gset
select record_debt_payment(gen_random_uuid(), :'ni', 100, current_date) ->> 'id' as np0 \gset
select tests.ok((select interest_due is null from debt_payments where id = :'np0'), 'card: no interest due is kept');

-- ---------------------------------------------------------------- chitty
insert into debts (type, name, balance, instalment, total_months, months_paid)
  values ('chitty', 'Chit', 75000, 5000, 20, 5) returning id as chit \gset
insert into debt_payments (debt_id, paid_on, amount, months_applied) values (:'chit', current_date, 10000, 2) returning id as cp \gset
select update_debt_payment(:'cp', 5000, current_date);
select tests.ok((select months_paid = 4 and balance = 80000 from debts where id = :'chit'), 'chitty: 2 months edited to 1, 80000 left');
select tests.ok((select amount = 5000 and months_applied = 1 and principal_part is null from debt_payments where id = :'cp'),
                'chitty: the payment now counts one month');
select update_debt_payment(:'cp', 5000, current_date);
select tests.ok((select months_paid = 4 and balance = 80000 from debts where id = :'chit'), 'chitty: the same edit twice changes nothing');
select delete_debt_payment(:'cp');
select tests.ok((select months_paid = 3 and balance = 85000 from debts where id = :'chit'), 'chitty: then deleted, 3 months and 85000');

-- ---------------------------------------------------------------- card paid more than it owed (Review Focus 1)
insert into debts (type, name, balance, closed) values ('card', 'Card', 0, true) returning id as card \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'card', current_date, 12000) returning id as kp \gset
select update_debt_payment(:'kp', 12000, current_date - 1);
select tests.ok((select balance = 0 and closed from debts where id = :'card')
                and (select paid_on = current_date - 1 from debt_payments where id = :'kp'), 'card: only the date changed, still 0 and closed');
select delete_debt_payment(:'kp');
select tests.ok((select balance = 12000 and not closed and closed_at is null from debts where id = :'card'),
                'card: deleting the overpayment puts all 12000 back and reopens');

insert into debts (type, name, balance) values ('card', 'Card 2', 10000) returning id as card2 \gset
select record_debt_payment(gen_random_uuid(), :'card2', 4000, current_date) ->> 'id' as k2 \gset
select update_debt_payment(:'k2', 12000, current_date) as rk \gset
select tests.ok((select balance = 0 and closed and closed_at is not null from debts where id = :'card2') and (:'rk'::jsonb ->> 'closed')::boolean,
                'card: an edit that pays it off closes it with a date');
select tests.ok((select principal_part = 10000 from debt_payments where id = :'k2'), 'card: the payment took 10000 off');
select update_debt_payment(:'k2', 3000, current_date);
select tests.ok((select balance = 7000 and not closed and closed_at is null from debts where id = :'card2'),
                'card: edited down again, 7000 left and open');

-- ---------------------------------------------------------------- pay later
insert into debts (type, name, balance) values ('paylater', 'Later', 600) returning id as pl \gset
insert into debt_payments (debt_id, paid_on, amount, principal_part) values (:'pl', current_date, 400, 400) returning id as pp \gset
select update_debt_payment(:'pp', 1000, current_date);
select tests.ok((select balance = 0 and closed and closed_at is not null from debts where id = :'pl'), 'pay later: 400 edited to 1000 pays it off');
select tests.ok((select amount = 1000 and principal_part = 1000 and interest_part is null from debt_payments where id = :'pp'),
                'pay later: no interest, 1000 off');

-- ---------------------------------------------------------------- closed by hand
insert into debts (type, name, balance, closed) values ('card', 'By hand', 5000, true) returning id as bh \gset
insert into debt_payments (debt_id, paid_on, amount, principal_part) values (:'bh', current_date, 100, 100) returning id as hp \gset
select update_debt_payment(:'hp', 200, current_date);
select tests.ok((select balance = 4900 and closed and closed_at is not null from debts where id = :'bh'),
                'a debt closed by hand with money left stays closed');

-- ---------------------------------------------------------------- refused
select balance as bal_before from debts where id = :'pl' \gset
select tests.throws_code(format('select update_debt_payment(%L, 0, current_date)', :'pp'), 'amount 0', '22023');
select tests.throws_code(format('select update_debt_payment(%L, -1, current_date)', :'pp'), 'amount -1', '22023');
select tests.throws_code(format('select update_debt_payment(%L, 0.001, current_date)', :'pp'), 'amount 0.001 rounds to 0', '22023');
select tests.throws_code(format('select update_debt_payment(%L, 1000000001, current_date)', :'pp'), 'amount over 1e9', '22023');
select tests.throws_code(format('select update_debt_payment(%L, 100, today_ist() + 1)', :'pp'), 'a date after today', '22023');
select tests.throws_code('select update_debt_payment(gen_random_uuid(), 100, current_date)', 'an unknown payment', '22023', 'payment_gone');
select tests.ok((select balance = :'bal_before'::numeric from debts where id = :'pl')
                and (select amount = 1000 from debt_payments where id = :'pp'), 'refused edits change nothing');

select tests.login_as(:'ben');
select tests.throws_code(format('select update_debt_payment(%L, 50, current_date)', :'pp'), 'Ben on Asha''s payment looks gone', '22023', 'payment_gone');
select tests.login_as(:'asha');
select tests.ok((select amount = 1000 from debt_payments where id = :'pp') and (select balance = 0 from debts where id = :'pl'),
                'Ben''s try changed nothing');

-- ---------------------------------------------------------------- bpt_save_expense updates the bill's payment
insert into bpt_projects (name, created_by, start_date) values ('Plum cakes', :'asha', '2026-12-01') returning id as p \gset
select id as a from bpt_partners where project_id = :'p' and user_id = :'asha' \gset
select gen_random_uuid() as bp \gset
select bpt_save_expense(:'p', null, '{"title":"Oven gas","amount":1000}',
                        jsonb_build_object('id', :'bp', 'amount', 1000, 'paid_by', :'a', 'mode', 'upi')) ->> 'id' as bill \gset
select bpt_save_expense(:'p', :'bill', '{"title":"Oven gas","amount":800}',
                        jsonb_build_object('id', :'bp', 'amount', 800, 'paid_by', :'a', 'mode', 'cash'));
select tests.ok((select amount = 800 from bpt_expenses where id = :'bill')
                and (select amount = 800 and mode = 'cash' from bpt_expense_payments where id = :'bp')
                and (select count(*) = 1 from bpt_expense_payments where expense_id = :'bill'),
                'bill and its only payment go down to 800 together (payment first)');
select bpt_save_expense(:'p', :'bill', '{"title":"Oven gas","amount":1200}',
                        jsonb_build_object('id', :'bp', 'amount', 1200, 'paid_by', :'a', 'mode', 'cash'));
select tests.ok((select amount = 1200 from bpt_expenses where id = :'bill')
                and (select amount = 1200 from bpt_expense_payments where id = :'bp'),
                'bill and its only payment go up to 1200 together (bill first)');

select bpt_save_expense(:'p', null, '{"title":"Flour","amount":500}', null) ->> 'id' as bill2 \gset
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, %L)', :'p', :'bill2', '{"title":"Flour","amount":500}',
                                jsonb_build_object('id', :'bp', 'amount', 300, 'paid_by', :'a')),
                         'a payment of another bill', '22023');
select tests.ok((select amount = 1200 and expense_id = :'bill' from bpt_expense_payments where id = :'bp')
                and not exists (select 1 from bpt_expense_payments where expense_id = :'bill2'),
                'the other bill''s payment is not touched');

select bpt_save_expense(:'p', :'bill', '{"title":"Oven gas","amount":1200}',
                        jsonb_build_object('id', :'bp', 'amount', 1200, 'paid_by', :'a', 'mode', 'cash')) as rs \gset
select tests.ok((:'rs'::jsonb ->> 'pay_updated_at')::timestamptz = (select updated_at from bpt_expense_payments where id = :'bp'),
                'the save answers its payment''s version');
select gen_random_uuid() as np \gset
select bpt_save_expense(:'p', :'bill2', '{"title":"Flour","amount":500}', jsonb_build_object('id', :'np', 'amount', 200, 'paid_by', :'a'));
select bpt_save_expense(:'p', :'bill2', '{"title":"Flour","amount":500}', jsonb_build_object('id', :'np', 'amount', 200, 'paid_by', :'a'));
select tests.ok((select count(*) = 1 and sum(amount) = 200 from bpt_expense_payments where expense_id = :'bill2'),
                'a new payment id is saved once, a repeat leaves one payment');

-- The moved payment is clash-checked by its base (p_payment.base); null base = no check.
select tests.backdate_pay(:'bp');
select updated_at as bp_at from bpt_expense_payments where id = :'bp' \gset
select bpt_save_expense(:'p', :'bill', '{"title":"Oven gas","amount":1100}',
                        jsonb_build_object('id', :'bp', 'amount', 1100, 'paid_by', :'a', 'base', :'bp_at'));
select tests.ok((select amount = 1100 from bpt_expenses where id = :'bill')
                and (select amount = 1100 from bpt_expense_payments where id = :'bp'),
                'a payment base that matches: bill and payment move together');
select updated_at as bp_at2 from bpt_expense_payments where id = :'bp' \gset
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, %L)', :'p', :'bill', '{"title":"Oven gas","amount":900}',
                                jsonb_build_object('id', :'bp', 'amount', 900, 'paid_by', :'a', 'base', :'bp_at')),
                         'a payment changed since its base → changed', 'PT409', 'changed');
select tests.ok((select amount = 1100 from bpt_expenses where id = :'bill')
                and (select amount = 1100 from bpt_expense_payments where id = :'bp'),
                'the clash wrote nothing, bill or payment');
delete from bpt_expense_payments where id = :'bp';
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, %L)', :'p', :'bill', '{"title":"Oven gas","amount":1100}',
                                jsonb_build_object('id', :'bp', 'amount', 1100, 'paid_by', :'a', 'base', :'bp_at2')),
                         'a payment deleted since its base → changed (not brought back)', 'PT409', 'changed');
select tests.ok(not exists (select 1 from bpt_expense_payments where id = :'bp'), 'the deleted payment stays deleted');
select bpt_save_expense(:'p', :'bill', '{"title":"Oven gas","amount":1100}',
                        jsonb_build_object('id', :'bp', 'amount', 1100, 'paid_by', :'a'));
select tests.ok((select amount = 1100 from bpt_expense_payments where id = :'bp'),
                'with no base (Keep mine) the payment is saved again');

-- ---------------------------------------------------------------- invoice numbers don't move the project's version
select tests.backdate_project(:'p');
select updated_at as p_at from bpt_projects where id = :'p' \gset
insert into bpt_orders (project_id, customer_name, order_date) values (:'p', 'Ravi', current_date) returning id as po \gset
select bpt_save_invoice(:'p', :'po', null, 'invoice', null, true, '{}', null) ->> 'number' as inv_n \gset
select tests.ok(:'inv_n' is not null and (select next_invoice = 2 from bpt_projects where id = :'p'), 'an auto-numbered invoice takes the next number');
select tests.ok((select updated_at = :'p_at'::timestamptz from bpt_projects where id = :'p'),
                'auto-numbering leaves the project''s updated_at, so a project edit doesn''t clash');
update bpt_projects set name = 'Plum cakes 2' where id = :'p';
select tests.ok((select updated_at > :'p_at'::timestamptz from bpt_projects where id = :'p'), 'a real project edit still moves it');

-- ---------------------------------------------------------------- split group: owner-only name and removal
select gen_random_uuid() as sg, gen_random_uuid() as sm_owner, gen_random_uuid() as sm_ben, gen_random_uuid() as sm_meera,
       gen_random_uuid() as sm_ravi \gset
select tests.login_as(:'asha');
select split_save_group(:'sg', 'Goa', :'sm_owner',
  jsonb_build_array(jsonb_build_object('id', :'sm_ben', 'display_name', 'Ben', 'invite_email', 'ben@example.com'),
                    jsonb_build_object('id', :'sm_meera', 'display_name', 'Meera')), null);
select updated_at as sg_at from split_groups where id = :'sg' \gset
select tests.login_as(:'ben');
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, %L)', :'sg', 'Ben''s trip', '[]', :'sg_at'),
                         'Ben renaming Asha''s group → owner_only', '42501', 'owner_only');
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, %L, %L)', :'sg', 'Goa', '[]', :'sg_at',
                                '{' || :'sm_meera' || '}'),
                         'Ben removing a saved member → owner_only', '42501', 'owner_only');
select split_save_group(:'sg', ' Goa ', null,
  jsonb_build_array(jsonb_build_object('id', :'sm_ravi', 'display_name', 'Ravi')), :'sg_at');
select tests.ok(exists (select 1 from split_members where id = :'sm_ravi' and group_id = :'sg')
                and exists (select 1 from split_members where id = :'sm_meera'),
                'Ben adding a member → ok (same name, nothing removed)');
-- Keep mine after the owner renamed: Ben's old copy of the name carries no base and is ignored.
select tests.login_as(:'asha');
select split_save_group(:'sg', 'Goa trip', null, '[]', null);
select tests.login_as(:'ben');
select gen_random_uuid() as sm_anu \gset
select split_save_group(:'sg', 'Goa', null,
  jsonb_build_array(jsonb_build_object('id', :'sm_anu', 'display_name', 'Anu')), null);
select tests.ok(exists (select 1 from split_members where id = :'sm_anu' and group_id = :'sg')
                and (select name = 'Goa trip' from split_groups where id = :'sg'),
                'Ben''s base-less save after the owner renamed adds his member and leaves the name');
select tests.throws_code(format('select split_save_group(%L, %L, null, %L, null, %L)', :'sg', 'Goa trip', '[]',
                                '{' || :'sm_meera' || '}'),
                         'Ben removing a member with no base → still owner_only', '42501', 'owner_only');
select tests.login_as(:'asha');
-- (the owner names it back, so the checks below read as before)
select split_save_group(:'sg', 'Goa', null, '[]', null);
select tests.ok((select name = 'Goa' from split_groups where id = :'sg')
                and (select count(*) = 5 from split_members where group_id = :'sg'), 'the group name and members are intact');
select split_save_group(:'sg', 'Goa 2026', null, '[]', null, array[:'sm_ravi']::uuid[]);
select tests.ok((select name = 'Goa 2026' from split_groups where id = :'sg')
                and not exists (select 1 from split_members where id = :'sm_ravi'), 'the owner still renames and removes');

-- ---------------------------------------------------------------- anon
select tests.login_anon();
select tests.throws_code('select update_debt_payment(gen_random_uuid(), 1, current_date)', 'anon: update payment', '42501');
