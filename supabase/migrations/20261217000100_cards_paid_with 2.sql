-- Credit cards and "paid from" on spends (Dec 2026).
--   debts.statement_day: day of the month the card's statement is generated (1–31; a 31 means
--     the month's last day in shorter months). The app asks for that month's bill the day after.
--   debts.last_bill_on: statement date of the last bill the user entered, so it asks once a cycle.
--   expenses.paid_with: the credit card a spend was paid with; null = savings / bank. A card spend
--     never changes the card's balance (the monthly bill does), so nothing is counted twice.

alter table public.debts
  add column statement_day smallint check (statement_day between 1 and 31),
  add column last_bill_on date check (last_bill_on between date '2000-01-01' and today_ist() + 1);

alter table public.expenses
  add column paid_with uuid references public.debts (id) on delete set null;
create index expenses_paid_with_idx on public.expenses (paid_with) where paid_with is not null;

-- True when the debt is one of the signed-in user's credit cards.
create function public.owns_card(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from debts where id = d and type = 'card' and user_id = auth.uid());
$$;
revoke execute on function public.owns_card(uuid) from public, anon;
grant execute on function public.owns_card(uuid) to authenticated;

drop policy expenses_insert on public.expenses;
drop policy expenses_update on public.expenses;
create policy expenses_insert on public.expenses for insert to authenticated
  with check (user_id = (select auth.uid()) and (paid_with is null or public.owns_card(paid_with)));
create policy expenses_update on public.expenses for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (paid_with is null or public.owns_card(paid_with)));
