-- Undo of a deleted spend (spec 2026-12-23): it comes back with everything you can see, even when its
-- event or shop tab has been closed since. One it can't see comes back unlinked.

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset

create function tests.throws_code(p_sql text, p_msg text, p_state text, p_hint text default null) returns void
language plpgsql as $$
declare st text; h text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, h = pg_exception_hint;
  end;
  if st is null then raise exception 'FAIL: % (statement succeeded)', p_msg; end if;
  if st <> p_state or (p_hint is not null and h is distinct from p_hint) then
    raise exception 'FAIL: % (got % / %)', p_msg, st, h;
  end if;
  raise notice 'ok - %', p_msg;
end $$;
grant execute on function tests.throws_code(text, text, text, text) to anon, authenticated, service_role;

-- Ben's open event and tab.
select tests.login_as(:'ben');
insert into spend_events (name) values ('Ben trip') returning id as ben_ev \gset
insert into credit_tabs (shop) values ('Ben shop') returning id as ben_tab \gset

-- Asha: a spend on an event and a tab, both closed after the spend was made.
select tests.login_as(:'asha');
insert into spend_events (name) values ('Goa') returning id as ev \gset
insert into credit_tabs (shop) values ('Ravi Paints') returning id as tab \gset
insert into expenses (amount, jar, category, event_id, tab_id, spent_on)
  values (120.50, 'needs', 'groceries', :'ev', :'tab', '2026-12-10') returning id as ex \gset
update spend_events set closed_at = now() where id = :'ev';
update credit_tabs set closed_at = now() where id = :'tab';
select to_jsonb(e) as row from expenses e where id = :'ex' \gset
delete from expenses where id = :'ex';
select tests.ok(not exists (select 1 from expenses where id = :'ex'), 'the spend is deleted');

-- 1. Undo brings it back with the same links.
select undo_delete_spend(:'row'::jsonb);
select tests.ok((select event_id = :'ev'::uuid and tab_id = :'tab'::uuid and amount = 120.50
                        and spent_on = '2026-12-10' from expenses where id = :'ex'),
                'undo restores id, event, tab, amount and date');

-- 2. Twice is fine.
select undo_delete_spend(:'row'::jsonb);
select tests.ok((select count(*) = 1 from expenses where id = :'ex'), 'undo twice leaves exactly one spend');

-- 3. Normal inserts still obey the closed checks.
insert into expenses (amount, jar, category, event_id) values (5, 'needs', 'groceries', :'ev') returning id as ex_n \gset
select tests.ok((select event_id is null from expenses where id = :'ex_n'), 'normal insert on a closed event stays unlinked');
select tests.throws_code(format($$ insert into expenses (amount, jar, category, tab_id) values (5, 'needs', 'groceries', %L) $$, :'tab'),
                         'normal insert on a closed tab refused', '22023', 'tab_closed');

-- 4. Other people's event and tab are unseen: the spend comes back unlinked, and Ben's stay clean.
select undo_delete_spend(jsonb_build_object('id', gen_random_uuid(), 'amount', 5, 'jar', 'needs',
                         'category', 'groceries', 'event_id', :'ben_ev'::uuid, 'tab_id', :'ben_tab'::uuid));
select tests.ok((select count(*) = 1 from expenses where amount = 5 and event_id is null and tab_id is null
                        and category = 'groceries' and id not in (:'ex_n'::uuid)),
                'undo with Ben''s event and tab comes back unlinked');
select tests.login_as(:'ben');
select tests.ok(not exists (select 1 from expenses where event_id = :'ben_ev' or tab_id = :'ben_tab'),
                'Ben''s event and tab gain no spend');
select tests.login_as(:'asha');

-- 4b. An event or tab deleted since (say on another device) leaves the spend unlinked.
insert into spend_events (name) values ('Gone trip') returning id as gone_ev \gset
insert into credit_tabs (shop) values ('Gone shop') returning id as gone_tab \gset
insert into expenses (amount, jar, category, event_id, tab_id)
  values (7, 'needs', 'groceries', :'gone_ev', :'gone_tab') returning id as ex_g \gset
select to_jsonb(e) as row_g from expenses e where id = :'ex_g' \gset
delete from expenses where id = :'ex_g';
delete from spend_events where id = :'gone_ev';
delete from credit_tabs where id = :'gone_tab';
select undo_delete_spend(:'row_g'::jsonb);
select tests.ok((select event_id is null and tab_id is null and amount = 7 from expenses where id = :'ex_g'),
                'undo with a since-deleted event and tab comes back unlinked');

-- 5. The switch is off afterwards.
select tests.ok(coalesce(current_setting('dft.restoring', true), '') <> 'on', 'dft.restoring is not left on');

-- 6. anon cannot call it.
select tests.login_anon();
select tests.throws_code($$ select undo_delete_spend('{}'::jsonb) $$, 'anon cannot undo', '42501');
