-- Server-side input limits (security audit, 14 Dec 2026).
-- The forms limit lengths, but anyone signed in can call the API directly, so the
-- database has to enforce them too. Without these a user could store megabytes in a
-- notes field or settings blob.
--
-- NOT VALID: enforced on every new insert and update, without failing the migration on
-- an existing row that is already over (none are expected).

alter table public.debts
  add constraint debts_text_limits check (
    coalesce(char_length(lender), 0) <= 120
    and coalesce(char_length(sub_type), 0) <= 40
    and coalesce(char_length(notes), 0) <= 1000
  ) not valid;

alter table public.investments
  add constraint investments_text_limits check (
    coalesce(char_length(provider), 0) <= 120
    and coalesce(char_length(notes), 0) <= 1000
  ) not valid;

-- The app only ever stores "{user id}/avatar.jpg"; anything else could point a profile
-- at someone else's file.
alter table public.profiles
  add constraint profiles_avatar_own check (
    avatar_path is null or avatar_path = id::text || '/avatar.jpg'
  ) not valid;

alter table public.user_settings
  add constraint user_settings_size_limits check (
    coalesce(char_length(last_savings_tab), 0) <= 20
    and octet_length(coalesce(budget, '{}'::jsonb)::text) <= 32768
    and octet_length(coalesce(retirement, '{}'::jsonb)::text) <= 32768
    and octet_length(coalesce(npv, '{}'::jsonb)::text) <= 32768
    and octet_length(coalesce(reminders, '{}'::jsonb)::text) <= 32768
  ) not valid;

alter table public.push_subscriptions
  add constraint push_subscriptions_text_limits check (
    char_length(endpoint) <= 1000
    and char_length(p256dh) <= 200
    and char_length(auth) <= 100
    and coalesce(char_length(user_agent), 0) <= 400
  ) not valid;
