-- Offline sync, personal RPCs (spec 2026-12-24): debt payments as a delta that is safe to repeat,
-- and undo of a deleted debt, investment or goal.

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

select tests.login_as(:'ben');
insert into debts (type, name, balance, interest_rate) values ('loan', 'Ben loan', 5000, 12) returning id as ben_debt \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'ben_debt', current_date, 100) returning id as ben_pay \gset

select tests.login_as(:'asha');

-- ---------------------------------------------------------------- payment maths
insert into debts (type, name, balance, interest_rate, emi) values ('loan', 'Loan', 100000, 12, 5000) returning id as loan \gset
select record_debt_payment(gen_random_uuid(), :'loan', 5000, current_date) as r \gset
select tests.ok((select balance = 96000 from debts where id = :'loan'), 'loan: 5000 at 12% leaves 96000');
select tests.ok((select interest_part = 1000 and principal_part = 4000 from debt_payments where debt_id = :'loan'),
                'loan: 1000 interest, 4000 principal');
select tests.ok((:'r'::jsonb ->> 'balance')::numeric = 96000 and (:'r'::jsonb ->> 'closed')::boolean = false
                and (:'r'::jsonb ->> 'debt_updated_at') is not null, 'returns balance, closed and the debt''s updated_at');

insert into debts (type, name, balance, monthly_interest) values ('gold', 'Gold', 50000, 800) returning id as gold \gset
select record_debt_payment(gen_random_uuid(), :'gold', 3000, current_date);
select tests.ok((select balance = 47800 from debts where id = :'gold'), 'gold: 3000 less 800 interest leaves 47800');
select tests.ok((select interest_part = 800 and principal_part = 2200 from debt_payments where debt_id = :'gold'),
                'gold: 800 interest, 2200 principal');
insert into debts (type, name, balance, monthly_interest) values ('gold', 'Gold small', 50000, 800) returning id as gold2 \gset
select record_debt_payment(gen_random_uuid(), :'gold2', 500, current_date);
select tests.ok((select balance = 50000 from debts where id = :'gold2'), 'gold: a payment under the interest leaves the balance');

insert into debts (type, name, balance, instalment, total_months, months_paid)
  values ('chitty', 'Chit', 85000, 5000, 20, 3) returning id as chit \gset
select record_debt_payment(gen_random_uuid(), :'chit', 5000, current_date);
select tests.ok((select months_paid = 4 and balance = 80000 from debts where id = :'chit'), 'chitty: 4 months paid, 80000 left');

insert into debts (type, name, balance) values ('card', 'Card', 20000) returning id as card \gset
select record_debt_payment(gen_random_uuid(), :'card', 20000, current_date) as rc \gset
select tests.ok((select balance = 0 and closed and closed_at is not null from debts where id = :'card'), 'card: paid off, closed with a date');
select tests.ok((:'rc'::jsonb ->> 'closed')::boolean, 'the answer says it closed');

insert into debts (type, name, balance) values ('lent', 'Lent', 1000) returning id as lent \gset
select record_debt_payment(gen_random_uuid(), :'lent', 400, current_date);
select tests.ok((select balance = 600 from debts where id = :'lent'), 'lent: 400 back leaves 600');
select tests.ok((select interest_part is null and principal_part = 400 from debt_payments where debt_id = :'lent'),
                'lent: no interest, the whole payment came off the balance');

-- ---------------------------------------------------------------- delta, not absolute
insert into debts (type, name, balance) values ('paylater', 'Two phones', 10000) returning id as two \gset
select record_debt_payment(gen_random_uuid(), :'two', 1000, current_date);
select record_debt_payment(gen_random_uuid(), :'two', 2000, current_date);
select tests.ok((select balance = 7000 from debts where id = :'two'), 'two payments from two phones both count');

-- ---------------------------------------------------------------- repeat id
select gen_random_uuid() as rid \gset
select record_debt_payment(:'rid', :'two', 500, current_date);
select record_debt_payment(:'rid', :'two', 500, current_date) as rep \gset
select tests.ok((select count(*) = 1 from debt_payments where id = :'rid'), 'the same id twice makes one payment');
select tests.ok((select balance = 6500 from debts where id = :'two') and (:'rep'::jsonb ->> 'balance')::numeric = 6500,
                'the balance is reduced once, and the repeat answers with it');

-- ---------------------------------------------------------------- delete_debt_payment
select tests.ok((select id from debt_payments where debt_id = :'card') is not null, 'card payment exists');
select id as card_pay from debt_payments where debt_id = :'card' \gset
select delete_debt_payment(:'card_pay');
select tests.ok((select balance = 20000 and not closed and closed_at is null from debts where id = :'card'),
                'deleting the paying-off payment restores the balance and reopens the debt');
