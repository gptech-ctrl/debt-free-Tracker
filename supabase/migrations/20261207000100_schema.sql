-- Debt-Free Tracker: enums and tables (spec §9.1, §9.3, §17).
-- Money columns are numeric(14,2). Every table has created_at / updated_at.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- enums
create type public.user_role   as enum ('user','admin');
create type public.debt_type   as enum ('loan','gold','card','chitty','paylater','lent','borrowed');
create type public.pay_freq    as enum ('monthly','quarterly','half','yearly','once');
create type public.invest_kind as enum ('sip','lumpsum','stocks','nps','ppf','epf','gold','rd','fd','postoffice','ssy','savings','term','health','lic','ulip','vehicle');
create type public.goal_cat    as enum ('travel','house','education','wedding','festival','birthday','emergency','vehicle','gadget','medical','renovation','gold','pilgrimage','child','parents','yearly','business','charity','pet','other');
create type public.split_mode  as enum ('equal','exact','percent','shares');
create type public.split_cat   as enum ('food','travel','stay','fuel','groceries','rent','utilities','shopping','fun','other');

-- ---------------------------------------------------------------- updated_at
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  full_name             text not null check (length(trim(full_name)) between 1 and 120),
  email                 text not null unique,
  phone                 text unique check (phone ~ '^[6-9][0-9]{9}$'),
  dob                   date not null,
  annual_income         numeric(14,2) check (annual_income >= 0),
  monthly_income        numeric(14,2) generated always as (round(coalesce(annual_income, 0) / 12)) stored,
  avatar_path           text,
  role                  public.user_role not null default 'user',
  lang                  text not null default 'en' check (lang in ('en','ml')),
  currency              text not null default 'INR'
                          check (currency in ('INR','AED','SAR','QAR','KWD','OMR','BHD','USD','GBP','EUR')),
  must_change_password  boolean not null default false,
  disabled              boolean not null default false,
  is_demo               boolean not null default false,
  install_prompt_seen   boolean not null default false,
  last_login_at         timestamptz,
  last_active_at        timestamptz,
  login_count           integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------- user_settings
