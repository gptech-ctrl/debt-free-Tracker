-- Business partners can be invited by mobile number as well as email.
-- A number links an account that ALREADY has that number when the owner adds it. A waiting
-- number invite is never handed to a later sign-up: phone numbers aren't verified, so whoever
-- typed that number at sign-up could otherwise receive someone else's project. Email invites
-- still link at sign-up as before.

alter table public.bpt_partners
  add column invite_phone text check (invite_phone is null or invite_phone ~ '^[6-9][0-9]{9}$');

create or replace function public.guard_bpt_partner() returns trigger
language plpgsql set search_path = public as $$
begin
  new.invite_email := nullif(lower(trim(new.invite_email)), '');
  new.invite_phone := nullif(normalize_phone(new.invite_phone), '');
  if public.is_client_role() then
    if tg_op = 'INSERT' then
      new.user_id := null; new.role := 'partner'; new.joined_at := null; new.last_seen_at := null;
    else
      new.user_id := old.user_id; new.role := old.role; new.project_id := old.project_id;
      new.joined_at := old.joined_at; new.last_seen_at := old.last_seen_at;
    end if;
  end if;
  return new;
end $$;

create or replace function public.link_bpt_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and (new.invite_email is not null or new.invite_phone is not null) then
    if auth.uid() is not null then
      perform enforce_rate_limit('bpt_invite:user', auth.uid()::text, 30, interval '1 hour');
    end if;
    select p.id, p.full_name into v_uid, v_name from profiles p
     where ((new.invite_email is not null and p.email = new.invite_email)
         or (new.invite_phone is not null and p.phone = new.invite_phone))
       and not exists (select 1 from bpt_partners x
                        where x.project_id = new.project_id and x.user_id = p.id and x.id <> new.id)
     order by (p.email = new.invite_email) desc nulls last
     limit 1;
    if v_uid is not null then
      new.user_id := v_uid; new.display_name := v_name; new.joined_at := now();
    end if;
  end if;
  return new;
end $$;

drop trigger bpt_partner_20_link on public.bpt_partners;
create trigger bpt_partner_20_link before insert or update of invite_email, invite_phone on public.bpt_partners
  for each row execute function public.link_bpt_invite();