select delete_debt_payment(:'card_pay');
select tests.ok((select balance = 20000 from debts where id = :'card'), 'deleting again does nothing');

select id as loan_pay from debt_payments where debt_id = :'loan' \gset
select delete_debt_payment(:'loan_pay');
select tests.ok((select balance = 100000 from debts where id = :'loan'), 'loan: principal part comes back');
select id as chit_pay from debt_payments where debt_id = :'chit' \gset
select delete_debt_payment(:'chit_pay');
select tests.ok((select months_paid = 3 and balance = 85000 from debts where id = :'chit'), 'chitty: the month and balance come back');

-- ---------------------------------------------------------------- undoing restores exactly what was taken off
insert into debts (type, name, balance, interest_rate) values ('loan', 'Overpaid', 3000, 12) returning id as op \gset
select record_debt_payment(gen_random_uuid(), :'op', 5000, current_date) as rop \gset
select tests.ok((select balance = 0 and closed from debts where id = :'op'), 'loan overpay closes the debt');
select delete_debt_payment((:'rop'::jsonb ->> 'id')::uuid);
select tests.ok((select balance = 3000 and not closed from debts where id = :'op'), 'delete of a closing overpay: back to 3000 and open');

insert into debts (type, name, balance) values ('card', 'Over card', 1000) returning id as oc \gset
select record_debt_payment(gen_random_uuid(), :'oc', 1500, current_date) as roc \gset
select delete_debt_payment((:'roc'::jsonb ->> 'id')::uuid);
select tests.ok((select balance = 1000 from debts where id = :'oc'), 'card overpay then delete: back to 1000');

insert into debts (type, name, balance, closed) values ('card', 'Zero', 0, true) returning id as zd \gset
select record_debt_payment(gen_random_uuid(), :'zd', 700, current_date) as rzd \gset
select delete_debt_payment((:'rzd'::jsonb ->> 'id')::uuid);
select tests.ok((select balance = 0 and closed from debts where id = :'zd'), 'payment on a debt at 0 then delete: still 0 and closed');

insert into debts (type, name, balance, interest_rate) values ('loan', 'Odd', 100000, 9.5) returning id as od \gset
select record_debt_payment(gen_random_uuid(), :'od', 5000, current_date) as rod \gset
select tests.ok((select interest_part = 792 from debt_payments where id = (:'rod'::jsonb ->> 'id')::uuid), 'odd loan: interest rounded to 792');
select delete_debt_payment((:'rod'::jsonb ->> 'id')::uuid);
select tests.ok((select balance = 100000 from debts where id = :'od'), 'non-integer interest then delete: exactly 100000');

insert into debts (type, name, balance) values ('card', 'Cents', 1000.40) returning id as cd \gset
select record_debt_payment(gen_random_uuid(), :'cd', 1000, current_date) as rcd \gset
select tests.ok((select balance = 0 and closed from debts where id = :'cd'), 'under 50 paise left counts as paid off');
select delete_debt_payment((:'rcd'::jsonb ->> 'id')::uuid);
select tests.ok((select balance = 1000.40 and not closed from debts where id = :'cd'), 'card 1000.40 pay 1000 then delete: 1000.40 and open');

insert into debts (type, name, balance, instalment, total_months, months_paid)
  values ('chitty', 'Chit full', 0, 5000, 20, 20) returning id as cf \gset
update debts set closed = true where id = :'cf';
select record_debt_payment(gen_random_uuid(), :'cf', 5000, current_date) as rcf \gset
select tests.ok((select months_applied = 0 from debt_payments where id = (:'rcf'::jsonb ->> 'id')::uuid), 'chitty at total adds no months');
select delete_debt_payment((:'rcf'::jsonb ->> 'id')::uuid);
select tests.ok((select months_paid = 20 and balance = 0 and closed from debts where id = :'cf'), 'chitty at total: delete keeps 20 months and closed');

insert into debts (type, name, balance) values ('card', 'By hand', 5000) returning id as bh \gset
select record_debt_payment(gen_random_uuid(), :'bh', 100, current_date) as rbh \gset
update debts set closed = true where id = :'bh';
select delete_debt_payment((:'rbh'::jsonb ->> 'id')::uuid);
select tests.ok((select balance = 5000 and closed from debts where id = :'bh'), 'a debt closed by hand stays closed when a payment is deleted');

-- A repeated id that is another debt's payment is refused.
select tests.throws_code(format('select record_debt_payment(%L, %L, 10, current_date)', :'rid', :'card'),
                         'an id already used by another debt''s payment', '42501');

