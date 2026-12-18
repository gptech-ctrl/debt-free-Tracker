-- Business products carry an optional specification (18 Dec follow-up).

select tests.create_user('pspec@example.com', '{"full_name":"Spec"}') as u \gset
select tests.login_as(:'u');
insert into bpt_projects (name) values ('Plum store') returning id as p \gset
insert into bpt_products (project_id, name, price, spec)
  values (:'p', 'Plum cake 1 kg', 900, '1 kg, rich fruit, eggless') returning id as pr \gset
select tests.ok((select spec from bpt_products where id = :'pr') = '1 kg, rich fruit, eggless', 'a product keeps its specification');
insert into bpt_products (project_id, name, price) values (:'p', 'Box', 50) returning id as pr2 \gset
select tests.ok((select spec is null from bpt_products where id = :'pr2'), 'the specification is optional');
select tests.throws(format($$ insert into bpt_products (project_id, name, price, spec) values (%L, 'x', 1, %L) $$, :'p', repeat('a', 301)),
  'a specification over 300 characters is refused', 'check');
select tests.logout();
