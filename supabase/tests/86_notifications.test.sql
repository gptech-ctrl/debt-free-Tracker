-- The bell inbox (v2 §5): only the server writes; people read, mark read and delete their own.
select tests.create_user('bell@example.com', '{"full_name":"Anu"}') as me \gset
select tests.create_user('bell2@example.com', '{"full_name":"Riya"}') as riya \gset
insert into app_notifications (user_id, kind, vars, url) values (:'me', 'month_end', '{"n":2}', '/spend?show=tabs') returning id as n1 \gset
insert into app_notifications (user_id, kind, url) values (:'riya', 'evening', '/spend?add=today') returning id as n2 \gset
select tests.throws($$insert into app_notifications (user_id, kind, url) values ((select id from profiles where email = 'bell@example.com'), 'x', 'https://evil.example')$$,
  'links must stay inside the app', 'check');

select tests.login_as(:'me');
select tests.ok(tests.count('select 1 from app_notifications') = 1, 'I see only mine');
select tests.throws(format($$insert into app_notifications (user_id, kind) values (%L, 'evening')$$, :'me'), 'I can''t write to the inbox', 'permission denied');
update app_notifications set read_at = now() where id = :'n1';
select tests.ok((select read_at is not null from app_notifications where id = :'n1'), 'I can mark one read');
select tests.throws(format($$update app_notifications set url = '/x' where id = %L$$, :'n1'), 'only read_at can change', 'permission denied');
update app_notifications set read_at = now() where id = :'n2';
select tests.login_as(:'riya');
select tests.ok((select read_at is null from app_notifications where id = :'n2'), 'I can''t mark someone else''s read');
select tests.login_as(:'me');
delete from app_notifications where id = :'n2';
select tests.login_as(:'riya');
select tests.ok(tests.count('select 1 from app_notifications') = 1, 'I can''t delete someone else''s');

-- Business activity by one partner reaches the other linked partners only.
select tests.login_as(:'me');
insert into bpt_projects (name, created_by, start_date) values ('Cakes', :'me', '2026-12-01') returning id as p \gset
select id as a from bpt_partners where project_id = :'p' and user_id = :'me' \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'p', 'Riya', 'bell2@example.com');
insert into bpt_partners (project_id, display_name) values (:'p', 'Sam (no account)');
select bpt_save_expense(:'p', null, '{"title":"Boxes","amount":2400}', jsonb_build_object('amount', 2400, 'paid_by', :'a')) ->> 'id' as ex \gset
select tests.ok(tests.count($$select 1 from app_notifications where kind = 'biz_activity'$$) = 0, 'I don''t get my own activity');
select tests.login_as(:'riya');
select tests.ok(tests.count($$select 1 from app_notifications where kind = 'biz_activity' and vars ->> 'what' = 'bill_pay_add' and vars ->> 'who' = 'Anu' and vars ->> 'project' = 'Cakes'$$) = 1,
  'Riya hears that Anu paid a bill');
delete from app_notifications where id = :'n2';
select tests.ok(tests.count('select 1 from app_notifications where id = ' || :'n2') = 0, 'I can delete mine');
select tests.logout();
