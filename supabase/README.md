# Supabase backend

Schema, security and server logic for Debt-Free Tracker (spec §9, §10, §12, §16, §17).

## Migrations

| File                                               | Contents                                                                                                                                                                                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261207000100_schema.sql`                        | Enums and every table in §9.3 (money as `numeric(14,2)`, `created_at`/`updated_at` everywhere), billing tables (§17), `rate_limits`                                                                                                                                                     |
| `20261207000200_helpers.sql`                       | `is_admin()`, `is_group_member()`, rate limiter, and SQL ports of core maths used by admin RPCs (`due_on`, `debt_base_min`, `debt_is_overdue`, `investment_value`)                                                                                                                      |
| `20261207000300_triggers.sql`                      | `handle_new_user` (profile + settings + admin allowlist + invite linking), protected profile columns, last-admin rule, split-group consistency, owner hand-over on account deletion                                                                                                     |
| `20261207000400_rls.sql`                           | RLS on every table, `member_profiles` view, grants                                                                                                                                                                                                                                      |
| `20261207000500_rpc.sql`                           | `email_for_identifier`, `phone_available`, `log_login`, `log_screen`, `clear_must_change`, `export_my_data`, `admin_dashboard`, `admin_users`, `admin_user_detail`                                                                                                                      |
| `20261207000600_seed_config.sql`                   | Admin allowlist, feature flags, announcement, billing off, Realtime publication, `avatars` bucket and policies                                                                                                                                                                          |
| `20261207000700_auth_support.sql`                  | Rate limiter grant for the old recovery-code function (function and table since removed)                                                                                                                                                                                                |
| `20261207000800_admin_support.sql`                 | Admin app support                                                                                                                                                                                                                                                                       |
| `20261207000900_reminders.sql`                     | Reminder support and the `send-reminders` `pg_cron` job (every 30 minutes)                                                                                                                                                                                                              |
| `20261214000100_security_hardening.sql`            | Security fixes: owner-promotion trigger order, invite linking by email only (rate-limited), admin role only after email confirmation, password-checked mobile sign-in, must-change-password enforced, session revoke, push endpoint allow-list, no listing of other users' avatar files |
| `20261214000200_input_limits.sql`                  | Server-side length and size limits on free-text fields and settings blobs; avatar path must be the user's own                                                                                                                                                                           |
| `20261216000100_salary_jars.sql`                   | New accounts start on the 50 / 30 / 20 salary jars                                                                                                                                                                                                                                      |
| `20261216000200_spending_habits.sql`               | Daily spending log (`expenses`), Money Date ticks, expenses in the data export                                                                                                                                                                                                          |
| `20261216000300_remove_recovery_codes.sql`         | Drops recovery codes and their switch                                                                                                                                                                                                                                                   |
| `20261216000400_admin_users_paged.sql`             | Admin users list, paged                                                                                                                                                                                                                                                                 |
| `20261217000100_cards_paid_with.sql`               | Card statement day and "Paid from" on spends                                                                                                                                                                                                                                            |
| `20261218000100_business_tracker.sql`              | Business tracker: projects, partners and money records                                                                                                                                                                                                                                  |
| `20261218000200_business_product_spec.sql`         | Product specification                                                                                                                                                                                                                                                                   |
| `20261218000300_business_phone_invites.sql`        | Business partners invited by mobile number                                                                                                                                                                                                                                              |
| `20261218000400_invite_email_any_case.sql`         | Email invites ignore capitals (business and split)                                                                                                                                                                                                                                      |
| `20261218000500_delete_group_with_expenses.sql`    | A Split group with expenses can be deleted                                                                                                                                                                                                                                              |
| `20261220000100_v2_tabs_bills.sql`                 | Shop tabs, bills paid later or in parts, bell inbox                                                                                                                                                                                                                                     |
| `20261221000100_your_data.sql`                     | Erase all data, restore from a backup                                                                                                                                                                                                                                                   |
| `20261222000100_events.sql`                        | Events (label personal spends)                                                                                                                                                                                                                                                          |
| `20261223000100_undo_spend.sql`                    | Undo of a deleted spend                                                                                                                                                                                                                                                                 |
| `20261224000100_offline_sync_personal.sql`         | Offline sync: debt payments in one step, undo of deletes                                                                                                                                                                                                                                |
| `20261224000200_offline_sync_shared.sql`           | Offline sync: Split and Business saves in one step each                                                                                                                                                                                                                                 |
| `20261225000100_form_parity.sql`                   | Every payment can be edited                                                                                                                                                                                                                                                             |
| `20261226000100_cards_others.sql`                  | Debit cards; a description for Others                                                                                                                                                                                                                                                   |
| `20261226000200_recurring_bills.sql`               | Rent and utility bills (own or a project's)                                                                                                                                                                                                                                             |
| `20261227000100_bill_links.sql`                    | Own bills linked to an event or shop tab                                                                                                                                                                                                                                                |
| `20261228000100_bpt_statements.sql`                | GST switch per project, order and GST on an expense, two categories, partner capital and drawings                                                                                                                                                                                       |
| `20261228000200_copy_project_gst.sql`              | A copied project keeps the GST switch                                                                                                                                                                                                                                                   |
| `20261229000200_delete_cleanup_payment_limits.sql` | Receipt files queued for removal (`file_trash`), solo projects go with a deleted account, debt payment limits                                                                                                                                                                           |
| `20261229000300_more_screens.sql`                  | More screens counted in usage logging                                                                                                                                                                                                                                                   |

## Tests

```bash
pnpm db:test     # apply all migrations to a throwaway Postgres 16 and run supabase/tests
pnpm db:types    # same, then regenerate packages/api/src/database.types.ts
```

`supabase/tests/00_supabase_shim.sql` stands in for Supabase's `auth`/`storage` schemas and
roles so the migrations run on plain Postgres. Each `*.test.sql` file runs in its own
transaction and is rolled back. CI runs both commands and fails if the generated types
are out of date.

## Deploying to a Supabase project

1. Create the project in `ap-south-1` and follow §20.1 of the spec (email codes, custom SMTP,
   Turnstile, `pg_cron` + `pg_net`; `docs/HANDOFF.md` records what is set on the live project).
2. `supabase link --project-ref <ref>` then `supabase db push`. Run `pnpm functions:copy-core`
   and `supabase functions deploy` for `send-reminders`, `delete-account` and
   `admin-user-action`.
3. Sign up with the first admin email: it is promoted automatically.
4. Optionally switch type generation to `supabase gen types typescript --linked`
   (the output has the same shape).

## Decisions worth knowing

- **Admins read, never write, user data through RLS.** Admin changes (role, disable, temp
  password, delete) go through the `admin-user-action` Edge Function (Phase 10) with the
  service role. A trigger keeps at least one active admin in every case, including deletes.
- **Split invites link automatically by email only** (capitals ignored, rate-limited): when a
  member is added with an email that already has an account, and when a new account signs up
  with an invited email. A mobile number on a Split member never links. Clients can only add
  placeholders; they can't set `user_id` or `role` on a member.
- **Business invites** link by email in the same two cases. A mobile number links only an account
  that already has it when the partner is added, never a later sign-up (numbers aren't verified).
- **Deleting an account** cascades the user's own data; their split memberships become
  named placeholders so group balances still add up, and group ownership passes to the
  earliest joined member. Business projects that nobody else has joined are deleted too.
- **Receipt files**: SQL can't delete from storage, so deleting an expense or project queues
  the path in `file_trash`; `delete-account` and `send-reminders` remove the files.
- **Mobile sign-in** goes through `email_for_phone_login(phone, password)`, which checks the
  password in the database and returns the email only when it is right (30/10 min per IP,
  10/10 min per number). The original `email_for_identifier` is dropped by
  `20261214000100_security_hardening.sql`.
- **Forgot password by mobile** uses `email_for_reset(phone)`. It still returns the email for a
  known number (the reset screen needs it), so it is held to 10/hour per IP, 5/hour per number
  and 300/hour overall. To close this fully, send the reset code from the server instead.
- **Admin dashboard maths** that has to run in SQL (overdue, EMI burden, investment value)
  is ported from `packages/core` and checked against core's results in
  `tests/40_admin_and_calcs.test.sql`. Change both together.
- **Reminder cron**: `20261207000900_reminders.sql` schedules `send-reminders` every 30 minutes
  where `pg_cron` and `pg_net` are installed (it skips otherwise). The job reads two Vault
  secrets, `project_url` and `cron_secret` (same value as the function's `CRON_SECRET`), created
  once by hand. The repo can't show whether the job is running on a live project: check
  Database → Cron.

## Speed review (Dec 2026)

- `20261216000400_admin_users_paged.sql`: `admin_users` takes `p_limit` / `p_offset`
  (default 20 / 0) and returns `match_count`. Run `db push` before deploying the admin app.
- Edge Functions give up on a database call after 15 s and on a push service after 10 s.

## Credit cards and Paid from (Dec 2026)

- `20261217000100_cards_paid_with.sql`: `debts.statement_day` (1–31) and `debts.last_bill_on`;
  `expenses.paid_with` references the user's own card (`owns_card()` in the insert and update
  policies, `on delete set null`). Tests in `tests/90_cards.test.sql`.
- After `db push`, redeploy `send-reminders` (run `functions:copy-core` first) for the
  statement reminder.

## Phase 4: auth

- **Password reset** is by the emailed 6-digit code only. Recovery codes were removed
  (migration `20261216000300_remove_recovery_codes.sql` drops their table and switch).
- **Turnstile:** `[auth.captcha]` is off locally. In production, set the secret in Auth
  settings and `VITE_TURNSTILE_SITE_KEY` in both apps. With no site key, the forms send no
  token.
- **Sign-up:** the `phone_taken` check runs before `signUp` through `phone_available`. An
  existing email is detected from the empty `identities` list Supabase returns.
