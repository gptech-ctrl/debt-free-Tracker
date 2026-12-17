-- Credit cards: statement day, the last bill entered, and "paid from" on spends (Dec 2026).

select tests.create_user('cc.a@example.com', '{"full_name":"A"}') as a \gset
select tests.create_user('cc.b@example.com', '{"full_name":"B"}') as b \gset

select tests.login_as(:'b');
insert into debts (type, name, balance, credit_limit, due_day) values ('card', 'B card', 0, 50000, 5) returning id as b_card \gset
select tests.logout();

select tests.login_as(:'a');
insert into debts (type, name, lender, balance, credit_limit, due_day, statement_day)
  values ('card', 'Regalia', 'HDFC Bank', 12000, 200000, 5, 31) returning id as a_card \gset
insert into debts (type, name, balance, interest_rate, due_day) values ('loan', 'Scooter', 40000, 11, 5) returning id as a_loan \gset
select tests.ok((select statement_day from debts where id = :'a_card') = 31, 'statement day 31 accepted');
select tests.throws(format($$ update debts set statement_day = 0 where id = %L $$, :'a_card'), 'statement day 0 rejected', 'check constraint');
select tests.throws(format($$ update debts set statement_day = 32 where id = %L $$, :'a_card'), 'statement day 32 rejected', 'check constraint');
update debts set balance = 15400, min_due = 770, last_bill_on = date '2026-11-30' where id = :'a_card';
select tests.ok((select last_bill_on from debts where id = :'a_card') = date '2026-11-30', 'owner records the last bill entered');

insert into expenses (amount, jar, category, paid_with) values (500, 'wants', 'eat_out', :'a_card') returning id as e1 \gset
select tests.ok((select paid_with from expenses where id = :'e1') = :'a_card'::uuid, 'spend paid with own card accepted');
select tests.ok((select balance from debts where id = :'a_card') = 15400, 'a card spend does not change the card balance');
insert into expenses (amount, jar, category) values (80, 'wants', 'tea') returning id as e2 \gset
select tests.ok((select paid_with from expenses where id = :'e2') is null, 'no card means savings / bank');
select tests.throws(format($$ insert into expenses (amount, jar, category, paid_with) values (10, 'wants', 'tea', %L) $$, :'b_card'),
  'another user''s card rejected', 'row-level security');
select tests.throws(format($$ insert into expenses (amount, jar, category, paid_with) values (10, 'wants', 'tea', %L) $$, :'a_loan'),
  'a debt that is not a card rejected', 'row-level security');
select tests.throws(format($$ update expenses set paid_with = %L where id = %L $$, :'b_card', :'e2'),
  'cannot move a spend onto another user''s card', 'row-level security');
delete from debts where id = :'a_card';
select tests.ok((select paid_with from expenses where id = :'e1') is null, 'deleting the card leaves its spends as savings / bank');
select tests.logout();

select tests.login_anon();
select tests.throws(format($$ select public.owns_card(%L) $$, :'b_card'), 'signed-out visitors cannot call owns_card', 'permission denied');
select tests.logout();