-- ---------------------------------------------------------------- other people's rows
select tests.throws_code(format('select record_debt_payment(gen_random_uuid(), %L, 10, current_date)', :'ben_debt'),
                         'record on another user''s debt', '42501');
select tests.throws_code('select record_debt_payment(gen_random_uuid(), gen_random_uuid(), 10, current_date)',
                         'record on a debt that does not exist looks the same', '42501');
select delete_debt_payment(:'ben_pay');
select tests.login_as(:'ben');
select tests.ok((select count(*) = 1 from debt_payments where id = :'ben_pay') and (select balance = 5000 from debts where id = :'ben_debt'),
                'delete on another user''s payment does nothing');
select tests.login_as(:'asha');

-- ---------------------------------------------------------------- undo_delete
insert into debts (type, name, balance, interest_rate) values ('loan', 'Undo me', 9000, 10) returning id as ud \gset
insert into debt_payments (debt_id, paid_on, amount) values (:'ud', current_date, 100);
insert into debt_payments (debt_id, paid_on, amount) values (:'ud', current_date - 1, 200);
select to_jsonb(x) as drow from debts x where id = :'ud' \gset
select coalesce(jsonb_agg(to_jsonb(p)), '[]') as dpay from debt_payments p where debt_id = :'ud' \gset
delete from debts where id = :'ud';
select tests.ok(not exists (select 1 from debts where id = :'ud'), 'the debt is deleted');
select undo_delete('debts', :'drow'::jsonb, :'dpay'::jsonb);
select tests.ok((select balance = 9000 from debts where id = :'ud') and (select count(*) = 2 from debt_payments where debt_id = :'ud'),
                'undo brings back the same debt and its payments');
select undo_delete('debts', :'drow'::jsonb, :'dpay'::jsonb);
select tests.ok((select count(*) = 1 from debts where id = :'ud') and (select count(*) = 2 from debt_payments where debt_id = :'ud'),
                'undo twice leaves one debt');
select tests.ok(coalesce(current_setting('dft.restoring', true), '') <> 'on', 'the restore switch is off afterwards');

insert into investments (kind, name, amount, freq, start_date) values ('rd', 'RD', 5000, 'monthly', '2026-01-10') returning id as inv \gset
insert into investment_payments (investment_id, due_date) values (:'inv', '2026-11-10');
select to_jsonb(x) as irow from investments x where id = :'inv' \gset
select jsonb_agg(to_jsonb(p)) as ipay from investment_payments p where investment_id = :'inv' \gset
delete from investments where id = :'inv';
select undo_delete('investments', :'irow'::jsonb, :'ipay'::jsonb);
select tests.ok((select count(*) = 1 from investment_payments where investment_id = :'inv'), 'undo brings back an investment and its payments');

insert into goals (name, monthly_amount, target_amount, start_month) values ('Goa', 3000, 25000, '2026-12-01') returning id as gl \gset
select to_jsonb(x) as grow from goals x where id = :'gl' \gset
delete from goals where id = :'gl';
select undo_delete('goals', :'grow'::jsonb, '[]');
select tests.ok(exists (select 1 from goals where id = :'gl'), 'undo brings back a goal');

select record_debt_payment(gen_random_uuid(), :'chit', 5000, current_date);
select to_jsonb(x) as crow from debts x where id = :'chit' \gset
select jsonb_agg(to_jsonb(p)) as cpay from debt_payments p where debt_id = :'chit' \gset
delete from debts where id = :'chit';
select undo_delete('debts', :'crow'::jsonb, :'cpay'::jsonb);
select tests.ok((select months_applied = 1 from debt_payments where debt_id = :'chit'), 'months_applied survives undo (and so backup restore)');

select tests.throws_code(format('select undo_delete(''expenses'', %L::jsonb, ''[]'')', '{}'), 'undo of spends is refused here', '22023');

-- A row id that belongs to someone else is not touched and nothing is said.
select tests.login_as(:'ben');
select to_jsonb(x) as ben_row from debts x where id = :'ben_debt' \gset
select tests.login_as(:'asha');
select undo_delete('debts', :'ben_row'::jsonb, '[]');
select tests.ok(not exists (select 1 from debts where id = :'ben_debt'), 'a row of another user is not restored into this account');

-- ---------------------------------------------------------------- anon
select tests.login_anon();
select tests.throws_code('select record_debt_payment(gen_random_uuid(), gen_random_uuid(), 1, current_date)', 'anon: record', '42501');
select tests.throws_code('select delete_debt_payment(gen_random_uuid())', 'anon: delete payment', '42501');
select tests.throws_code('select undo_delete(''goals'', ''{}'', ''[]'')', 'anon: undo', '42501');
