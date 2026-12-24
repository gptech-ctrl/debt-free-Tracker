# Debt-Free Tracker: complete handoff

Last updated **28 Dec 2026**. The app is version 2.0 (shop tabs, business bills paid later or
in parts, the bell inbox with evening and month-end reminders, business reports) **plus the
F · Midnight Minimal redesign** (§17): navy and lime look, a bottom bar (Home, Spend, Debts,
Business, **Split** from 22 Dec, More), a More page in place of the side menu, and Home in blocks (four from 26 Dec). The redesign
was built on branch `redesign-f` on 20–21 Dec, passed every check in §7, and the owner applied it
to the repos with the update packages on 21 Dec (§15). It is **live** at
**https://gptech-ctrl.github.io/debt-free-Tracker/** once the public repo's Pages deploy has run.
The redesign changed nothing in Supabase (no migrations, no function changes).

**In progress (26 Dec): Cards, Others, Home, Spending, + menu, and Rent & bills.** Built and tested on
branch `claude/cards-home-sprint`, on top of offline sync and Add/Edit parity (below), so **one update
brings all of it**. Spec `docs/superpowers/specs/2026-12-26-cards-home-sprint-design.md`, plan
`docs/superpowers/plans/2026-12-26-cards-home-sprint.md`, history §10 "26 Dec".

**Added after the first package (26 Dec), app only, no database change:** a card turns over on tap
for its buttons (Details opens the old sheet); known banks (HDFC, ICICI, Axis, SBI, Yes) get their
own card shade, without bank artwork; Monthly expenditure has Month / Quarter / 6 months / Year
(Year loads 12 months when picked); `fetchSpends` reads in pages of 1000; our own dropdown arrow;
no step arrows on amount boxes; stronger bottom-bar labels in light mode.

### Release order for this update

**Review batches 2–4 and GST (23 Dec): database, then both functions, then the site.** Two new
migrations (`20261229000200_delete_cleanup_payment_limits`, `20261229000300_more_screens`).
`npx supabase@2 db push --linked`, `node scripts/copy-core-to-functions.mjs`, deploy
`send-reminders` and `delete-account` to `wphfrmrqoejwsitbgcfy`, then commit and push. CI now runs
before the site is published.

**New Home and review fixes (23 Dec): database, then reminders, then the site.** A new Home screen
with a `/due` page, review items 1–6 and 8, and one new migration (`20261228000200_copy_project_gst`).
`npx supabase@2 db push --linked`, `node scripts/copy-core-to-functions.mjs`,
`npx supabase@2 functions deploy send-reminders --project-ref wphfrmrqoejwsitbgcfy`, then commit and
push. `db push` also applies any earlier migration below that is not live yet.

**28 Dec GST and capital (stage 3): database first, then the site.** One new migration,
`20261228000100_bpt_statements` (GST switch, order and GST on an expense, Commission and Platform
fees, partner capital and drawings). `npx supabase@2 db push --linked`, then commit and push. If the
27 Dec fixes below are not live yet, do their reminder steps too; `db push` applies both migrations.

**27 Dec reports (stage 2): site only, no database change.** Business → Reports, and a new Reports tab
inside each project: Project P&L, order-wise P&L, cash flow, money owed to you, money you owe and
expense categories, with PDF, Excel and CSV. Copy the files (§15), commit and push. If the 27 Dec
fixes below are not live yet, do their database and reminder steps first: one push carries both.

27 Dec fixes: iPhone photo upload, the Home graph starts on Month in one dropdown, unpaid rent and
bills count in the graph and in Safe to spend, and a bill can be linked to an event or shop tab.
**One database change** (`20261227000100_bill_links`), so keep this order:

1. **Database first.** Copy the files from the package (§15). Do **not** push the site yet. Then
   `npx supabase@2 db push --linked`.
2. **Reminders.** `node scripts/copy-core-to-functions.mjs`, then
   `npx supabase@2 functions deploy send-reminders --project-ref wphfrmrqoejwsitbgcfy`.
3. **Site.** Commit and push in GitHub Desktop.

### Earlier release notes


**The wrong order breaks saving and reminders. Do the three steps in this order:**

1. **Database first.** Copy the files from the package (§15). Do **not** push the site yet. Then:

   ```bash
   npx supabase@2 migration list --linked
   npx supabase@2 db push --linked
   ```

   `db push` applies, in order, every migration production lacks. Expected:

   | Migration | From |
   |---|---|
   | `20261223000100_undo_spend` | 23 Dec; only if production lacks it |
   | `20261224000100_offline_sync_personal` | offline sync, 24 Dec |
   | `20261224000200_offline_sync_shared` | offline sync, 24 Dec |
   | `20261225000100_form_parity` | Add/Edit parity, 25 Dec |
   | `20261226000100_cards_others` | **new in this sprint** |
   | `20261226000200_recurring_bills` | **new in this sprint** |

   The last state confirmed on production is `20261216000300` (16 Dec, §9). If `migration list` shows
   any other migration missing, the same `db push` applies it too:
   `20261216000400_admin_users_paged`, `20261217000100_cards_paid_with`,
   `20261218000100_business_tracker`, `20261218000200_business_product_spec`,
   `20261218000300_business_phone_invites`, `20261218000400_invite_email_any_case`,
   `20261218000500_delete_group_with_expenses`, `20261220000100_v2_tabs_bills`,
   `20261221000100_your_data`, `20261222000100_events`.

2. **Then the reminders function** (it reads the new table and columns):

   ```bash
   pnpm functions:copy-core
   npx supabase@2 functions deploy send-reminders --project-ref wphfrmrqoejwsitbgcfy
   ```

3. **Then the site:** commit and push in GitHub Desktop.

What goes wrong otherwise:

- **Site before database:** cards, goals, Split and Business expenses with the new fields, and rent and
  bills, can't save; they stay "waiting to sync" or land in "Couldn't sync".
- **Function before database:** `send-reminders` reads `recurring_bills`, which isn't there yet, so
  reminders fail.
- **Function not deployed:** rent and bills never remind anyone, and a debit card is still treated as
  a credit card in reminders.

The migrations only add columns, one table and functions, and are safe with the old app. Push the site
soon after: a phone still on the old app may show an error on two Business saves (bill, order) until it
reloads, though the change itself is saved.

**Part of the same update (24–25 Dec): offline sync and Add/Edit parity.** Both are built and
tested; branch `claude/form-parity` has both (it merged `claude/glass-undo`).

- **Offline sync (24 Dec).** Every save shows at once and syncs in the background, on a fast,
  slow or missing connection; Split and Business queue too. Changes that can't sync (someone else
  changed, deleted or closed the item, or the server refused it) wait on a **"Couldn't sync"**
  list under **More › Sync** with Keep mine / Try again / Discard. Spec
  `docs/superpowers/specs/2026-12-24-offline-sync-design.md`, plan
  `docs/superpowers/plans/2026-12-24-offline-sync.md`, history §10 "24 Dec: Offline sync".
- **Add/Edit parity (25 Dec, FR-FORM-01…05).** Every Add/Edit pair is one form; every form ends
  with one lime primary and, in Edit, **Save changes** and a two-tap **Delete** link; no form has
  Cancel; every payment can be edited; deleting a debt or business bill payment offers Undo for
  5 s. Spec `docs/superpowers/specs/2026-12-24-form-parity-design.md`, plan
  `docs/superpowers/plans/2026-12-24-form-parity.md`, history §10 "25 Dec: Add/Edit parity".

Why the database goes first: the app saves debt payments, Undo of a deleted debt, investment or goal,
and every Split and Business save through the new functions, and edits payments through
`update_debt_payment` and the new `bpt_save_expense`.

**Earlier in progress (24 Dec):** **the floating + button** (BIZ-FAB, plus the Spend +) is built and tested on
branch `claude/glass-undo` (spec `docs/superpowers/specs/2026-12-24-floating-plus-design.md`),
delivered with the glass bar and Undo as an update package (§15). No database change, so no `db push`.

**Earlier in progress (23 Dec):** **the glass bottom bar and full Undo** are built and tested on branch
`claude/glass-undo` (spec `docs/superpowers/specs/2026-12-23-glass-bar-and-undo-design.md`),
delivered as an update package (§15). It adds one migration, `20261223000100_undo_spend.sql`: after
applying the package, run `npx supabase@2 db push --linked` once **before** committing and pushing
in GitHub Desktop (new Undo needs the new function; the migration only adds and changes a guard,
and is safe with the old app).

**Earlier in progress (22 Dec):** **Events, Edit spend and Split in the bottom bar** are built and tested on
branch `claude/events` (spec `docs/superpowers/specs/2026-12-21-events-design.md`, plan
`docs/superpowers/plans/2026-12-22-events-edit-spend-bottom-bar.md`), delivered as update
packages (§15). It adds one migration, `20261222000100_events.sql`: after applying the package,
run `npx supabase@2 db push --linked` once **before** committing and pushing in GitHub Desktop
(adds the `spend_events` table and `expenses.event_id`; changes no rows). Order: copy the files,
db push, then push: the new app always sends `event_id`, so if the site deployed first every spend
save would fail. The migration only adds things and is safe with the old app. Next: Add/Edit
parity for the other forms, each designed and approved first.

**Earlier in progress (21 Dec):** the backup / restore / erase fix is built and tested on branch
`claude/data-erase-restore`, delivered as update packages (§15). It adds one migration: after
applying the package, run `npx supabase@2 db push --linked` once (adds columns and functions;
changes no rows). Other open items are in §12: redeploy
`send-reminders` if it wasn't done after v2, and read the two old failed GitHub Actions runs.

**Companion documents (all in `docs/`):**

| Document | What it is |
|---|---|
| `HANDOFF.md` (this file) | How to continue: set-up, release, history, decisions, open items |
| `REQUIREMENTS.md` | Product requirements: every feature, rule, calculation, data and non-functional requirement, with IDs (FR, BR, DR, NFR, SS) |
| `SRS.md` | Software Requirements Specification: interfaces, every functional requirement by module with how it's verified, data model, non-functional requirements, test inventory (uses the `REQUIREMENTS.md` IDs) |
| `BFRD.md` | Business and Functional Requirements Document: business context, objectives, personas, business processes, business requirements traced to the functional requirements and tests, business rules with worked examples |
| `UI_UX_SPEC.md` | Every screen and interaction (Part A, before the redesign), plus the F · Midnight Minimal redesign spec (Part B, now built) |
| `PROJECT_ARCHIVE.md` | Everything in one file: status, design board sources, all docs, code inventory, the owner's messages |
| `BUILD_SPEC.md`, `SCREEN_STATES.md`, `GITHUB_PAGES.md`, `REEL_LINKS.md`, `superpowers/` | Original spec, the 10 screen states, hosting, reel links, each feature's design and plan |

This document is for anyone continuing the work: you, a developer, or a Claude session on
another account. It covers:

- what the product is and where everything lives;
- how to set up, test and release;
- every decision made so far, and why;
- everything that happened, from the first message (7 Dec) to the last.

Read the first four sections before changing anything. The full technical reference
(versions, architecture, data model, every route, security, performance, CI) is in §16.

> **No secrets are in this document or in the repo.** Where a key or password is needed, it
> says *where it lives*, never its value. Keep it that way: never paste keys, tokens, the
> database password, the service-role key or the Gmail app password into a chat or a commit.

---

## Contents

