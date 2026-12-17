# Supabase backend

Schema, security and server logic for Debt-Free Tracker (spec §9, §10, §12, §16, §17).

## Migrations

| File                                    | Contents                                                                                                                                                                                                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261207000100_schema.sql`             | Enums and every table in §9.3 (money as `numeric(14,2)`, `created_at`/`updated_at` everywhere), billing tables (§17), `rate_limits`                                                                                                                                                     |
| `20261207000200_helpers.sql`            | `is_admin()`, `is_group_member()`, rate limiter, and SQL ports of core maths used by admin RPCs (`due_on`, `debt_base_min`, `debt_is_overdue`, `investment_value`)                                                                                                                      |
| `20261207000300_triggers.sql`           | `handle_new_user` (profile + settings + admin allowlist + invite linking), protected profile columns, last-admin rule, split-group consistency, owner hand-over on account deletion                                                                                                     |
| `20261207000400_rls.sql`                | RLS on every table, `member_profiles` view, grants                                                                                                                                                                                                                                      |
| `20261207000500_rpc.sql`                | `email_for_identifier`, `phone_available`, `log_login`, `log_screen`, `clear_must_change`, `export_my_data`, `admin_dashboard`, `admin_users`, `admin_user_detail`                                                                                                                      |
| `20261207000600_seed_config.sql`        | Admin allowlist, feature flags, announcement, billing off, Realtime publication, `avatars` bucket and policies                                                                                                                                                                          |
| `20261214000100_security_hardening.sql` | Security fixes: owner-promotion trigger order, invite linking by email only (rate-limited), admin role only after email confirmation, password-checked mobile sign-in, must-change-password enforced, session revoke, push endpoint allow-list, no listing of other users' avatar files |
| `20261214000200_input_limits.sql`       | Server-side length and size limits on free-text fields and settings blobs; avatar path must be the user's own                                                                                                                                                                           |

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

1. Create the project in `ap-south-1` and follow §20.1 of the spec (email codes, Resend SMTP,
   Turnstile, `pg_cron` + `pg_net`).
2. `supabase link --project-ref <ref>` then `supabase db push`.
3. Sign up with the first admin email: it is promoted automatically.
4. Optionally switch type generation to `supabase gen types typescript --linked`
   (the output has the same shape).

## Decisions worth knowing

- **Admins read, never write, user data through RLS.** Admin changes (role, disable, temp
  password, delete) go through the `admin-user-action` Edge Function (Phase 10) with the
  service role. A trigger keeps at least one active admin in every case, including deletes.
- **Split invites link automatically**: when a member is added with an email/phone that
  already has an account, and when a new account signs up with an invited email/phone.
  Clients can only add placeholders; they can't set `user_id` or `role` on a member.
- **Deleting an account** cascades the user's own data; their split memberships become
  named placeholders so group balances still add up, and group ownership passes to the
  earliest joined member.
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
- Not yet scheduled: the `send-reminders` `pg_cron` job (Phase 11) and demo users (Phase 10).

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
