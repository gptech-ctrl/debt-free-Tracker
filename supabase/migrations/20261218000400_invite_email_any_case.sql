-- Invites compare emails ignoring capitals (business and split). An account whose stored
-- email had capitals (changed from the admin side, for example) was never matched by an
-- invite to an existing account, so the invite just waited. Sign-up linking already ignored
-- capitals.

create or replace function public.link_bpt_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and (new.invite_email is not null or new.invite_phone is not null) then
    if auth.uid() is not null then
      perform enforce_rate_limit('bpt_invite:user', auth.uid()::text, 30, interval '1 hour');
    end if;
    select p.id, p.full_name into v_uid, v_name from profiles p
     where ((new.invite_email is not null and lower(p.email) = new.invite_email)
         or (new.invite_phone is not null and p.phone = new.invite_phone))
       and not exists (select 1 from bpt_partners x
                        where x.project_id = new.project_id and x.user_id = p.id and x.id <> new.id)
     order by (lower(p.email) = new.invite_email) desc nulls last
     limit 1;
    if v_uid is not null then
      new.user_id := v_uid; new.display_name := v_name; new.joined_at := now();
    end if;
  end if;
  return new;
end $$;

-- Split invites had the same capitals problem.
create or replace function public.link_split_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and new.invite_email is not null then
    if auth.uid() is not null then
      perform enforce_rate_limit('split_invite:user', auth.uid()::text, 30, interval '1 hour');
    end if;
    select p.id, p.full_name into v_uid, v_name from profiles p
     where lower(p.email) = lower(new.invite_email)
       and not exists (select 1 from split_members x
                        where x.group_id = new.group_id and x.user_id = p.id and x.id <> new.id)
     limit 1;
    if v_uid is not null then
      new.user_id := v_uid; new.display_name := v_name; new.joined_at := now();
    end if;
  end if;
  return new;
end $$;
