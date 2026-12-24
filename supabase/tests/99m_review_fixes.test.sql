-- Review fixes: copying a project keeps GST.
select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.login_as(:'asha');
insert into bpt_projects (name) values ('Cakes') returning id as p \gset
update bpt_projects set gst_on = true where id = :'p';
select gen_random_uuid() as p2 \gset
select bpt_copy_project(:'p', :'p2', 'Cakes 2', gen_random_uuid());
select tests.ok((select gst_on from bpt_projects where id = :'p2'), 'the copy is a GST project too');
