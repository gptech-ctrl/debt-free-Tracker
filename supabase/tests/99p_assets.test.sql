-- Manual assets (stage Net worth): own rows, export, restore, erase.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

select tests.login_as(:'asha');
insert into assets (name, category, invested, current_value) values ('Chain', 'gold', 90000, 120000);
select export_my_data() as x \gset
select tests.ok(jsonb_array_length(:'x'::jsonb -> 'assets') = 1, 'export has assets');
select tests.throws('insert into assets (name, category) values (''x'', ''crypto'')', 'unknown category refused');

select tests.login_as(:'ben');
select tests.ok((select count(*) = 0 from assets), 'another person sees none');

select tests.login_as(:'asha');
select restore_my_data(:'x'::jsonb - 'exported_at' - 'profile' - 'business' - 'split_groups' - 'notifications');
select tests.ok((select count(*) = 1 from assets), 'restore puts them back once');
select erase_my_data();
select tests.ok((select count(*) = 0 from assets), 'erase leaves none');
select tests.logout();
