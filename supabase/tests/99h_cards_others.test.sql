-- Debit cards and a description for Others (spec 2026-12-26).

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

create function tests.throws_code(p_sql text, p_msg text, p_state text) returns void
language plpgsql as $$
declare st text;
begin
  begin
    execute p_sql;
  exception when others then
    st := sqlstate;
  end;
  if st is distinct from p_state then raise exception 'FAIL: % (got %)', p_msg, coalesce(st, 'success'); end if;
  raise notice 'ok - %', p_msg;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ================================================================= card kind
select tests.login_as(:'ben');
insert into debts (type, name, balance, card_kind) values ('card', 'Ben debit', 0, 'debit') returning id as ben_card \gset
select tests.login_as(:'asha');
insert into debts (type, name, balance) values ('card', 'Old', 500);
insert into debts (type, name, balance, card_kind) values ('card', 'Regalia', 500, 'credit') returning id as credit \gset
insert into debts (type, name, balance, card_kind) values ('card', 'Salary', 0, 'debit') returning id as debit \gset
select tests.ok((select count(*) = 3 from debts), 'a card can have no kind, credit or debit');
select tests.throws_code($$ insert into debts (type, name, balance, card_kind) values ('card', 'x', 0, 'other') $$,
                         'another kind is refused', '23514');
select tests.throws_code($$ insert into debts (type, name, balance, card_kind) values ('loan', 'x', 0, 'debit') $$,
                         'a loan has no card kind', '23514');
select tests.throws_code($$ insert into debts (type, name, balance, card_kind) values ('card', 'x', 1, 'debit') $$,
                         'a new debit card with a balance is refused', '23514');
select tests.throws_code(format('update debts set balance = 1 where id = %L', :'debit'),
                         'a balance on a debit card is refused', '23514');
select tests.throws_code(format('update debts set card_kind = ''debit'' where id = %L', :'credit'),
                         'a card with a bill can''t become debit', '23514');

insert into expenses (amount, jar, category, paid_with) values (50, 'wants', 'tea', :'debit');
select tests.ok((select count(*) = 1 from expenses where paid_with = :'debit'), 'a spend is paid with my debit card');
select tests.throws_code(format('insert into expenses (amount, jar, category, paid_with) values (50, ''wants'', ''tea'', %L)', :'ben_card'),
                         'another user''s debit card is refused', '42501');

-- ================================================================= notes on Split expenses and bills
select gen_random_uuid() as g, gen_random_uuid() as m, gen_random_uuid() as e,
       gen_random_uuid() as p, gen_random_uuid() as b \gset
select split_save_group(:'g', 'Goa', :'m', '[]', null);
insert into bpt_projects (id, name) values (:'p', 'Cakes');
select jsonb_build_object('title', 'Gift', 'amount', 100, 'paid_by', :'m') as x \gset

select split_save_expense(:'e', :'g', :'x'::jsonb || '{"note":" For Amma "}', '[]', null);
select bpt_save_expense(:'p', :'b', :'x'::jsonb || '{"note":" For Amma "}', null, true);
select tests.ok((select note from split_expenses where id = :'e') = 'For Amma', 'split: the note is stored, trimmed');
select tests.ok((select note from bpt_expenses where id = :'b') = 'For Amma', 'bill: the note is stored, trimmed');
select split_save_expense(:'e', :'g', :'x', '[]', null);
select bpt_save_expense(:'p', :'b', :'x', null);
select tests.ok((select note from split_expenses where id = :'e') = 'For Amma', 'split: an edit without a note key keeps it');
select tests.ok((select note from bpt_expenses where id = :'b') = 'For Amma', 'bill: an edit without a note key keeps it');
select split_save_expense(:'e', :'g', :'x'::jsonb || '{"note":""}', '[]', null);
select bpt_save_expense(:'p', :'b', :'x'::jsonb || '{"note":""}', null);
select tests.ok((select note is null from split_expenses where id = :'e'), 'split: a blank note clears it');
select tests.ok((select note is null from bpt_expenses where id = :'b'), 'bill: a blank note clears it');
select tests.throws_code(format('select split_save_expense(%L, %L, %L, ''[]'', null)', :'e', :'g',
                                :'x'::jsonb || jsonb_build_object('note', repeat('x', 121))), 'split: 121 characters are refused', '23514');
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, null)', :'p', :'b',
                                :'x'::jsonb || jsonb_build_object('note', repeat('x', 121))), 'bill: 121 characters are refused', '23514');

select tests.login_as(:'ben');
select tests.throws_code(format('select split_save_expense(%L, %L, %L, ''[]'', null)', :'e', :'g', :'x'), 'split: not my group', '42501');
select tests.throws_code(format('select bpt_save_expense(%L, %L, %L, null)', :'p', :'b', :'x'), 'bill: not my project', '42501');
select tests.login_anon();
select tests.throws($$ select split_save_expense(null, null, null, null, null) $$, 'anon: split', 'permission denied');
select tests.throws($$ select bpt_save_expense(null, null, null, null) $$, 'anon: bill', 'permission denied');

-- ================================================================= backup and undo
select tests.login_as(:'asha');
insert into goals (name, monthly_amount, target_amount, start_month, note)
values ('Gift', 100, 1000, '2026-12-01', 'For Amma') returning id as goal \gset
select tests.throws_code(format('update goals set note = repeat(''x'', 121) where id = %L', :'goal'), 'goal: 121 characters are refused', '23514');
select to_jsonb(d) as drow from debts d where id = :'debit' \gset
select to_jsonb(x) as grow from goals x where id = :'goal' \gset
delete from debts where id = :'debit';
delete from goals where id = :'goal';
select undo_delete('debts', :'drow');
select undo_delete('goals', :'grow');
select tests.ok((select card_kind from debts where id = :'debit') = 'debit', 'undo brings back the card kind');
select tests.ok((select note from goals where id = :'goal') = 'For Amma', 'undo brings back the goal note');
select restore_my_data(jsonb_build_object('debts', jsonb_build_array(:'drow'::jsonb), 'goals', jsonb_build_array(:'grow'::jsonb)));
select tests.ok((select card_kind from debts where id = :'debit') = 'debit', 'restore brings back the card kind');
select tests.ok((select note from goals where id = :'goal') = 'For Amma', 'restore brings back the goal note');
select restore_my_data(jsonb_build_object('debts', jsonb_build_array(:'drow'::jsonb - 'card_kind'),
                                          'goals', jsonb_build_array(:'grow'::jsonb - 'note')));
select tests.ok((select card_kind is null from debts where id = :'debit') and (select note is null from goals where id = :'goal'),
                'a backup from before them restores');
