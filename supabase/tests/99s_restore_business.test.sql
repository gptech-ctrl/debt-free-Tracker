-- Restore brings back my own deleted projects, and never writes a shared or existing one.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

select tests.login_as(:'asha');
insert into bpt_projects (name) values ('Solo') returning id as solo \gset
insert into bpt_projects (name) values ('Shared') returning id as shared \gset
select id as me from bpt_partners where project_id = :'solo' and user_id = auth.uid() \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'shared', 'Ben', 'ben@example.com');
insert into bpt_products (project_id, name, price, unit_cost) values (:'solo', 'Cake', 100, 40) returning id as cake \gset
insert into bpt_orders (project_id, customer_name, order_date) values (:'solo', 'Ravi', today_ist()) returning id as ord \gset
insert into bpt_order_lines (order_id, product_id, name, qty, unit_price, unit_cost) values (:'ord', :'cake', 'Cake', 2, 100, 40);
insert into bpt_expenses (project_id, title, amount, spent_on, category, paid_by)
values (:'solo', 'Flour', 500, today_ist(), 'materials', :'me') returning id as bill \gset
insert into bpt_expense_payments (project_id, expense_id, amount, paid_on, paid_by)
values (:'solo', :'bill', 500, today_ist(), :'me');
insert into bpt_payments (project_id, order_id, amount, paid_on, received_by) values (:'solo', :'ord', 200, today_ist(), :'me');
update bpt_projects set status = 'closed' where id = :'solo';
select export_my_data() -> 'business' as biz \gset

select erase_my_data();
select tests.ok(not exists (select 1 from bpt_projects where id = :'solo'), 'erase removed my own project');
select restore_my_data(jsonb_build_object('business', :'biz'::jsonb));
select tests.ok((select status from bpt_projects where id = :'solo') = 'closed', 'my project is back, still closed');
select tests.ok((select count(*) from bpt_order_lines where order_id = :'ord') = 1
            and (select count(*) from bpt_expense_payments where expense_id = :'bill') = 1
            and (select count(*) from bpt_payments where order_id = :'ord') = 1, 'with its orders, bills and payments');
select tests.ok((select count(*) from bpt_partners where project_id = :'solo') = 1, 'and one owner partner');
select restore_my_data(jsonb_build_object('business', :'biz'::jsonb));
select tests.ok((select count(*) from bpt_orders where project_id = :'solo') = 1, 'restoring twice duplicates nothing');
select tests.logout();
select tests.ok((select count(*) from bpt_projects where id = :'shared') = 1, 'the shared project was not touched');

select tests.login_as(:'ben');
select restore_my_data(jsonb_build_object('business', :'biz'::jsonb));
select tests.ok((select count(*) from bpt_projects where id = :'solo') = 0, 'another person cannot restore it');
select tests.logout();
