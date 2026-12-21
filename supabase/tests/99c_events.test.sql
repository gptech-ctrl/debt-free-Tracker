-- Events (spec 2026-12-21): a label that groups personal spends. Table, limits, links, guards
-- and Your data (export, restore, erase).

select tests.create_user('asha@example.com', '{"full_name":"Asha"}') as asha \gset
select tests.create_user('ben@example.com', '{"full_name":"Ben"}') as ben \gset
select tests.create_user('first.admin@example.com', '{"full_name":"Admin"}') as adm \gset

-- Assert a statement fails with a given SQLSTATE and (optionally) hint.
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

-- ================================================================= the table
select tests.login_as(:'asha');
insert into spend_events (name, kind) values ('Goa trip', 'travel') returning id as ev \gset
select tests.ok((select start_date = today_ist() and kind = 'travel' and closed_at is null
                   and user_id = :'asha' from spend_events where id = :'ev'), 'event defaults');
insert into spend_events (name) values ('Plain') returning id as ev_plain \gset
select tests.ok((select kind = 'other' from spend_events where id = :'ev_plain'), 'kind defaults to other');

select tests.throws($$ insert into spend_events (name) values ('') $$, 'empty name refused', 'check');
select tests.throws($$ insert into spend_events (name) values ('   ') $$, 'blank name refused', 'check');
select tests.throws($$ insert into spend_events (name) values (repeat('a', 61)) $$, '61-character name refused', 'check');
select tests.throws($$ insert into spend_events (name, kind) values ('x', 'party') $$, 'unknown kind refused', 'check');
select tests.throws($$ insert into spend_events (name, start_date, end_date) values ('x', '2026-12-10', '2026-12-09') $$, 'end before start refused', 'check');
select tests.throws($$ insert into spend_events (name, budget) values ('x', -1) $$, 'negative budget refused', 'check');
select tests.throws($$ insert into spend_events (name, budget) values ('x', 1000000001) $$, 'huge budget refused', 'check');
select tests.throws($$ insert into spend_events (name, notes) values ('x', repeat('n', 301)) $$, '301-character notes refused', 'check');
insert into spend_events (name, budget, notes, end_date) values ('Zero', 0, repeat('n', 300), today_ist());
select tests.ok(true, 'budget 0 and 300-character notes are fine');

-- ================================================================= who sees what
select tests.login_as(:'ben');
select tests.ok(tests.count(format('select * from spend_events where id = %L', :'ev')) = 0, 'Ben cannot see Asha''s event');
update spend_events set name = 'Mine' where id = :'ev';
delete from spend_events where id = :'ev';
select tests.login_as(:'asha');
select tests.ok((select name = 'Goa trip' from spend_events where id = :'ev'), 'Ben could not change or delete it');
select tests.login_as(:'ben');
select tests.throws_code(format($$ insert into expenses (amount, jar, category, event_id) values (10, 'needs', 'groceries', %L) $$, :'ev'),
                    'Ben cannot insert a spend with Asha''s event', '42501');
select tests.login_as(:'adm');
select tests.ok(tests.count(format('select * from spend_events where id = %L', :'ev')) = 1, 'admin can read an event');

-- ================================================================= the 50-open limit
select tests.login_as(:'asha');
insert into spend_events (name) select 'E' || g from generate_series(1, 47) g;  -- 3 already open + 47 = 50
select tests.throws_code($$ insert into spend_events (name) values ('Too many') $$, '51st open event refused', '22023', 'event_limit');
insert into spend_events (name, closed_at) values ('Closed one', now()) returning id as ev_c50 \gset
select tests.ok(true, 'a closed event does not count');
select tests.throws_code(format($$ update spend_events set closed_at = null where id = %L $$, :'ev_c50'), 'reopening at 50 refused', '22023', 'event_limit');
update spend_events set closed_at = now() where id = :'ev_plain';
update spend_events set closed_at = null where id = :'ev_c50';
select tests.ok(true, 'closing one makes room to reopen another');
delete from spend_events where name like 'E%' and name <> 'Goa trip';
delete from spend_events where id = :'ev_c50';
update spend_events set closed_at = null where id = :'ev_plain';

-- ================================================================= links and guards
insert into spend_events (name, closed_at) values ('Done', now()) returning id as ev_closed \gset
insert into expenses (amount, jar, category, event_id) values (100, 'needs', 'groceries', :'ev') returning id as ex1 \gset
select tests.ok((select event_id = :'ev'::uuid from expenses where id = :'ex1'), 'a spend links to an open event');

-- A spend already in an event that is later closed.
insert into expenses (amount, jar, category, event_id) values (50, 'needs', 'groceries', :'ev_plain') returning id as ex_old \gset
update spend_events set closed_at = now() where id = :'ev_plain';
update expenses set amount = 99 where id = :'ex_old';
select tests.ok((select amount = 99 and event_id = :'ev_plain'::uuid from expenses where id = :'ex_old'),
                'editing a spend in a closed event saves and keeps its event');
select tests.throws_code(format($$ update expenses set event_id = %L where id = %L $$, :'ev_closed', :'ex1'),
                    'a changed link to a closed event is refused', '22023', 'event_closed');
select tests.ok((select event_id = :'ev'::uuid from expenses where id = :'ex1'), 'and the old link stays');
update expenses set event_id = null where id = :'ex_old';
select tests.ok((select event_id is null from expenses where id = :'ex_old'), 'unlinking from a closed event works');