1. [Quick start for a new session](#1-quick-start-for-a-new-session)
2. [Where everything lives](#2-where-everything-lives)
3. [The product](#3-the-product)
4. [Rules that keep the code consistent](#4-rules-that-keep-the-code-consistent)
5. [Architecture and code map](#5-architecture-and-code-map)
6. [Backend: database, functions, auth](#6-backend-database-functions-auth)
7. [Testing](#7-testing)
8. [Releasing: from code to the live site](#8-releasing-from-code-to-the-live-site)
9. [Production setup (what is configured where)](#9-production-setup-what-is-configured-where)
10. [Full history, 7–26 Dec 2026](#10-full-history-726-dec-2026)
11. [Decisions and their reasons](#11-decisions-and-their-reasons)
12. [Known gaps, open items, ideas](#12-known-gaps-open-items-ideas)
13. [Troubleshooting (problems already met)](#13-troubleshooting-problems-already-met)
14. [Documents and demos made outside the repo](#14-documents-and-demos-made-outside-the-repo)
15. [Appendix: how the update packages work](#15-appendix-how-the-update-packages-work)
16. [Technical reference: stack, architecture, data model, routes, security, performance, CI](#16-technical-reference)
17. [UI/UX revamp: F · Midnight Minimal (built and applied)](#17-uiux-revamp-f--midnight-minimal-built-and-applied)

---

## 1. Quick start for a new session

**The owner's set-up:**

- Mac, no Homebrew, Node 24, pnpm via `npx`/corepack issues (see §13).
- GitHub Desktop is used for commits and pushes.
- The Supabase CLI is run with `npx`.
- The owner is not a developer. Give one command at a time, in its own code block, and say
  what to look for after running it.

**Recommended way to continue in a new Claude account:**

1. Connect GitHub in Claude (Settings → Connectors → GitHub).
2. Start a Claude Code session on the repo **`gptech-ctrl/debt-free-Tracker`** (public). It
   has the full source, the same as the private repo plus the Pages workflow.
3. Paste this as the first message:

   > Read `docs/HANDOFF.md`, `README.md`, `docs/BUILD_SPEC.md` and `docs/SCREEN_STATES.md`
   > before doing anything. Then run the checks in HANDOFF §7 to confirm the repo is green.
   > Work on a branch, follow HANDOFF §4, and do not touch my production Supabase without
   > asking.

4. With push access, the session can push a branch and you merge it. Pushing to `main`
   deploys the site automatically (§8).
   - If the session can't push, use the zip "update packages" (§15), the way this project
     has worked so far.

**First commands in a fresh checkout:**

```bash
pnpm install
cp .env.example .env      # fill in VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY for local dev
pnpm dev                  # user app :5173, admin :5174
```

---

## 2. Where everything lives

| What | Where |
|---|---|
| Live user app | https://gptech-ctrl.github.io/debt-free-Tracker/ (links use `#/`, e.g. `…/#/debts`) |
| Live admin app | https://gptech-ctrl.github.io/debt-free-Tracker/admin/ |
| Public repo (hosts the site) | https://github.com/gptech-ctrl/debt-free-Tracker. On the Mac: **`~/Github/debt-free-tracker`** (the owner ran the update script there on 21 Dec). The script's built-in default `~/Documents/GitHub/debt-free-Tracker` does not exist on this Mac, so always pass the folder: `bash ~/Downloads/debt-free-public/update-public.sh ~/Github/debt-free-tracker`. To find a repo folder, list each git folder's GitHub address: `for d in $(find ~ -maxdepth 4 -type d -name .git 2>/dev/null); do r="$(dirname "$d")"; echo "$r -> $(git -C "$r" remote get-url origin 2>/dev/null)"; done` |
| Private repo (the original) | `gptech-ctrl/debt-free`. On the Mac its folder is a different one from the public folder. Note that macOS treats `debt-free-tracker` and `debt-free-Tracker` as the **same** folder, so the update script refuses to write the private copy into the public folder. |
| Supabase project | ref `wphfrmrqoejwsitbgcfy` ("Debt-Free Tracker Project"), free tier. URL `https://wphfrmrqoejwsitbgcfy.supabase.co` |
| Hosting | GitHub Pages, built by `.github/workflows/pages.yml` on every push to `main` (about 2 min) |
| CI | `.github/workflows/ci.yml`: format check, lint, typecheck, tests, build, e2e, DB type check |
| Spec | `docs/BUILD_SPEC.md` (the original build spec; where it disagrees with the prototype, the spec wins) |
| UI and copy source of truth | `reference/index.html`, `reference/admin.html` (the original prototype) |
| Screen states matrix | `docs/SCREEN_STATES.md` |
| Pages hosting notes | `docs/GITHUB_PAGES.md` |
| Reel / DM links to the free tools | `docs/REEL_LINKS.md` |
| Design docs and plans for each feature since 16 Dec | `docs/superpowers/specs/`, `docs/superpowers/plans/` |
| Branded email templates | `supabase/templates/confirmation.html`, `recovery.html` (the live copies are pasted in the Supabase dashboard) |
| Branding (name, colours, admin allowlist placeholder) | `app.config.ts` |

---

## 3. The product

Debt-Free Tracker helps households in Kerala and India get out of debt and build savings. It
has two installable web apps (PWAs) in **English and Malayalam**, with any currency (₹ by
default).

### User app (`apps/user`)

**Signed out:**

- Sign in with email or mobile number plus password.
- Sign up with a 6-digit email code.
- Forgot password: the 6-digit code is emailed as soon as you tap Continue, and the reset
  form opens.
- Privacy and Terms pages.
- The free money tools and Learn work without an account (below).

**Signed in.** A labelled bar (bottom on phones, top on wide screens): Home, Spend, Debts,
Business (only when its flag is on), Split (only when its flag is on) and More. Split joined the
bar on 22 Dec and left the More page. The avatar opens More. (Before the F redesign
these lived in a profile drawer.)

| Area | What it does |
|---|---|
| Home | Four blocks (26 Dec): "safe to spend today" with a lime Add an expense button; **Monthly expenditure** (six bars, hidden until there is a spend); **Due now** (card bill prompts, open shop tabs, rent and bills, then each debt and investment due once, with Mark paid); the debt-free month card (opens Debts) with a thin bar. Above them: greeting, announcement, sample-data note, habit and evening banners. The empty Home keeps the money tools and sample data load. The payoff chart, the four stat tiles, progress and the monthly summary are on **Debts**. |
| Debts | My debts: loans, gold loans, credit cards, chitty/kuri, Pay Later, money lent and borrowed. Payments with undo. Payoff plan (avalanche or snowball, plus extra each month). Breakdown. **Cards**: credit and debit cards in one list. Credit: limit, issuing bank, statement day; asks for the bill the day after each statement date. Debit: name and bank only, never counted as a debt. **A new card asks for its details first; the current bill comes later.** |
| Savings | Investments and insurance (SIP, RD, FD, PPF, NPS, policies; dues with Mark paid), Goals (timeline, "need it by"), Retirement planner, Compare (NPV), Budget rules (**Salary jars 50/30/20** by default) |
| Split | (A bottom-bar item; `/split` lights it, not More.) Shared groups with invites, realtime, split modes, settle up, "Track in Debts" |
| Calendar | Every EMI, bill, SIP and goal deposit by month, plus business order delivery dates |
| **Business tracker** (`/business`, its own tab, plus a row in More › Money) | Small partnerships (a Christmas cake batch, a stall). Projects with partners invited by email like Split; profit shared by percent or fixed fee. Partners are invited by email or mobile number (a number links an account that already has it; email also links at sign-up). Expenses with receipt photos (shrunk on the phone before upload; PDFs up to 2 MB), a **Products** tab (name, specification, rate, cost, margin), orders with items and saved customers, payments, Settle up (who pays whom), payouts. Invoices and receipts (logo, bank details, UPI QR, optional number, Bill to) drawn on a canvas and shared as a PDF: system share sheet, WhatsApp, or Save PDF. WhatsApp payment reminders. Copy, close (read-only) and reopen a project. Activity list with an unseen dot. "Add my profit to my income" feeds the Monthly report's Other income. Invoices are English only. |
| Spending (`/spend`) | Log a spend in two taps. **Paid from** is "Savings / bank" or one of the cards (a card spend does NOT change the card balance; the monthly bill does). Jars fill over the salary cycle. Safe to spend per day. Funds. Works offline (spends queue and send later). **Events** section under Shop tabs (22 Dec, below). Tapping a spend in the entries list opens **Edit spend** (needs the internet). |
| **Events** (`/spend#events`, `/spend/events/:id`; 22 Dec) | A label that groups spends for one occasion (trip, wedding, hospital stay). Spends still count once everywhere else. Fields: name, type (travel, medical, wedding, festival, home repair, education, other), dates, optional budget (bar: good under 85%, caution from 85%, high over 100%), notes. The event page shows Spent / Budget / Left, by category, paid from, every spend (any date), Close / Reopen, PDF and CSV (English only). Add an expense has an **Event (optional)** field; Edit spend can add, change or clear it. At most 50 open events. No sample event in the demo data (the demo has no sample spends, so it shows the empty state). |
| **Rent & bills** (`/bills`; 26 Dec) | Rent, electricity, water, gas, internet, phone and others the person pays, monthly, every 2 months, quarterly or yearly. Mark paid records the spend and moves to the next date, with Undo. Reminds 2 days before, on the day, then daily until paid. A Business project has its own on its Expenses tab. |
| Monthly report (`/report`) | Income, spent, saved, debts paid (card bills left out, because their spends are already in Spent), left over, by category, by what paid. CSV and print. |
| Money Date | A monthly 15-minute checklist with a reminder |
| Reminders | Web push before due dates, or add due dates to the phone calendar (.ics) |
| Your data | Backup, restore, sample data, erase everything |
| **More** (`/more`) | Profile card (opens `/profile`), then groups: Money (Add a Card, Rent & bills, Savings, Events, Calendar, Monthly report, Money Date, Business; Split moved to the bottom bar on 22 Dec), Tools and learning (free money tools, EMI, prepayment, Learn), Settings (Reminders, Language, Currency, Your data, Change password, Install), Help (Help, Admin console for admins). Sign out and Delete my account at the bottom. Flagged items hide when their flag is off. |
| **Help** (`/help`) | Getting started (5 steps), a guide for each of 25 features (`/help/guides/<id>`; guides for switched-off features are hidden), and an FAQ of 26 questions with typo-tolerant search. The **?** button in the header opens the guide for the current screen. |
| **Guided tour** | Offered right after sign-up, before the "install the app" prompt. It loads sample data only if the account has none of its own. 6 stops (stop 5 is the More tab), with Back, Next and Skip, and Escape to end. At the end, "Clear samples and start mine" or "Keep exploring". It can be replayed from Help. Done or skipped is stored per device in localStorage `dft.tour.<uid>`. |
| Free money tools (`/tools/rules`, `/loan`, `/small`, `/hike`) | No account needed. Numbers can be prefilled from the link (for reels and DMs). |
| Learn (`/learn/basics`, `/safety`, `/quiz`) | 10 money rules, a safety-net module, a 60-second quiz with a shareable score card |

### Admin app (`apps/admin`, served at `/admin/`)

- The admin's access is checked on the server.
- Dashboard.
- Users: paged 20 at a time, with debounced search.
- User detail with an audit log.
- Actions: reset email, temporary password, role, disable or enable, delete, demo data
  (staging only).
- Feature controls: flags for each feature.
- Announcement shown on Home.
- The admin app has its own sign-in and is never linked from the user app.

### Feature flags

Stored in `app_config.features` and set in the admin app. All are on by default.

| Flag | Turns on or off |
|---|---|
| `registration` | sign-up |
| `otp` | email codes |
| `payoff`, `breakdown`, `cards` | Debts sub-views |
| `invest`, `goals`, `retire`, `compare`, `budget` | Savings tabs (the Savings tab disappears if all five are off) |
| `split`, `calendar` | those tabs |
| `emi`, `prepay` | the calculators |
| `currency` | the currency picker |
| `business` | the Business tracker (tab, More row, route, calendar deliveries, help guide) |

Help hides guides for switched-off features, and the tour skips the Savings stop when Savings
is off.

### The 10 screen states

Every screen has defined behaviour for these ten states (see `docs/SCREEN_STATES.md`):

1. Empty
2. Loading
3. Error
4. Offline
5. Slow network
6. No results
7. Permission denied
8. Session expired
9. Form validation
10. Success

In dev and test builds only, `?state=<name>` previews each state.

---

## 4. Rules that keep the code consistent

- **Calculations belong only in `packages/core`.**
  - It has no dependencies; ESLint blocks React, Supabase and `@dft/*` imports there.
  - Never use `toISOString()` for calendar dates; use the helpers in `dates.ts`, which work
    in local and IST dates.
- **Copy (text):**
  - Port strings from the prototype where they exist.
  - New strings go in **both** `packages/i18n/src/en.json` and `ml.json`, and their keys in
    `added-keys.json`.
  - Tests fail if the two languages differ in keys or `{placeholders}`, or if a `t('key')`
    used in the code doesn't exist.
  - A quick way to add keys: write a JSON file `{ "key": ["English", "Malayalam"] }` and
    merge it into the three files with a small script.
  - Malayalam written so far was produced by Claude and still needs a native speaker's review
    (§12).
- **Copy style:**
  - Plain, short, friendly.
  - Say what happened and what to do next. Never a bare "Something went wrong".
  - Name buttons exactly as they are labelled in the app. Help text is checked against real
    labels.
- **Money** always goes through `apps/*/src/lib/money.ts` (`formatMoney` / `formatCompact`).
- **Database changes:**
  1. Add a new migration (never edit an applied one).
  2. Add a SQL test in `supabase/tests`.
  3. Run `pnpm db:types` and commit the regenerated `database.types.ts` (CI checks for
     differences).
  4. Add any new RPC to `API_FUNCTIONS` in `scripts/gen-db-types.mjs`.
- **Edge Functions** import shared code from `supabase/functions/_shared/`.
  - That folder is generated by `node scripts/copy-core-to-functions.mjs` and gitignored.
  - Run that script before deploying functions.
- **Every API call used by the apps** needs a handler in the fake Supabase
  (`apps/user/e2e/fake-supabase.ts`). The e2e tests and the browser demo both run on it.
- **Lint** allows 0 warnings. Run `pnpm format` before committing and `pnpm format:check`
  last.
- **Work method used since 16 Dec** ("superpowers" skills):
  1. Brainstorm and design doc in `docs/superpowers/specs`.
  2. Plan in `docs/superpowers/plans`.
  3. Test first: write the failing test, watch it fail, then make it pass.
  4. Work on a branch.
  5. A fresh reviewer reads the whole branch before merge.
  6. Fix findings with a failing test first.
  7. Merge to main.
- **Commits** end with the attribution lines the session gives. No model names in code or
  commit text.
- **Security habits:**
  - Only the anon/publishable key goes in the browser or in GitHub Variables.
  - Never commit `.env`.
  - No `dangerouslySetInnerHTML` with user input.
  - Every new table gets row-level security (RLS) and a SQL test.

---

## 5. Architecture and code map

### Stack

| Area | Tools |
|---|---|
| Repo | pnpm 10 workspaces, turbo |
| Apps | React 18, Vite 6, TypeScript (strict), react-router 7 |
| Data | TanStack Query v5, persisted to IndexedDB (`keyval-store`) for offline reading |
| PWA | vite-plugin-pwa. User app: a custom service worker (`src/sw/sw.ts`, push). Admin app: a generated service worker. |
| Supabase | Postgres with RLS, Auth, Realtime, Storage (avatars), Edge Functions (Deno) |
| Tests | Vitest, Playwright (phone 390×844 and desktop 1280×900) against a fake Supabase, and SQL tests on a throwaway Postgres |

### Builds

| Command | What it builds |
|---|---|
| `pnpm build` | The normal build (Vercel-style, with `vercel.json` headers) |
| `pnpm pages:build` | The GitHub Pages build: HashRouter, CSP in `<meta>` tags, admin under `/admin/` |
| `pnpm demo:build` | The no-backend browser demo (the fake Supabase in the browser) |

### Code map

```
apps/user/src
  app/        Shell (header, bottom bar of up to six, install/welcome, the ? button), install UI
  more/       the More page (every former drawer item)
  auth/       sign in/up, verify email, forgot/set password, Turnstile
  home/ debts/ savings/ split/ calendar/ spend/ report/ habits/ more/
  help/       HelpPage, guides.ts (feature map), search.ts (FAQ search + route→guide)
  tour/       TourProvider (overlay, spotlight, steps), context.ts (useTour, tourDone)
  tools/ learn/ legal/   public pages
  lib/        i18n, money, query persistence, outbox (offline spends), drafts, sample data,
              Loader (loading/error/slow states), service worker, online status
  dev/        ?state= preview (dev/test builds only)
  sw/         service worker
apps/user/e2e   Playwright specs + fake-supabase.ts (also used by the admin tests and the demo)
apps/admin/src  auth/, pages/ (Dashboard, Users, UserDetail, FeatureControls)
packages/core   payoff, loans, cards (bill due, statement), investments, goals, retirement,
                NPV, budget/jars, spending, habits, tools, split, calendar, reminders, ICS,
                monthly report, demo data
packages/api    Supabase queries per area, mappers, database.types.ts, timedFetch (20 s limit)
packages/ui     tokens, styles, components (AppHeader with onAdd/onHelp, Sheet, Drawer,
                Form/FieldGrid with subgrid alignment, Stats, Charts, Skeleton, Toast…), icons
packages/i18n   en.json, ml.json, added-keys.json, t()
supabase/       migrations (24), tests (SQL), functions (3 + _shared), templates, config.toml
scripts/        db-test.sh, gen-db-types.mjs, copy-core-to-functions.mjs, pages-finish.mjs,
                serve-static.mjs
reference/      original prototype HTML
```

### Tour targets

The tour finds its targets by `data-tour` attributes:

| Attribute | Element |
|---|---|
| `debtfree` | Home hero |
| `add` | the header + button |
| `help` | the header ? button |
| `debts` | the My debts list |
| `spend` | the Spending add form |

The Savings stop uses `nav a[href$="/savings"]`. If a target is missing, the card is shown in
the centre after 2.5 s.

---

## 6. Backend: database, functions, auth

### Migrations (`supabase/migrations`, in order)

1. `…0100_schema` to `…0900_reminders` (7 Dec): schema, helpers, triggers, RLS, RPCs, seeded
   config, auth support, admin support, reminders (pg_cron + pg_net).
2. `20261214000100_security_hardening`, `…0200_input_limits` (14 Dec): the security audit
   fixes and server-side size limits on text and JSON fields.
3. `20261216000100_salary_jars`, `…0200_spending_habits` (16 Dec): jars and the expenses
   table.
4. `20261216000300_remove_recovery_codes` (16 Dec): the table and its flag are dropped.
5. `20261216000400_admin_users_paged` (16 Dec): the admin users list in pages.
6. `20261217000100_cards_paid_with` (17 Dec): card statement day and last bill, plus Paid
   from on spends.
7. `20261218000100_business_tracker` (18 Dec): the `bpt_*` tables (projects, partners,
   products, expenses, orders, order lines, payments, payouts, invoices, business details,
   activity), `incomes`, the private `bpt-receipts` storage bucket, and the RPCs
   `bpt_mark_seen`, `bpt_save_order` (order + items in one transaction) and
   `bpt_save_invoice` (INV-/RCPT- numbering that skips hand-typed numbers). Applied 18 Dec.
8. `20261218000200_business_product_spec`: `bpt_products.spec` (optional, up to 300 characters).
9. `20261218000300_business_phone_invites`: `bpt_partners.invite_phone`; the invite trigger
   links by email or by a number an existing account already has. A waiting number invite is
   never given to a later sign-up, because phone numbers aren't verified.
10. `20261218000400_invite_email_any_case`: Business and Split invites to an existing account
    now match its email whatever the capitals (`Priya.K@…` and `priya.k@…`). Sign-up linking
    already did; linking to an existing account compared the email exactly.
11. `20261218000500_delete_group_with_expenses`: deleting a Split group that had expenses
    failed in production ("The server had a problem"), and so did Clear samples and Erase my
    data, which delete groups too. The cascade removed members before the expenses that point
    at them (`on delete restrict`). A `before delete` trigger on `split_groups` now removes the
    group's expenses and settlements first; `bpt_projects` gets the same (it worked only by
    luck of order). Removing one member who is in an expense is still refused.
12. `20261220000100_v2_tabs_bills` (version 2.0, spec
    `docs/superpowers/specs/2026-12-20-v2-tabs-bills-reports-design.md`):
    - `credit_tabs` and `tab_payments` (shop tabs; owner only, 30 open tabs at most, a closed
      tab takes no purchases: hint `tab_closed`), and `expenses.tab_id` (purchases on a tab are
      ordinary spends);
    - `bpt_expense_payments` (each payment towards a business bill and who paid it; never more
      than the bill: hint `overpaid`; a bill can't shrink below what is paid: hint
      `below_paid`), `bpt_expenses.supplier` and `due_date`, and `bpt_save_expense` (bill and
      first payment in one transaction); existing bills were moved to one full payment each;
    - `app_notifications` (the bell inbox: owner reads, marks read and deletes; only the server
      writes) and the `bpt_notify` trigger (other partners hear about bill payments and
      payments received);
    - export and erase include the new tables.
13. `20261221000100_your_data` (21 Dec, More › Your data):
    - `split_groups.locked_at`, `bpt_projects.locked_at`: a group or project left **view-only**
      when its owner erased their data while others were in it. Client writes are refused
      (hints `group_locked`, `project_locked`; a locked project is also closed); nobody can set
      or clear the lock; the owner hand-off triggers skip locked rows (they stay owner-less);
    - `erase_my_data()` (security definer): everything of the caller's in one step. Groups and
      projects nobody else joined are deleted; owned shared ones are locked, pending invites
      cancelled, the caller unlinked; ones the caller only joined, the caller leaves (name kept
      on past entries). `created_by` / `actor` / `updated_by` cleared. Settings go back to the
      sign-up defaults. Kept: profile, sign-in, avatar, language, currency, push devices and the
      security logs. The app deletes receipt files of the projects it will delete first;
    - `restore_my_data(jsonb)` + `restore_rows` (security **invoker**, so row-level security
      checks every row: a doctored file can't reach someone else's card, tab or debt): replaces
      only the personal sections present in the file, all or nothing; never Split, Business,
      notifications or the profile. An id that is another account's → hint `backup_conflict`.
14. `20261222000100_events` (22 Dec, spec `docs/superpowers/specs/2026-12-21-events-design.md`):
    - `spend_events` (owner only; name 1–60, kind, start and end date, budget 0 to 1,000,000,000
      or none, notes ≤ 300, `closed_at`; **at most 50 open per user**: hint `event_limit`; a
      closed event takes no new links: hint `event_closed`) and `expenses.event_id`
      (`on delete set null`, so deleting an event keeps its spends);
    - `owns_event()` and the `expenses` policies, so a spend can't be linked to someone else's
      event; `guard_expense_event` (a new or changed link to a closed event is refused; editing
      other fields of a spend already in a closed event, or clearing its event, is allowed);
    - **a new spend (insert) linked to a closed or deleted event is saved without the event**,
      not refused: this is for a spend logged offline whose event was closed or deleted before
      it synced;
    - `export_my_data`, `erase_my_data` and `restore_my_data` include `spend_events` (restore
      puts events before spends, and closes closed events after).
15. `20261223000100_undo_spend` (23 Dec, spec `docs/superpowers/specs/2026-12-23-glass-bar-and-undo-design.md`):
    - `guard_expense_tab` honours the `dft.restoring` switch, as `guard_expense_event` already did;
    - `undo_delete_spend(p_spend jsonb)` (security invoker, authenticated only) restores a deleted
      spend through `restore_rows`, so a closed event or closed tab no longer blocks it. Pressed
      twice, the second call finds the row and does nothing. Row security still refuses another
      person's event or tab (42501). Changes no rows.
16. `20261224000100_offline_sync_personal` (24 Dec, spec `docs/superpowers/specs/2026-12-24-offline-sync-design.md`):
    - `debt_payments.months_applied` (chitty months a payment really added);
    - `record_debt_payment(p_id, p_debt, p_amount, p_paid_on)`: the payment and its balance
      change in one step, worked out on the server from the **current** balance (the SQL port
      of core `applyPayment`); sent twice, the second call changes nothing;
    - `delete_debt_payment(p_id)`: takes one payment off and gives back exactly what it took
      (reopens a closed debt); already gone → nothing;
    - `undo_delete(p_table, p_row, p_children)`: Undo of a deleted debt (with its payments),
      investment (with its payments) or goal, through `restore_rows`; pressed twice → nothing.
    - All security invoker, revoked from `public, anon`, granted to `authenticated`.
17. `20261224000200_offline_sync_shared` (24 Dec, same spec):
    - `add_group_owner` and `add_bpt_owner` take the owner row's id from the phone
      (`dft.owner_member_id`), else a new one as before;
    - `split_save_group`, `split_save_expense`, `bpt_save_project`, `bpt_copy_project`: one
      step each, safe to send twice, with `p_base` (the `updated_at` the phone last saw):
      a newer row → errcode `PT409`, hint `changed` (`deleted` when the row is gone);
      removing a member or partner with entries → hint `member_used` / `partner_used`;
    - `bpt_save_expense`, `bpt_save_order` and `bpt_save_invoice` are recreated with extra
      trailing parameters (`p_new`, `p_base`; the invoice gains `p_id`); the expense and order
      saves now answer `{id, updated_at}`;
    - single-row Business and Split edits and deletes compare `updated_at` in the request
      itself (no function needed); `99_app_deletes` covers `delete_debt_payment` and those
      deletes.
18. `20261225000100_form_parity` (25 Dec, spec `docs/superpowers/specs/2026-12-24-form-parity-design.md`;
    after the offline-sync migrations `20261224000100_offline_sync_personal` and
    `20261224000200_offline_sync_shared`):
    - new nullable column `debt_payments.interest_due`: the interest that was due when a loan or
      gold payment was recorded. `record_debt_payment` is recreated to fill it (null for other
      types, and on payments from before this migration);
    - `update_debt_payment(p_id, p_amount, p_paid_on)` (security invoker, authenticated only):
      changes a payment's amount and date and sets the debt's balance as if the old payment were
      taken back and the new one paid (loan and gold count the stored `interest_due` first and the
      rest off the balance, as if the new amount had been typed first time; a payment with no
      `interest_due` keeps its own interest, up to the new amount;
      chitty by months; card, pay later, lent and borrowed by amount; floor 0, closed at 50 paise; a
      debt the payments closed reopens when money comes back). Amount ≤ 0 or above 1e9, or a date
      after today → 22023; unknown or someone else's payment → 22023 hint `payment_gone`. Sent
      twice, the second changes nothing. The same maths is `applyPaymentEdit` in `@dft/core`;
    - `bpt_save_expense` replaced: when `p_payment.id` names a payment of this bill it updates it
      (amount down before the bill, up after, so `check_bill_paid` passes), with a version check
      on the payment (hint `changed`); an id of another bill → 22023; it answers the payment's
      version too (`pay_updated_at`);
    - `split_save_group` replaced: a non-owner's rename or member removal is refused (hint
      `owner_only`) instead of silently doing nothing;
    - `bpt_projects` gets its own `set_updated_at` trigger (`set_project_updated_at`): an update
      that only moves `next_invoice`/`next_receipt` (an auto-numbered invoice or receipt) keeps
      `updated_at`, so it no longer makes project edits, Close/Reopen and Delete clash.
    SQL test `supabase/tests/99g_form_parity.test.sql`.
19. `20261226000100_cards_others` (26 Dec, after `20261225000100_form_parity`; spec
    `docs/superpowers/specs/2026-12-26-cards-home-sprint-design.md`):
    - `debts.card_kind` (`credit`, `debit` or null = credit; cards only) and a check that a debit card's
      balance is 0;
    - `note` (120 characters) on `goals`, `split_expenses`, `bpt_expenses`;
    - `split_save_expense` and `bpt_save_expense` replaced to save the note. A save without the `note`
      key (an older app) keeps the old one.
    SQL test `99h_cards_others`.
20. `20261226000200_recurring_bills` (26 Dec, same spec):
    - table `recurring_bills` (rent and utility bills; a person's **or** a project's), with row security,
      the closed-project guard, a cap of 50 (hint `bill_limit`), and a trigger that starts the count
      again when the date or frequency changes;
    - `bill_pay` and `bill_unpay` (security invoker, authenticated only);
    - `export_my_data`, `erase_my_data`, `restore_rows` and `restore_my_data` replaced to include bills.
    SQL test `99i_recurring_bills`.

### Access rules

- Users reach only their own rows.
- Split groups are visible to their members.
- Business projects are visible to their partners. Only the owner changes shares, invites,
  closes, reopens, deletes the project or deletes invoices. A closed project refuses every write
  with the hint `project_closed`. Receipts live in `bpt-receipts/<project id>/…`, readable by
  partners only, through 5-minute signed links.
- Admins read through `admin_*` RPCs only.
- `notifications_log` is closed to clients, and push subscriptions are hidden from admins.

### Edge Functions (`supabase/functions`)

- **`delete-account`:** refuses to delete the last admin (409).
- **`admin-user-action`:** every action is audited and the last-admin rule applies. Demo data
  only works when `ALLOW_DEMO` is set.
- **`send-reminders`:**
  - Runs every 30 minutes via pg_cron.
  - Protected by the `x-cron-secret` header.
  - Sends web push in each user's chosen time window, each reminder once.
  - Also sends the card statement reminders.
  - v2: works for every user, not only those with push. Each reminder also becomes a row in
    `app_notifications` (the bell); push goes out only when push is on. New kinds: the evening
    "did you spend today?" (19:00 or 20:00, skipped when a spend is logged or "Nothing today"
    was tapped), month-end (2 days before and on the last day: open tab dues, unpaid business
    bills, unpaid debts) and business bills due. Bell rows older than 60 days are removed.
  - 26 Dec: rent and bills (2 days before, on the day, daily until paid; a project's bill reminds every
    linked partner, a closed project nobody); debit cards are left out.
- The Edge Function `verify-recovery-code` was **removed** (recovery codes are gone).

### Auth

- Email + password, with a 6-digit email code to confirm sign-up and to reset the password.
- Mobile number sign-in works by looking up the email **after** checking the password.
- Admin is granted only after email confirmation, for emails in `admin_allowlist`. The real
  email is kept out of the repo.
- Password reset and disabling an account sign the user out everywhere.
- Optional Cloudflare Turnstile.

---

## 7. Testing

Run all checks in this order (each must pass):

```bash
pnpm -s format        # then:
pnpm -s lint && pnpm -s typecheck && pnpm -s test && pnpm -s build
pkill -f "vite preview"; (cd apps/user && npx playwright test --trace off)    # 500 tests (489 run, 11 skipped by design), about 17 min
(cd apps/admin && npx playwright test --trace off)                            # 22 tests
(cd apps/user && pkill -f serve-static.mjs; pnpm -s e2e:pages && pnpm -s e2e:crawl)  # 5 + 76
pnpm -s db:test && pnpm -s db:types && git diff --stat   # needs Postgres 15+ binaries
pnpm demo:build && pnpm audit
node scripts/copy-core-to-functions.mjs    # before checking or deploying functions
pnpm -s format:check  # last
```

### Last full run (26 Dec sprint, branch `claude/cards-home-sprint`)

| Suite | Result |
|---|---|
| Typecheck, lint (0 warnings allowed), format | pass |
| Unit | 723: core 236, api 219, user 214, ui 38, i18n 11, admin 5 |
| User app e2e (`CI=1`) | 714 passed, 12 skipped, none retried |
| Admin e2e | 22 |
| `db:test` | 25 files, 828 assertions |
| `db:types` | no diff |
| Before/after pictures against `8e84f04` | 390 and 1280 px, light and dark: only the planned screens and labels differ |
| Built JavaScript, user app | about 6 KB more gzipped; no new dependency |

Not run this time: the Pages build, the click-everything crawl, `demo:build`, `pnpm audit`.

### Run before it (24 Dec, branch `claude/glass-undo`, offline sync, before the whole-branch review)

Everything passed:

| Suite | Result |
|---|---|
| Format, lint (0 warnings allowed), typecheck | pass |
| Unit: core | 212 |
| Unit: api | 186 |
| Unit: user | 179 |
| Unit: ui | 24 |
| Unit: i18n | 11 |
| Unit: admin | 5 |
| User app e2e (`CI=1`) | 488 passed, 11 skipped, 1 flaky (auth "forgot password by email code", passed on retry; older than this work) |
| Admin e2e | 22 |
| Pages build | 5 |
| Click-everything crawl | 76 |
| `db:test` | 22 files (`99e_offline_sync_personal`, `99f_offline_sync_shared` included) |
| `db:types` | no diff |
| `demo:build` | pass |
| `pnpm audit` | no known vulnerabilities (after moving `packages/ui` to jsdom 31: jsdom 25 pulled in parse5 7, advisory GHSA-wp8c-jm64-5g84; test-only) |

### Run before that (24 Dec, floating +)

Everything passed:

| Suite | Result |
|---|---|
| Format, lint (0 warnings allowed) | pass |
| Unit: core | 212 |
| Unit: api | 145 |
| Unit: user | 61 |
| Unit: ui | 25 |
| Unit: i18n | 11 |
| Unit: admin | 5 |
| User app e2e | 405 passed, 11 skipped |
| Admin e2e | 22 |
| Pages build | 5 |
| Click-everything crawl | 76 |
| `demo:build` | pass |
| `pnpm audit` | no known vulnerabilities |

No database change, so `db:test` and `db:types` were not re-run; the 23 Dec run below covers them (20 files, no diff).

The 23 Dec run (glass bar and Undo) was also all green: unit core 212, api 145, user 61, ui 17, i18n 11, admin 5; user e2e 370 passed; admin e2e 22; pages 5; crawl 76; `db:test` 20 files (`99d_undo_spend` included), `db:types` no diff; `demo:build`; audit clean.

The 22 Dec run (Events) was also all green: unit core 212, api 143, user 61, ui 16, i18n 11,
admin 5; user e2e 359 passed, 6 skipped; admin e2e 22; pages 5; crawl 76; db 559 assertions.

The 21 Dec run (after the F redesign) was also all green: unit core 204, api 131, user 53, ui 16,
i18n 11, admin 5; user e2e 280 passed, 6 skipped; admin e2e 22; pages 5; crawl 76.

Before that: 18 Dec (layout sweep) and 20 Dec (v2.0) runs, also all green.

SQL tests (`pnpm db:test`) passed, including `97_business_phone_invite` (capitals in an invited
email), `98_split_delete` and `99_app_deletes`. **`99_app_deletes` runs every delete the app
makes (packages/api) against the real schema, with data attached. The browser tests use a
stand-in server that doesn't enforce the database's keys and triggers, so add a line there
for any new delete.** Deno check of the Edge Functions passed.

### Notes

- The e2e tests run on a build made with `--mode e2e` (`.env.e2e` points at a made-up host).
  The fake Supabase intercepts that host, so "blocked host `dft-e2e.supabase.co`" lines in a
  sandbox are expected.
- `fit-sweep.spec.ts` (with `e2e/fits.ts`) signs in with samples and visits every screen,
  every Business tab, the `?state=` previews, every form behind **+**, the Business forms and
  the menu, in English and Malayalam (the test account's saved language), at 320, 360 and
  1280px. It fails on: anything past the screen or cut by its box; a short button label (one
  that fits a phone line) broken onto two lines; a short line under a name taking three; a short
  name cut to "…"; text drawn over other text (checked a screen at a time down the page).
  Long sentences may wrap; text clamped on purpose may take its clamp. Run it after any layout
  change. `cards.spec.ts` also checks the "Card added" toast with `expectFits`.
- `layout.spec.ts` checks that inputs in the same row line up. `a11y.spec.ts` runs axe
  (WCAG 2.1 AA).
- `states-dev.spec.ts` covers the `?state=` previews.
- `help.spec.ts` and `tour.spec.ts` cover Help and the tour, including:
  - a double tap on Take the tour;
  - samples that fail to load;
  - Savings switched off;
  - Escape after a click outside the card.
- To check the Edge Functions with Deno in a sandbox: install deno from npm
  (`npm i deno`), copy `supabase/functions` to a scratch folder, then run
  `deno check --node-modules-dir=auto */index.ts` there (without the flag Deno looks for a
  `node_modules` folder and fails on `npm:@supabase/supabase-js@2`).
- Don't leave a `vite preview` running from an earlier, stopped test run: Playwright reuses it
  and tests a stale build. `pkill -f "vite preview"` before each run.
- `crawl.spec.ts` reloads every screen before it clicks on it. A hash-only `goto` keeps the
  page, and a sheet opened by the previous link (for example `/spend?add=today`) would cover the
  next screen.
- To check the live site without signing in:
  - fetch `https://gptech-ctrl.github.io/debt-free-Tracker/` and grep its `assets/App-*.js` /
    `index-*.js` for a new string;
  - or load the `#/` routes with Playwright.
  - Don't create accounts on production without asking the owner.

---

## 8. Releasing: from code to the live site

1. Merge the work into `main` (all checks green).
2. Get it into the public repo:
   - **Direct:** push to `gptech-ctrl/debt-free-Tracker` `main`. The Pages workflow builds and
     deploys in about 2 minutes.
   - **Packages** (how it has been done so far): make `debt-free-public.zip` and
     `debt-free-private.zip` (§15). The owner unzips them into Downloads and runs:

     ```bash
     bash ~/Downloads/debt-free-public/update-public.sh ~/Github/debt-free-tracker
     ```

     ```bash
     bash ~/Downloads/debt-free-private/update-private.sh <private repo folder>
     ```

     Stop here for now: if migrations changed, do step 3 **before** committing and pushing
     (the push deploys the site). If none changed, commit and push each repo in GitHub Desktop.
3. **If migrations changed:** run this after copying the files into the repo folder and **before**
   you commit and push in GitHub Desktop. Why: the new app may send columns the old database
   doesn't have, so a site that deploys first fails; migrations only add things and are safe
   with the old app. From the repo folder on the Mac:

   ```bash
   npx supabase@2 db push --linked
   ```

   - The first time: `npx supabase@2 login`, then
     `npx supabase@2 link --project-ref wphfrmrqoejwsitbgcfy` (asks for the DB password).
   - Use `--remote` / `--linked`. Without it the CLI targets a local Docker stack, which the
     Mac doesn't have.
   - Then commit and push in GitHub Desktop (this deploys the site).
4. **If functions changed** (for the 26 Dec update, do this after `db push` and **before** pushing the
   site; order at the top of this file):

   ```bash
   node scripts/copy-core-to-functions.mjs && npx supabase@2 functions deploy send-reminders --project-ref wphfrmrqoejwsitbgcfy
   ```

   Do the same for `admin-user-action` and `delete-account` when they change. Use
   **supabase@2**: CLI v3.6.0 failed to bundle the `_shared` files.
5. Check the live site: the new JS bundle name appears, and the new strings are in it.
   Users may need to close and reopen the app once, because the service worker serves the old
   version first.

---

## 9. Production setup (what is configured where)

Values are never written here; only where they are set.

| Setting | Where | Status |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | GitHub public repo → Settings → Secrets and variables → Actions → **Variables** | set (the site talks to Supabase) |
| `VITE_TURNSTILE_SITE_KEY`, `VITE_VAPID_PUBLIC_KEY` | same place, optional | check (push reminders need the VAPID key) |
| Pages source | public repo → Settings → Pages → Source: GitHub Actions | set |
| Site URL `https://gptech-ctrl.github.io/debt-free-Tracker/` + Redirect URLs (that address and `…/admin/`) | Supabase → Authentication → URL Configuration | set on 16 Dec |
| Custom SMTP: a separate Gmail account for the app, `smtp.gmail.com:465`, a Google **app password**, sender name "Debt-Free Tracker", 60 s between emails | Supabase → Authentication → Emails → SMTP Settings | set (the free tier needs custom SMTP to edit templates and to email non-team users) |
| Email templates "Confirm signup" and "Reset password" (branded with the logo, 6-digit `{{ .Token }}`, English + Malayalam). Subjects: "Your Debt-Free Tracker code", "Reset your Debt-Free Tracker password". | Supabase → Authentication → Emails → Templates (copies in `supabase/templates/`) | set |
| Email OTP length **6**, expiry **600 s** | Supabase → Authentication → Sign In / Providers → Email | set (it was 8 digits, which caused the "code expired" error) |
| Function secrets `USER_APP_URL`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (and `ALLOW_DEMO` only on staging) | `npx supabase@2 secrets set NAME=value` | `USER_APP_URL` advised on 16 Dec. Confirm the others with `npx supabase@2 secrets list`. |
| Reminder cron: extensions `pg_cron`, `pg_net`; Vault secrets `project_url` and `cron_secret` | Supabase dashboard (Database → Extensions; Vault) | check that the cron job runs (Database → Cron) |
| First admin | SQL: `insert into public.admin_allowlist (email) values ('<owner email>') on conflict do nothing;` then sign up, or `update profiles set role='admin' where email=…` | done by the owner |
| Migrations applied | `npx supabase@2 migration list --linked` | all up to `20261216000300` confirmed on 16 Dec. **Confirm `20261216000400_admin_users_paged` and `20261217000100_cards_paid_with`.** After the 22 Dec package: run `npx supabase@2 db push --linked` for `20261222000100_events`. After the 23 Dec package: the same for `20261223000100_undo_spend`. After the 25 Dec package (offline sync + Add/Edit parity): the same for `20261224000100_offline_sync_personal`, `20261224000200_offline_sync_shared` and `20261225000100_form_parity` (and `20261223000100_undo_spend` if still missing). **After the 26 Dec package: all of those plus `20261226000100_cards_others` and `20261226000200_recurring_bills`; order at the top of this file.** |
| `send-reminders` function | deployed 17 Dec (with supabase@2) | **deploy again for 26 Dec**, after `db push` and before the site |
| Private repo `.env` | the owner's Mac only (gitignored) | never commit or overwrite it |

---

## 10. Full history, 7–26 Dec 2026

This is every request, in order, with what was done.

### 7 Dec: the build

- The owner uploaded `Debt-Free-Tracker-Build-Spec.md` and a starter kit (zip) and gave the
  repo `gptech-ctrl/debt-free`. Phases 0–13 of the spec were built, one commit each:
  - **Phase 0** monorepo and tooling;
  - **1** core maths;
  - **2** Supabase schema, RLS, RPCs;
  - **3** design system;
  - **4** auth;
  - **5** Debts;
  - **6** Home and Calendar;
  - **7** Savings;
  - **8** Split;
  - **9** drawer pages;
  - **10** Admin;
  - **11** Reminders;
  - **12** PWA;
  - **13** hardening.
- The owner asked why 82% of the context was used with 65% of the work pending; "complete all
  the phases" was the answer. A handoff doc was written, and all phases were given as a single
  zip for manual upload (there was no GitHub access from the session).
- **Local setup help:**
  - `corepack enable` failed with EACCES. pnpm was set up another way.
  - Homebrew is missing and Docker isn't installed, so the CLI was used via `npx supabase`
    against the hosted project instead of a local stack.
  - The Supabase project `wphfrmrqoejwsitbgcfy` was created, linked (needs `supabase login`),
    and the migrations were pushed.
  - The first admin had to be added to `admin_allowlist`; the table was empty.
  - The `.env` was filled in.
  - "Port 5173 in use": an old dev server was still running.
- Asked how to host for free without a domain: GitHub Pages was suggested (built on 16 Dec).

### 8–10 Dec: documents, demo, UI fixes

- Made a BRD and FRD, user stories with acceptance criteria, and an 11-slide pitch deck
  (§14).
- Made an **HTML browser demo** that needs no backend (`pnpm demo:build`, fake Supabase in the
  browser). A full-screen sweep fixed broken UI, and the install-card icon is now loaded
  relative to the app base (a comment on the demo artifact).
- "Why no PWA install option?" Because `pnpm dev` has no service worker. Use the production
  build or the hosted HTTPS site. On iPhone, use Share → Add to Home Screen.
- Exported the whole chat as Markdown, and produced a test report (460 checks, all passing,
  11 defects found and fixed).

### 14–15 Dec: security

The owner asked for a full security pass ("don't want my vibe coded website to get hacked …
for the entire build"). What was done:

- Only public keys are in the browser.
- The admin app is separate and not indexed; admin is checked on the server.
- Mobile sign-in checks the password first.
- Admin only after email confirmation.
- Password reset and disable sign the user out everywhere.
- RLS on every table. Fixed a split-group owner takeover and invite linking by an unverified
  phone number.
- Input limits in the database. The avatar path must be the user's own.
- No unsafe HTML, strict CSP, HSTS and other headers.
- Rate limits on lookups, resets and invites.
- The cron secret is compared in constant time.
- No debug output or source maps in production.
- `pnpm audit` clean, and the git history checked for secrets.
- Migrations `security_hardening` and `input_limits`.

On 15 Dec the full application was delivered as a zip, not only the demo.

### 16 Dec: hosting, email, reels, recovery codes, speed, QA

- **GitHub Pages hosting:**
  - Pages workflow, HashRouter, CSP in meta tags, admin at `/admin/`.
  - The repo was prepared to be public: the admin email was moved out of it.
  - The owner created a **new public repo `debt-free-Tracker`** from a clean copy; dotfiles
    were added with a helper script.
  - Pages was turned on and the GitHub Variables added.
  - "Can't reach the server" was fixed by setting the Variables correctly ("No API key found"
    was the missing anon key).
- **Password reset email incident:**
  - The reset sent a link to `localhost` instead of a code, and the owner pasted the link,
    which contained a live token.
  - The leaked session was cut off by deleting that user's rows in `auth.sessions`.
  - The Site URL and Redirect URLs were fixed.
  - The free tier can't edit templates without custom SMTP, so a separate Gmail account with
    an app password was set up as SMTP. Users don't need any Google settings.
  - Branded email templates with the logo were made (`supabase/templates`).
  - "Code expired": Supabase sent 8-digit codes. The OTP length was set to 6 and the expiry
    to 600 s.
- **Reel analysis:** the owner supplied transcripts of Instagram finance reels. They were
  turned into phases:
  - **A:** Salary jars 50/30/20, filled automatically from the monthly income entered, plus
    the free money tools with link prefill (`docs/REEL_LINKS.md`).
  - **B–D:** spending log, habits (Money Date, streaks, safe to spend), and Learn (two modules
    and a quiz).
- **Recovery codes removed everywhere**: sign-up, sign-in and reset, plus the table, function,
  texts and flag. Designed and planned with the superpowers skills.
- **Forgot password:** the code is emailed straight away on Continue, a toast shows, and the
  reset page opens (there is no longer a "choose method" step).
- **Header:** the app name links to Home (and to the dashboard in admin).
- **Two packages** (public and private repos) became the delivery method (§15).
- **db push failure:** `trigger "reassign_group_owner" does not exist` was caused by macOS
  duplicate files (`… 2.sql`, `… 3.sql`) committed to the repo and applied twice. The
  duplicates were deleted and the push retried.
- "Updates not visible / only the original app is there": caused by the wrong folder being
  updated and the old cached service worker. After the update scripts ran, the owner found
  navigation broken in places. Fixed:
  - money tools reachable from Home;
  - signed-in navigation (tabs and profile) on every screen, including tools, Learn and the
    legal pages;
  - a click-everything crawl test was added.
- **25 speed fixes** reviewed. Results on a slow phone over slow 3G:
  - loading screen in `index.html`: 6.9 s → 0.5 s to something on screen;
  - code split by area;
  - Malayalam loaded only on demand;
  - modulepreload;
  - fonts cached on first use;
  - parallel fetch at sign-in;
  - a 20 s request timeout;
  - instant Mark paid (2.8 s → 0.2 s);
  - admin list paged at 20 with debounced search.
  - Items that don't apply were explained: AI streaming, server rendering, virtualising lists
    this short.
- **Senior QA pass:**
  - Admins saw endless loading, because admins can read all rows so "my settings" returned
    many rows. Fixed.
  - No screen spins forever: Loader with reason, Try again, offline and slow states.
  - Navigation persists everywhere.
  - Spending under the money tools was buffering; fixed.

### 17 Dec: empty states, cards and report, 10 states, alignment, Help and tour

- **Empty screens** show a message and one next-step button, never a loader. Savings never
  waits forever.
- **Cards, Paid from, quick expense, monthly report** (approved with "card spends shouldn't
  change the balance"):
  - card bank and statement day, and the bill prompt the day after the statement, prefilled
    with the carried balance plus logged spends;
  - Paid from on every spend;
  - Expense first in the + menu;
  - `/report` with CSV and print;
  - migration `cards_paid_with`;
  - statement reminders in `send-reminders`.
  - Review fixes: the report counts card bills once, the CSV formula-injection guard, IST
    card dates.
- **The 10 screen states** across the app, with the `?state=` preview and
  `docs/SCREEN_STATES.md`:
  - error kinds and per-field messages with focus;
  - the offline outbox for spends;
  - session expiry keeps drafts and returns to the same screen;
  - permission-denied and no-results paths.
- **Deploying `send-reminders`:**
  - `supabase` wasn't installed → use `npx`.
  - v3.6.0 failed to bundle `_shared`, because the public repo hadn't been updated yet.
  - After `update-public.sh`, it deployed with `npx supabase@2 …`.
  - GitHub Desktop "index.lock exists" was fixed by quitting the app and removing
    `.git/index.lock`.
- **Alignment fixes:**
  - form rows line up (CSS subgrid in `FieldGrid`, hints and errors grouped);
  - stat tiles fixed;
  - date inputs fixed;
  - investment due rows fixed;
  - `layout.spec.ts` added.
- **New credit card:** asks only for the basic details (name, bank, limit, rate, statement
  day, due day, notes). The current bill is added later, either through the toast action
  "Add current bill" or when it's asked for after the statement.
- **Repo check:** 259 committed macOS duplicate files were found in the public repo. The
  update scripts now remove any file named "`name N.ext`" whose original sits beside it.
- **Help section and guided tour** (§3). Design: `docs/superpowers/specs/2026-12-17-help-and-tour-design.md`.
  - The reviewer found five issues, all fixed with tests:
    - a double tap could double the samples;
    - a failed sample load still started the tour;
    - a stop pointed at a hidden Savings tab;
    - Escape was lost after a click outside the card;
    - the card could run off-screen on short screens.
  - It also found two guide lines that named buttons which don't exist; both were reworded.
- Pushed and verified live: the new bundle contains the Help and tour code, the Malayalam
  file has the new strings, and the pages load with no errors on phone and desktop.
- This handoff document was written.

### 18 Dec: Business tracker

- The owner sent a PRD and a delivery plan for a business partnership tracker, approved the
  designs (`docs/superpowers/specs/2026-12-18-business-tracker-design.md`, mockups beside it)
  and all 7 suggested extras: saved customers, deliveries in Calendar, WhatsApp reminders,
  payment receipts, copy project, partner notifications (unseen dot), close project.
- Owner's calls: invoice section with business logo/name/address/contact, bank details, UPI
  QR, invoice number on or off, Bill to name/address/contact; partners invited like Split;
  Share menu with system share, WhatsApp and Save PDF; invoices in English only; business
  details saved per project and shared by all partners.
- Plan: `docs/superpowers/plans/2026-12-18-business-tracker.md`, 8 tasks, built test-first.
- The final reviewer found no security problems and four issues, all fixed with tests:
  - a hand-typed invoice number could stop automatic numbering for good;
  - editing an order wasn't atomic (items could be lost or doubled) → `bpt_save_order`;
  - Share… and WhatsApp could silently do nothing on iPhone → the PDF is made when the menu
    opens and the share starts inside the tap;
  - phone photos over 2 MB were refused as receipts → shrunk before upload.
- Smaller points left for later are listed in §12.
- Production: `cards_paid_with` and `business_tracker` were pushed (the cards migration had been
  missing, so card statement day and Paid from couldn't save until then).
- Follow-ups from the owner's phone: a Products tab with specification and rate; date boxes
  overlapped on iPhone (Safari ignores the column width; fixed in `packages/ui/src/styles.css`
  for every screen); partners can be invited by mobile number; every business form box got a
  visible label and a real example placeholder.
- The owner found the "Card added" toast broken on the phone (buttons squeezed off the edge) and
  asked for every such fault to be found and fixed. Toast now wraps: message on its own line,
  buttons under it. A layout sweep (`fit-sweep.spec.ts`, §7) was built and run in both
  languages; what it found and the fixes:
  - Home due rows cut names to "Phone…": the amount now sits over Mark paid on phones.
  - List rows (all lists): on phones the right side is at most 36vw and wraps, the icon is 32px,
    names may take two lines, sub-lines never spill over.
  - Header name cut to "Debt-Free T…" at 320px: two short lines under 380px.
  - Menu: the English/മലയാളം switch sat on the word Language: drawer rows wrap.
  - Bottom tabs and Malayalam titles widened the whole page at 320px: tabs share the width;
    Malayalam page titles are smaller on phones and break rather than overflow.
  - Buttons no longer shrink in a row and wrap only when wider than their space; tags never
    shrink (the Reminders export button and Settle's Add to my income ran off the screen).
  - Business: order cards (receipt button over the amount, cut status tag), the overview
    (Received/Billed switch over the heading, partner amounts past the card); Compare's NPV
    box; Breakdown bars (name over bar on phones); Spend's Needs/Wants column in Malayalam.
  - The sweep had been running "Malayalam" in English (sign-in loads the saved language); the
    test account now saves `ml`, and the test checks `<html lang>`.
- The Split e2e test failed about 1 run in 16. Cause, a real bug: after a Save with an error,
  focus moved to the bad field one frame later, even if the person had already tapped into
  another box, so their typing landed in the wrong box. `focusField` now moves focus only if it
  hasn't moved since Save (`shouldMoveFocus`, unit-tested); 40/40 runs pass.
- The owner then found Delete on a Split group failing on the phone ("The server had a
  problem"). Cause and fix: migration `…000500` (§6). Every delete in the app was then tested
  against the real schema (`99_app_deletes`); only group deletes (Delete, Clear samples, Erase my
  data) were broken.
- Invites: the email match for existing accounts was case-sensitive; fixed in migration
  `…000400` (§6), with SQL tests.

### 19–20 Dec: version 2.0

- The owner sent a v2 PRD: shop credit tabs (buy now, pay the shop later), business bills paid
  later or in parts, reminders with an in-app bell inbox, and business reports. They explained
  shop tabs in detail, then said "write the design and plan and show me the designs first and get
  my approval".
- Design with 17 mockups: `docs/superpowers/specs/2026-12-20-v2-tabs-bills-reports-design.md`
  (mockups in `v2-mockups/`). Plan: `docs/superpowers/plans/2026-12-20-v2-tabs-bills-reports.md`,
  11 tasks. The owner: "yes approved, go ahead and build it".
- Built test-first on `v2-tabs-bills`:
  - **core:** tab totals, and tab dues in net worth; bills paid in parts, with settle-up sharing
    cash profit so balances add to zero; report periods (including the financial year), partner
    matching, report totals and CSV; evening, month-end and business-bill reminder kinds.
  - **database** (migration `20261220000100_v2_tabs_bills`):
    - `credit_tabs` and `tab_payments`;
    - business bill payments, with existing bills backfilled as paid;
    - `app_notifications` (the bell);
    - export.

    SQL tests are `85_tabs`, `86_notifications` and `95b_bill_payments`.
  - **api + FakeSupabase v2;** screens for shop tabs, bills to pay, the bell and its settings,
    and business reports; Help guides for each.
  - **`send-reminders`:**
    - writes a bell row for every reminder, for every user, with or without push;
    - adds evening and month-end reminders, and business bills due;
    - removes bell rows older than 60 days;
    - pages through every table and works 10 users at a time.
- Rulings made during the build, with their cost if wrong:
  - Add spend keeps one "Paid from" select, with open tabs in an "On a shop tab" group, instead
    of a three-way segment. If the owner wants the segment, it's a small UI change.
  - Opening a tab stays on Spending. The cost is one extra tap.
  - Editing a fully paid single-payment bill moves that payment. A bill with several payments
    can't go below what's already paid.
  - Every reminder writes a bell row and counts as sent even if the push fails.
  - On phones at or under 380px, the header buttons are 34–38px.
  - Business reports use one responsive project list; the PDF carries the full table.
- Final review: no Critical findings. Fixes, each with a test:
  - report keys had overwritten the Monthly report's text (now `br_*`);
  - one person across projects in reports;
  - the 1,000-row cap in reminders;
  - the on-the-day business bill reminder;
  - users without a saved time zone (now IST, and the phone's time zone is saved);
  - work runs 10 users at a time;
  - a bill form check before sending;
  - a failed bell write was logged as sent.

  Deferred minor: editing a single-payment bill makes two calls, so a network failure leaves a
  half change; retrying heals it.
- Merged as `0602c64`. The owner committed it to the public repo, and the site went live. Read-only
  probes confirmed the four v2 tables in production. Redeploying `send-reminders` is still
  unconfirmed (§12).
- In the same days, the owner's update script failed with "No such file" because the zip hadn't
  been unzipped. The fix was to unzip first (`unzip -o`).

### 20 Dec: UI/UX revamp (design stage)

- The owner: "The UI is very poor, on a first glance any one could say its ai generated one…
  act as a UI/UX specialist like a UI/UX head and revamp the application".
- What was wrong: a generic blue hero, a grid of 10 grey tool cards on Home, Home about 4,679px
  long, dues shown three times, every card the same weight, and a toast covering content.
- A design board (a private Claude artifact, see §14) was made with directions A Ledger,
  B Momentum and C Neighbourhood. Then:
  - from the owner's Dribbble reference (navy, lime, white card, pill tab bar) and the note
    "need way to show the credit cards": D Midnight, with an interactive Credit cards screen;
  - the owner tried a Figma Community kit ("FinWise"). Claude can't open Community links. The
    owner then sent a 28 MB SVG paste (too long to read) and two zips of PNGs (77 screens, light
    and dark). Analysis: borrow its structure, not its look. It repeats the balance block on
    every screen, has poor contrast (blue on green is about 1.5:1), buries Add expense, has an
    icon-only tab bar, and has nothing for debts, cards or business;
  - E Mint (FinWise-inspired, fixed): the owner felt "something's not feeling good". They named
    the problems as too much green, looks like a template, too busy, and colours clash. "D seems
    oky but… icons are there in E that I like; I like a simple minimalist design that doesn't make
    the user feel like over complicated."
  - **F · Midnight Minimal**: D's look, E's icons, much less on each screen. Home, Credit cards,
    Add spend and Debts, then Spending, Business project, Monthly report and Sign in, each in dark
    and light. The owner: "F seems good". Details in §17 and `UI_UX_SPEC.md`.
- Also made: `docs/PROJECT_ARCHIVE.md`, one file with everything, committed on branch
  `claude/project-archive`. The push wasn't allowed from the session, so the branch is local
  only. Then `REQUIREMENTS.md`, `UI_UX_SPEC.md` and this update.
- Before approving, the owner asked: "there are many options under the side navigation bar where
  will those be placed? where will the profile option be placed?" Answer, drawn as an extra
  board page (F-More): a **More** tab holds every menu item in four groups, with the profile
  card at the top; the avatar opens it. Then: "approved, go ahead and build it".

### 20–21 Dec: building F · Midnight Minimal

- Plan: `docs/superpowers/plans/2026-12-20-redesign-f-midnight-minimal.md` (rulings Q1–Q15).
  Built by Claude in one session on branch `redesign-f`, on top of `claude/project-archive`.
- Commits, in order:
  1. tokens, Urbanist and the base components (`a504623`);
  2. sample data: call every sample set directly (`8fa4e62`), a real bug: the Savings, Split
     and Business sample loaders registered themselves only when their screen code had loaded,
     so with the menu gone Business samples went missing;
  3. five tabs, the More page and Home in three blocks (`1da95a0`);
  4. sign-in, category icons, app icon and theme colour (`466ceaa`);
  5. admin sign-in card and loading screen (`0f7457f`);
  6. `usePlanSummary` in its own file (`be5c6ca`, lint);
  7. readable text on lime in dark mode, help copy for the new Home, docs (`3593790`);
  8. a busy state on "Load sample data", and the crawler reloads each screen (`2f70fc7`);
  9. this documentation update, `SRS.md` and `BFRD.md`.
- Problems met and fixed on the way:
  - Malayalam layout sweep failures after the font change: stat numbers didn't wrap (the global
    `.num` is `nowrap`; `.stat > b` now wraps), a long Malayalam word overflowed (body has
    `overflow-wrap: break-word`), the card buttons row overflowed (now wraps);
  - axe contrast failures: the light `--ok` green darkened to `#17663F`; spend jar labels moved
    to ink text with a coloured dot;
  - I briefly overwrote `apps/user/src/more/more.module.css`, which other screens use; it was
    restored and the More page got its own `MorePage.module.css`;
  - `pwa.spec.ts` expected the old theme colour `#1D2BD8`; now `#0A1233`.
- A fresh reviewer read the whole branch. No critical findings; the important ones (white text
  on lime in dark mode, stale Home help text) were fixed with tests first. The rest is in §17
  "Left for later".
- Before and after screenshots of 8 screens in dark and light were sent to the owner as
  `redesign-f-before-after.zip` (not in the repo).
- Pushing from the session was refused twice: once by the session's safety check, then because
  the owner's GitHub account wasn't connected to Claude. The owner applied the update packages
  instead: the public package to `~/Github/debt-free-tracker` on 21 Dec (the default path
  didn't exist), then committed and pushed. No Supabase change was needed.
- Then the owner asked for a complete handoff, an SRS and a BFRD before deleting the chat:
  this update, `docs/SRS.md` and `docs/BFRD.md`.

### 21 Dec: Your data (backup, restore, erase) fixed

- A new session read the four documents, cloned the public repo and fixed GAP-01–04 and
  GAP-04a. Design: `docs/superpowers/specs/2026-12-21-your-data-backup-restore-erase-design.md`;
  plan: `docs/superpowers/plans/2026-12-21-your-data-backup-restore-erase.md`.
- The owner's rules: "erase all" means everything related to the user. A group or project the
  user owns that others joined stays for them **view-only** (they can see it, nobody can edit or
  add). One the user only joined: "Asha simply leaves, others keep working". Done with database
  functions (the owner chose this over many app calls or an Edge Function).
- Screens were shown as real-app screenshots (dark and light) and approved before building; the
  build uses only existing components and styles (the Business banner style for the view-only
  note, `small muted` for the erase line).
- Backup files are now version 2 (`{ app, version: 2, exported_at, data }`); version 1 files
  still restore (debts, savings, goals and settings; spends stay as they are).
- Restore runs as the user (row-level security applies), which is safer than the spec's first
  idea of a security-definer function; the closed-tab and "Paid from" cases are handled.
- The session still couldn't push (GitHub not linked), so the work went out as update packages.

### 22 Dec: Events, Edit spend, Split in the bar

- The owner asked for the v2.1 addendum's "Cause" (renamed **Event**; Malayalam **ഇവന്റ്**), an
  Edit spend screen, and Split one tap away in the bottom bar. Design:
  `docs/superpowers/specs/2026-12-21-events-design.md`; plan:
  `docs/superpowers/plans/2026-12-22-events-edit-spend-bottom-bar.md`. The screens were shown
  as real-app mocks (dark and light, branch `mock/events-screens`, never merged) and approved
  before building. The build uses only existing components and styles.
- **Events:** a label on spends (`expenses.event_id`, table `spend_events`). Every total that
  reads spends ignores the column, so nothing counts twice. Deleting an event keeps its spends.
  The event page has totals, a budget bar, breakdowns, every spend and PDF / CSV (English only).
  Backup, restore and erase include events.
- **Edit spend:** the Add an expense form in edit mode, opened from the Spend page's entries
  list (the month chosen in "Where the money went") or from an event page (any date). Amount,
  Paid from, Date, Note, Category and Event can change; Delete spend is two taps. A spend on a
  shop tab or card keeps that link unless Paid from is changed.
- **Bottom bar:** Home · Spend · Debts · Business · Split · More. Business and Split each show
  only when their flag is on. Split left the More page; More got an **Events** item
  (`/spend#events`). The tour's More line and the Help text no longer name Split.
- **Behaviours to know:**
  - Editing a spend needs the internet. Offline, the form shows its offline note and Save is
    disabled. A spend still waiting in the outbox can only be deleted, as before.
  - A spend saved offline with an event that is closed or deleted before it syncs is saved
    **without the event**, never marked failed (otherwise it would drop out of the month).
  - Only a new or changed link to a closed event is refused (hint `event_closed`); editing the
    amount or note of a spend already in a closed event works.
  - Event dates are information only: a spend dated outside them can still be linked.
  - There is no sample event in the demo data (the demo has no sample spends, so the Events
    section shows its empty state).
- The session couldn't push, so the work goes out as update packages (§15).

### 23 Dec: Glass bottom bar, full Undo

- The owner asked for a glass look for the phone bottom bar and for Undo to bring a deleted spend
  back with everything you can see on it. Design: `docs/superpowers/specs/2026-12-23-glass-bar-and-undo-design.md`;
  the bar look (option A) was chosen from boards before building.
- **Bottom bar (phones, ≤ 760 px):** a floating Liquid Glass pill, 12 px from the bottom and side
  edges, 64 px tall, blurred and saturated background with a light edge and top shine. The active
  tab sits in a soft capsule; the underline and icon pill are hidden. Without `backdrop-filter`
  it falls back to a solid `surf` bar. Page bottom padding and the toast moved up to clear it; the
  `--tabbar-h` token is gone. Desktop top tabs, tab order and labels are unchanged. CSS only, in
  the shared `TabNav` phone block.
- **Undo of a deleted spend:** new function `undo_delete_spend` (migration
  `20261223000100_undo_spend.sql`, API `undoDeleteSpend`, whitelisted in `scripts/gen-db-types.mjs`).
  The spend returns with its id, event and shop tab even if the event or tab was closed meanwhile;
  the event or tab stays closed. Pressing Undo twice gives one spend and no error. An event or tab deleted since comes back as
  no link. Undo does not keep `created_at`, so the spend may move to the top of its day.
- **Behaviour to know:** `undo_delete_spend` with a fresh id would insert a spend on one of the
  caller's own closed events or tabs. Accepted: it only affects the caller's own data, and row
  an event or tab of someone else is not visible, so it comes back unlinked.
- Order for the package: copy the files, `db push`, then push (§15).

### 24 Dec: Floating +

- The owner asked for one floating + button on Business and Spend instead of top Add buttons
  (design `docs/superpowers/specs/2026-12-24-floating-plus-design.md`; look chosen from boards, option 2a).
- **`Fab` and `FabMenu` in `@dft/ui`:** lime 54 px circle, above the glass bar on phones, bottom-right
  on desktop. New i18n key `bz_fab_menu` ("Add to project").
- **Business project:** on Overview the + opens a small glass menu (Add expense, New order); on
  Expenses, Orders and Products it opens that Add form. No + on Settle up, Settings, invoice, doc, or
  any tab of a closed or locked project. On phones the top Add buttons are hidden (`.topAdd` in
  `business.module.css`); on desktop both show with the same name, so tests use `.first()` for the top one.
- **Spend:** the + opens Add an expense (`SpendSheet`); the two-tap save is unchanged.
- Esc (`useEscape`), a tap on the dim, or Tab away closes the menu; focus returns to the +; the opened Sheet's `useDialogFocus` returns focus to the +. Tests:
  `ui/test/components.test.tsx`, `business-fab.spec.ts`, `spend-fab.spec.ts`.
- No migration. Package order: copy the files, then push (§15).

### 24 Dec: Offline sync

- The owner chose (23 Dec decision list, "3. Offline sync", all recommended options): every save
  is instant and syncs in the background; Split and Business queue offline too; your own data:
  the change that **reaches the server last** wins; shared items someone else changed, closed or
  locked, or that you were removed from, go to a "Couldn't sync" list with Keep mine / Discard.
  Design `docs/superpowers/specs/2026-12-24-offline-sync-design.md`, plan
  `docs/superpowers/plans/2026-12-24-offline-sync.md` (14 tasks, each reviewed).
- **The queue** (`apps/user/src/sync/`): one record per change in IndexedDB (`dft-sync`),
  per user, with receipt and photo files kept beside them. One tab sends at a time (Web Locks),
  in order; it tries on save, when back online, when the app comes to the front, every 30 s
  while changes wait, and at sign-in. A network error backs off 2, 4, 8 … 60 s. The old spend
  outbox (`dft.outbox.<uid>`) moves into the queue on first start.
- **Nothing is sent twice:** the phone makes every new row's id; a repeat of a landed insert
  counts as done; a lost answer after a 20 s timeout is checked (`echo`) before calling it a
  clash.
- **Instant display:** waiting changes are laid over the loaded data when a screen reads it
  (`sync/overlays/`), so a refetch can't hide them; a row shows **Waiting to sync** until it
  lands. A change made to a row still waiting builds on it (no false clash).
- **Shared items** carry the `updated_at` the phone last saw. If someone changed it meanwhile,
  the change goes to **More › Sync** ("Couldn't sync"): Keep mine (send it anyway), Try again
  (for a refusal), or a two-tap Discard that also drops the changes that depend on it (for
  example the expenses of a group that couldn't be made). Closed, view-only and removed items
  offer Discard only.
- **Needs the internet** (owner decision 4; the control is disabled with "This needs the
  internet."): sign in and sign up, change password or email, restore from a file, erase all
  data, delete account, turning on phone notifications, loading or clearing sample data, and
  opening a receipt not kept on this phone. A receipt uploaded from this phone, or opened here
  once, is kept on it for that user (`seen.<uid>.<path>`), so it opens offline; signing out
  removes them. Invoices made offline show "Number given when synced"; Share and PDF wait for it.
- **Sign out with changes waiting** warns first; the changes stay on the phone and sync next
  time that person signs in there. Another person signing in on the same phone never sends them.
- Two migrations (§6 items 16 and 17). **Order for the package: copy the files, `db push`, then
  push (§15).**
- Last fixes before the docs (Task 14): a queue read that began before a new change was saved
  could hide that change until the next send pass (it now reads again); a receipt download
  that ends after signing out no longer keeps a copy; a receipt uploaded from this phone stays
  kept after it lands; two e2e tests no longer read the fake server or the screen too early.

### 25 Dec: Add/Edit parity

- The owner asked that whatever you could choose when you created something, you can see and
  change when you edit it (design `docs/superpowers/specs/2026-12-24-form-parity-design.md`, plan
  `docs/superpowers/plans/2026-12-24-form-parity.md`, owner questions Q1–Q3 answered yes as
  recommended). Built on branch `claude/form-parity`, after the offline-sync work.
- **One form per entity.** Add and Edit differ only in the title, the prefilled values and the
  footer. **`FormActions` and `DeleteLink` in `@dft/ui`:** Add has one lime primary; Edit has
  **Save changes** and under it a `--late` text **Delete** that arms to **Tap again to delete** for
  3.5 s (it disarms if it is disabled meanwhile). A note about deleting (`evn_delete_note`,
  `tab_delete_note`) shows only with Delete. **No form has Cancel**; the sheet's × closes it.
  Spend Add keeps its two-tap save and has no primary.
- **Delete moved into Edit** for debts, investments, goals, split expenses, shop tabs and spend
  funds (funds gained an Edit form, Q1). Business project delete stays on its Settings tab: type
  the project name (focus goes to the field when the block opens).
- **Every payment can be edited** (tap its row): debt payments (`update_debt_payment`, the server
  works the balance out again), investment payments, shop tab payments, business bill payments and
  order payments. Amount limits count the payment being edited as unpaid (bill: left + this; tab:
  due + this; order: left + this, also in the header "₹x of ₹y received"). New offline-queue op
  kinds `debtPayment.update`, `investmentPayment.update`, `tabPayment.update`; edits save at once
  and sync later. An edit of a payment another phone deleted lands in "Couldn't sync"
  (`payment_gone`).
- **Delete with Undo, held 5 s:** deleting a debt payment or a business bill payment, and editing
  a debt payment, is kept on the phone for the toast's 5 s (`notBefore` on the queued op; the
  runner wakes itself when it ends). Undo in that time cancels it, so the server never hears of
  it; a change already sent is never sent back. Later changes to the same debt or bill wait
  behind it. Visible: the row's "Waiting to sync" tag shows for those 5 s even online.
- **Edits send only what changed:** debt, investment and goal Edit compare with the form as it
  opened, so a balance another phone moved meanwhile is kept, and Undo puts back only those
  fields.
- **Never sent without a base:** a shared edit queued behind its create (`{after}`) takes that
  create's version when it is sent; if none is known it lands in "Couldn't sync" (`changed`, Keep
  mine works) rather than going out unchecked.
- **Card form** is one list (Statement day and Due day required, then "Bill details (optional)").
  **Business bill Edit** shows the Paid? chips, Paid by and Mode as Add does, with inline errors
  when the status doesn't fit the payments. **Shop tab Edit** shows the first purchase; its chip is
  only changed if you pick another (re-tapping the pressed one keeps its category).
- **Owner-only controls** (split group name and member removal, business project fields) are shown
  disabled with "Only the owner can change this."; removing a member or partner with entries shows
  an inline error on that row. Split member × buttons are named "Delete Members 3" and so on.
- **320 px Malayalam:** the sweep `apps/user/e2e/forms.spec.ts` opens every Add and Edit sheet with
  sample data: no Cancel anywhere, Edit ends with Save changes then Delete, and every footer fits
  at 320 px in Malayalam. It found the split group page's buttons running off a 320 px screen in
  Malayalam (now wrapped). Not fixed (not a form): on the business Expenses tab at 320 px in
  Malayalam, a bill's "₹x left · Pay" pill can sit over a long payer name in the row.
- Removed i18n keys no form uses now: `tab_delete`, `tab_pay_del`, `del_group_sure`, `bl_pay_del`,
  `bz_delete_exp`, `bz_delete_product`, `bz_delete_order`, `bz_delete_pay`, `bz_delete_payout`.
- **Malayalam for a native speaker to check** (added in this work):

  | Key | English | Malayalam |
  |---|---|---|
  | `save_changes` | Save changes | മാറ്റങ്ങൾ സേവ് ചെയ്യുക |
  | `edit_payment` | Edit payment | പണമടവ് തിരുത്തുക |
  | `edit_settle` | Edit settlement | തീർപ്പാക്കൽ തിരുത്തുക |
  | `bz_edit_payout` | Edit payout | കൈമാറ്റം മാറ്റുക |
  | `cb_details` | Bill details (optional) | ബിൽ വിവരങ്ങൾ (ഐച്ഛികം) |
  | `member_used` | {name} is in an expense or settlement, so they can't be removed. | {name} ഒരു ചെലവിലോ തീർപ്പാക്കലിലോ ഉള്ളതിനാൽ നീക്കാൻ കഴിയില്ല. |
  | `bl_err_none_paid` | Already paid {x}. Remove that payment first, or pick Part paid. | ഇതിനകം {x} കൊടുത്തു. ആദ്യം ആ പണമടവ് നീക്കുക, അല്ലെങ്കിൽ 'ഭാഗികമായി കൊടുത്തു' തിരഞ്ഞെടുക്കുക. |
  | `bl_err_part_full` | Already paid {x}, the whole bill. Pick Paid in full, or remove a payment first. | {x} ഇതിനകം കൊടുത്തു, ബിൽ മുഴുവൻ. 'മുഴുവൻ കൊടുത്തു' തിരഞ്ഞെടുക്കുക, അല്ലെങ്കിൽ ആദ്യം ഒരു പണമടവ് നീക്കുക. |
  | `bl_full_rest` | {x} more will be saved as paid today. | ബാക്കി {x} ഇന്ന് കൊടുത്തതായി സേവ് ചെയ്യും. |
  | `bl_part_many` | Paid in {n} payments. Tap a payment below to change it. | {n} പണമടവുകളായി കൊടുത്തു. മാറ്റാൻ താഴെയുള്ള പണമടവിൽ ടാപ്പ് ചെയ്യൂ. |
  | `tab_first_keep` | To remove the first purchase, delete it from the tab's history. | ആദ്യ വാങ്ങൽ നീക്കാൻ, പറ്റിന്റെ ചരിത്രത്തിൽ നിന്ന് അത് ഇല്ലാതാക്കുക. |
  | `inv_pay_for` | For the payment due {d} | {d} തീയതിയിലെ അടവിന് |
  | `fund_edit` | Edit fund | ഫണ്ട് തിരുത്തുക |
  | (screen-reader name of a split member ×) | Delete Members 3 | ഇല്ലാതാക്കുക അംഗങ്ങൾ 3 (two keys joined; word order) |

- Tests: `ui/test/components.test.tsx` (FormActions, DeleteLink, ChipGroup), `core` and SQL
  `99g_form_parity` for the payment maths, `sync/runner.test.ts` (holds), and per area
  `debts`, `cards`, `savings`, `tabs`, `spend-edit`, `events`, `habits`, `split`, `business`,
  `business-bills`, `forms.spec.ts`.
- One migration (§6 item 18), after the offline-sync ones (items 16 and 17). Package order: copy
  the files, `db push --linked`, then push (§15).

### 26 Dec: Cards, Others, Home, Spending, + menu, Rent & bills

From the owner's PRD, then two later requests: rent, and utility bills, both personal and per Business
project. Spec `docs/superpowers/specs/2026-12-26-cards-home-sprint-design.md`.

- **Cards.** "Credit cards" is now "Cards" and "Add a credit card" is "Add a Card". One list; each card
  is drawn as a card with a Credit or Debit pill. `debts.card_kind` is `credit`, `debit` or null
  (null = credit). **A debit card is never a debt:** `useDebts()` drops debit cards in one place;
  only screens that need every card use `useAllDebts()` (Cards, Paid from, the report's names). The
  function and the admin page filter with `isDebitCard`. Credit → Debit only at ₹0.
- **Others needs a description** wherever it can be picked: spend, loan and Pay Later type, goal, event,
  Split expense, Business expense. Spend, debt and event use their notes; the other three have a new
  `note` (120 characters). Old records are asked for one when next edited. A new event starts with no
  type picked.
- **Home order:** Safe to spend, Monthly expenditure (six bars, no new request), Due now, the debt-free
  card. **Spending:** Shop tabs, Events and Add expense + pills under Safe to spend.
- **Month label:** a salary month is named after the month it starts in, or the next month when the
  salary day is after the 15th.
- **+ menu:** an icon beside each option. **More:** Add a Card, and Rent & bills.
- **Rent & bills** (`/bills`, and a section on a project's Expenses tab). `recurring_bills` holds both;
  exactly one of `user_id` and `project_id` is set. Next due = `start_date` + `paid_count` ×
  `every_months` (`billDue`). `bill_pay` records the spend or project expense and moves the date on,
  once, even from two phones; `bill_unpay` undoes only the bill's own last payment. Reminders 2 days
  before, on the day, then daily until paid. They do not follow the "days before" setting or the
  "Business bills due" switch. At most 50 per person and 50 per project.
- **Offline banner:** it was white on cream in dark mode, because `--amber-soft` was never defined. It is
  now a tint of `--warn` on `--bg` (`install.module.css`); e2e checks at least 4.5:1 in both themes.
- Accepted limits: bills reload when a screen opens, not in real time; two phones editing the same
  personal bill keep the last change; the 50 cap is a count without a lock.
- Two migrations (§6 items 19 and 20) **and a function deploy**: order at the top of this file.
- **Malayalam for a native speaker to check** (new or changed in this work; ⏎ marks a line break):

  | Key | English | Malayalam |
  |---|---|---|
  | `t_card` | Card | കാർഡ് |
  | `card_use` | Card usage | കാർഡ് ഉപയോഗം |
  | `no_cards` | No cards added. | കാർഡുകൾ ചേർത്തിട്ടില്ല. |
  | `am_debt_d` | Loans, credit cards & repayments | ലോണുകൾ, ക്രെഡിറ്റ് കാർഡുകൾ, തിരിച്ചടവ് |
  | `am_inv_d` | Portfolios & coverage policies | നിക്ഷേപങ്ങളും ഇൻഷുറൻസ് പോളിസികളും |
  | `am_goal_d` | Targets for future dreams & funds | ഭാവി സ്വപ്നങ്ങൾക്കും നിധികൾക്കുമുള്ള ലക്ഷ്യങ്ങൾ |
  | `am_exp_d` | Split costs with friends or family | സുഹൃത്തുക്കളോ കുടുംബമോ ആയി ചെലവ് പങ്കിടുക |
  | `d_cards` | Cards | കാർഡുകൾ |
  | `cc_lead` | Your credit and debit cards. See each credit card’s bill and how much of its limit you use, and what you spent with each debit card. | നിങ്ങളുടെ ക്രെഡിറ്റ്, ഡെബിറ്റ് കാർഡുകൾ. ഓരോ ക്രെഡിറ്റ് കാർഡിന്റെയും ബില്ലും ലിമിറ്റിന്റെ ഉപയോഗവും, ഓരോ ഡെബിറ്റ് കാർഡിലും ചെലവാക്കിയതും കാണാം. |
  | `cc_add` | Add a Card | കാർഡ് ചേർക്കുക |
  | `f_cards` | Cards | കാർഡുകൾ |
  | `sp_add_pill` | Add expense + | ചെലവ് ചേർക്കുക + |
  | `am_spend_d` | Daily spending, bills & purchases | ദിവസച്ചെലവ്, ബില്ലുകൾ, വാങ്ങലുകൾ |
  | `hg_home_s` | Safe to spend today is at the top; tap Add an expense to log spending in two taps. ⏎ Monthly expenditure shows what you spent in each of the last 6 months. ⏎ Due now lists each payment that is due, once, with Mark paid. ⏎ The debt-free card shows the month you can be debt-free and how much is paid off; tap it for the full plan on Debts. | മുകളിൽ ഇന്ന് സുരക്ഷിതമായി ചെലവാക്കാവുന്നത് കാണാം; രണ്ട് ടാപ്പിൽ ചെലവ് രേഖപ്പെടുത്താൻ ചെലവ് ചേർക്കുക അമർത്തുക. ⏎ മാസച്ചെലവ് എന്നതിൽ കഴിഞ്ഞ 6 മാസം ഓരോന്നിലും എത്ര ചെലവായെന്ന് കാണാം. ⏎ ഇപ്പോൾ അടയ്ക്കേണ്ടവ എന്നതിൽ ഓരോ അടവും ഒരിക്കൽ മാത്രം, അടച്ചു എന്ന് രേഖപ്പെടുത്താനുള്ള ബട്ടണോടെ കാണാം. ⏎ കടമില്ലാത്ത കാർഡിൽ കടമില്ലാത്തവരാകുന്ന മാസവും എത്ര അടച്ചുതീർത്തു എന്നതും കാണാം; മുഴുവൻ പ്ലാൻ കാണാൻ അതിൽ ടാപ്പ് ചെയ്യുക. |
  | `hg_cards_t` | Cards | കാർഡുകൾ |
  | `hg_cards_p` | Credit cards: how much of each limit you use, this month’s bills, and what paying only the minimum costs. Debit cards: what you spent this month. | ക്രെഡിറ്റ് കാർഡുകൾ: ഓരോ ലിമിറ്റിന്റെയും എത്ര ഉപയോഗിച്ചു, ഈ മാസത്തെ ബില്ലുകൾ, മിനിമം മാത്രം അടച്ചാലുള്ള ചെലവ്. ഡെബിറ്റ് കാർഡുകൾ: ഈ മാസം ചെലവാക്കിയത്. |
  | `hg_cards_s` | Tap Add a Card, pick Credit or Debit, and enter its name and bank. A credit card also needs its limit, statement date and due day. ⏎ For a credit card, add the current bill now with Add current bill, or wait: the day after each statement date, the app asks for that month’s bill. ⏎ When you spend on a card, pick the card in Paid from. It counts in your jars at once. A credit card’s balance changes only with the bill; a debit card pays from your savings and has no bill. ⏎ Pay with Pay bill. Tap a credit card to see its limit, minimum due and interest. Keep usage under 30% of the limit to protect your credit score. | കാർഡ് ചേർക്കുക അമർത്തി ക്രെഡിറ്റ് അല്ലെങ്കിൽ ഡെബിറ്റ് തിരഞ്ഞെടുത്ത് പേരും ബാങ്കും നൽകുക. ക്രെഡിറ്റ് കാർഡിന് ലിമിറ്റ്, സ്റ്റേറ്റ്മെന്റ് തീയതി, അടയ്ക്കേണ്ട ദിവസം എന്നിവയും വേണം. ⏎ ക്രെഡിറ്റ് കാർഡിന് ഇപ്പോഴത്തെ ബിൽ ചേർക്കുക വഴി ഇപ്പോൾ ബിൽ ചേർക്കാം, അല്ലെങ്കിൽ കാത്തിരിക്കാം: ഓരോ സ്റ്റേറ്റ്മെന്റ് തീയതിയുടെയും പിറ്റേന്ന് ആ മാസത്തെ ബിൽ ആപ്പ് ചോദിക്കും. ⏎ കാർഡിൽ ചെലവാക്കുമ്പോൾ എവിടെ നിന്ന് എന്നതിൽ കാർഡ് തിരഞ്ഞെടുക്കുക. ജാറുകളിൽ ഉടനെ കണക്കാക്കും. ക്രെഡിറ്റ് കാർഡ് ബാക്കി ബില്ലിനൊപ്പം മാത്രം മാറും; ഡെബിറ്റ് കാർഡ് സേവിംഗ്സിൽ നിന്നാണ് കൊടുക്കുന്നത്, ബിൽ ഇല്ല. ⏎ ബിൽ അടയ്ക്കുക വഴി അടയ്ക്കുക. ലിമിറ്റ്, മിനിമം തുക, പലിശ എന്നിവ കാണാൻ ക്രെഡിറ്റ് കാർഡിൽ അമർത്തുക. ക്രെഡിറ്റ് സ്കോർ സംരക്ഷിക്കാൻ ലിമിറ്റിന്റെ 30%-ൽ താഴെ ഉപയോഗിക്കുക. |
  | `hm_spent_h` | Monthly expenditure | മാസച്ചെലവ് |
  | `hm_spent_sub` | Last 6 months | കഴിഞ്ഞ 6 മാസം |
  | `oth_err` | Add a short description for Others. | 'മറ്റുള്ളവ' എന്തിനാണെന്ന് ചുരുക്കി എഴുതുക. |
  | `edit_card` | Edit card | കാർഡ് തിരുത്തുക |
  | `card_type` | Card type | കാർഡ് തരം |
  | `card_credit` | Credit | ക്രെഡിറ്റ് |
  | `card_debit` | Debit | ഡെബിറ്റ് |
  | `card_debit_note` | Spends paid with this card come from your savings. No bill or balance. | ഈ കാർഡിൽ കൊടുക്കുന്നത് നിങ്ങളുടെ സേവിംഗ്സിൽ നിന്നാണ്. ബില്ലോ ബാക്കിയോ ഇല്ല. |
  | `card_debit_bill` | Pay off this card's {x} bill first, then switch it to Debit. | ആദ്യം ഈ കാർഡിന്റെ {x} ബിൽ അടയ്ക്കുക, എന്നിട്ട് ഡെബിറ്റ് ആക്കുക. |
  | `card_spent` | Spent this month | ഈ മാസം ചെലവാക്കിയത് |
  | `card_from_sav` | Pays from savings · No bill | സേവിംഗ്സിൽ നിന്ന് · ബിൽ ഇല്ല |
  | `ok_debit_added` | Debit card added. Pick it in Paid from when you spend. | ഡെബിറ്റ് കാർഡ് ചേർത്തു. ചെലവ് ചേർക്കുമ്പോൾ അത് തിരഞ്ഞെടുക്കാം. |
  | `oth_desc` | Describe it | എന്തിനെന്ന് എഴുതുക |
  | `oth_ph` | e.g. Gift for Amma | ഉദാ: അമ്മയ്ക്ക് സമ്മാനം |
  | `sp_save_exp` | Save expense | ചെലവ് സേവ് ചെയ്യുക |
  | `evn_err_kind` | Pick what kind of event this is. | ഏതു തരം പരിപാടിയാണെന്ന് തിരഞ്ഞെടുക്കുക. |
  | `rb_h` | Rent & bills | വാടകയും ബില്ലുകളും |
  | `rb_lead` | Rent, electricity, water and other bills you pay again and again. | വാടക, വൈദ്യുതി, വെള്ളം തുടങ്ങി നിങ്ങൾ പതിവായി അടയ്ക്കുന്ന ബില്ലുകൾ. |
  | `rb_add` | Add rent or bill | വാടക / ബിൽ ചേർക്കുക |
  | `rb_edit` | Edit rent or bill | വാടക / ബിൽ തിരുത്തുക |
  | `rb_none` | No rent or bills yet | വാടകയോ ബില്ലോ ചേർത്തിട്ടില്ല |
  | `rb_none_p` | Add it once. Each time you mark it paid, the next due date shows here. | ഒരിക്കൽ ചേർത്താൽ മതി. ഓരോ തവണ അടച്ചെന്ന് രേഖപ്പെടുത്തുമ്പോഴും അടുത്ത തീയതി ഇവിടെ കാണാം. |
  | `rb_k_rent` | Rent | വാടക |
  | `rb_k_electricity` | Electricity | വൈദ്യുതി |
  | `rb_k_water` | Water | വെള്ളം |
  | `rb_k_gas` | Gas | ഗ്യാസ് |
  | `rb_k_internet` | Internet | ഇന്റർനെറ്റ് |
  | `rb_k_phone` | Phone | ഫോൺ |
  | `rb_k_other` | Others | മറ്റുള്ളവ |
  | `rb_first` | First due date | ആദ്യം അടയ്ക്കേണ്ട തീയതി |
  | `rb_first_h` | If you change this or the frequency, dates start again from here. | ഇതോ ഇടവേളയോ മാറ്റിയാൽ തീയതികൾ ഇവിടെ നിന്ന് വീണ്ടും തുടങ്ങും. |
  | `rb_details` | Details (optional) | വിവരങ്ങൾ (വേണമെങ്കിൽ) |
  | `rb_err_limit` | You can keep up to 50 bills in a list. Delete one first. | ഒരു ലിസ്റ്റിൽ 50 ബില്ലുകൾ വരെ സൂക്ഷിക്കാം. ആദ്യം ഒന്ന് ഡിലീറ്റ് ചെയ്യുക. |
  | `fq_2months` | Every 2 months | രണ്ട് മാസത്തിലൊരിക്കൽ |
  | `am_bill_d` | Rent, electricity, water & more | വാടക, വൈദ്യുതി, വെള്ളം തുടങ്ങിയവ |

---

## 11. Decisions and their reasons

| Decision | Why |
|---|---|
| GitHub Pages, not Vercel | Free with no domain. Vercel config is kept (`vercel.json`), so moving later needs no code change. |
| HashRouter on Pages (`#/` URLs) | Pages can't rewrite every path to `index.html`. |
| Public repo hosts; private repo kept | Pages is free only for public repos. There are no secrets in the code. |
| Only the anon key in GitHub Variables | It is public by design; RLS protects the data. |
| Custom SMTP through a dedicated Gmail account | The free tier needs it to edit templates and to reach real users, and it keeps the personal email private. |
| 6-digit email codes, not links | They work in an installed PWA and avoid the localhost link problem. |
| Recovery codes removed | The owner's call: email codes are enough, and they're simpler for users. |
| A card spend doesn't change the card balance | Otherwise the monthly bill would count spends twice. The report leaves card bills out for the same reason. |
| A new card asks only for its details first | The owner's call: collect the basic details first, the bill later. |
| Calculations only in `packages/core` | So they can be tested in isolation and shared with the Edge Functions. |
| Sample data only for empty accounts during the tour | Never mix samples into real data. Clearing deletes only `is_sample` rows. |
| Tour done stored per device (localStorage) | No migration needed. The cost: a new device may offer the tour again after sign-up there. |
| Tour offered before the install prompt | First learn the app, then install it. |
| Business PDFs are drawn on a canvas, then wrapped as JPEG pages | ₹ and Malayalam names print correctly with no font files in the bundle. |
| A mobile-number invite links only an account that already exists | Phones aren't verified: linking at sign-up would let whoever typed a number receive that person's project. |
| Order + items saved by one RPC (`bpt_save_order`, security invoker) | One transaction, so a failed or simultaneous save can't lose or double items; RLS and the closed lock still apply. |
| `npx supabase@2` for deploys | v3.6.0 failed to bundle `_shared`. |
| One IndexedDB op queue, not TanStack persisted mutations (24 Dec) | Ordered replay with dependencies, a "Couldn't sync" state, and files (receipts, photos) kept with the change. |
| Own data: the change that reaches the server last wins (24 Dec) | Phone clocks can't be trusted; owner's answer to the spec question. |
| Two zip packages with update scripts | The session had no push access. The scripts protect `.git`, `node_modules` and `.env`, guard against the wrong folder, and remove stale and duplicate files. |

---

## 12. Known gaps, open items, ideas

**Known issues (offline sync, 24 Dec):**

- The queue runs while the app is open (no background sync in the service worker): changes
  made offline wait until the app is opened again online.
- Screens never opened before still need the internet to load (reads come from the saved
  cache, up to 7 days).
- A clash is per item, not per field: Keep mine sends your whole version of the item.
- Kept receipts take space on the phone until the receipt is removed, the bill is deleted or
  the person signs out. A receipt uploaded for a bill whose save is then discarded stays on the
  server (and on the phone until sign-out).
- The receipt upload and the bill that uses it are two changes, not one step: if the bill can't
  sync, Discard drops both, but a landed upload is not removed from storage.
- Between landing and the screens' refetch (at most 10 s) a change is shown from the overlay;
  a very slow refetch can show it from there a little longer.
- Small points left from the task reviews: a second tab can't see the version a change landed
  with in the first, so an edit made there of a row created offline sends without a base (no
  clash check) inside that short window; the first-time business details save can race a
  partner's first save; an offline-created shop tab refused by the server also drops its first
  purchase (as the spec says).
- Test flakes seen in the 24 Dec runs, older than offline sync: `auth.spec` "forgot password by
  email code" and "sign up: email code" (a sign-in/sign-out event race in the reset flow; about
  2 in 32 under load) and `events.spec.ts:454` (about 1 in 30). Retries absorb them.
- Malayalam: `sync_signout_warn_1` and the new FAQ answer `hf_7_a` were written without the
  spec table, and need the native-speaker review (§12 item 3).

**Known issues (Events, 22 Dec):** (the Undo-loses-its-event issue was fixed on 23 Dec)

- The linked-spends query in `fetchEvents` has no limit (same as tabs). It only matters past
  about 1,000 linked spends.

**Needs the owner:**

00. **After the redesign (21 Dec):**
    - Check the live site on a phone in dark and light: Home, each tab, More, and a sheet.
    - If the private repo hasn't been updated yet: unzip `debt-free-private.zip` and run
      `bash ~/Downloads/debt-free-private/update-private.sh <private repo folder>`, then commit
      and push.
    - If a later Claude session must push: connect GitHub at https://claude.ai/connect-github
      and install the Claude GitHub App on the repo, then start the session with that repo
      selected.
    - Decide the redesign rulings in §17 you want changed (for example one banner at a time on
      Home, or a badge on the Business tab).

0. **Version 2 follow-ups (20 Dec):**
   - Redeploy `send-reminders` if it wasn't done after v2. On the Mac:
     ```bash
     cd ~/github/debt-free-tracker
     ```
     ```bash
     node scripts/copy-core-to-functions.mjs && npx supabase@2 functions deploy send-reminders --project-ref wphfrmrqoejwsitbgcfy
     ```
   - The GitHub Actions runs CI #12 and Deploy #15 failed on the "delete fixes" push. Their
     details were never read, because the session got 403 from GitHub. Open each failed run and
     screenshot the step shown in red. Later runs (v2) went live, so these may already be fixed.
   - **Backup and Erase gaps: fixed 21 Dec** (branch `claude/data-erase-restore`, migration
     `20261221000100_your_data`; see §6 item 13 and §10 "21 Dec: Your data"). Run
     `npx supabase@2 db push --linked` after applying the package.
     - Left for the owner: **Delete my account** still hands an owned shared group or project to
       the earliest joined member (unchanged, by decision). A view-only group whose remaining
       members later delete their accounts stays in the database with nobody in it (harmless,
       invisible to everyone).
     - People left in a view-only group or project can't leave it (there is no "leave" feature
       yet); erasing their data or deleting the account takes them out.
     - Restore puts rows back one at a time: about 1.6 s for 5,000 spends locally. A file with
       20,000+ rows could reach Supabase's 8 s statement limit; batch it if that ever happens.
     - Receipt files of a view-only project can be read but not added or removed (storage
       policies use `bpt_folder_writable`).
   - Decide on the redesign open questions in `UI_UX_SPEC.md`. For example: should a nearly
     empty salary jar show red, or amber?

1. **Confirm production migrations** `…000400_admin_users_paged`,
   `…20261217000100_cards_paid_with` and the new `…20261218000100_business_tracker` are
   applied:

   ```bash
   npx supabase@2 migration list --linked
   ```

   If not:

   ```bash
   npx supabase@2 db push --linked
   ```

2. **Push reminders end to end:**
   - VAPID keys in the function secrets and in the GitHub Variable;
   - the cron job active;
   - a real phone test.
3. **Malayalam review** by a native speaker, especially the text added after the first build:
   Help, tour, screen states, cards, spending.
4. **Privacy policy and Terms** need real legal text and a contact email; the in-app pages are
   placeholders. Help's FAQ has no contact address because none exists yet.
5. **Same-origin risk on github.io:** any other Pages site on the `gptech-ctrl` account shares
   browser storage with this app. Don't publish untrusted Pages sites from that account, or
   move to a custom domain.
6. If Supabase ever moves to a custom domain, add it to the CSP (`vercel.json` files and the
   Pages meta CSP).

**Product and tech follow-ups:**

- **Known issue (before this branch, found 22 Dec):** a spend added from a screen where that
  month isn't loaded, followed by a full page reload within about 30 seconds, can briefly show
  the old month total from the saved cache. This was there before this branch; it fixes itself
  on the next refresh.
- Events (22 Dec), by design:
  - ~~Editing a spend needs the internet~~: since offline sync (24 Dec) a spend can be edited
    offline too.
  - A spend saved offline with an event that is closed or deleted before it syncs is saved
    without the event.
  - There is no sample event in the demo data.
  - Not built: editing a spend still waiting offline, an admin screen for events, events shared
    with Split or Business, budgets per category inside an event.
- `email_for_reset` (reset by mobile number) still reveals whether a number is registered.
  It is rate-limited; to close it fully, send the code server-side.
- Offline writes: since 24 Dec every change queues (offline sync); only the online-only list
  in §16.5 needs the internet.
- Calendar investment rows link to `/savings`; they could link to the investment itself.
- No push notifications for split expenses.
- Forms use plain controlled React; validation lives in core and api helpers.
- The tour "done" flag is per device. It could move to a profile column if wanted.
- Lighthouse 12 has no PWA score; PWA behaviour is covered by `pwa.spec.ts`.
- Business tracker, small points from the final review:
  - a failed expense save with a file attached shows the file message instead of the real
    reason, and uploads the file again on retry;
  - deleting a project removes its receipt files before the project row;
  - the invoice total (tax, discount capped at the subtotal) can differ from the order total;
  - a new version of an invoice saved without a number stays without one;
  - percents under 100 are shown to partners as typed; share changes aren't in the activity;
  - business image fields accept any URL (a non-`data:` URL would break PDF export);
  - a sheet open when the owner closes the project vanishes without a message.
- Possible next features from the reels: more Learn modules, a share card for progress,
  income tracking beyond salary.
- Redesign follow-ups: see §17 "Left for later" (aria-current on the More tab, sample loaders
  that ignore feature flags, no badge on the Business tab, tour stop 5 wording, two contrast
  ratios just under 4.5:1). Also: sheets opened from the header (+, add expense) stay open when
  you press Back to another screen; that was so before the redesign too.
- Not built from the F drawings (on purpose, to keep every feature): the Loans / Cards / Shop
  tab layout on Debts, the Add spend number keypad, month arrows on the report. The screens use
  the F look with their existing structure.

---

## 13. Troubleshooting (problems already met)

| Symptom | Cause / fix |
|---|---|
| `corepack enable` → EACCES; `pnpm: command not found` | Global npm folder permissions. Use `npx pnpm@10 …` or install pnpm with `npm i -g pnpm` into a user-owned prefix. |
| `brew: command not found` | No Homebrew. Use `npx supabase@2 …` for every Supabase CLI command. |
| `supabase start` → Docker not found | No local stack. Work against the hosted project with `--linked` / `--remote`. |
| `Access token not provided` | Run `npx supabase@2 login` first. |
| `db push` targets 127.0.0.1:54322 | Add `--linked` (or `--remote`). |
| `trigger … does not exist` during `db push` | Duplicate migration files (`… 2.sql`). Remove the duplicates (the update scripts do this), then push again. |
| Function deploy: "failed to read `_shared/…`", "Module not found" | Run `node scripts/copy-core-to-functions.mjs` in the **updated** repo, and deploy with `npx supabase@2`. |
| Site: "Can't reach the server" / "No API key found" | The GitHub Variables are missing or wrong. Set them, then re-run the Pages workflow. |
| Reset email has a link to localhost | The Site URL is still local, and the templates aren't the code templates. See §9. |
| "Code expired" with a fresh code | The OTP length was 8 while the app takes 6. Set it to 6 and the expiry to 600 s. |
| New features don't show after a deploy | The service worker cache: close and reopen the app, or check that the right repo folder was updated and pushed. |
| GitHub Desktop "index.lock: File exists" | Quit GitHub Desktop, run `rm -f .git/index.lock` in the repo, and reopen. |
| Port 5173/5174 in use | An old `pnpm dev` is still running. Stop it, or close that terminal. |
| No install option for the PWA | Not available in `pnpm dev`. Use the hosted site (HTTPS). On iPhone: Share → Add to Home Screen. |
| `update-public.sh: No such file or directory` | The zip wasn't unzipped, or macOS named the folder `debt-free-public 2` because an older copy was there. Check with `ls -d ~/Downloads/debt-free-public*` and use the newest folder (quote names with spaces). |
| `Can't find a GitHub Desktop repo at: …/Documents/GitHub/debt-free-Tracker` | That folder doesn't exist on this Mac. Pass the repo folder after the script name: `~/Github/debt-free-tracker` (see §2). |
| Never paste URLs with `access_token` / `refresh_token` | If it happens, revoke that user's sessions: `delete from auth.sessions where user_id = (select id from auth.users where email = '…');` |

---

## 14. Documents and demos made outside the repo

These are Claude artifacts in the original account. They are private to that account, so
another account can't open them; export or share them from the original account if needed.

- Requirements, BRD & FRD (8 Dec): 10 business requirements, about 90 functional
  requirements, 12 non-functional requirements, a traceability table.
- User stories & acceptance criteria (8 Dec): 44 stories in 12 epics, Given/When/Then.
- Pitch deck (8 Dec): 11 slides with speaker notes. Placeholders in [brackets] still need
  filling.
- HTML browser demo (9 Dec): the same as `pnpm demo:build`.
- Test report (10 Dec): 460 checks, all passing, 11 defects fixed. The test counts have grown
  since (§7).
- **Design board** (20 Dec): every redesign direction, A to F, as phone screens. It's a private
  artifact on the original account: https://claude.ai/artifact/2Jf1yqAodZLEuAtHvzt4xK. Its
  source files and screenshots are in the repo at `docs/design/redesign-board/`. The F screens are fully described in `UI_UX_SPEC.md` Part B.
- The same board has the **F-More** page (20 Dec): where every menu item goes, and where the
  profile is, in the five-tab layout.
- **Before and after screenshots** (21 Dec): `redesign-f-before-after.zip`, 16 side-by-side
  images (8 screens, dark and light), sent to the owner as a file. Not in the repo; to make new
  ones, build the old commit in a git worktree and screenshot both at 390px.
- **Project archive** (20 Dec): `docs/PROJECT_ARCHIVE.md`, in the repo. It describes the app
  before the redesign; this handoff, `SRS.md` and `BFRD.md` describe it after.
- Whole-chat export as Markdown (9 Dec). This handoff now supersedes it.

---

## 15. Appendix: how the update packages work

The project was delivered as two zips because the session couldn't push to GitHub.

- **`debt-free-public.zip`** contains `files/` (a `git archive` of main) and
  `update-public.sh`.
  - The script defaults to `~/Documents/GitHub/debt-free-Tracker`.
  - It refuses a folder whose git remote isn't `gptech-ctrl/debt-free-Tracker`.
- **`debt-free-private.zip`** has the same files without `.github/workflows/pages.yml`, plus
  `update-private.sh <folder>`. It refuses to run on the public repo.

What each script does:

1. Copies `files/` over the repo. It never touches `.git`, `node_modules` or `.env`.
2. Deletes the files listed in it, which are files removed from the project since earlier
   versions (for example the recovery-code files).
3. Removes macOS duplicates: any `name N.ext` file whose `name.ext` sits beside it.
4. Prints "Done…". The owner then commits and pushes in GitHub Desktop.

Before sending a package, check it by running the script on a fresh clone of the public repo
and confirming the new files are there.

If the next session has push access, skip packages and push a branch instead.

---

## 16. Technical reference

### 16.1 Tech stack, with versions

| Layer | Technology | Version (from package.json) | Used for |
|---|---|---|---|
| Language | TypeScript (strict) | ~5.7 | everything except SQL |
| Runtime and tooling | Node | ≥ 20 (the owner has 24) | builds, scripts, tests |
| Package manager | pnpm (workspaces) | 10.28.0 | monorepo |
| Task runner | Turborepo | ^2.3 | `dev` / `build` / `test` / `typecheck` across packages, with caching |
| UI | React, react-dom | ^18.3 | both apps |
| Routing | react-router-dom | ^7.18 | BrowserRouter normally; HashRouter for the Pages and demo builds |
| Data fetching | @tanstack/react-query | ^5.108 | caching, retries, optimistic updates |
| Offline cache | react-query-persist-client + async-storage-persister + idb-keyval | ^5.108 / ^6.3 | query cache saved in IndexedDB (7-day max age, versioned "buster") |
| Bundler / dev server | Vite + @vitejs/plugin-react | ^6.4 / ^4.3 | dev on :5173/:5174; modes `e2e`, `pages`, `demo` |
| PWA | vite-plugin-pwa, Workbox (precaching, routing, strategies, expiration) | ^1.3 / ^7.4 | service worker, manifest, install |
| Backend | Supabase: Postgres 15+, Auth, Realtime, Storage, Edge Functions (Deno) | supabase-js ^2.120 | data, sign-in, split realtime, avatars, server jobs |
| Scheduled jobs | pg_cron + pg_net (in Postgres), Vault secrets | – | calls `send-reminders` every 30 min |
| Push | Web Push (VAPID) | – | reminders |
| Fonts | @fontsource Inter, Spectral, Noto Sans Malayalam, Noto Serif Malayalam | ^5.1 | self-hosted, cached on first use |
| Bot check (optional) | Cloudflare Turnstile | – | sign-up and sign-in |
| Email | Supabase Auth via custom SMTP (Gmail) | – | 6-digit codes, branded templates |
| Unit tests | Vitest (+ jsdom, Testing Library for `packages/ui`) | ^4.1 | core, api, i18n, user, admin, ui |
| End-to-end tests | Playwright + @axe-core/playwright | 1.63 / ^4.14 | browser tests, accessibility audit |
| Database tests | plain SQL on a throwaway Postgres (`scripts/db-test.sh`) | – | RLS, triggers, RPCs |
| Lint / format | ESLint 9 (typescript-eslint, react-hooks, react-refresh) + Prettier 3 | – | 0 warnings allowed |
| Hosting | GitHub Pages (live); Vercel config kept | – | static hosting |
| CI/CD | GitHub Actions: `ci.yml`, `pages.yml` | – | checks and deploys |

There are no other runtime dependencies on purpose. Charts, sheets, the drawer, the toasts
and the form layout are written in-house in `packages/ui`, which keeps the bundle small.

### 16.2 Architecture

```
            ┌──────────────── Browser / installed PWA ─────────────────┐
            │  apps/user (React)           apps/admin (React)           │
            │   ├ Routes (lazy per area)    ├ Dashboard, Users, Flags   │
            │   ├ TanStack Query cache ──► IndexedDB (offline reading)  │
            │   ├ outbox (offline spends) ► localStorage                │
            │   ├ drafts (session expiry) ► localStorage                │
            │   └ Service worker: precache shell, fonts, push           │
            │        uses packages: core (maths) · api (queries) ·      │
            │                       ui (components) · i18n (en/ml)      │
            └───────────────┬───────────────────────────────────────────┘
                            │ HTTPS (supabase-js, 20 s timeout, anon key + user JWT)
            ┌───────────────▼──────────────── Supabase ─────────────────┐
            │ Auth (email+password, 6-digit email codes, custom SMTP)   │
            │ PostgREST → Postgres tables with RLS (own rows only)      │
            │   RPCs: admin_* (admin check), sign-in lookups, export…   │
            │   triggers: profiles on sign-up, guards, audit, limits    │
            │ Realtime (split groups)   Storage (avatars, own folder)   │
            │ Edge Functions (Deno, service role, own auth checks):     │
            │   admin-user-action · delete-account · send-reminders     │
            │ pg_cron ─every 30 min─► pg_net ─► send-reminders ─► Web Push
            └───────────────────────────────────────────────────────────┘
   GitHub: push to main ─► Actions pages.yml ─► pnpm pages:build ─► GitHub Pages
```

**Layering rule.** `core` depends on nothing. `api` depends on `core` and supabase-js. `ui`
depends on `core`. The apps use all four. The Edge Functions get copies of `core`, `i18n` and
the api mappers through `_shared` (generated by `copy-core-to-functions.mjs`).

**Data flow, for example "Mark paid":**

1. The screen calls a mutation in `apps/user/src/<area>/data.ts`.
2. That calls the `packages/api` query, which runs supabase-js.
3. The update is optimistic: the row shows Paid at once and rolls back with a message if the
   server refuses.
4. When it settles, the related queries are invalidated and fetched again.

**Shell.** `Shell.tsx` wraps every signed-in screen:

- header: avatar, app name linking Home, the ? button, the + menu;
- tabs: bottom tabs on phones, top tabs on desktop;
- the drawer;
- all sheets (Debt, Savings and Split sheets, loaded lazily);
- the tour provider;
- the offline banner;
- the welcome and install sheets.

**Sheets** are opened through one `useSheets()` context (`debts/sheets.tsx`) using
`{ kind, id }` objects, so any screen can open any form.

### 16.3 Data model (Postgres, schema `public`)

| Table | Holds |
|---|---|
| `profiles` | one row per user: name, email, phone, DOB, income, language, currency, role (user/admin), avatar path, disabled flag, install-prompt seen. Created by trigger `handle_new_user`. |
| `user_settings` | per user: payoff strategy, extra per month, budget (income, preset, salary day, jars), retirement and NPV inputs, habits, reminders settings, last Savings tab |
| `debts` | every debt: type (loan, gold, card, chitty, paylater, lent, borrowed), lender, balance, original amount, rate, EMI or min due, due day, credit limit, **statement_day**, **last_bill_on**, **card_kind** (null = credit), notes, closed, `is_sample` |
| `debt_payments` | payments against debts (owner set by trigger) |
| `investments` / `investment_payments` | SIP, RD, FD, PPF, NPS, insurance and their paid dues; "counts toward retirement" |
| `goals` | goals with target, monthly amount, need-by date |
| `expenses` | logged spends: amount, category, date, note, **paid_with** (null = savings/bank, or a card's debt id), client id to prevent duplicates, **event_id** (null or a `spend_events` row) |
| `recurring_bills` | Rent and utility bills (26 Dec) of a person (`user_id`) or a project (`project_id`): kind, name, details, amount, months between dues, first due date, times paid |
| `spend_events` | Events (22 Dec): name, kind, dates, budget, notes, closed. `expenses.event_id` points at it (`on delete set null`) |
| `split_groups`, `split_members`, `split_expenses`, `split_expense_shares`, `split_settlements` | shared expenses; members can be invited by email or phone |
| `push_subscriptions` | Web Push endpoints per device (hidden from admins) |
| `notifications_log` | reminders already sent (so each is sent once); closed to clients |
| `app_config` | feature flags, announcement, other settings (admins edit) |
| `admin_allowlist` | emails that become admin after confirming (the real email is added in the dashboard) |
| `admin_audit` | every admin action |
| `login_events`, `usage_daily` | sign-ins and per-screen daily counts (admin dashboard) |
| `rate_limits` | counters for rate-limited lookups and actions |
| `must_change_snapshots` | detects when a temporary password has really been changed |
| `plans`, `subscriptions` | for future paid plans (Razorpay); not used yet |
| ~~`recovery_codes`~~ | dropped on 16 Dec |

**Main functions and RPCs:**

| Group | Functions |
|---|---|
| Helpers | `is_admin`, `require_admin`, `today_ist`, `due_on`, `investment_value`, `investment_grows`, `debt_is_active`, `debt_is_overdue` |
| Ownership checks | `owns_debt`, `owns_card`, `owns_investment`, `owns_event` |
| Split guards | `is_group_member`, `is_group_owner`, `guard_split_*`, `reassign_group_owner`, `link_split_invite` |
| Sign-in support | `email_for_phone_login` (checks the password first), `email_for_reset`, `email_for_identifier`, `phone_available`, `normalize_phone`, `has_accounts`, `log_login`, `log_screen`, `clear_must_change` |
| Rate limiting | `enforce_rate_limit`, `hit_rate_limit`, `request_ip` |
| Admin | `admin_dashboard`, `admin_users` (paged), `admin_user_detail`, `keep_one_admin`, `promote_confirmed_admin`, `revoke_user_sessions` |
| Data | `export_my_data` |
| Triggers | `set_updated_at`, `protect_profile_columns`, `set_debt_closed_at`, `set_payment_owner`, `snapshot_must_change` |

### 16.4 Routes

**User app** (on Pages, every path is after `#`):

| Signed out | Signed in (inside the Shell) |
|---|---|
| `/signin`, `/signup`, `/verify`, `/forgot`, `/set-password` | `/` Home |
| `/tools/rules`, `/tools/loan`, `/tools/small`, `/tools/hike` (also signed in) | `/debts`, `/debts/plan`, `/debts/breakdown`, `/debts/cards` |
| `/learn/basics`, `/learn/safety`, `/learn/quiz` (also signed in) | `/savings/investments`, `/goals`, `/retirement`, `/compare`, `/budget` |
| `/privacy`, `/terms` | `/split/*`, `/calendar`, `/spend`, `/spend/events/:id`, `/bills`, `/report`, `/money-date`, `/reminders`, `/data` |
| `/dev/gallery` (dev only) | `/profile`, `/password`, `/emi`, `/prepay`, `/help/start`, `/help/guides[/:id]`, `/help/faq` |
| | `/more` (the More page), `/business`, `/business/:id`, `/notifications` |

**Admin app:** `/signin`, `/forgot`, `/` (dashboard), `/users`, `/users/:id`, `/features`.

### 16.5 Offline and PWA design

- **Service worker** (`apps/user/src/sw/sw.ts`, injectManifest):
  - precaches the app shell;
  - SPA navigation fallback;
  - fonts cached on first use (not all 40 up front);
  - handles `push` and `notificationclick`.
- **Updates:** an update toast appears when a new version is ready. The first open after a
  deploy may still show the old version.
- **Reading offline:** the TanStack Query cache is persisted to IndexedDB for 7 days.
  `CACHE_VERSION` busts it when data shapes change.
- **Writing offline (offline sync, 24 Dec; `apps/user/src/sync/`):**
  - Every save goes to a per-user **op queue** in IndexedDB (`dft-sync`, one record per change,
    files beside them) and shows at once; the runner sends them in order in the background
    (on save, online, back to the front, every 30 s while waiting, sign-in; one tab at a time).
  - Ids are made on the phone and every send is safe to repeat; shared items carry their
    `updated_at` and a clash goes to **More › Sync** ("Couldn't sync").
  - Rows show "Waiting to sync"; the banner says how many wait; a problem shows "Couldn't sync"
    with a link to the list.
  - **Online-only** ("This needs the internet."): sign in and sign up, change password or email,
    restore, erase all data, delete account, turning on phone notifications, loading or clearing
    sample data, opening a receipt not kept on this phone.
  - If IndexedDB is missing, changes are kept in memory until the app closes, and the banner
    says so.
- **Session expiry:** what was typed is kept as a **draft**. After signing in again, the
  person returns to the same screen with the form reopened.
- **Install:**
  - the welcome sheet after sign-up (after the tour);
  - "Install the app" in the drawer;
  - Apple devices get instructions instead, since they show no install prompt.

### 16.6 Security model (layers)

1. **Browser:**
   - only the anon key;
   - strict CSP (meta tag on Pages; headers in `vercel.json`);
   - the app refuses to run inside a frame;
   - no unsafe HTML;
   - no source maps or debug logs in production.
2. **Auth:**
   - Supabase JWTs;
   - email confirmation by code;
   - password reset and disabling an account revoke sessions;
   - "keep me signed in" off keeps the session out of localStorage;
   - optional Turnstile.
3. **Database:** RLS on every table, so a user reaches only their own rows. Also:
   - column protection on `profiles` (role and disabled can't be self-edited);
   - size limits on text and JSON;
   - rate limits on lookups, resets and invites;
   - admin data only through `admin_*` RPCs that check `is_admin()`;
   - a last-admin guard.
4. **Edge Functions:**
   - each checks the caller (JWT and admin role, or the cron secret compared in constant
     time);
   - the service-role key exists only there.
5. **Repo:**
   - no secrets;
   - `.env` gitignored;
   - the admin email kept out;
   - `pnpm audit` clean.

### 16.7 Performance design

- A loading screen inside `index.html`, and skeletons shaped like the content.
- Code split per area (`React.lazy`). Malayalam strings are loaded only when chosen.
- `modulepreload` for the app chunk.
- Home data fetched in parallel with the profile at sign-in.
- Optimistic Mark paid.
- 20 s request timeout with a slow-network message after 12 s and a lighter option.
- Admin users list paged at 20, with search that waits for typing to pause.
- Repeat visits load from the service worker.

### 16.8 i18n, currency, dates

- `t(key, vars)` from `packages/i18n`.
  - About 1,420 keys in each of `en.json` and `ml.json`.
  - English ships with the app; Malayalam is a separate chunk.
- Currency is chosen in the drawer. `formatMoney` / `formatCompact` swap the symbol.
- Dates use the local and IST helpers in `core/dates.ts`. `today_ist()` is used in SQL.

### 16.9 Design system (`packages/ui`)

- **Tokens** (`tokens.css`, F · Midnight Minimal): `--bg`, `--surf`, `--surf2`, `--ink`,
  `--muted`, `--line`, `--field-line`, `--acc` (lime `#C6F24E`) with `--acc-ink`, `--fill`
  (navy in light, lime in dark: meters and the tab indicator), `--late`, `--warn`, `--ok`,
  mid-tone chart colours `--c-*`, radius 16 / 22, tab bar 80px, content width 1180px, gutter.
  - The old names (`--mute`, `--panel`, `--blue`, `--on-blue`, `--blue-soft`, `--red`,
    `--amber`, `--input-line`) stay as aliases so older CSS keeps working.
  - Font: Urbanist, with Noto Sans Malayalam.
  - Light and dark come from `light-dark()`; dark is navy `#0A1233`.
  - Buttons are pills; `.primary` is lime with navy text, used once per screen.
- **Components:**
  - AppHeader (props: onAdd, onHelp, onAvatarClick, avatarOpensDialog; on phones only the
    logo shows, not the name)
  - TabNav (labelled tabs; the active one has a pill and a bar in `--fill`)
  - Drawer: the side drawer itself is no longer opened; its `DrawerItem` (with `sub` and
    `chevron`) and `DrawerRow` build the rows of the More page
  - Sheet
  - Toast
  - Button, ConfirmButton
  - Field and FieldGrid (CSS subgrid keeps the inputs in a row aligned)
  - Switch
  - Stats (StatTile)
  - Charts (payoff chart, legend)
  - Meter
  - Chips
  - DataTable
  - Skeleton
  - Layout (Page, PageTitle, Section, Panel, Note, EmptyState, Tag, List, Row, KeyValues)
  - Avatar
  - Icons (`icons.tsx`)
- **Gallery** at `/dev/gallery` in dev builds.

### 16.10 CI/CD

- **`ci.yml`** runs on push and PR:
  1. install;
  2. format check;
  3. lint;
  4. typecheck;
  5. unit tests;
  6. build;
  7. Playwright (Chromium);
  8. the Pages build tested under a sub-path.
  - A second job runs migrations and the SQL tests on Postgres, then fails if
    `database.types.ts` is out of date.
- **`pages.yml`** runs on push to `main` or by hand:
  1. checks the Supabase Variables exist;
  2. runs `pnpm pages:build`;
  3. publishes `apps/user/dist-pages` (with `admin/`) to GitHub Pages.

### 16.11 Environment variables and scripts

**Environment variables** (`.env.example`):

| Variable | Used for |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | the Supabase connection |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile (optional) |
| `VITE_VAPID_PUBLIC_KEY` | push reminders |
| `VITE_USER_APP_URL`, `VITE_ADMIN_APP_URL` | app addresses |
| `VITE_ALLOW_DEMO` | admin demo data, staging only |

Other `.env` files: `.env.e2e` (tests, made-up host) and `.env.demo` (browser demo).

**Root scripts:**

| Script | Does |
|---|---|
| `dev` | both apps in dev |
| `build` | normal build |
| `typecheck`, `test`, `e2e`, `lint` | checks |
| `format`, `format:check` | Prettier |
| `db:test` | SQL tests on a throwaway Postgres |
| `db:types` | regenerate `database.types.ts` |
| `functions:copy-core` | fill `_shared` for the Edge Functions |
| `demo:build` | browser demo |
| `pages:build` | GitHub Pages build |

User app extras: `e2e:pages`, `e2e:crawl`.

### 16.12 Test inventory

- **User e2e** (`apps/user/e2e`):
  - a11y, admin-own-data, auth, business, business-bills, business-invoice, business-more,
    business-reports, cards, debts, design-system, empty, fit-sweep, habits, help, home,
    layout, more (the five tabs and the More page), more-items (every former menu item opens
    from More; was `drawer.spec.ts`), nav, notifications, pwa, reminders, report, savings,
    speed, split, tabs;
  - offline sync: offline-sync, offline-shared, offline-business, sync-problems (and the
    offline parts of states-offline, spend-edit, savings);
  - states-denied, states-dev, states-forms, states-loader, states-offline, states-session;
  - tools, tour;
  - plus the Pages test and the click-everything crawl.
- **Admin e2e:** admin, admin-session, admin-states.
- **Unit tests:**
  - `packages/core/test`: one file per area. It includes the spec's §21 reference values, so
    the maths matches the spec.
  - `packages/api/test`: mappers, debts form rules, sample data, client.
  - `packages/i18n`: key parity, that every used key exists, and that the Home and Debts
    help copy matches the screens (`help-copy.test.ts`).
  - `apps/user`: help search, drafts, the sync queue, runner, store, outbox migration and
    overlays (`src/sync/`), and similar.
- **SQL** (`supabase/tests`):
  - auth and profiles;
  - personal RLS;
  - split;
  - admin and calculations;
  - auth support;
  - admin support;
  - security audit;
  - spending, shop tabs, notifications;
  - cards;
  - business, bill payments, product specs, phone invites;
  - split delete, and every delete the app makes (`99_app_deletes`);
  - offline sync functions (`99e_offline_sync_personal`, `99f_offline_sync_shared`);
  - form parity, cards and Others, rent and bills (`99g`, `99h`, `99i`).

### 16.13 Size

The repo has about 570 tracked files and about 49,000 lines of TypeScript, plus 24 SQL
migrations, 3 Edge Functions and about 2,110 text keys in each language (22 Dec).

---

## 17. UI/UX revamp: F · Midnight Minimal (built and applied)

**Status:** design approved by the owner on 20 Dec ("F seems good"), then built on branch
`redesign-f` (plan: `docs/superpowers/plans/2026-12-20-redesign-f-midnight-minimal.md`). The
owner merges. See "What was built" at the end of this section.
The full specification is in `UI_UX_SPEC.md` Part B. The requirement is in `REQUIREMENTS.md`.

**The look, in short:**

| | Dark (default look) | Light (follows the phone) |
|---|---|---|
| Background | `#0A1233` navy | `#F5F6FA` |
| Surface / raised | `#121B45` / `#1A2558` | `#FFFFFF` / `#ECEEF5` |
| Text / muted | `#FFFFFF` / `#A9B3DB` | `#0A1233` / `#5A6386` |
| Lines and tracks | `#232F66` | `#E2E5EF` |
| Accent (main action only) | lime `#C6F24E` with navy text | the same |
| Late | `#FF8C7A` | `#C0392B` |
| Credit cards | `#2B3A8F`, `#1B5E6B` | `#0A1233`, `#1B5E6B` |

- **Font:** Urbanist. Hero numbers are 40–56px, extra bold, with tabular digits and ₹ in Indian
  format.
- **Rules:**
  - each screen has one big number, a short list, and one lime button for its main action;
  - red only for late;
  - line icons in soft tiles, with no emoji and no random colours;
  - shadow only on the credit card;
  - labelled tab bar: Home, Spend, Debts, Business, More.
- **Home** shows only three things:
  - safe to spend today, with a full-width Add spend button;
  - the debt-free date, with a thin bar;
  - Due now, with each payment shown once, including card bills.

  The tools grid moves to More › Tools, and card details move to Debts › Cards.
- **Drawn screens** (dark and light): Home, Credit cards, Add spend (keypad, categories, Paid
  with), Debts (Loans / Cards / Shop tabs), Spending (salary jars, Shop tabs, where the money
  went), Business project (Overview / Orders / Expenses / Settle up), Monthly report (month
  arrows, totals, Spent on, CSV and PDF), Sign in.

**How to build it (agreed process):**

1. Design doc and plan in `docs/superpowers/`.
2. A branch. Change `packages/ui/src/tokens.css` and the shared components first, then each
   screen.
3. Keep every feature. Update e2e tests only where text or structure moves. Run the full checks
   in §7, including the fit sweep in both languages.
4. The owner reviews on the demo build, then merges.

Screens not drawn yet (Savings, Split, Calendar, Habits, Tools, Help, More, the bell inbox, the
shop tab page, the invoice builder, the admin app) follow the same patterns. `UI_UX_SPEC.md`
maps each one.

### What was built (20 Dec, branch `redesign-f`)

Commits on top of `claude/project-archive`: plan, tokens and base components, sample-data
fix, five tabs + More + Home in three blocks, sign-in/category icons/app icon, admin sign-in.

- **Foundation:** new tokens (old names kept as aliases), Urbanist, pill buttons, lime main
  button, line icons in soft tiles (`TypeIcon` no longer paints the debt colour), calmer chart
  colours, surfaces with a thin line instead of shadows.
- **Navigation:** the drawer is gone. Five tabs (Business hides with its flag). The new
  `/more` page holds every drawer item, grouped, with a sub-line and chevron per row. The avatar
  opens More. The ? button and the + button stay in the header.
- **Home:** greeting, then safe to spend (navy hero card, lime Add an expense), the debt-free
  month card (opens Debts), and Due now. The plan chart, stat tiles, progress and monthly summary
  moved to Debts (`debts/PlanOverview.tsx`).
- **Other screens:** sign-in card, category icons on the spend chips, jar labels in ink with a
  colour dot, app icon (navy with a lime arrow), theme colour and loading screen in navy, share
  image in navy and Urbanist, logo-only header on phones. Admin: sign-in card and loading screen.
- **Bug found and fixed on the way:** sample data relied on screen code having loaded to
  register the Savings, Split and Business sample sets; with the drawer gone, Business samples
  went missing. `packages/api/src/sample.ts` now calls every loader directly (unit test added).
- **Rulings made during the build** (the owner can ask for any of them to change):
  - the avatar stays in the header (it opens More) rather than beside the greeting;
  - card bill prompts and open shop tabs sit inside Due now;
  - the tour always has 6 stops; stop 5 is the More tab;
  - the money tools grid shows only on the empty Home (otherwise More › Tools and learning);
  - on Debts the Total owed tile is the "You owe" hero; no separate hero was added;
  - the selected chip/tile is navy (ink), not lime, so lime stays for the one main action;
  - warnings use amber (`--warn`), red only for late;
  - the Loans / Cards / Shop tab layout on Debts and the Add spend keypad from the drawings
    were not built: the existing Debts sub-tabs and spend form were restyled instead, to keep
    every feature and test path;
  - Admin console row on More can't be covered in e2e (needs `VITE_ADMIN_APP_URL`).

  - Home keeps its existing banners (announcement, sample note, habit and evening banners) and
    can show more than one at a time; the plan's "one strip by priority" was not built. Cost:
    Home can feel busier in sample mode.
  - The avatar button and the tab bar keep the accessible name "Menu" (the plan kept it so the
    tests stay stable), although the avatar now opens the More page.
- **Final review** (a fresh reviewer, whole branch): no critical findings. Fixed: white text on
  lime in dark mode (language switch, currency symbol, Business "new" badge, install button),
  now `var(--on-blue)` with an e2e test; the Home and Debts help copy rewritten for the new Home
  (unit test `help-copy.test.ts`). Left for later (minor):
  - the More tab gets `aria-current="page"` on pages under More (Savings, Help…), and the page
    fade doesn't replay between them;
  - the sample loaders run even when Savings, Split or Business are switched off;
  - the Business tab has no "new activity" badge (the More row has it); the Currency and
    Install rows don't say they open a sheet; Learn reuses the Help icon;
  - the Home debt-free card reads "% paid" twice to screen readers;
  - Debts runs the payoff calculation twice per render;
  - tour stop 5 names savings, split and calendar even when they're switched off;
  - light `--warn` on `--surf2` is 4.33:1; the armed red confirm button is 2.26:1 in dark;
  - "Record payment" from the old Next-due panel is now in the debt detail sheet; there's no
    link from Debts to shop tabs.
- **Found by the crawl after the review:**
  - "Load sample data" on Your data now refills every sample set (Business included), which
    takes a moment; the button now says "Loading…" and is disabled until it's done (e2e test).
  - The crawler returned to a screen with a hash-only `goto`, which keeps the page, so a sheet
    opened by the previous link (the evening banner's `/spend?add=today`) covered Home. It now
    reloads each screen. The app itself keeps shell sheets open across a route change (for
    example pressing Back with the add-expense sheet open); that was already so before F.
