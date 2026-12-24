-- Batch 2: deleting an account or a project leaves no receipts or owner-less projects behind,
-- and payments have limits.
select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

select tests.login_as(:'asha');
insert into bpt_projects (id, name) values
  ('00000000-0000-4000-8000-0000000000a1', 'Solo'),
  ('00000000-0000-4000-8000-0000000000a2', 'Shared');
insert into bpt_expenses (project_id, title, amount, receipt_path) values
  ('00000000-0000-4000-8000-0000000000a1', 'Paint', 100, '00000000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000f1.jpg'),
  ('00000000-0000-4000-8000-0000000000a2', 'Glue', 50, '00000000-0000-4000-8000-0000000000a2/00000000-0000-4000-8000-0000000000f2.jpg');
insert into debts (id, user_id, type, name, balance)
  values ('00000000-0000-4000-8000-0000000000d1', :'asha', 'paylater', 'Simpl', 900);
select tests.throws($$ insert into debt_payments (debt_id, paid_on, amount)
  values ('00000000-0000-4000-8000-0000000000d1', today_ist(), 2000000000) $$,
  'a payment over the limit is refused', 'Invalid payment');
select tests.throws($$ select record_debt_payment(gen_random_uuid(),
  '00000000-0000-4000-8000-0000000000d1', 100, today_ist() + 5) $$,
  'a future payment is refused', 'Invalid payment');
select tests.ok((record_debt_payment(gen_random_uuid(),
  '00000000-0000-4000-8000-0000000000d1', 100, today_ist()) ->> 'balance')::numeric = 800,
  'a payment dated today is taken');
select tests.throws($$ select * from file_trash $$, 'clients cannot read the file queue', 'permission denied');

select tests.logout();
insert into bpt_partners (project_id, user_id, display_name, joined_at)
  values ('00000000-0000-4000-8000-0000000000a2', :'ben', 'Ben', now());
delete from auth.users where id = :'asha';
select tests.ok(not exists (select 1 from bpt_projects where name = 'Solo'), 'a solo project goes with its owner');
select tests.ok((select array_agg(path) from file_trash) = array['00000000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000f1.jpg'],
  'its receipt is queued, the shared project''s is not');
select tests.ok((select user_id from bpt_partners where project_id = '00000000-0000-4000-8000-0000000000a2'
  and role = 'owner') = :'ben', 'a shared project passes to the joined partner');
