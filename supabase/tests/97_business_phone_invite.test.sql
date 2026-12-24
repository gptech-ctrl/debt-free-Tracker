-- A partner's mobile number is kept but never finds an account: numbers aren't verified.

select tests.create_user('own@example.com', '{"full_name":"Owner"}') as own \gset
select tests.create_user('meena@example.com', '{"full_name":"Meena R","phone":"9876543210"}') as meena \gset

select tests.create_user('ravi@example.com', '{"full_name":"Ravi","phone":"9000000001"}') as ravi \gset
select tests.create_user('Priya.K@Example.com', '{"full_name":"Priya K"}') as priya \gset
update profiles set email = 'Priya.K@Example.com' where id = :'priya';
select tests.login_as(:'own');
insert into bpt_projects (name) values ('Plum store') returning id as p \gset
insert into bpt_partners (project_id, display_name, invite_phone)
  values (:'p', 'M', '+91 98765 43210') returning id as m1 \gset
select tests.ok((select user_id is null from bpt_partners where id = :'m1'), 'a mobile number does not link an account');
select tests.ok((select invite_phone from bpt_partners where id = :'m1') = '9876543210', 'the number is stored as 10 digits');
select tests.ok((select display_name from bpt_partners where id = :'m1') = 'M', 'or take its name');

insert into bpt_partners (project_id, display_name, invite_phone)
  values (:'p', 'Joy', '9123456780') returning id as m2 \gset
select tests.ok((select user_id is null from bpt_partners where id = :'m2'), 'a number with no account waits');
select tests.throws(format($$ insert into bpt_partners (project_id, display_name, invite_phone) values (%L, 'x', '12345') $$, :'p'),
  'a number that is not an Indian mobile is refused', 'check');

insert into bpt_partners (project_id, display_name) values (:'p', 'Later') returning id as m3 \gset
update bpt_partners set invite_phone = '09000000001' where id = :'m3';
select tests.ok((select user_id is null from bpt_partners where id = :'m3'), 'nor does a number added later');
update bpt_partners set invite_email = 'meena@example.com' where id = :'m1';
select tests.ok((select user_id from bpt_partners where id = :'m1') = :'meena'::uuid, 'an email links it');
insert into bpt_partners (project_id, display_name, invite_email)
  values (:'p', 'Priya', 'priya.k@example.com') returning id as m4 \gset
select tests.ok((select user_id from bpt_partners where id = :'m4') = :'priya'::uuid,
  'an email invite links whatever the capitals in the account email');
insert into split_groups (name, created_by) values ('Trip', :'own') returning id as g \gset
insert into split_members (group_id, display_name, invite_email) values (:'g', 'P', 'priya.k@example.com') returning id as sm \gset
select tests.ok((select user_id from split_members where id = :'sm') = :'priya'::uuid,
  'a split invite links whatever the capitals too');
select tests.logout();

-- Phones aren't verified: a new sign-up claiming the number does not take the waiting invite.
select tests.create_user('joy@example.com', '{"full_name":"Joy","phone":"9123456780"}') as joy \gset
select tests.ok((select user_id is null from bpt_partners where id = :'m2'), 'a new sign-up with the number is not linked');

select tests.login_as(:'meena');
select tests.ok(tests.count(format('select * from bpt_projects where id = %L', :'p')) = 1, 'the linked partner sees the project');
select tests.logout();