-- Offline case: closed or deleted before the spend syncs.
insert into expenses (amount, jar, category, event_id) values (20, 'needs', 'groceries', :'ev_closed') returning id as ex_c \gset
select tests.ok((select event_id is null from expenses where id = :'ex_c'), 'new spend with a closed event saves unlinked');
insert into expenses (amount, jar, category, event_id)
  values (20, 'needs', 'groceries', '00000000-0000-4000-8000-0000000000aa') returning id as ex_gone \gset
select tests.ok((select event_id is null from expenses where id = :'ex_gone'), 'new spend with a deleted event saves unlinked');

-- Owner is locked.
update spend_events set user_id = :'ben' where id = :'ev';
select tests.ok((select user_id = :'asha'::uuid from spend_events where id = :'ev'), 'user_id cannot be changed');

-- Deleting the event keeps its spends.
insert into spend_events (name) values ('Temp') returning id as ev_tmp \gset
insert into expenses (amount, jar, category, event_id) values (30, 'needs', 'groceries', :'ev_tmp') returning id as ex_tmp \gset
delete from spend_events where id = :'ev_tmp';
select tests.ok(exists (select 1 from expenses where id = :'ex_tmp' and event_id is null), 'deleting an event keeps its spends, unlinked');

-- ================================================================= Your data
select export_my_data() as snap \gset
select tests.ok(jsonb_array_length((:'snap')::jsonb -> 'spend_events') = (select count(*) from spend_events), 'export has the events');
select tests.ok(exists (select 1 from jsonb_array_elements((:'snap')::jsonb -> 'spend_events') x where x ->> 'name' = 'Goa trip'), 'export has Goa trip');

-- A closed event with a spend in it, for the restore round trip.
update spend_events set closed_at = now() - interval '1 day' where id = :'ev';
select closed_at as ev_closed_at from spend_events where id = :'ev' \gset
select export_my_data() as snap \gset
select tests.logout();
select tests.login_as(:'asha');
select restore_my_data(:'snap');
select tests.ok((select count(*) from spend_events where user_id = :'asha') = jsonb_array_length((:'snap')::jsonb -> 'spend_events'), 'restore: events back');
select tests.ok((select event_id = :'ev'::uuid from expenses where id = :'ex1'), 'restore: the spend keeps its event');
select tests.ok((select closed_at = :'ev_closed_at'::timestamptz from spend_events where id = :'ev'), 'restore: the event is closed again with its own date');

-- A backup without events leaves them alone.
select count(*) as ev_before from spend_events \gset
select restore_my_data(jsonb_build_object('goals', '[]'::jsonb));
select tests.ok((select count(*) from spend_events) = :ev_before, 'restore without events keeps events');
select tests.ok((select event_id = :'ev'::uuid from expenses where id = :'ex1'), 'and the spends keep their event');
-- A backup with spends but no events: spends still save, linked where the event is open.
select restore_my_data(jsonb_build_object('expenses', (:'snap')::jsonb -> 'expenses'));
select tests.ok((select count(*) from spend_events) = :ev_before, 'restore of spends alone keeps events');

-- ================================================================= more than 50 events in all
-- 40 open + 30 closed (each closed one with a spend) restores fully.
delete from spend_events where user_id = :'asha';
insert into spend_events (name) select 'O' || g from generate_series(1, 40) g;
insert into spend_events (name, closed_at) select 'C' || g, now() - (g || ' days')::interval from generate_series(1, 30) g;
-- Spends are put in the closed events by a restore (a plain insert would unlink them), so build the file.
select jsonb_build_object(
         'spend_events', (select jsonb_agg(to_jsonb(e)) from spend_events e where user_id = :'asha'),
         'expenses', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'amount', 10, 'jar', 'needs',
                        'category', 'groceries', 'spent_on', current_date, 'event_id', e.id))
                      from spend_events e where user_id = :'asha' and closed_at is not null)) as big \gset
select jsonb_object_agg(id, closed_at) as big_closed from spend_events where closed_at is not null \gset
select restore_my_data(:'big');
select tests.ok((select count(*) from spend_events) = 70, 'restore: 40 open + 30 closed events back');
select tests.ok((select count(*) from expenses where event_id is not null) = 30, 'restore: spends keep their closed events');
select tests.ok((select count(*) from spend_events where closed_at is not null) = 30
                and not exists (select 1 from spend_events where closed_at is not null
                                 and closed_at is distinct from ((:'big_closed')::jsonb ->> id::text)::timestamptz),
                'restore: closed events keep their own date');
-- The flag does not leak: a normal spend linked to a closed event is still unlinked.
select id as some_closed from spend_events where closed_at is not null limit 1 \gset
insert into expenses (amount, jar, category, event_id) values (5, 'needs', 'groceries', :'some_closed') returning id as ex_after \gset
select tests.ok((select event_id is null from expenses where id = :'ex_after'), 'after restore, a link to a closed event is dropped again');
select tests.ok(coalesce(current_setting('dft.restoring', true), '') = '', 'restore flag is reset');

-- A goals-only backup for 50 open + 1 closed events succeeds.
delete from spend_events where user_id = :'asha';
insert into spend_events (name) select 'P' || g from generate_series(1, 50) g;
insert into spend_events (name, closed_at) values ('Old', now());
select restore_my_data(jsonb_build_object('goals', '[]'::jsonb));
select tests.ok((select count(*) from spend_events) = 51 and (select count(*) from spend_events where closed_at is not null) = 1,
                'goals-only restore with 50 open + 1 closed events succeeds');

-- ================================================================= erase
select erase_my_data();
select tests.ok(not exists (select 1 from spend_events where user_id = :'asha'), 'erase: events gone');
select tests.logout();
