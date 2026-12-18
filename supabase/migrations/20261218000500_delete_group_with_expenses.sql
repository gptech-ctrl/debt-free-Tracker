-- Deleting a Split group that had expenses failed ("The server had a problem").
--
-- Deleting a group cascades to its members, expenses, shares and settlements. The keys that
-- stop a member who is in an expense from being removed (ON DELETE RESTRICT) are checked as
-- each cascade step runs, and Postgres removed the members before the expenses that point at
-- them, so the whole delete was refused. Before the group row goes, remove its expenses (their
-- shares cascade) and settlements; the members then go cleanly. The guard on removing a single
-- member who is in an expense is unchanged.
--
-- The trigger runs only for a group row the delete was already allowed to remove (row-level
-- security has passed: the owner), so it may clear that group's rows itself.
-- Business projects have the same shape; they worked only because of the order Postgres
-- happened to use, so they get the same step.

create function public.clear_split_group() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from split_settlements where group_id = old.id;
  delete from split_expenses where group_id = old.id;
  return old;
end $$;
revoke execute on function public.clear_split_group() from public, anon, authenticated;

create trigger clear_split_group before delete on public.split_groups
  for each row execute function public.clear_split_group();

create function public.clear_bpt_project() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from bpt_payouts where project_id = old.id;
  delete from bpt_payments where project_id = old.id;
  delete from bpt_expenses where project_id = old.id;
  return old;
end $$;
revoke execute on function public.clear_bpt_project() from public, anon, authenticated;

create trigger clear_bpt_project before delete on public.bpt_projects
  for each row execute function public.clear_bpt_project();
