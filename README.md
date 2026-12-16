# Debt-Free Tracker

Two PWAs (user + admin) on Supabase. Full spec: [`docs/BUILD_SPEC.md`](docs/BUILD_SPEC.md). Handoff: [`docs/HANDOFF.md`](docs/HANDOFF.md).
UI/copy source of truth: [`reference/`](reference/). Branding: [`app.config.ts`](app.config.ts).

## Setup

```bash
pnpm install
cp .env.example .env
pnpm dev          # user on :5173, admin on :5174
```

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e
pnpm db:test      # needs Postgres 15+ binaries (initdb, pg_ctl, psql)
```

## Layout

- `apps/user`, `apps/admin` — Vite + React PWAs
- `packages/core` — pure TS calculations (no deps; copied into Edge Functions by `scripts/copy-core-to-functions.mjs`)
- `packages/ui` — tokens + shared components
- `packages/i18n` — en/ml strings + `t()`
- `packages/api` — Supabase client + typed queries
- `supabase/` — migrations, Edge Functions, seed

## Browser demo (no backend)

`pnpm demo:build` builds both apps into `apps/user/dist-demo/` (admin under `admin/`). Supabase is served by an in-browser fake (`apps/user/e2e/fake-supabase.ts`, the same one the end-to-end tests use) and data is kept in the browser. Serve the folder with any static server, for example `npx serve apps/user/dist-demo`. Demo accounts: `asha@demo.in` and `admin@demo.in`, password `Demo@2026`; emailed codes appear in the DEMO panel (sign-up code 123456).

## Deploy

**Supabase**

1. `supabase link --project-ref <ref>`, then `supabase db push` to apply the migrations.
2. Auth: add the user and admin app URLs to the redirect allow-list. If you use Turnstile, set its secret in Auth settings.
3. Copy the shared code, then deploy the functions:
   `node scripts/copy-core-to-functions.mjs && supabase functions deploy`
   This deploys `admin-user-action`, `delete-account` and `send-reminders`. `config.toml` turns off the gateway JWT check for `send-reminders` (the cron sends `x-cron-secret`); it checks its own credentials. If an older `verify-recovery-code` function was deployed before, remove it with `supabase functions delete verify-recovery-code`.
4. Function secrets (`supabase secrets set ...`):
   - `USER_APP_URL`
   - `CRON_SECRET` (any long random string)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` address). Generate the keys with `npx web-push generate-vapid-keys`.
   - `ALLOW_DEMO=true` only on staging.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically.
5. Reminder cron: enable `pg_cron` and `pg_net`, add Vault secrets `project_url` and `cron_secret` (same value as `CRON_SECRET`), then re-run the reminders migration's schedule block (or `supabase db push`). It runs every 30 minutes.
6. First admin (kept out of the repo): in the SQL editor run `insert into public.admin_allowlist (email) values ('you@example.com');` with your email in lower case, then sign up with it. If you already have an account: `update profiles set role = 'admin' where email = 'you@example.com';`

**Vercel** — two projects, root directories `apps/user` and `apps/admin`. Each has a `vercel.json` with the SPA rewrite and security headers (CSP allows `*.supabase.co` and Cloudflare Turnstile).

**GitHub Pages (free, no domain needed)** — `.github/workflows/pages.yml` builds both apps into one static site at `https://<user>.github.io/<repo>/` (admin at `.../admin/`). See [docs/GITHUB_PAGES.md](docs/GITHUB_PAGES.md) for the one-time setup.

**Free money tools and reel links** — `#/tools/...` pages work without an account and take their numbers from the link. See [docs/REEL_LINKS.md](docs/REEL_LINKS.md).

**Learn** — `#/learn/...` (no account): Module 1 (10 money rules), Module 2 (safety net) and a 60-second quiz with a shareable score card.

**Spending and habits** (signed in) — Spending (`/spend`): log an expense in two taps; salary jars (Needs / Wants / Savings) fill up over the salary cycle; "safe to spend today" = what's left in Needs and Wants after EMIs, card minimums and funds, split over the days until the next salary. Funds keep a set amount aside each month (for example petrol). Home shows the safe-to-spend card, a progress card (payments, salary-day streak, debt-free date) with a share image that hides amounts unless you choose, and a banner on salary day. Money Date (`/money-date`): a six-step monthly checklist. Reminders add a salary-day nudge, a morning safe-to-spend message (sent at your reminder time) and a Money Date reminder.

Environment variables (both apps unless noted):

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `VITE_TURNSTILE_SITE_KEY` (optional)
- `VITE_USER_APP_URL`, `VITE_ADMIN_APP_URL`
- `VITE_VAPID_PUBLIC_KEY` (user app)
- `VITE_ALLOW_DEMO` (admin app, staging only)

If Supabase is on a custom domain, add it to `connect-src` and `img-src` in both `vercel.json` files.

## Build status (§19)

- [x] Phase 0 — repo and tooling
- [x] Phase 1 — `packages/core` (91 unit tests incl. all §21 reference values)
- [x] Phase 2 — Supabase migrations, RLS, triggers, RPCs (179 SQL assertions), DB types + mappers in `packages/api`
- [x] Phase 3 — Design system (`packages/ui`)
- [x] Phase 4 — Auth in the user app: sign up with an email code, sign in by email or mobile, forgot password, must-change, Turnstile, feature-flagged sign-up
- [x] Phase 5 — Debts: list, add/edit, payments with undo, detail, payoff plan, breakdown, credit cards
- [x] Phase 6 — Home (announcement, sample data, hero, chart, stat tiles, next payment, dues, investment dues, monthly summary) and Calendar
- [x] Phase 7 — Savings: investments with tracked dues, goals with timeline, retirement planner, compare (NPV), budget rules
- [x] Phase 8 — Split: shared groups, invites, realtime, expenses with split modes, settle up, Track in Debts
- [x] Phase 9 — Drawer pages: profile with avatar, change password, language, currency, EMI, prepayment, your data, delete account
- [x] Phase 10 — Admin app: access check, dashboard, users, user detail with audit, feature controls, announcement, staging demo data
- [x] Phase 11 — Reminders: web push subscription, send-reminders with pg_cron, .ics export
- [x] Phase 12 — PWA: manifests, service workers, install prompt UX, offline read (IndexedDB), offline banner, update toast
- [x] Phase 13 — Hardening: axe accessibility audit, i18n key completeness test, screen analytics, Vercel security headers (CSP, frame, referrer), deploy notes
