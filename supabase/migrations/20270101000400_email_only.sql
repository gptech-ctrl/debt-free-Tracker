-- Mobile numbers aren't verified, so they no longer find accounts: not for a password reset
-- (it told anyone who knew a number the account's email), and not for a Business invite.

drop function public.email_for_reset(text);

create or replace function public.link_bpt_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_name text;
begin
  if new.user_id is null and new.invite_email is not null then
    if auth.uid() is not null then
      perform enforce_rate_limit('bpt_invite:user', auth.uid()::text, 30, interval '1 hour');
    end if;
    select p.id, p.full_name into v_uid, v_name from profiles p
     where lower(p.email) = lower(new.invite_email)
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
