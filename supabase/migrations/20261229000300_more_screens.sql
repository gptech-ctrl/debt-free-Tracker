-- Review list item 40: count the screens usage logging missed.
create or replace function public.log_screen(p_screen text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_screen not in ('home','debts','plan','breakdown','cards','invest','goals','retire','compare',
                      'budget','split','calendar','profile','password','emi','prepay','data','reminders',
                      'business','spend','report','money_date','bills','notifications','learn','tools') then
    raise exception 'Unknown screen' using errcode = '22023';
  end if;
  insert into usage_daily as u (user_id, screen, day, count)
  values (uid, p_screen, today_ist(), 1)
  on conflict (user_id, screen, day) do update set count = u.count + 1;
  update profiles set last_active_at = now() where id = uid;
end $$;
