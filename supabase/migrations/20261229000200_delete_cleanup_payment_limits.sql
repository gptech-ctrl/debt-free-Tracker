-- Review list, batch 2: nothing is left behind when an account or a project is deleted, and a
-- payment can't be absurdly large or dated ahead.

-- Receipt files to remove. SQL can't delete from storage, so the paths wait here and an Edge
-- Function (service role) removes the files. No client can read or write it.
create table public.file_trash (
  path       text primary key,
  created_at timestamptz not null default now()
);
alter table public.file_trash enable row level security;
revoke all on public.file_trash from anon, authenticated;
grant select, delete on public.file_trash to service_role;

create function public.bpt_trash_receipt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.receipt_path is not null then
    insert into file_trash (path) values (old.receipt_path) on conflict do nothing;
  end if;
  return old;
end $$;
create trigger bpt_expense_trash_receipt after delete on public.bpt_expenses
  for each row execute function public.bpt_trash_receipt();

-- Deleting an account: projects nobody else has joined go with it (shared ones pass to the
-- earliest joined partner, reassign_bpt_owner). Before this, they stayed with no owner.
create function public.delete_solo_projects() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from bpt_projects p
   where exists (select 1 from bpt_partners m where m.project_id = p.id and m.user_id = old.id)
     and not exists (select 1 from bpt_partners o
                      where o.project_id = p.id and o.user_id is not null and o.user_id <> old.id);
  return old;
end $$;
create trigger delete_solo_projects before delete on public.profiles
  for each row execute function public.delete_solo_projects();

-- Payments: the same top amount the forms use, and no dates ahead (a day's grace for phones
-- east of India). A trigger, so recording, editing and direct writes are all covered.
create function public.guard_debt_payment_limits() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_client_role() then
    if new.amount > 1000000000 then
      raise exception 'Invalid payment' using errcode = '22023';
    end if;
    if (tg_op = 'INSERT' or new.paid_on is distinct from old.paid_on)
       and new.paid_on > public.today_ist() + 1 then
      raise exception 'Invalid payment' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger guard_debt_payment_limits before insert or update on public.debt_payments
  for each row execute function public.guard_debt_payment_limits();
