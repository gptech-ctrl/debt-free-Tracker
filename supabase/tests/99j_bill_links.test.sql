-- A bill can name an event or a shop tab; paying it puts the spend there.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

select tests.login_as(:'ben');
insert into spend_events (name) values ('Ben trip') returning id as bev \gset
insert into credit_tabs (shop) values ('Ben shop') returning id as btab \gset

select tests.login_as(:'asha');
insert into spend_events (name) values ('Wedding') returning id as ev \gset
insert into credit_tabs (shop) values ('Corner store') returning id as tab \gset
insert into bpt_projects (name) values ('Cakes') returning id as p \gset

insert into recurring_bills (kind, name, amount, every_months, start_date, event_id)
values ('rent', 'Hall', 100, 1, '2026-01-01', :'ev') returning id as b1 \gset
insert into recurring_bills (kind, name, amount, every_months, start_date, tab_id)
values ('water', 'Cans', 50, 1, '2026-01-01', :'tab') returning id as b2 \gset

select gen_random_uuid() as e1, gen_random_uuid() as e2, gen_random_uuid() as e3, gen_random_uuid() as e4 \gset
select bill_pay(:'b1', 0, :'e1', 100);
select tests.ok((select (event_id, tab_id is null) = (:'ev'::uuid, true) from expenses where id = :'e1'),
                'paid: the spend is on the event');
select bill_pay(:'b2', 0, :'e2', 50);
select tests.ok((select tab_id = :'tab'::uuid from expenses where id = :'e2'), 'paid: the spend is on the tab');
select bill_unpay(:'b2', 0, :'e2', 50);
select tests.ok(not exists (select 1 from expenses where id = :'e2'), 'undo takes the tab spend back');

update spend_events set closed_at = now() where id = :'ev';
update credit_tabs set closed_at = now() where id = :'tab';
select bill_pay(:'b1', 1, :'e3', 100);
select bill_pay(:'b2', 0, :'e4', 50);
select tests.ok((select count(*) = 2 from expenses where id in (:'e3', :'e4') and event_id is null and tab_id is null),
                'a closed event or tab: the payment saves, unlinked');

update recurring_bills set event_id = :'bev' where id = :'b1';
update recurring_bills set tab_id = :'btab', event_id = null where id = :'b2';
select tests.ok((select bool_and(event_id is null and tab_id is null) from recurring_bills),
                'another person''s event or tab is not stored');

insert into recurring_bills (user_id, project_id, kind, name, amount, every_months, start_date, event_id)
values (null, :'p', 'rent', 'Shop', 10, 1, '2026-01-01', :'ev');
select tests.ok((select event_id is null from recurring_bills where name = 'Shop'), 'a project bill keeps no link');

update recurring_bills set event_id = :'ev' where id = :'b1';
select tests.ok((select (export_my_data() -> 'recurring_bills') @> jsonb_build_array(jsonb_build_object('event_id', :'ev'))),
                'the link is in the backup');
select restore_rows('recurring_bills', jsonb_build_array(jsonb_build_object(
  'id', gen_random_uuid(), 'kind', 'rent', 'name', 'Restored', 'amount', 1, 'every_months', 1,
  'start_date', '2026-01-01', 'paid_count', 0, 'created_at', now(), 'updated_at', now(), 'tab_id', :'btab')));
select tests.ok((select tab_id is null from recurring_bills where name = 'Restored'),
                'a tampered backup naming another''s tab: the link is dropped');

delete from spend_events where id = :'ev';
select tests.ok((select event_id is null from recurring_bills where id = :'b1'), 'a deleted event unlinks');
