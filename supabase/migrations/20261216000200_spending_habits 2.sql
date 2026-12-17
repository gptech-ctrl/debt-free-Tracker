-- Spending and habits (16 Dec 2026).
--   expenses: the daily spending log (amount, jar, category, date). Personal data: the owner
--     reads and writes their own rows; admins may read, like debts and goals.
--   user_settings.habits: Money Date checklist ticks per month (small jsonb).
--   "Your data" export now includes expenses.

create table public.expenses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  amount      numeric(14,2) not null check (amount > 0 and amount <= 1000000000),
  jar         text not null check (jar in ('needs', 'wants', 'savings')),
  category    text not null check (category ~ '^([a-z_]{1,20}|fund:[A-Za-z0-9-]{1,40})$'),
  note        text check (note is null or char_length(note) <= 120),
  spent_on    date not null default today_ist()
                check (spent_on between date '2000-01-01' and today_ist() + 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index expenses_user_day_idx on public.expenses (user_id, spent_on);
create trigger set_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

alter table public.expenses enable row level security;
create policy expenses_select on public.expenses for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy expenses_update on public.expenses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy expenses_delete on public.expenses for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.expenses from anon;
revoke truncate, references, trigger on public.expenses from authenticated;
-- send-reminders works out "safe to spend today" for the morning reminder.
grant select on public.expenses to service_role;

alter table public.user_settings
  add column habits jsonb not null default '{}'::jsonb,
  add constraint user_settings_habits_limit check (
    jsonb_typeof(habits) = 'object' and octet_length(habits::text) <= 8192
  );

create or replace function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'role' - 'disabled' - 'is_demo' from profiles p where id = uid),
    'settings', (select to_jsonb(s) from user_settings s where user_id = uid),
    'debts', coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at) from debts d where user_id = uid), '[]'),
    'debt_payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_on) from debt_payments x where user_id = uid), '[]'),
    'investments', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from investments i where user_id = uid), '[]'),
    'investment_payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.due_date) from investment_payments x where user_id = uid), '[]'),
    'goals', coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at) from goals g where user_id = uid), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.spent_on, e.created_at) from expenses e where user_id = uid), '[]'),
    'split_groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group', to_jsonb(g),
        'members', (select jsonb_agg(to_jsonb(m)) from split_members m where m.group_id = g.id),
        'expenses', (select jsonb_agg(to_jsonb(e) || jsonb_build_object('shares',
                        (select jsonb_agg(to_jsonb(s)) from split_expense_shares s where s.expense_id = e.id)))
                     from split_expenses e where e.group_id = g.id),
        'settlements', (select jsonb_agg(to_jsonb(s)) from split_settlements s where s.group_id = g.id)))
      from split_groups g where exists (select 1 from split_members m where m.group_id = g.id and m.user_id = uid)), '[]')
  );
end $$;
