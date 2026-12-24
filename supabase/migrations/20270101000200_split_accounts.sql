-- Split payments from an account (spec 2026-12-29, decision 9). The full amount leaves the
-- account; only my share is added to Spending; money settled with me is not income.

alter table public.account_links drop constraint account_links_source_check;
alter table public.account_links add constraint account_links_source_check check (source in
  ('expenses', 'incomes', 'debt_payments', 'investment_payments', 'tab_payments', 'bpt_payments',
   'bpt_expense_payments', 'split_expenses', 'split_settlements'));

alter table public.expenses add column split_expense_id uuid references public.split_expenses (id) on delete cascade;
create unique index expenses_split_share on public.expenses (user_id, split_expense_id)
  where split_expense_id is not null;

-- My share of one split expense, kept as a spend while I have it paid from an account.
create function public.split_share_sync(p_expense uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    select l.user_id, e.title, e.spent_on, e.category::text as cat,
           coalesce((select s.share_amount from split_expense_shares s
                       join split_members m on m.id = s.member_id
                      where s.expense_id = e.id and m.user_id = l.user_id
                        and exists (select 1 from split_members p where p.id = e.paid_by and p.user_id = l.user_id)),
                    0) as share
      from account_links l join split_expenses e on e.id = l.source_id
     where l.source = 'split_expenses' and l.source_id = p_expense
  loop
    if r.share > 0 then
      insert into expenses (user_id, split_expense_id, amount, jar, category, note, spent_on)
      values (r.user_id, p_expense, r.share,
              case when r.cat in ('rent', 'groceries', 'fuel', 'travel', 'utilities') then 'needs' else 'wants' end,
              case r.cat when 'food' then 'eat_out' when 'travel' then 'petrol' when 'fuel' then 'petrol'
                         when 'utilities' then 'bills' when 'stay' then 'other' else r.cat end,
              left(r.title, 120), r.spent_on)
      on conflict (user_id, split_expense_id) where split_expense_id is not null
      do update set amount = excluded.amount, note = excluded.note, spent_on = excluded.spent_on;
    else
      delete from expenses where user_id = r.user_id and split_expense_id = p_expense;
    end if;
  end loop;
end $$;
revoke execute on function public.split_share_sync(uuid) from public, anon, authenticated;

create function public.split_share_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'split_expenses' then
    perform public.split_share_sync(new.id);
  elsif tg_table_name = 'split_expense_shares' then
    perform public.split_share_sync(coalesce(new.expense_id, old.expense_id));
  elsif tg_op = 'DELETE' then
    -- Unlinked by hand: the share goes. When the account itself is deleted, the history stays.
    if old.source = 'split_expenses' and exists (select 1 from accounts where id = old.account_id) then
      delete from expenses where user_id = old.user_id and split_expense_id = old.source_id;
    end if;
  elsif new.source = 'split_expenses' then
    perform public.split_share_sync(new.source_id);
  end if;
  return null;
end $$;
revoke execute on function public.split_share_changed() from public, anon, authenticated;

create trigger split_share after update on public.split_expenses
  for each row execute function public.split_share_changed();
create trigger split_share after insert or update or delete on public.split_expense_shares
  for each row execute function public.split_share_changed();
create trigger split_share after insert or delete on public.account_links
  for each row execute function public.split_share_changed();

-- Every amount that moved one of my accounts, from its opening date on: + in, − out.
create or replace function public.account_movements() returns table (account_id uuid, moved_on date, amount numeric, ref uuid)
language sql stable security invoker set search_path = public as $$
  with m as (
    select l.account_id, x.spent_on as moved_on, -x.amount as amount, l.source_id as ref
      from account_links l join expenses x on x.id = l.source_id
     where l.source = 'expenses' and x.paid_with is null and x.tab_id is null
    union all
    select l.account_id, x.received_on, x.amount, l.source_id from account_links l join incomes x on x.id = l.source_id where l.source = 'incomes'
    union all
    select l.account_id, x.paid_on, case when d.type = 'lent' then x.amount else -x.amount end, l.source_id
      from account_links l join debt_payments x on x.id = l.source_id join debts d on d.id = x.debt_id where l.source = 'debt_payments'
    union all
    select l.account_id, x.paid_on, -coalesce(x.amount, 0), l.source_id
      from account_links l join investment_payments x on x.id = l.source_id where l.source = 'investment_payments'
    union all
    select l.account_id, x.paid_on, -x.amount, l.source_id from account_links l join tab_payments x on x.id = l.source_id where l.source = 'tab_payments'
    union all
    select l.account_id, x.paid_on, x.amount, l.source_id from account_links l join bpt_payments x on x.id = l.source_id
      join bpt_partners p on p.id = x.received_by and p.user_id = auth.uid() where l.source = 'bpt_payments'
    union all
    select l.account_id, x.paid_on, -x.amount, l.source_id
      from account_links l join bpt_expense_payments x on x.id = l.source_id
      join bpt_partners p on p.id = x.paid_by and p.user_id = auth.uid() where l.source = 'bpt_expense_payments'
    union all
    -- Split: what I paid for everyone, and what was settled with me.
    select l.account_id, x.spent_on, -x.amount, l.source_id
      from account_links l join split_expenses x on x.id = l.source_id
      join split_members p on p.id = x.paid_by and p.user_id = auth.uid() where l.source = 'split_expenses'
    union all
    select l.account_id, x.paid_on, case when p.id = x.to_member then x.amount else -x.amount end, l.source_id
      from account_links l join split_settlements x on x.id = l.source_id
      join split_members p on p.id in (x.from_member, x.to_member) and p.user_id = auth.uid()
     where l.source = 'split_settlements'
    union all
    select from_id, t.moved_on, -t.amount, t.id from account_moves t where from_id is not null
    union all
    select to_id, t.moved_on, t.amount, t.id from account_moves t where to_id is not null
  )
  select m.account_id, m.moved_on, m.amount, m.ref from m join accounts a on a.id = m.account_id
   where m.moved_on >= a.opened_on
$$;

create or replace function public.restore_rows(p_table text, p_rows jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  e    jsonb;
  cols text;
begin
  if p_table not in ('debts', 'debt_payments', 'investments', 'investment_payments', 'goals',
                     'credit_tabs', 'tab_payments', 'spend_events', 'expenses', 'incomes', 'recurring_bills',
                     'accounts', 'account_moves', 'account_links', 'assets',
                     'vehicles', 'odometer_readings', 'renewals', 'vehicle_links') then
    raise exception 'Not a backup section' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Not a backup' using errcode = '22023';
    end if;
    e := e || jsonb_build_object('user_id', auth.uid());
    if p_table = 'renewals' and e ->> 'project_id' is not null
       and not public.is_bpt_member((e ->> 'project_id')::uuid) then
      e := e || '{"project_id": null}';
    end if;
    if p_table = 'debts' and e ->> 'split_group_id' is not null
       and not public.is_group_member((e ->> 'split_group_id')::uuid) then
      e := e || '{"split_group_id": null}';
    end if;
    if p_table = 'expenses' and e ->> 'split_expense_id' is not null
       and not exists (select 1 from split_expenses s where s.id = (e ->> 'split_expense_id')::uuid) then
      e := e || '{"split_expense_id": null}';
    end if;
    if p_table = 'incomes' and e ->> 'bpt_project_id' is not null
       and not public.is_bpt_member((e ->> 'bpt_project_id')::uuid) then
      e := e || '{"bpt_project_id": null}';
    end if;
    if p_table = 'accounts' and e ->> 'project_id' is not null
       and not public.is_bpt_member((e ->> 'project_id')::uuid) then
      e := e || '{"project_id": null}';
    end if;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
      from pg_attribute a
     where a.attrelid = format('public.%I', p_table)::regclass
       and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and e ? a.attname;
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)',
                   p_table, cols) using e;
  end loop;
end $$;

