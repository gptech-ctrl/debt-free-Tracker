-- Test helpers: switch identity like PostgREST does, and assert.
create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.create_user(p_email text, p_meta jsonb default '{}'::jsonb) returns uuid
language plpgsql as $$
declare v uuid;
begin
  -- A confirmed account with a known password ('Passw0rd!'), as after a normal sign-up.
  insert into auth.users (email, raw_user_meta_data, encrypted_password, email_confirmed_at)
  values (p_email, jsonb_build_object('full_name', split_part(p_email, '@', 1), 'dob', '1990-05-15') || p_meta,
          extensions.crypt('Passw0rd!', extensions.gen_salt('bf', 4)), now())
  returning id into v;
  return v;
end $$;

-- Act as a signed-in user (role authenticated + JWT sub), as anon, or as postgres again.
create function tests.login_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, false);
  perform set_config('role', 'authenticated', false);
end $$;
create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  perform set_config('role', 'anon', false);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', false);
  perform set_config('request.jwt.claims', '', false);
end $$;

create function tests.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;

-- Assert that a statement fails (optionally with a message containing p_like).
create function tests.throws(p_sql text, p_msg text, p_like text default null) returns void language plpgsql as $$
declare err text;
begin
  begin
    execute p_sql;
  exception when others then
    err := sqlerrm;
  end;
  if err is null then raise exception 'FAIL: % (statement succeeded)', p_msg; end if;
  if p_like is not null and err not ilike '%' || p_like || '%' then
    raise exception 'FAIL: % (wrong error: %)', p_msg, err;
  end if;
  raise notice 'ok - % [%]', p_msg, err;
end $$;

create function tests.count(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from (%s) q', p_sql) into n;
  return n;
end $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- The real first-admin email is added in the Supabase dashboard, not the repo; tests use this one.
insert into public.admin_allowlist (email) values ('first.admin@example.com') on conflict do nothing;
