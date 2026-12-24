-- Garage and renewals: own rows, delete keeps the spend and loan, export, restore, erase.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

select tests.login_as(:'asha');
insert into vehicles (type, nickname) values ('two_wheeler', 'Activa') returning id as bike \gset
insert into odometer_readings (vehicle_id, km) values (:'bike', 500);
insert into renewals (vehicle_id, type, expires_on) values (:'bike', 'pucc', today_ist() + 7);
insert into expenses (amount, jar, category, spent_on) values (200, 'needs', 'transport', today_ist()) returning id as spend \gset
insert into vehicle_links (source, source_id, vehicle_id, sub) values ('expenses', :'spend', :'bike', 'fuel');
insert into debts (type, name, balance, vehicle_id) values ('loan', 'Bike loan', 40000, :'bike');
select export_my_data() as x \gset
select tests.ok(jsonb_array_length(:'x'::jsonb -> 'renewals') = 1, 'export has renewals');

select tests.login_as(:'ben');
select tests.ok((select count(*) = 0 from vehicles), 'another person sees none');
select tests.throws(format('insert into odometer_readings (vehicle_id, km) values (%L, 1)', :'bike'),
                    'not on another person''s vehicle');

select tests.login_as(:'asha');
select restore_my_data(:'x'::jsonb - 'exported_at' - 'profile' - 'business' - 'split_groups' - 'notifications');
select tests.ok((select count(*) = 1 from vehicle_links) and (select vehicle_id is not null from debts),
                'restore keeps the tags and the loan link');
delete from vehicles;
select tests.ok((select count(*) = 1 from expenses) and (select count(*) = 1 from debts),
                'deleting a vehicle keeps the spend and the loan');
select erase_my_data();
select tests.ok((select count(*) = 0 from vehicles), 'erase leaves none');
select tests.logout();
