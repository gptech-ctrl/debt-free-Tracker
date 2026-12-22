-- Undo of a deleted spend (spec 2026-12-23): bring it back with everything you can see, even when its
-- event or shop tab was closed after it was made.

-- guard_expense_tab: as 20261220000100_v2_tabs_bills.sql, plus the restore switch that
-- guard_expense_event already honours.
create or replace function public.guard_expense_tab() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_setting('dft.restoring', true) = 'on' then return new; end if;
  if new.tab_id is not null and (tg_op = 'INSERT' or new.tab_id is distinct from old.tab_id)
     and exists (select 1 from credit_tabs where id = new.tab_id and closed_at is not null) then
    raise exception 'That tab is closed.' using errcode = '22023', hint = 'tab_closed';
  end if;
  return new;
end $$;

-- p_spend is the deleted row as JSON. Pressed twice, the second call finds the row there and
-- does nothing. An event or tab the caller can't see (deleted since, say on another device, or
-- someone else's) comes back as no link; row security hides other people's rows from these
-- selects, so nothing is ever written into another person's data.
create function public.undo_delete_spend(p_spend jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if p_spend->>'event_id' is not null
     and not exists (select 1 from spend_events where id = (p_spend->>'event_id')::uuid) then
    p_spend := p_spend || '{"event_id": null}'::jsonb;
  end if;
  if p_spend->>'tab_id' is not null
     and not exists (select 1 from credit_tabs where id = (p_spend->>'tab_id')::uuid) then
    p_spend := p_spend || '{"tab_id": null}'::jsonb;
  end if;
  perform set_config('dft.restoring', 'on', true);
  begin
    perform public.restore_rows('expenses', jsonb_build_array(p_spend));
  exception when unique_violation then
    null;
  end;
  perform set_config('dft.restoring', 'off', true);
end $$;
revoke execute on function public.undo_delete_spend(jsonb) from public, anon;
grant execute on function public.undo_delete_spend(jsonb) to authenticated;
