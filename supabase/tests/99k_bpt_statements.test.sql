-- Statements: GST, the order an expense is for, partner capital and drawings.
select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

create function tests.backdate_expense(p_id uuid) returns void language plpgsql security definer as $$
begin
  alter table public.bpt_expenses disable trigger set_updated_at;
  update public.bpt_expenses set updated_at = now() - interval '1 day' where id = p_id;
  alter table public.bpt_expenses enable trigger set_updated_at;
end $$;
grant execute on function tests.backdate_expense(uuid) to authenticated;

select tests.login_as(:'ben');
insert into bpt_projects (name) values ('Ben shop') returning id as other \gset
select id as obp from bpt_partners where project_id = :'other' \gset
insert into bpt_orders (project_id, customer_name) values (:'other', 'Z') returning id as oorder \gset

select tests.login_as(:'asha');
insert into bpt_projects (name) values ('Cakes') returning id as p \gset
select id as pa from bpt_partners where project_id = :'p' \gset
insert into bpt_orders (project_id, customer_name) values (:'p', 'Meera') returning id as o \gset

update bpt_projects set gst_on = true where id = :'p';
select tests.ok((select gst_on from bpt_projects where id = :'p'), 'the GST switch');

select gen_random_uuid() as e \gset
select bpt_save_expense(:'p', :'e', jsonb_build_object('title', 'Boxes', 'amount', 118, 'category', 'commission',
  'order_id', :'o', 'gst', 18), null, true);
select tests.ok((select (order_id, gst) = (:'o'::uuid, 18::numeric) from bpt_expenses where id = :'e'),
                'order and GST are saved');
select bpt_save_expense(:'p', :'e', jsonb_build_object('title', 'Boxes 2', 'amount', 118, 'category', 'platform'), null);
select tests.ok((select (title, order_id, gst) = ('Boxes 2', :'o'::uuid, 18::numeric) from bpt_expenses where id = :'e'),
                'an older app leaves them as they were');
select bpt_save_expense(:'p', :'e', jsonb_build_object('title', 'Boxes', 'amount', 10), null);
select tests.ok((select gst = 10 from bpt_expenses where id = :'e'), 'an older app lowering the amount keeps GST within it');
select bpt_save_expense(:'p', :'e', jsonb_build_object('title', 'Boxes', 'amount', 118, 'order_id', null, 'gst', null), null);
select tests.ok((select order_id is null and gst is null from bpt_expenses where id = :'e'), 'both can be cleared');

select tests.throws(format('update bpt_expenses set gst = 119 where id = %L', :'e'), 'GST above the amount');
select tests.throws(format('update bpt_expenses set gst = -1 where id = %L', :'e'), 'negative GST');
select tests.throws(format('update bpt_expenses set order_id = %L where id = %L', :'oorder', :'e'),
                    'another project''s order', '%another project%');

select bpt_save_expense(:'p', :'e', jsonb_build_object('title', 'Boxes', 'amount', 118, 'order_id', gen_random_uuid()), null);
select tests.ok((select order_id is null from bpt_expenses where id = :'e'), 'an order already deleted: saved without it');
update bpt_expenses set order_id = :'o' where id = :'e';
select tests.backdate_expense(:'e');
select updated_at as was from bpt_expenses where id = :'e' \gset
delete from bpt_orders where id = :'o';
select tests.ok((select order_id is null from bpt_expenses where id = :'e'), 'a deleted order leaves the expense');
select tests.ok((select updated_at = :'was' from bpt_expenses where id = :'e'), 'and its version: a queued edit still fits');

insert into bpt_capital (project_id, partner_id, kind, amount, note) values (:'p', :'pa', 'capital', 5000, 'start')
returning id as c \gset
insert into bpt_capital (project_id, partner_id, kind, amount) values (:'p', :'pa', 'drawing', 200);
select tests.ok((select count(*) = 2 from bpt_capital), 'capital and a drawing');
select tests.ok(exists (select 1 from bpt_activity where project_id = :'p' and kind = 'capital_add'
                         and detail ->> 'kind' = 'capital'), 'in the activity list');
select tests.throws(format('insert into bpt_capital (project_id, partner_id, kind, amount) values (%L, %L, ''capital'', 1)',
                    :'p', :'obp'), 'another project''s partner', '%another project%');
select tests.throws(format('insert into bpt_capital (project_id, partner_id, kind, amount) values (%L, %L, ''capital'', 0)',
                    :'p', :'pa'), 'amount 0');
select tests.ok((select jsonb_path_query_first(export_my_data(), '$.business[*].capital') is not null),
                'capital is in the backup');

select tests.login_as(:'ben');
select tests.ok((select count(*) = 0 from bpt_capital), 'a non-member sees none');
select tests.throws(format('insert into bpt_capital (project_id, partner_id, kind, amount) values (%L, %L, ''capital'', 1)',
                    :'p', :'pa'), 'a non-member cannot add');

select tests.login_as(:'asha');
update bpt_projects set status = 'closed' where id = :'p';
select tests.throws(format('delete from bpt_capital where id = %L', :'c'), 'closed project', '%closed%');
update bpt_projects set status = 'active' where id = :'p';
delete from bpt_projects where id = :'p';
select tests.ok(not exists (select 1 from bpt_capital), 'deleting the project takes them');

insert into bpt_projects (name) values ('Pickles') returning id as q \gset
select id as qa from bpt_partners where project_id = :'q' \gset
insert into bpt_partners (project_id, display_name, invite_email) values (:'q', 'Ben', 'ben@example.com');
insert into bpt_capital (project_id, partner_id, kind, amount) values (:'q', :'qa', 'capital', 10);
select erase_my_data();
select tests.logout();
select tests.ok((select count(*) = 1 and bool_and(created_by is null) from bpt_capital where project_id = :'q'),
                'erased: the entry stays for the partners, without its author');