create table public.user_settings (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  strategy         text not null default 'avalanche' check (strategy in ('avalanche','snowball')),
  extra_monthly    numeric(14,2) not null default 0 check (extra_monthly >= 0),
  last_savings_tab text,
  budget           jsonb not null default '{}'::jsonb,
  retirement       jsonb not null default '{}'::jsonb,
  npv              jsonb not null default '{}'::jsonb,
  reminders        jsonb not null default '{"push": false, "days_before": 1, "time": "08:00", "tz": "Asia/Kolkata"}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------- split groups
-- (Created before debts, which can reference a group through "Track in Debts".)
create table public.split_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 80),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  is_sample   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.split_members (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.split_groups (id) on delete cascade,
  -- null = a placeholder who hasn't joined (or whose account was deleted)
  user_id       uuid references public.profiles (id) on delete set null,
  display_name  text not null check (length(trim(display_name)) between 1 and 80),
  invite_email  text check (invite_email is null or invite_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  invite_phone  text check (invite_phone is null or invite_phone ~ '^[6-9][0-9]{9}$'),
  role          text not null default 'member' check (role in ('owner','member')),
  joined_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (group_id, user_id)
);
create index split_members_user_idx on public.split_members (user_id);
create index split_members_invite_email_idx on public.split_members (lower(invite_email)) where user_id is null;
create index split_members_invite_phone_idx on public.split_members (invite_phone) where user_id is null;

create table public.split_expenses (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.split_groups (id) on delete cascade,
  title       text not null check (length(trim(title)) between 1 and 120),
  amount      numeric(14,2) not null check (amount > 0),
  paid_by     uuid not null references public.split_members (id) on delete restrict,
  spent_on    date not null default current_date,
  category    public.split_cat not null default 'other',
  mode        public.split_mode not null default 'equal',
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index split_expenses_group_idx on public.split_expenses (group_id);

create table public.split_expense_shares (
  expense_id    uuid not null references public.split_expenses (id) on delete cascade,
  member_id     uuid not null references public.split_members (id) on delete restrict,
  value         numeric(14,2) not null check (value >= 0),
  share_amount  numeric(14,2) not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (expense_id, member_id)
);
create index split_expense_shares_member_idx on public.split_expense_shares (member_id);

create table public.split_settlements (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.split_groups (id) on delete cascade,
  from_member  uuid not null references public.split_members (id) on delete restrict,
  to_member    uuid not null references public.split_members (id) on delete restrict,
  amount       numeric(14,2) not null check (amount > 0),
  paid_on      date not null default current_date,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (from_member <> to_member)
);
create index split_settlements_group_idx on public.split_settlements (group_id);

-- ---------------------------------------------------------------- debts
create table public.debts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  type             public.debt_type not null,
  sub_type         text,
  name             text not null check (length(trim(name)) between 1 and 120),
  lender           text,
  balance          numeric(14,2) not null check (balance >= 0),
  original_amount  numeric(14,2) check (original_amount >= 0),
  interest_rate    numeric(5,2) not null default 0 check (interest_rate between 0 and 60),
  emi              numeric(14,2) check (emi >= 0),
  tenure_months    integer check (tenure_months >= 0),
  due_day          smallint check (due_day between 1 and 31),
  monthly_interest numeric(14,2) check (monthly_interest >= 0),
  renewal_date     date,
  credit_limit     numeric(14,2) check (credit_limit >= 0),
  min_due          numeric(14,2) check (min_due >= 0),
  instalment       numeric(14,2) check (instalment >= 0),
  total_months     integer check (total_months >= 0),
  months_paid      integer check (months_paid >= 0),
  chitty_value     numeric(14,2) check (chitty_value >= 0),
  prize_taken      boolean,
  due_date         date,
  notes            text,
  closed           boolean not null default false,
  closed_at        timestamptz,
  is_sample        boolean not null default false,
  split_group_id   uuid references public.split_groups (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index debts_user_idx on public.debts (user_id);

create table public.debt_payments (
  id              uuid primary key default gen_random_uuid(),
  debt_id         uuid not null references public.debts (id) on delete cascade,
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  paid_on         date not null,
  amount          numeric(14,2) not null check (amount > 0),
  interest_part   numeric(14,2),
  principal_part  numeric(14,2),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index debt_payments_debt_idx on public.debt_payments (debt_id, paid_on);
create index debt_payments_user_idx on public.debt_payments (user_id);

-- ---------------------------------------------------------------- investments
create table public.investments (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind              public.invest_kind not null,
  name              text not null check (length(trim(name)) between 1 and 120),
  provider          text,
  amount            numeric(14,2) not null check (amount >= 0),
  freq              public.pay_freq not null,
  start_date        date not null,
  tenure_years      integer check (tenure_years >= 0),
  tenure_months     integer check (tenure_months between 0 and 11),
  expected_return   numeric(5,2) check (expected_return between -50 and 100),
  cover_amount      numeric(14,2) check (cover_amount >= 0),
  maturity_benefit  numeric(14,2) check (maturity_benefit >= 0),
  current_value     numeric(14,2) check (current_value >= 0),
  for_retirement    boolean not null default false,
  notes             text,
  track_from        date not null default date_trunc('month', now())::date,
  stopped           boolean not null default false,
  stopped_on        date,
  is_sample         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index investments_user_idx on public.investments (user_id);

create table public.investment_payments (
  id             uuid primary key default gen_random_uuid(),
  investment_id  uuid not null references public.investments (id) on delete cascade,
  user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  due_date       date not null,
  paid_on        date not null default current_date,
  amount         numeric(14,2),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (investment_id, due_date)
);
create index investment_payments_user_idx on public.investment_payments (user_id);

-- ---------------------------------------------------------------- goals
create table public.goals (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name             text not null check (length(trim(name)) between 1 and 120),
  category         public.goal_cat not null default 'other',
  monthly_amount   numeric(14,2) not null check (monthly_amount >= 0),
  target_amount    numeric(14,2) not null check (target_amount > 0),
  start_month      date not null check (extract(day from start_month) = 1),
  already_saved    numeric(14,2) not null default 0 check (already_saved >= 0),
  need_by_month    date check (need_by_month is null or extract(day from need_by_month) = 1),
  savings_account  boolean not null default true,
  achieved         boolean not null default false,
  is_sample        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index goals_user_idx on public.goals (user_id);

-- ---------------------------------------------------------------- auth support
-- Recovery codes: hashed; only the verify-recovery-code Edge Function (service role) touches this.
create table public.recovery_codes (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  code_hash   text not null,
  salt        text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.admin_allowlist (
  email       text primary key check (email = lower(email)),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Fixed-window rate limits for RPCs and Edge Functions (§18). Service/definer access only.
create table public.rate_limits (
  bucket        text not null,
  key           text not null,
  window_start  timestamptz not null default now(),
  hits          integer not null default 0,
  primary key (bucket, key)
);

-- ---------------------------------------------------------------- config
create table public.app_config (
  key         text primary key check (key in ('features','announcement','billing')),
  value       jsonb not null,
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- analytics
create table public.login_events (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  app         text not null check (app in ('user','admin')),
  at          timestamptz not null default now(),
  user_agent  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index login_events_at_idx on public.login_events (at);
create index login_events_user_idx on public.login_events (user_id);

create table public.usage_daily (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  screen      text not null,
  day         date not null,
  count       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, screen, day)
);

-- ---------------------------------------------------------------- reminders
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.notifications_log (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null,
  ref_type    text not null,
  ref_id      uuid not null,
  due_date    date not null,
  sent_at     timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, kind, ref_type, ref_id, due_date)
);

-- ---------------------------------------------------------------- admin
create table public.admin_audit (
  id           bigserial primary key,
  admin_id     uuid references public.profiles (id) on delete set null,
  action       text not null,
  target_user  uuid,
  details      jsonb not null default '{}'::jsonb,
  at           timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index admin_audit_target_idx on public.admin_audit (target_user, at desc);

-- ---------------------------------------------------------------- billing (off in v1, §17)
create table public.plans (
  id          text primary key,
  name        text not null,
  price_inr   numeric(14,2) not null check (price_inr >= 0),
  interval    text not null check (interval in ('month','year')),
  features    jsonb not null default '[]'::jsonb,
  active      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references public.profiles (id) on delete cascade,
  plan_id                   text not null references public.plans (id),
  status                    text not null check (status in ('active','past_due','cancelled','trialing')),
  provider                  text not null default 'razorpay' check (provider = 'razorpay'),
  provider_subscription_id  text unique,
  current_period_end        timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index subscriptions_user_idx on public.subscriptions (user_id);

-- ---------------------------------------------------------------- updated_at triggers
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and tb.table_type = 'BASE TABLE'
  loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;
