# Debt-Free Tracker — Software Requirements Specification (SRS)

| | |
|---|---|
| Product | Debt-Free Tracker: user app (PWA) and admin app |
| Version described | 2.0 plus the "F · Midnight Minimal" redesign (branch `redesign-f`, built 20–21 Dec 2026), plus Events, Edit spend and Split in the bottom bar (branch `claude/events`, built 22 Dec 2026, not yet applied; §4.21), plus offline sync (branch `claude/glass-undo`, built 24 Dec 2026, not yet applied; §4.20), plus the new Home and Due page, Business GST, capital and statements (§4.3, §4.10) |
| Document date | 24 December 2026; brought up to date with the code on 23 December 2026 |
| Live site | https://gptech-ctrl.github.io/debt-free-Tracker/ (admin app at `/admin/`) |
| Standard followed | ISO/IEC/IEEE 29148 (SRS outline), adapted and shortened |
| Rule of precedence | **The code is the final word.** Where this document and the code disagree, the code is right and this document must be fixed. Where an older document disagrees with this one, this one follows the code. |
| Companion documents | `REQUIREMENTS.md` (product requirements, source of every ID used here), `HANDOFF.md`, `UI_UX_SPEC.md`, `BUILD_SPEC.md`, `SCREEN_STATES.md`, `GITHUB_PAGES.md`, `PROJECT_ARCHIVE.md` (all in `docs/`) |

> **No secrets are in this document.** Where a key, password or private address is needed, only
> its **name** and **where it is kept** are given. The only login written here is the fake demo
> account **asha@demo.in / Demo@2026**, which holds sample data only and exists only on test
> (staging) setups where demo users are allowed.

## Contents

1. Introduction
2. Overall description
3. External interface requirements
4. System features (one subsection per module)
5. Data requirements
6. Non-functional requirements
7. Verification
8. Appendices: traceability, open issues and known gaps, change history

---

## 1. Introduction

### 1.1 Purpose

This SRS states what the Debt-Free Tracker software must do and how well it must do it, in a form
a developer or tester can check. It is written so that someone with no access to the chats that
produced the project can maintain, test, release and extend it.

It describes the **current** behaviour: version 2.0 (shop tabs, business bills paid in parts, the
bell inbox, business reports) with the **F · Midnight Minimal** redesign applied (a tab bar, the
More page, a rebuilt Home, new design tokens).

### 1.2 Scope

Debt-Free Tracker is a free, installable web app (PWA) in English and Malayalam that helps a
household in India (especially Kerala):

- see every debt in one place and get a debt-free date from a payoff plan;
- never miss a due date (reminders, a bell inbox, a calendar, a calendar file);
- know each day how much it can safely spend (salary jars, safe to spend, spending log);
- grow savings (investments, insurance, goals, retirement, budget rules);
- share costs in groups (Split);
- run a small side business with partners (Business tracker, invoices, reports).

A separate admin app lets the owner see usage, help users, switch features on and off and post an
announcement.

**Out of scope** (non-goals, from REQUIREMENTS §1.4):

| ID | Not done |
|---|---|
| NG1 | No bank links, no SMS reading, no money movement. Everything is typed in by hand. |
| NG2 | No tax, legal or investment advice. Figures are estimates. |
| NG3 | No currency conversion. The currency setting changes only the symbol and number format. |
| NG4 | No paid plans. Billing tables exist but are switched off; every "can the user do this?" check returns yes. |
| NG5 | Invoices are not GST tax invoices; they are simple bills with an optional tax %. English only. |
| NG6 | No native Android or iOS app. The PWA is installed from the browser. |
| NG7 | No SMS sending. All codes go by email. |

### 1.3 Product overview

| Part | What it is | Where |
|---|---|---|
| User app | React 18 + Vite PWA, signed-in area with a tab bar of up to six tabs | `apps/user` |
| Admin app | React 18 + Vite PWA, separate sign-in, served at `/admin/` | `apps/admin` |
| Core maths | Pure TypeScript calculations, no dependencies | `packages/core` |
| API layer | Supabase queries, mappers, generated DB types, 20 s request timeout | `packages/api` |
| Design system | Tokens, components, icons ("F · Midnight Minimal") | `packages/ui` |
| Text | English and Malayalam strings, `t()` | `packages/i18n` |
| Database | Postgres tables, Row Level Security, triggers, RPCs (35 migrations) | `supabase/migrations` |
| Server jobs | Deno Edge Functions: `admin-user-action`, `delete-account`, `send-reminders` | `supabase/functions` |
| SQL tests | RLS, trigger and RPC tests on a throwaway Postgres | `supabase/tests` |
| Hosting | GitHub Pages (static), built by GitHub Actions | `.github/workflows/pages.yml` |

### 1.4 Definitions and acronyms

| Term | Meaning |
|---|---|
| Debt | Anything the user owes, or money the user lent (tracked so it is not forgotten). |
| EMI | Equated Monthly Instalment: the fixed monthly loan payment. |
| Gold loan | A loan against gold; usually monthly interest only, full amount at the renewal date. |
| Chitty / Kuri | Kerala savings-and-credit scheme (KSFE or private): fixed monthly instalment for a fixed number of months. |
| Pay Later | Buy-now-pay-later accounts (Amazon, Flipkart, Simpl, LazyPay, other), paid in one lump on a due date. |
| Money lent / borrowed | Money given to, or taken from, a person (not a bank). Lent is tracked but is not part of the debt total or plan. |
| Lump-sum debt | Paid in one go on a date: Pay Later, borrowed, gold at renewal, lent. |
| Avalanche / Snowball | Payoff orders: highest rate first / smallest balance first. |
| Extra | Money paid each month on top of all minimums. |
| Debt-free date | The month the payoff simulation shows every debt (except money lent) at zero. |
| Statement day | The day each month a card bill is made. |
| Utilisation | Card balance ÷ limit: Good (≤30%), Caution (≤70%), High. |
| Salary jars | Income split into Needs, Wants, Debt, Goals, Invest. |
| Fund | A named pot inside Needs or Wants (up to 12). |
| Safe to spend | How much the user can spend today without breaking the budget for the rest of the salary cycle. |
| Spend / expense | A day-to-day purchase logged in Spending. (In Split and Business, "expense" means a shared or business cost.) |
| Paid from | Where a spend's money came from: savings/bank, a card, or a shop tab. |
| Shop tab | Credit at a local shop: buy now, pay the shop later. |
| Sync queue | Changes saved on the device and waiting to be sent to the server, in order, per user (offline sync, 24 Dec; replaces the spends-only outbox). |
| Couldn't sync | A change the server didn't take (someone else changed, deleted or closed the item, or it was refused); listed on More › Sync with Keep mine, Try again or Discard. |
| Money Date | A monthly 6-step money check-in. |
| Split group | People sharing costs. |
| Placeholder member | A person added by name, email or phone who has not joined (or whose account was deleted). |
| Business project / partner | A side business and the people who share its profit. |
| Bill (business) | A business expense, paid in full, part paid or unpaid. Stored in `bpt_expenses`. |
| Cash profit | Money received from customers minus bills actually paid. |
| Projected profit | Money billed minus business expenses. |
| Payout | A settle-up payment between partners. |
| FY | Indian financial year, April to March. |
| Bell / inbox | In-app list of notifications, kept 60 days. |
| Push | A notification shown by the device even when the app is closed (Web Push, VAPID). |
| Feature flag | An admin on/off switch that hides a feature for everyone. |
| Sample data | A ready-made Kerala household; every sample row is marked and can be cleared. |
| More page | `/more`: the last tab; holds everything the old side drawer held. |
| Lime | The accent colour `#C6F24E`, used for the one main action on a screen. |
| PWA | Progressive Web App: an installable website that works offline. |
| RLS | Row Level Security: database rules for who can read or change each row. |
| RPC | A Postgres function called from the browser through Supabase. |
| Edge Function | A small Deno server program on Supabase, used where the browser must not be trusted. |
| CSP | Content Security Policy. |
| JWT | The signed session token Supabase Auth issues. |
| OTP | One-time code (here: 6 digits, by email). |
| SW | Service worker. |
| e2e | End-to-end browser test (Playwright). |
| axe | The automated accessibility checker used in tests. |
| WCAG | Web Content Accessibility Guidelines (target 2.1 AA). |

### 1.5 References

| Document | Use |
|---|---|
| `docs/REQUIREMENTS.md` | Product requirements: every FR, BR, DR, NFR and SS ID used here. Its 20 Dec version partly described Home and navigation before the redesign; this SRS gives the current behaviour (differences in §8.3). |
| `docs/HANDOFF.md` | Set-up, release steps, history, decisions, known gaps (§12), technical reference (§16), redesign build notes (§17). |
| `docs/UI_UX_SPEC.md` | Every screen today (Part A) and the full F redesign spec (Part B, with open questions Q1–Q15). |
| `docs/BUILD_SPEC.md` | The original build spec (7 Dec). Older; the code wins where it disagrees. |
| `docs/SCREEN_STATES.md` | Each screen against the 10 screen states, and how to trigger each state. |
| `docs/GITHUB_PAGES.md` | How the GitHub Pages hosting is set up. |
| `docs/PROJECT_ARCHIVE.md` | Everything in one file: status, design board sources, docs, inventory, message history. |
| `docs/REEL_LINKS.md` | Prefilled links to the free tools for reels and DMs. |
| `docs/superpowers/specs/*`, `docs/superpowers/plans/*` | Design doc and plan for each feature since 16 Dec (recovery-code removal, cards/spending/report, screen states, help and tour, business tracker, v2, redesign F). |
| `docs/design/redesign-board/` | Source files and screenshots of the redesign board (directions A–F). |
| `supabase/migrations/*.sql` | The database: the final word on tables, limits and access rules. |
| `supabase/templates/` | Branded email templates (the live copies are pasted into the Supabase dashboard). |

### 1.6 Document conventions

**Requirement IDs.** IDs come from `REQUIREMENTS.md` and keep its scheme:

| Prefix | Meaning | Example |
|---|---|---|
| `FR-<AREA>-nn` | Functional requirement | FR-AUTH-01 |
| `BR-<AREA>-nn` | Business rule or calculation | BR-PAY-03 |
| `DR-nn` | Data requirement | DR-05 |
| `NFR-<AREA>-nn` | Non-functional requirement | NFR-SEC-02 |
| `SS-nn` | Screen state | SS-06 |
| `FR-UX-nn` | Redesign requirement | FR-UX-02 |
| `GAP-nn`, `D-nn` | Known gap / docs-versus-code note | GAP-01 |

Areas: NAV navigation, AUTH accounts, ONB onboarding/samples/tour, HOME, DEBT, SAV savings, BUD
budget, SPEND spending, TAB shop tabs, SPLIT, BIZ business, REP report, REM reminders, CAL calendar,
TOOL tools, LEARN, HELP, DATA, MD Money Date, ADM admin, I18N language, FLAG flags, PAGE static pages.

Where this SRS needs a requirement that `REQUIREMENTS.md` does not have, it adds the **next free
number** in the same area and marks it **(new)**, for example FR-DEBT-17 (new). No existing ID is
reused for something else. Where the redesign changed a requirement, the row says **(changed by F)**
and gives the current behaviour.

**Priority.**

| Priority | Meaning |
|---|---|
| Must | The product is broken or unsafe without it. Release is blocked if it fails. |
| Should | Important; a failure is a defect to fix soon, but not a release blocker on its own. |
| Could | Nice to have; may be dropped or changed with the owner's agreement. |

All requirements listed are **built**. Priority says how bad a regression would be.

**Verification method.**

| Code | Method | Meaning |
|---|---|---|
| T | Test | An automated test checks it (unit, SQL, e2e). The file is named. |
| I | Inspection | Read the code, config or migration. |
| D | Demonstration | Do it by hand in the app (for example on a phone). |
| A | Analysis | Reason about it or measure it (for example contrast ratios, bundle sizes). |

**Where verified.** Test files are named without folders where the folder is obvious:

| Short name | Full path |
|---|---|
| `xxx.spec.ts` | `apps/user/e2e/xxx.spec.ts` (user app e2e) |
| `admin*.spec.ts` (admin) | `apps/admin/e2e/…` |
| `pages.spec.ts`, `crawl.spec.ts` | `apps/user/e2e-pages/…` |
| `core/xxx.test.ts` | `packages/core/test/xxx.test.ts` |
| `api/xxx.test.ts` | `packages/api/test/xxx.test.ts` (Edge Function handlers in `api/functions/…`) |
| `user/xxx.test.ts` | `apps/user/src/**/xxx.test.ts` |
| `i18n/xxx.test.ts` | `packages/i18n/src/xxx.test.ts` |
| `ui/components.test.tsx` | `packages/ui/test/components.test.tsx` |
| `sql/nn_xxx` | `supabase/tests/nn_xxx.test.sql` |

**Money in examples** uses rupees in the Indian format: ₹1,00,000 is one lakh; ₹1,00,00,000 is one
crore.

---

## 2. Overall description

### 2.1 Product perspective

Debt-Free Tracker is a self-contained product. It has no server of its own: two static web apps
talk directly to a hosted Supabase project, which provides sign-in, the database, file storage,
live updates and three server functions. GitHub Pages serves the files.

**System context**

```mermaid
flowchart LR
  subgraph Device["Phone or computer"]
    UA["User app PWA<br/>(React, service worker,<br/>IndexedDB cache, sync queue)"]
    AA["Admin app PWA<br/>(/admin/)"]
    OS["OS features:<br/>share sheet, calendar,<br/>notifications, WhatsApp"]
  end
  GH["GitHub Pages<br/>(static files, HTTPS)"]
  GA["GitHub Actions<br/>ci.yml, pages.yml"]
  subgraph SB["Supabase (free tier)"]
    AUTH["Auth<br/>email + password,<br/>6-digit email codes"]
    PG["Postgres + RLS<br/>tables, triggers, RPCs"]
    ST["Storage<br/>avatars, bpt-receipts"]
    RT["Realtime<br/>flags, Split, Business"]
    EF["Edge Functions (Deno)<br/>admin-user-action<br/>delete-account<br/>send-reminders"]
    CRON["pg_cron + pg_net<br/>every 30 min<br/>(Vault secrets)"]
  end
  SMTP["SMTP (dedicated Gmail account)"]
  PUSH["Push services<br/>FCM, Mozilla, Apple, Microsoft"]
  TS["Cloudflare Turnstile<br/>(optional)"]

  GA -->|build + deploy| GH
  GH -->|HTML, JS, CSS| UA
  GH -->|HTML, JS, CSS| AA
  UA -->|HTTPS REST/RPC, anon key + JWT| PG
  UA --> AUTH
  UA --> ST
  UA <-->|WSS| RT
  UA -->|delete-account| EF
  AA -->|admin_* RPCs| PG
  AA -->|admin-user-action| EF
  AA <-->|WSS| RT
  UA --> TS
  AUTH -->|codes| SMTP
  CRON -->|x-cron-secret| EF
  EF -->|Web Push| PUSH
  PUSH -->|notification| UA
  UA --> OS
```

The same picture in plain text, for viewers without mermaid:

```
 Browser / installed PWA ──HTTPS──► GitHub Pages (static files)
   │  user app (/), admin app (/admin/)
   │  service worker · IndexedDB query cache (7 days) and sync queue · sessionStorage drafts
   │
   ├─HTTPS (anon key + user JWT, 20 s timeout)──► Supabase
   │     Auth ──► SMTP (Gmail) ──► 6-digit codes by email
   │     Postgres + RLS (tables, triggers, RPCs)
   │     Storage (avatars public-read, bpt-receipts private)
   │     Realtime (app_config, Split, Business)
   │     Edge Functions: admin-user-action · delete-account · send-reminders
   │     pg_cron ─every 30 min─► pg_net ─x-cron-secret─► send-reminders ─► Web Push
   │
   └─ OS: share sheet, .ics calendar file, WhatsApp link, notifications
 GitHub: push to main ─► pages.yml ─► CI checks (ci.yml) ─► pnpm pages:build ─► GitHub Pages
```

### 2.2 Product functions (summary)

| Module | In one line |
|---|---|
| Accounts | Sign up with a 6-digit email code; sign in by email or mobile; reset password by code; profile; delete account. |
| Navigation | Header (avatar → More, app name → Home, ?, +, bell) and the bar: Home, Spend, Debts, Business, Split, More. |
| Events | A label on spends that groups them into one report (trip, wedding, hospital stay); every spend still counts once. Edit spend. |
| Home | Safe to spend today, the Money grid, one notice, Overdue and Coming up, monthly expenditure, the debt-free card. The full due list is on `/due`. |
| Debts | Seven debt types, payments with undo, totals and payoff chart, payoff plan, breakdown, credit cards. |
| Credit cards | Limit, statement day, bill prompt the day after the statement, minimums, interest if only the minimum is paid. |
| Spending | Two-tap spend log, Paid from, salary jars, funds, safe to spend, shop tabs, offline saves. |
| Savings | Investments and insurance, goals, retirement planner, compare (NPV), budget rules. |
| Split | Groups, invites, split modes, live updates, settle up, track in Debts. |
| Calendar | Month grid of every due date and business delivery. |
| Business | Projects, partners, bills (paid in parts), products, orders, payments, invoices and receipts as PDF, settle up, capital and drawings, GST, activity, reports and statements. |
| Monthly report | Income, spent, saved, debt paid, left over; CSV and print. |
| Reminders and bell | Push and in-app reminders for 12 kinds of event; `.ics` export; bell inbox. |
| Habits | Salary-day and Money Date banners, evening "did you spend?" banner, Money Date checklist, progress card. |
| Help and tour | Getting started, 25 guides, 26 FAQ with typo-tolerant search, a 6-stop tour. |
| Free tools and Learn | Four public calculators with link prefill, EMI and prepayment calculators, lessons and a quiz. |
| Your data | Backup, restore, load sample data, erase. |
| Settings | Language (English, Malayalam), currency (10), reminders, password, install. |
| Admin | Dashboard, users (paged, search, CSV), user detail (audited), user actions, feature flags, announcement. |

### 2.3 User classes and characteristics

| Class | Who | Needs | Access |
|---|---|---|---|
| Personal user | An adult (13+) in India, often Kerala; salary, EMIs, cards, gold loan, chitty, Pay Later, money lent/borrowed. Mostly on a phone. May prefer Malayalam. Not a finance expert. | One view of what is owed and due, a debt-free date, a daily safe-to-spend, reminders, simple savings planning. | Own rows only. |
| Split member | Friend, flatmate or family member. | Add shared expenses, see who owes whom, settle up. | Rows of groups they belong to. |
| Business partner | One of two or more people running a small side business. | Bills, products, orders, payments, invoices, profit, who pays whom. | Rows of projects they belong to; the owner has extra rights. |
| Admin | The owner or someone they trust. Uses the admin app. | Usage numbers, help users, flags, announcement. | Read any row (audited for user detail); changes only through audited paths. |
| Visitor (signed out) | Anyone with a link. | Free tools, Learn, privacy and terms. | No data access. |

The owner of the service is not a developer. Release steps must be one command at a time (see
HANDOFF §1 and §8).

### 2.4 Operating environment

| Item | Requirement |
|---|---|
| Browsers | Current Chrome, Edge, Safari (iOS and macOS), Firefox, Samsung Internet (NFR-DEV-01). |
| Devices | Phones from 320 px wide; tablets; desktops (tested at 390 × 844 and 1280 × 900; layouts checked at 320, 360 and 1280 px). |
| Install | PWA install on Chrome/Edge/Android Chromium (one tap); iPhone/iPad by Share → Add to Home Screen; Mac Safari by File → Add to Dock; desktop Firefox cannot install. |
| Push | Needs the app installed on iPhone (iOS 16.4+). Works in supported browsers elsewhere. |
| Offline | The app shell and the last-seen data open offline (cached data up to 7 days). Every change saves offline and syncs later, except the online-only list in §4.20. |
| Network | HTTPS only (github.io and supabase.co). Requests time out after 20 s. |
| Theme | Light or dark follows the device setting (`prefers-color-scheme`); no in-app switch. |
| Language | English or Malayalam, per user. |
| Server side | Supabase (free tier): Postgres 15+ (CI uses 16), Auth, Storage, Realtime, Edge Functions (Deno), pg_cron, pg_net, Vault. |
| Developer machine | Node ≥ 20 (the owner has 24), pnpm 10.28.0, Postgres 15+ binaries for `db:test`, Playwright Chromium. |

### 2.5 Design and implementation constraints

| # | Constraint | Why |
|---|---|---|
| C1 | **Free tiers only:** GitHub Pages (public repo) and Supabase free plan. | G7: the service must cost nothing to run. |
| C2 | **No app server.** Static files plus Supabase. Anything the browser must not be trusted with is an Edge Function or a `security definer` RPC. | Free hosting; smaller attack surface. |
| C3 | **Only the anon (publishable) key in the browser**, set as GitHub Actions **Variables** (never Secrets that hold the service key). The service-role key exists only inside Edge Functions. | The anon key is public by design; RLS protects the data. |
| C4 | **Hash routes on Pages** (`#/debts`); plain paths in the normal build. Both builds have the same screens. | Pages cannot rewrite every path to `index.html`. |
| C5 | **Few runtime dependencies on purpose.** The user app depends only on React, react-dom, react-router-dom, TanStack Query (+ persister), idb-keyval, supabase-js and the workspace packages. Charts, sheets, toasts, form layout and icons are written in-house in `packages/ui`. | Small bundle, fewer supply-chain risks. |
| C6 | **Calculations only in `packages/core`**, which has no dependencies; ESLint blocks React, Supabase and `@dft/*` imports there. Edge Functions use a generated copy in `supabase/functions/_shared/` (`node scripts/copy-core-to-functions.mjs`, gitignored). | Testable in isolation; one source of truth for the server too. |
| C7 | **Dates:** never `toISOString()` for calendar dates; use `core/dates.ts` helpers (local and IST). SQL uses `today_ist()`. | Avoids off-by-one-day errors in India. |
| C8 | **Money** is shown only through `formatMoney` / `formatCompact` (`apps/*/src/lib/money.ts`). | One number format everywhere. |
| C9 | **Every text in both languages.** New keys go in `en.json`, `ml.json` and `added-keys.json`; tests fail on missing keys, mismatched `{placeholders}` or a `t('key')` that does not exist. | G5. |
| C10 | **Design tokens** in `packages/ui/src/tokens.css` use CSS `light-dark()`; one lime accent for the main action; red only for late. Old token names stay as aliases. | F · Midnight Minimal (FR-UX-*). |
| C11 | **Database changes only by new migration files** (never edit an applied one), each with a SQL test; then `pnpm db:types` and commit `database.types.ts` (CI fails on a difference); new RPCs added to `API_FUNCTIONS` in `scripts/gen-db-types.mjs`. | Reproducible schema; typed API. |
| C12 | **Every table has RLS and a SQL test.** | G6. |
| C13 | **Every API call used by the apps has a handler in the fake Supabase** (`apps/user/e2e/fake-supabase.ts`), used by the e2e tests and the browser demo. | Tests run without a backend. |
| C14 | **No `dangerouslySetInnerHTML` with user input; no source maps or debug logs in production.** | Security. |
| C15 | **Lint with zero warnings; Prettier formatting; TypeScript strict.** | Maintainability. |
| C16 | **Edge Function deploys use `npx supabase@2`** (CLI 3.6.0 failed to bundle `_shared`). | Known tool problem. |
| C17 | **Invoices are drawn on a canvas** and wrapped as JPEG pages in a PDF, English only. | ₹ and Malayalam names print with no font files in the bundle. |
| C18 | **Commits carry no model names** in code or text; work is done on a branch, test first, with a fresh review before merge (HANDOFF §4). | Owner's working method. |

### 2.6 Assumptions and dependencies

| # | Assumption or dependency | If it fails |
|---|---|---|
| A1 | Supabase free tier stays available; it pauses projects after inactivity and has small quotas (GAP-11). | Site shows "Can't reach the server"; resume the project or upgrade. |
| A2 | GitHub Pages stays free for the public repo `gptech-ctrl/debt-free-Tracker`. | Move to Vercel; `vercel.json` is kept so no code change is needed (NFR-OPS-04). |
| A3 | Email is sent through custom SMTP (a dedicated Gmail account with an app password), 6-digit codes, 600 s expiry, 60 s between emails. | No sign-ups or resets. Check Supabase → Auth → SMTP and templates. |
| A4 | Push needs VAPID keys (function secrets and the `VITE_VAPID_PUBLIC_KEY` variable), the cron job and the Vault secrets `project_url` and `cron_secret`. | Reminders still reach the bell inbox only if the cron runs; push fails. |
| A5 | Users enter their own figures honestly; the app does not check them against banks. | Figures are only as good as the input. |
| A6 | Phone numbers are **not verified**. | Hence a mobile-number invite links only an account that already has that number. |
| A7 | Any other GitHub Pages site on the same `gptech-ctrl` account shares browser storage with the app (same origin). | Don't publish untrusted Pages sites from that account, or move to a custom domain. |
| A8 | Malayalam text was written by Claude and still needs a native speaker's review. | Wording may be awkward; it does not break function. |
| A9 | Privacy and Terms pages are placeholders without real legal text or a contact address. | Must be fixed before a public launch. |

---

## 3. External interface requirements

### 3.1 User interfaces

#### 3.1.1 Design system: F · Midnight Minimal

The look is set in `packages/ui/src/tokens.css` and `packages/ui/src/styles.css`. Light and dark
come from `light-dark()` and follow the device. Full detail is in `UI_UX_SPEC.md` Part B.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F5F6FA` | `#0A1233` (navy) | Page background |
| `--surf` | `#FFFFFF` | `#121B45` | Cards, tab bar, fields |
| `--surf2` | `#ECEEF5` | `#1A2558` | Icon tiles, raised surfaces |
| `--ink` | `#0A1233` | `#FFFFFF` | Main text and icons |
| `--muted` | `#5A6386` | `#A9B3DB` | Labels, notes, inactive tabs |
| `--line` | `#E2E5EF` | `#232F66` | Hairlines and tracks |
| `--field-line` | `#7C86A8` | `#6170B0` | Field and outline-button borders (≥ 3:1) |
| `--acc` | `#C6F24E` | `#C6F24E` | Lime: the one main button per screen |
| `--acc-ink` | `#0A1233` | `#0A1233` | Text on lime (never white) |
| `--fill` | `#0A1233` | `#C6F24E` | Progress fills, tab indicator (lime is invisible on a light track) |
| `--late` | `#C0392B` | `#FF8C7A` | Late (overdue) only |
| `--warn` | `#B45309` | `#F2B450` | Warnings (amber) |
| `--ok` | `#17663F` | `#7EE0B5` | Paid, positive |
| `--c-*` | mid-tone category colours | same | Charts only |
| Radius | 16 px / 22 px (`--radius`, `--radius-lg`) | | |
| Layout | header 64 px, tab bar 80 px, content max 1180 px, gutter `max(4vw, 18px)` | | |

Old names (`--mute`, `--panel`, `--blue`, `--on-blue`, `--blue-soft`, `--red`, `--amber`,
`--input-line`) remain as aliases. `--blue` is the "interactive" colour: navy on light, lime on
dark; `--on-blue` is the text on it.

Type: **Urbanist** (400–800), with **Noto Sans Malayalam** (400, 600) for Malayalam, both
self-hosted through `@fontsource`. Numbers use tabular figures.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-UX-01 | Dark background navy `#0A1233`, light background `#F5F6FA`; light or dark follows the phone. Theme colour and loading screen are navy. | Should | T, I | `design-system.spec.ts` ("Midnight Minimal: Urbanist type, lime main button, navy dark background"); `tokens.css`; `index.html` `theme-color` |
| FR-UX-02 | One accent colour, lime `#C6F24E`, for the main action on a screen (the `primary` button). Selected chips and tiles are navy (ink), not lime. Text on lime is navy. | Should | T, I | `design-system.spec.ts`; `more.spec.ts` ("dark: the chosen language is navy on lime, readable") |
| FR-UX-03 | Red (`--late`) is used only for late (overdue) payments and dangerous confirms; warnings use amber (`--warn`). | Should | I | `tokens.css`; HANDOFF §17 rulings |
| FR-UX-04 | Font Urbanist (Malayalam keeps Noto Sans Malayalam). Line icons sit in soft rounded `surf2` tiles; `TypeIcon` no longer paints the debt colour; no emoji. | Should | T, I | `design-system.spec.ts`; `packages/ui/src/icons.tsx` |
| FR-UX-05 | A labelled tab bar: **Home · Spend · Debts · Business · Split · More** (Business and Split hidden when their flags are off). Everything not on a tab is under More. | Must | T | `more.spec.ts` ("five labelled tabs…", "with Business switched off the bar has four tabs") |
| FR-UX-06 | (changed by F, rebuilt since) Home, in order: greeting, safe to spend, the Money grid, one notice, Overdue, Coming up, monthly expenditure, the debt-free card (FR-HOME-01). | Must | T | `home.spec.ts` ("home: announcement, sample data, three blocks, due now, clear") |
| FR-UX-07 | (changed by F) "Add an expense" is one tap away: the lime **+ Expense** button on the Home safe-to-spend card, the header **+** (offline: straight to the expense sheet; online: the add menu with Expense first). **The number keypad from the drawings was not built**; the existing spend form was restyled. | Must | T | `cards.spec.ts` ("+ → Add expense…"); `pwa.spec.ts` (offline +) |
| FR-UX-08 | Money shows with the currency symbol in Indian grouping for INR (locale grouping for others) with tabular digits. | Must | T | `core/format.test.ts` |
| FR-UX-09 | Redesign rules: no feature removed (every FR stays reachable); all existing tests stay green; both languages fit at 320/360/1280 px; accessibility (§6.5) kept. | Must | T | full suite (§7), `fit-sweep.spec.ts`, `crawl.spec.ts`, `a11y.spec.ts` |
| FR-UX-10 (new) | Surfaces use a thin `--line` border instead of shadows; buttons are pills; the selected tab shows a short `--fill` indicator and `aria-current="page"`. | Could | T, I | `design-system.spec.ts` ("tabs move the indicator and mark the current page") |
| FR-UX-11 (new) | On phones (≤ 760 px) the header shows the logo only (the app name stays for screen readers); on ≤ 380 px header buttons shrink to 34–38 px and the name may wrap to two lines. | Could | T | `fit-sweep.spec.ts`; `more-items.spec.ts` ("the app name in the header goes to Home") |

**Components** (`packages/ui/src/components`): AppHeader (props `onAdd`, `onHelp`, `right`, `nav`,
`onAvatarClick`), TabNav, Drawer (kept for `DrawerItem`/`DrawerRow` rows on More; the side drawer
itself is no longer used), Sheet, Toast, Button and ConfirmButton (two-tap), Field and FieldGrid (CSS
subgrid keeps inputs in a row aligned), Switch, StatTile/StatTiles, Charts (PayoffChart, ChartLegend),
Meter, Chips, DataTable, Skeleton, Layout (Page, PageTitle, Section, Panel, Note, EmptyState, Tag,
List, Row, KeyValues, Columns), Avatar, Icons. A component gallery is at `/dev/gallery` in dev builds
only (or when `VITE_GALLERY=true`).

#### 3.1.2 Signed-in frame

Every signed-in screen sits inside `apps/user/src/app/Shell.tsx`:

| Part | Content |
|---|---|
| Header | Avatar (opens `/more`; accessible name "Menu"), logo and app name (link to Home), bell with unread count (opens `/notifications`), **?** (opens the guide for the current screen), **+** (opens "What do you want to add?", online or offline). |
| Tabs | Home `/`, Spend `/spend`, Debts `/debts`, Business `/business` (flag `business`), Split `/split` (flag `split`; added 22 Dec), More `/more`. Bottom bar on phones (≤ 760 px), top tabs under the header on wider screens. `/due` marks Home. A page that is not Home, Spend, Debts, Business or Split marks **More** as the current tab. |
| Sync banner | Offline: "You're offline. Changes save on this phone and sync when you're back online." plus "n change(s) waiting to sync." Online with stuck changes: "n change(s) couldn't sync. Review", a link to `/sync`. Without IndexedDB: changes are kept only until the app closes. |
| Page | Each screen loads lazily inside an error boundary and a skeleton fallback. |
| Sheets | Debt, Savings and Split sheets (Savings and Split loaded lazily), the install sheet, the tour. |

#### 3.1.3 The More page (`/more`)

Profile card on top (avatar, name, email, role tag; opens `/profile`). Then four groups of rows
(icon tile, label, optional sub-line, chevron):

| Group | Rows (in order) | Shown when |
|---|---|---|
| Money | Add a Card · Rent & bills · Savings · Events (opens `/spend#events`) · Calendar · Monthly report · Money Date · Business (with a count when there is unseen partner activity) | Add a Card: flag `cards`. Savings: any of invest/goals/retire/compare/budget on. Calendar, Business: their flags. Others always. |
| Tools and learning | Free money tools (`/tools/rules`) · EMI calculator · Prepayment calculator · Learn | EMI and Prepayment: their flags. |
| Settings | Reminders · Language (English \| മലയാളം switch, in place) · Currency (value on the right; opens a sheet) · Your data · Sync · Change password · Install the app (opens the install sheet) | Currency: flag `currency`. Install: hidden when already installed. |
| Help | Help · Admin console (external link) | Admin console: admins only and only when `VITE_ADMIN_APP_URL` is set. |

At the bottom: **Sign out** (to `/signin`) and **Delete my account** (opens a confirm sheet).

#### 3.1.4 Screen states

Every screen handles the ten states in `REQUIREMENTS.md` §7. The shared loader ("L") gives the
loading, slow, error, offline and denied states. Dev and e2e builds accept `?state=<name>` to
preview a state; production builds do not contain the switch (`devEnabled` false; removed at build
time).

| ID | State | What the user sees | `?state=` preview | Verified in |
|---|---|---|---|---|
| SS-01 | Loading (first time) | Skeleton in the shape of the content; after 3 s the elapsed time; after 12 s a "taking longer" note with a lighter option (log an expense, Home, reload); request gives up at 20 s. | `loading`, `slow` | `states-loader.spec.ts`, `speed.spec.ts` |
| SS-02 | Loaded with data | The normal screen. | — | all module specs |
| SS-03 | Empty | One friendly line, one clear action, and "Load sample data" where useful. Never a loader. | `empty` | `empty.spec.ts`, `states-dev.spec.ts` |
| SS-04 | No results after filter/search | "Nothing matches" and a button to clear the filter (e.g. "Show all debts", "Show all partners"); FAQ search forgives one typo. | `noresults` | `states-denied.spec.ts`, `help.spec.ts`, `business-reports.spec.ts`, admin `admin-states.spec.ts` |
| SS-05 | Error | What went wrong, **Try again**, and another way (Home or Reload). Typed input kept. Never a bare "Something went wrong". | `error` | `states-loader.spec.ts`, `nav.spec.ts` |
| SS-06 | Offline | Banner; cached data stays; every save shows at once with **Waiting to sync** and syncs later; the online-only actions (§4.20) are disabled with "This needs the internet." | `offline` | `states-offline.spec.ts`, `pwa.spec.ts` |
| SS-07 | Saving / pending | Button busy and cannot be pressed twice; saves show at once with **Waiting to sync** until they land; a change that can't sync shows **Couldn't sync** (a link to More › Sync) and a toast "Couldn't sync: {title}". | — | `speed.spec.ts` |
| SS-08 | Success / undo | A toast; Undo where possible (payments and deletes: 5 s). | `success` | `design-system.spec.ts`, `debts.spec.ts` |
| SS-09 | Validation | A message under each wrong field saying how to fix it; focus on the first wrong field (only if the user has not moved focus since Save); form not sent. | `validation` | `states-forms.spec.ts`, `user/fieldErrors.test.ts` |
| SS-10 | Not allowed / off / session expired | Feature off → Home. Not the owner → read-only with a note. Closed project → read-only. Server refused data → "Sign in again". Notifications blocked → why, how to allow, and the calendar file instead. Session expired → sign in with the draft kept. | `denied`, `session` | `states-session.spec.ts`, `states-denied.spec.ts`, `reminders.spec.ts`, `business.spec.ts` |

`docs/SCREEN_STATES.md` lists every screen against these states (it numbers them differently:
Empty, Loading, Error, Offline, Slow, No results, Denied, Session, Validation, Success).

#### 3.1.5 Accessibility interface rules

- Automated axe checks for WCAG 2.1 AA on the main screens (NFR-A11Y-01).
- Touch targets at least 44 × 44 px (header buttons may be 34–38 px at ≤ 380 px wide; see §8.2).
- Inputs at least 16 px text.
- Sheets trap focus and close with Escape; the tour ends with Escape.
- Status never by colour alone ("Overdue", "late" in text).
- Icon-only controls have names ("Add", "Help", "Notifications, n unread", "Menu").
- Reduced motion respected (`prefers-reduced-motion`).

### 3.2 Hardware interfaces

The software has no direct hardware interface. It uses, through the browser:

| Device feature | Used for | Required? |
|---|---|---|
| Touch screen / keyboard | All input | Yes |
| Camera or photo library (file picker) | Profile photo, business receipt photos | No |
| Notification system | Push reminders | No |
| Clipboard | Copy summary, copy backup, copy link, copy CSV (falls back to a "copy it yourself" box) | No |
| Storage | IndexedDB cache, localStorage, sessionStorage, Cache Storage (service worker) | Yes |

### 3.3 Software interfaces

#### 3.3.1 Supabase Auth

| Use | How |
|---|---|
| Sign up | `auth.signUp` with email and password plus metadata (name, phone, DOB, income, language); email confirmation by a 6-digit code (`verifyOtp`, type `email`); "Resend code" uses `auth.resend` (type `signup`). |
| Sign in | Email + password. For a mobile number, RPC `email_for_phone_login(p_phone, p_password)` checks the password first, then returns the email. |
| Reset | RPC `email_for_reset(p_phone)` for a mobile number; `resetPasswordForEmail` sends a 6-digit code; `verifyOtp` (recovery) then `updateUser`. |
| Session | Supabase JWT in localStorage ("Keep me signed in") or sessionStorage. |
| Bot check | Cloudflare Turnstile token passed as `captchaToken` when `VITE_TURNSTILE_SITE_KEY` is set. |

#### 3.3.2 Database (PostgREST) tables

The apps read and write these tables directly, under RLS (full list in §5):
`profiles`, `user_settings`, `debts`, `debt_payments`, `investments`, `investment_payments`, `goals`,
`expenses`, `incomes`, `credit_tabs`, `tab_payments`, `split_groups`, `split_members`,
`split_expenses`, `split_expense_shares`, `split_settlements`, `bpt_projects`, `bpt_partners`,
`bpt_products`, `bpt_expenses`, `bpt_expense_payments`, `bpt_orders`, `bpt_order_lines`,
`bpt_payments`, `bpt_payouts`, `bpt_capital`, `bpt_invoices`, `bpt_business`, `bpt_activity`, `recurring_bills`, `spend_events`, `app_notifications`,
`push_subscriptions`, `app_config`; admins also read `admin_audit`, `login_events`, `usage_daily`.

#### 3.3.3 RPCs (Postgres functions called by the apps)

| Group | Functions |
|---|---|
| Sign-in support | `email_for_phone_login`, `email_for_reset`, `email_for_identifier`, `phone_available`, `has_accounts`, `log_login`, `log_screen`, `clear_must_change` |
| Business | `bpt_mark_seen`, `bpt_save_order` (order + lines in one transaction), `bpt_save_invoice` (numbering), `bpt_save_expense` (bill + first payment in one transaction) |
| Admin | `admin_dashboard`, `admin_users` (paged, search, filter), `admin_user_detail` |
| Data | `export_my_data` (Download / Copy backup), `erase_my_data`, `restore_my_data` (+ helper `restore_rows`) |

Internal helpers and triggers (not called by the apps): `is_admin`, `require_admin`, `today_ist`,
`due_on`, `normalize_phone`, `request_ip`, `hit_rate_limit`, `enforce_rate_limit`, `debt_is_active`,
`debt_base_min`, `debt_is_overdue`, `investment_grows`, `investment_value`, `owns_debt`, `owns_card`,
`owns_investment`, `owns_tab`, `is_group_member`, `is_group_owner`, `is_bpt_member`, `is_bpt_owner`,
`bpt_folder_member`, `handle_new_user`, `handle_user_email_change`, `protect_profile_columns`,
`keep_one_admin`, `promote_confirmed_admin`, `revoke_user_sessions`, `snapshot_must_change`,
`set_updated_at`, `set_debt_closed_at`, `set_payment_owner`, `add_group_owner`, `guard_split_*`,
`link_split_invite`, `reassign_group_owner`, `check_split_members`, `freeze_group_id`,
`clear_split_group`, `guard_bpt_*`, `add_bpt_owner`, `link_bpt_invite`, `reassign_bpt_owner`,
`bpt_log`, `bpt_log_project`, `clear_bpt_project`, `check_bill_paid`, `bpt_notify`,
`guard_credit_tab`, `guard_expense_tab`.

#### 3.3.4 Edge Functions

| Function | Caller | Auth check | Does |
|---|---|---|---|
| `delete-account` | User app (Delete my account) | Caller's JWT | Refuses the last admin when other users exist (409 `last_admin`); detaches Split and Business rows; removes the avatar; deletes the auth user (all personal rows cascade, and Business projects nobody else joined); then removes the queued receipt files (`file_trash`). |
| `admin-user-action` | Admin app | JWT, and the caller must be an active admin (403 `ad_noaccess`) | Actions `send_reset`, `temp_password`, `set_role`, `disable`, `enable`, `delete`, `add_demo`, `remove_demo`. Every action written to `admin_audit`. Last-admin rule (409). Admins cannot act on their own account except `send_reset`. Demo actions only when `ALLOW_DEMO` is set. |
| `send-reminders` | pg_cron every 30 min through pg_net; also the user app's "Send test notification" (`mode: 'test'`) | Cron run: `x-cron-secret` header compared in constant time. Test mode: the caller's JWT; sends only to the caller's own devices | Builds due reminders per user in their time window, writes a bell row for each, sends push if on, logs to `notifications_log`, removes bell rows older than 60 days, dead push subscriptions and queued receipt files (`file_trash`). Push TTL 12 h, 10 s timeout per push. |

Each function's request handling is a pure `handler.ts` (unit-tested in `packages/api/test/functions/`)
wired to real dependencies in `index.ts`. They import shared code from `supabase/functions/_shared/`
(generated, gitignored).

#### 3.3.5 Storage

| Bucket | Public? | Limits | Paths and rules |
|---|---|---|---|
| `avatars` | Public read | ≤ 300 KB; JPEG, PNG, WebP | `{user id}/avatar.jpg`; owner writes |
| `bpt-receipts` | Private | ≤ 2 MB; JPEG, PNG, WebP, PDF | `{project id}/{uuid}.{ext}`; partners read through 5-minute signed links |

#### 3.3.6 Realtime

Subscriptions on `app_config` (flags and announcement reach open apps without a reload), the Split
tables and the Business tables created on 18 Dec (`bpt_projects`, `bpt_partners`, `bpt_products`,
`bpt_expenses`, `bpt_orders`, `bpt_order_lines`, `bpt_payments`, `bpt_payouts`, `bpt_invoices`,
`bpt_business`, `bpt_activity`, and `bpt_capital`).

#### 3.3.7 Web Push

- Browser subscribes with the public VAPID key (`VITE_VAPID_PUBLIC_KEY`); the subscription is saved
  in `push_subscriptions`.
- Accepted endpoint hosts only: Google FCM, Mozilla, Apple, Microsoft (Windows push).
- The custom service worker (`apps/user/src/sw/sw.ts`) shows the notification (plain text body) and
  opens the right screen on tap (`apps/user/src/sw/push.test.ts`).

#### 3.3.8 Other OS and browser interfaces

| Interface | Used for |
|---|---|
| `.ics` calendar file | "Add due dates to my calendar" on Reminders (BR-FMT-05). Stable event ids so re-import updates. |
| Web Share API (`navigator.share` with files) | Business invoice/receipt PDF ("Share…"), report PDF; started inside the tap so iPhone allows it. Falls back to a message. |
| WhatsApp deep link (`wa.me`) | Invoice share and payment reminders to a customer's number. |
| Canvas → JPEG → PDF | Invoices, receipts, business report statement, progress share image (`core/pdf.ts`, `invoiceCanvas.ts`, `reportCanvas.ts`). |
| File download | Backup JSON, CSV files, PDFs. Core CSV (`core/csv.ts`) is RFC 4180 with CRLF; the Monthly report and Business report CSVs start with a byte-order mark so Excel reads them as UTF-8 (the Monthly report CSV uses LF line ends). |
| `beforeinstallprompt` | One-tap install on Chromium browsers. |
| Clipboard API | Copy summary, backup, CSV, link. |

### 3.4 Communications interfaces

| Item | Requirement |
|---|---|
| Protocol | HTTPS to github.io and `*.supabase.co`; WSS for Realtime. No plain HTTP. |
| Timeouts | Every Supabase request times out after 20 s (`timedFetch` in `packages/api`). |
| CSP | `default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co; frame-src https://challenges.cloudflare.com; worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`. On Pages it is put into a `<meta>` tag (without `frame-ancestors`, which browsers ignore there). |
| Other headers (`vercel.json`) | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, HSTS 2 years, `Cross-Origin-Opener-Policy: same-origin`, long-lived immutable cache for hashed assets, `no-cache` for HTML. Pages cannot send headers, so only the CSP and Referrer-Policy are applied there (as meta tags). |
| Frames | The Pages build refuses to run inside another site's frame (`window.top !== window.self` empties the page). |
| Service worker | Precaches the app shell (js, css, html, png, svg); SPA navigation fallback; fonts cached on first use; push and notification-click handlers. `registerType: 'prompt'`: an update toast appears when a new version is ready. |
| Email | Supabase Auth sends through SMTP (Gmail, port 465) using branded templates (subjects "Your Debt-Free Tracker code" and "Reset your Debt-Free Tracker password", English + Malayalam). |

---

## 4. System features

Each subsection gives: a short description, its priority, the main stimulus/response sequences, and
the functional requirements. Business rules (BR-*) that the module uses are listed after its table;
their full text is in `REQUIREMENTS.md` §4 and they live in `packages/core` (unit-tested).

### 4.1 Accounts and sign-in (AUTH)

**Description.** Email + password accounts with a 6-digit email code for sign-up and password reset.
Sign-in accepts an email or an Indian mobile number. Optional Cloudflare Turnstile. Profile, change
password, delete account, and session expiry that keeps typed work. Screens: `/signin`, `/signup`,
`/verify`, `/forgot`, `/set-password`, `/profile`, `/password`. The sign-in screens have their own
language switch.

**Priority:** Must.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Fills sign-up and taps Create an account | Checks every field; checks the mobile is free (`phone_available`); runs Turnstile if configured; calls sign-up; goes to `/verify`. |
| 2 | Types the 6-digit code | Verifies; the database trigger creates the profile and settings with defaults, links waiting invites, promotes to admin only if allowlisted **and** confirmed; offers the tour, then the install sheet. |
| 3 | Signs in with a mobile number | `email_for_phone_login` checks the password first, then returns the email; signs in; logs the sign-in. |
| 4 | Taps Forgot password, enters email or mobile, Continue | Emails a 6-digit code at once, shows "Code sent to your registered email.", opens the code + new password form. Success signs out every device. |
| 5 | Session expires while a sheet is open | Saves the typed values as a draft; sends the user to sign in with a note; after sign-in returns to the same screen with the sheet reopened and filled. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-AUTH-01 | Sign-up only while the `registration` flag is on; otherwise the page says registration is closed. | Must | T | `auth.spec.ts` ("feature flags hide sign-up and password reset") |
| FR-AUTH-02 | Sign-up asks: photo (optional), Full name\*, Email\*, Mobile\*, Annual income (optional), Date of birth\*, Password\*, Confirm password\*, agree to Terms and Privacy\*. | Must | T | `auth.spec.ts` |
| FR-AUTH-03 | A chosen photo is resized in the browser to a 192 × 192 px square JPEG before upload. | Should | I | `apps/user/src/auth/photo.ts` |
| FR-AUTH-04 | Under Annual income the monthly figure shows live ("≈ ₹50,000 a month" for ₹6,00,000). | Could | I, D | `SignUp.tsx` |
| FR-AUTH-05 | Under Date of birth the age shows live; it must be 13–110 (BR-AUTH-05). | Must | T | `core/auth.test.ts` |
| FR-AUTH-06 | Mobile shows a +91 prefix; spaces, "+91" and a leading 0 are removed; stored as 10 digits starting 6–9 (BR-AUTH-04). | Must | T | `core/auth.test.ts`, `sql/10_auth_profiles` |
| FR-AUTH-07 | A mobile already used shows "An account with this mobile number already exists." and does not submit. | Must | T | `auth.spec.ts` ("sign up rejects a mobile number that is already used") |
| FR-AUTH-08 | An email already used is detected (sign-up returns no new identity) and sign-in is offered. | Must | T | `api/auth.test.ts` |
| FR-AUTH-09 | Strength meter Too weak / Weak / Fair / Good / Strong; only Good or Strong accepted (BR-AUTH-01, BR-AUTH-02). | Must | T | `core/auth.test.ts` |
| FR-AUTH-10 | Password and Confirm password must match. | Must | T | `states-forms.spec.ts`, `api/auth.test.ts` |
| FR-AUTH-11 | With a Turnstile site key, Turnstile must pass before sign-up, sign-in and reset; without it, no check is shown. | Should | T, I | `api/auth.test.ts` ("passes the Turnstile token"); `auth/Turnstile.tsx` |
| FR-AUTH-12 | After sign-up the user enters the 6-digit code at `/verify`; "Resend code" is active 60 s after the last email. | Must | T | `auth.spec.ts` ("sign up: email code, then Home") |
| FR-AUTH-13 | Codes are 6 digits and expire after 600 s; at most one email per 60 s per address (Supabase Auth settings). | Must | I | Supabase → Auth settings (HANDOFF §9) |
| FR-AUTH-14 | On account creation the server sets defaults (BR-AUTH-03), links waiting Split/Business invites for that email (any letter case), and promotes to admin only if the email is allowlisted **and** confirmed. | Must | T | `sql/10_auth_profiles`, `sql/50_auth_support`, `sql/97_business_phone_invite` |
| FR-AUTH-15 | The sign-in field accepts an email or an Indian mobile number. | Must | T | `auth.spec.ts` ("sign in with a mobile number, then sign out") |
| FR-AUTH-16 | For a mobile number the server checks the password first, then returns the email. Limits: 30 / 10 min per IP; 10 / 10 min per number. | Must | T | `sql/50_auth_support`, `sql/70_security_audit` |
| FR-AUTH-17 | "Keep me signed in on this device": ticked → localStorage; not ticked → sessionStorage. Choice remembered as `dft.remember`. | Must | T | `auth.spec.ts` ("Keep me signed in" off…) |
| FR-AUTH-18 | Too many attempts shows a "too many attempts, try again later" message. | Must | T | `auth.spec.ts` ("repeated wrong passwords show the rate-limit message") |
| FR-AUTH-19 | A disabled account cannot sign in: "This account has been disabled. Contact your admin." | Must | T | `auth.spec.ts` ("a disabled account cannot sign in") |
| FR-AUTH-20 | "Must change password" (after an admin's temporary password) goes straight to Set a new password; the flag clears only when the password really changed. | Must | T | `auth.spec.ts` ("a temporary password must be changed…"), `sql/50_auth_support` |
| FR-AUTH-21 | Every successful sign-in is logged in `login_events` (time, user, app). | Should | T | `sql/50_auth_support`, `admin.spec.ts` |
| FR-AUTH-22 | An unverified email at sign-in is taken to `/verify`. | Must | T | `api/auth.test.ts` ("flags an unconfirmed email for the verify screen") |
| FR-AUTH-23 | Forgot password: email or mobile; on Continue a code is emailed at once, toast "Code sent to your registered email.", and the code + new password form opens. | Must | T | `auth.spec.ts` ("forgot password by email code") |
| FR-AUTH-24 | Reset by mobile: limits 10 / hour per IP, 5 / hour per number, 300 / hour in total. | Must | T | `sql/50_auth_support` |
| FR-AUTH-25 | With the `otp` flag off, Forgot password shows "Password reset is turned off. Contact your admin." | Should | T | `auth.spec.ts` ("feature flags hide sign-up and password reset") |
| FR-AUTH-26 | A successful reset signs the account out on every device. | Must | T | `sql/50_auth_support` (`revoke_user_sessions`) |
| FR-AUTH-27 | The new password meets the same strength rule as sign-up. | Must | T | `core/auth.test.ts` |
| FR-AUTH-28 | Profile (`/profile`, from the More profile card) changes photo, name, mobile (same uniqueness check), annual income, date of birth, language and currency. Email is shown, not editable. | Must | T | `more-items.spec.ts` ("profile and password") |
| FR-AUTH-29 | Change password (More › Settings) asks for the new password twice and applies the strength rule. | Must | T | `more-items.spec.ts` |
| FR-AUTH-30 | Delete my account (bottom of More) asks for confirmation, then calls `delete-account`. | Must | T | `more-items.spec.ts` ("delete my account"), `more.spec.ts` |
| FR-AUTH-31 | The last admin cannot delete their account while other users exist: HTTP 409 `last_admin`, user told to make someone else admin first. | Must | T | `api/functions/delete-account.test.ts` |
| FR-AUTH-32 | On deletion: Split memberships become placeholders; avatar removed; Business projects nobody else joined are deleted; in shared ones the partner row becomes a placeholder and ownership passes to the earliest-joined remaining partner; then the account and all its personal rows are deleted, and receipt files of deleted projects are removed. | Must | T | `api/functions/delete-account.test.ts`, `sql/99_app_deletes` |
| FR-AUTH-33 | Session expiry mid-task keeps typed values as a draft (sessionStorage, tagged with the user id); the sign-in page says the session ended; after signing in the user returns to the same screen with the sheet reopened and filled. Business forms are not kept (ruling). | Must | T | `states-session.spec.ts`, `user/drafts.test.ts` |
| FR-AUTH-34 | Signing out on purpose, or signing in as a different user, discards drafts. | Must | T | `states-session.spec.ts` ("signing out on purpose forgets drafts…") |
| FR-AUTH-35 (new) | The old recovery-code addresses lead nowhere (recovery codes were removed on 16 Dec). | Should | T | `auth.spec.ts` ("the old recovery-code page address goes nowhere") |
| FR-AUTH-36 (new) | Sign-in screens have a language switch that is remembered, and no horizontal scroll. | Should | T | `auth.spec.ts` |

**Rules used:** BR-AUTH-01 (strength), BR-AUTH-02 (common passwords), BR-AUTH-03 (defaults),
BR-AUTH-04 (mobile), BR-AUTH-05 (age). Tests: `core/auth.test.ts`.

### 4.2 Navigation and the More page (NAV)

**Description.** The signed-in frame (§3.1.2), the bar (six items from 22 Dec), the More page (§3.1.3), the **+** add
menu, routing and flags on routes. The F redesign removed the side drawer.

**Priority:** Must.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Taps the avatar | Opens `/more` (the More tab is marked current). |
| 2 | Taps **+** while online | Opens "What do you want to add?": Expense, Debt or loan, Rent & bills, Investment or insurance, Savings goal, Shared expense (switched-off items hidden). |
| 3 | Taps **+** while offline | Opens the same add menu; whatever is added queues and syncs later. |
| 4 | Taps **?** | Opens `/help/guides/<id>` for the current screen. |
| 5 | Opens a switched-off route or an unknown address | Goes to Home. |

**User app route map (current):**

| Area | Routes |
|---|---|
| Signed out only | `/signin`, `/signup`, `/verify`, `/forgot`, `/set-password` |
| Open to all (inside the frame when signed in) | `/tools/*` (`rules`, `loan`, `small`, `hike`), `/learn/*` (`basics`, `safety`, `quiz`), `/privacy`, `/terms` |
| Signed in | `/` Home; `/due`; `/bills`; `/sync`; `/spend`; `/spend/tabs/:id`; `/spend/events/:id`; `/debts` (+ `/plan`, `/breakdown`, `/cards` by flag); `/savings/*` (`investments`, `goals`, `retirement`, `compare`, `budget`); `/more`; `/profile`; `/password`; `/data`; `/reminders`; `/notifications`; `/report`; `/money-date`; `/help/*` (`start`, `guides`, `guides/:id`, `faq`) |
| Signed in + flag | `/split/*` (split), `/calendar` (calendar), `/business`, `/business/reports`, `/business/:id` (tabs Overview, Expenses, Products, Orders, Settle up, Reports, Settings), `/business/:id/invoice/:orderId`, `/business/:id/doc/:docId` (business), `/emi` (emi), `/prepay` (prepay) |
| Dev only | `/dev/gallery` |

**Admin app routes:** `/signin`, `/forgot`, `/` (dashboard), `/users`, `/users/:id`, `/features`.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-NAV-01 | (changed by F) Signed-in screens show a header with: the avatar (opens the **More page**), the logo and app name (link to Home; name visually hidden on phones), the **bell** with unread count, **?** (help for this screen) and **+** (add menu). | Must | T | `more.spec.ts` ("the avatar opens More…"), `more-items.spec.ts` ("the app name in the header goes to Home"), `help.spec.ts`, `notifications.spec.ts` |
| FR-NAV-02 | (changed by F, then 22 Dec) Tabs in order: **Home · Spend · Debts · Business · Split · More** (Split added 22 Dec; `/split` marks it current, not More). Bottom bar on phones (≤ 760 px), top tabs on wider screens. | Must | T | `more.spec.ts` ("five labelled tabs…"), `design-system.spec.ts` |
| FR-NAV-03 | (changed by F, then 22 Dec) The Business tab hides when `business` is off and the Split tab when `split` is off. Savings and Calendar are rows on More: Savings hides when all five savings flags are off; Calendar hides with its flag. More also has an **Events** row (`/spend#events`). | Must | T | `more.spec.ts` ("with Business switched off the bar has four tabs", "every old menu item is on More…"), `business.spec.ts` ("flag off hides the menu item and the route") |
| FR-NAV-04 | (changed by F) The side drawer is gone. The **More page** (`/more`) holds every former drawer item: profile card; Money (Add a Card, Rent & bills, Savings, Events, Calendar, Monthly report, Money Date, Business with unseen-activity count); Tools and learning (Free money tools, EMI calculator, Prepayment calculator, Learn); Settings (Reminders, Language switch, Currency, Your data, Sync, Change password, Install the app — hidden when installed); Help (Help, Admin console for admins); Sign out; Delete my account. Flags as §3.1.3. Spending is the Spend tab. | Must | T | `more.spec.ts`, `more-items.spec.ts` |
| FR-NAV-05 | The **+** menu "What do you want to add?" offers in order: Expense, Debt or loan, Rent & bills, Investment or insurance (`invest`), Savings goal (`goals`), Shared expense (`split`). | Must | T | `debts.spec.ts` ("credit cards view and the add menu"), `split.spec.ts` |
| FR-NAV-06 | (changed 24 Dec) Offline, **+** opens the add menu as online; every item saves offline. | Must | T | `pwa.spec.ts` ("offline: … + logs an expense") |
| FR-NAV-07 | "Shared expense": no groups → create a group first; one group → its expense form; several → pick a group. | Should | T | `split.spec.ts` ("sample groups and the Add menu") |
| FR-NAV-08 | Any unknown address goes to Home (`/`); signed-out visitors go to sign in except on public screens. | Must | T, I | `user/redirect.test.ts`; `Routes.tsx` (`path="*"`) |
| FR-NAV-09 | Flagged routes (`/split/*`, `/calendar`, `/business/*`, `/emi`, `/prepay`) exist only while their flag is on; otherwise Home. Debts sub-views `plan`, `breakdown`, `cards` follow `payoff`, `breakdown`, `cards`. | Must | T | `business.spec.ts`, `help.spec.ts` |
| FR-NAV-10 | GitHub Pages uses hash links (`#/debts`); the normal build uses paths; both have the same screens. | Must | T | `pages.spec.ts` ("user app: sign in and move around with #/ routes…") |
| FR-NAV-11 | `/dev/gallery` exists only in development builds (or `VITE_GALLERY=true`), never in production. | Should | I | `Routes.tsx` (`showGallery`) |
| FR-NAV-12 (new) | Signed-in navigation (tabs, avatar → More) stays on every signed-in screen, including the free tools, Learn and the legal pages. | Must | T | `nav.spec.ts` ("tabs and the profile menu stay on every signed-in screen", "from a free tool, the tabs and profile menu work") |
| FR-NAV-13 (new) | Two seconds after sign-in, the Debts, Savings, Split, Calendar and Spend screen files are fetched in the background so the first tap does not wait. | Could | I | `Routes.tsx` |
| FR-NAV-14 (new) | Each route change logs one screen-use count (`log_screen`), skipping repeats of the same screen. | Should | T | `a11y.spec.ts` ("…and screen logging"), `api/screens.test.ts` |

### 4.3 Home (HOME)

**Description.** Home answers three questions first: what can I spend today, what is due, when am I
debt-free. Order on screen (`apps/user/src/home/Home.tsx`):

1. Greeting "Good morning / afternoon / evening, {first name}" (by the device clock: before 12, before 17, later), once there is a debt.
2. **Safe to spend today** card with a bar of what is left and a lime **+ Expense** link to Spending.
3. **Money** grid (icon links).
4. **One notice** at a time, with "+{n} more": announcement, card bills, evening banner, salary day, Money Date, shop tabs due, sample data.
5. **Overdue**, then **Coming up** (debts, rent and bills, investment dues).
6. **Monthly expenditure** at a glance (a bar per day of this salary month).
7. **Debt-free card**.

**Due** (`/due`, titled "Due now") holds the full list: card bill prompts, open shop tabs, rent and
bills, this month's debts and investment dues. The payoff chart, the stat tiles, the progress card
and the monthly summary are on Debts (§4.4); the full spending graph is on Spending (§4.6).

**Priority:** Must.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Opens the app | Shows a hero skeleton, then the blocks above. With no debts there is no greeting or debt-free card, and Home offers Add first debt, Load sample data and quick tool links. |
| 2 | Taps Mark paid on an Overdue, Coming up or Due row | Marks it paid at once (optimistic), toast with Undo for 5 s; rolls back with a message if the server refuses. |
| 3 | Taps "See all" | Opens `/due`. |
| 4 | Taps the debt-free card | Opens Debts. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-HOME-01 | Order: greeting, safe to spend, Money grid, one notice, Overdue, Coming up, monthly expenditure, debt-free card. Empty blocks are hidden. | Must | T | `home.spec.ts` |
| FR-HOME-02 | Announcement: when set by the admin, it is the first notice for all users; it changes live. | Should | T | `home.spec.ts`, `admin.spec.ts` ("feature controls and announcement") |
| FR-HOME-03 | One notice at a time with "+{n} more"; salary-day and Money Date banners are notices. | Should | T | `habits.spec.ts` ("salary day and Money Date banners…") |
| FR-HOME-04 | Evening banner: after the evening reminder time (19:00 or 20:00), if no spend was logged today, "Did you spend anything today?" with "Add today's spend" and "Nothing today". | Should | T | `notifications.spec.ts` ("evening banner after the set time…", "…waits for the chosen time and stays off when turned off") |
| FR-HOME-05 | "Nothing today" records a no-spend day, hides the banner, toasts "Okay. No spends today.", and stops today's evening reminder. | Should | T | `notifications.spec.ts`, `api/functions/send-reminders.test.ts` |
| FR-HOME-06 | Card bill prompts (a notice on Home, and on Due): for each card whose statement is out and not entered, "{card} statement is out." with Enter bill (BR-CARD-05). | Must | T | `cards.spec.ts` ("the card statement prompt…") |
| FR-HOME-07 | Shop tabs: a Home notice with the total due and "See all tabs"; Due lists each open tab. | Should | T | `tabs.spec.ts` |
| FR-HOME-08 | Safe to spend card: today's amount (BR-SPEND-03), a bar, amount left, days until salary, unpaid bills set aside; lime **+ Expense**; with no income, "Set income". | Must | T | `habits.spec.ts`, `home.spec.ts` |
| FR-HOME-09 | Debt-free card: the month from the user's plan, "{x} left to pay", "{n}% paid" with a bar, "See plan"; "Not at these payments" when it never finishes. Opens Debts. Tour target `data-tour="debtfree"`. | Must | T | `home.spec.ts`, `core/payoff.test.ts` |
| FR-HOME-10 | (changed by F) Payoff chart ("Your plan" vs "Minimum payments only", with the minimums-only end month in the legend) is at the top of **Debts**. | Should | T | `debts.spec.ts`, `ui/components.test.tsx` |
| FR-HOME-11 | (changed by F) Stat tiles are at the top of **Debts**: Total owed (n debts); Still due this month (paid so far; red when anything is overdue); Money to collect (n people); Saved and invested with Net worth (est.) — this last tile shows only when invest or goals is on **and** the user has investments or goals, and opens Savings. | Must | T | `debts.spec.ts`, `savings.spec.ts` |
| FR-HOME-12 | Net worth (est.) = savings and investment value + money to collect − total owed − open shop tab dues. | Must | T | `core/tabs.test.ts`, `core/format.test.ts` |
| FR-HOME-13 | (changed by F) Progress card (payments made, amount paid, debts closed, debt-free date, salary-day streak, Share image with amounts hidden by default) is on **Debts**, under the list. | Should | T | `habits.spec.ts` ("progress card shares an image without amounts…") |
| FR-HOME-14 | Money grid: Cards (flag), Loans, Bills, Savings, Events, Report, Calendar (flag), EMI (flag). The empty Home also has quick tool links. | Should | T | `more-items.spec.ts`, `empty.spec.ts` |
| FR-HOME-15 | Overdue: count and total, the three oldest with **Mark paid**, "See all" (`/due`); with nothing overdue, a card says so and names the next payment. **Record payment** (choose amount and date) is in the debt detail sheet. | Must | T | `home.spec.ts`, `debts.spec.ts` |
| FR-HOME-16 | Coming up: the next three payments due within 15 days; hidden when none. | Must | T | `core/dueboard.test.ts`, `home.spec.ts` |
| FR-HOME-17 | Each payment shows once, in Overdue or in Coming up; investment dues are included when `invest` is on. | Should | T | `core/dueboard.test.ts`, `savings.spec.ts` |
| FR-HOME-18 | (changed by F) The monthly summary table with "Copy summary" (plain text) is at the bottom of **Debts**. | Could | T | `states-denied.spec.ts` (copy fallback), `debts.spec.ts` |
| FR-HOME-19 | Empty state: with no debts, "No debts yet" with "Add first debt" and "Load sample data". | Must | T | `empty.spec.ts` |
| FR-HOME-20 | Monthly expenditure at a glance: this salary month's total and a bar per day; opens Spending. Hidden until there is a spend. | Should | T | `home-hub.spec.ts` |
| FR-HOME-21 | Due (`/due`): card bill prompts, open shop tabs, rent and bills, this month's debts (Mark paid / Received), investment dues in the next 15 days. | Must | T | `home.spec.ts`, `home-hub.spec.ts` |

### 4.4 Debts and the payoff plan (DEBT)

**Description.** Seven debt types, add/edit/close/reopen/delete, payments with undo, and four
sub-views: My debts (`/debts`), Payoff plan (`/debts/plan`, flag `payoff`), Breakdown
(`/debts/breakdown`, flag `breakdown`), Credit cards (`/debts/cards`, flag `cards`, §4.5). A sub-nav
links them when two or more are on.

**My debts page order (F):** sub-nav; title "Debts" with Sort (due date / balance / rate); the
overview from Home (stat tiles, payoff chart and legend); type filter chips; the active list (tour
target `data-tour="debts"`; cards show a usage meter); "no matching debts" with Show all debts;
Closed section; Progress card; This month's summary with Copy summary.

**Priority:** Must.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | + → Debt or loan → picks a type → fills the form → Save | Validates; saves; toast "Debt added…"; the list, totals, plan and Home update. |
| 2 | Opens a debt → Record payment → amount and date → Save | Applies the payment (BR-DEBT-05); shows at once; Undo for 5 s; closes the debt at ≤ ₹0.50 with "Closed. One debt down!". |
| 3 | Payoff plan → picks Avalanche/Snowball, moves Extra | Recalculates and saves the choice; shows the date, interest, order and a comparison. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-DEBT-01 | Seven types: Loan / EMI, Gold loan, Credit card, Chitty / Kuri, Pay Later, Money lent, Money borrowed. | Must | T, I | `debts.spec.ts`; enum `debt_type` |
| FR-DEBT-02 | Sub-types: Loan — home, vehicle, personal, education, phone, co-operative, other. Chitty — KSFE, private. Pay Later — Amazon, Flipkart, Simpl, LazyPay, other. | Should | T | `api/debts.test.ts` |
| FR-DEBT-03 | Fields per type as REQUIREMENTS FR-DEBT-03 (loan EMI worked out from tenure if blank; gold monthly interest = balance × rate ÷ 1200 if blank; chitty balance from months). | Must | T | `api/debts.test.ts`, `states-forms.spec.ts`, `layout.spec.ts` |
| FR-DEBT-04 | A **new card** asks only name\*, bank, limit\*, rate, statement day\*, due day\*, notes; the toast "Card added…" offers "Add current bill". Editing shows all card fields. | Must | T | `cards.spec.ts` ("a new card asks only for its details…", "editing a card still shows its current bill…") |
| FR-DEBT-05 | Validation: required fields; no negatives; due and statement day 1–31; rate 0–60%. Errors under the field. Also enforced by database checks. | Must | T | `states-forms.spec.ts`, `api/debts.test.ts`, `sql/70_security_audit` |
| FR-DEBT-06 | Chitty months paid capped at total months; balance = (total − paid) × instalment. | Must | T | `core/debts.test.ts` |
| FR-DEBT-07 | Card bill: from the day after the statement day the user is asked for the bill; the sheet is prefilled (BR-CARD-06); saving sets balance, minimum due and `last_bill_on`. | Must | T | `cards.spec.ts`, `core/cardbills.test.ts` |
| FR-DEBT-08 | Mark paid pays the amount due (BR-DEBT-03/04); Record payment takes any amount above zero and any date up to today (the database refuses over ₹100 crore or dated ahead, with one day's grace). Both update at once and offer Undo for 5 s. | Must | T | `debts.spec.ts`, `speed.spec.ts` |
| FR-DEBT-09 | A payment leaving ₹0.50 or less closes the debt: "Closed. One debt down!". | Must | T | `core/debts.test.ts` |
| FR-DEBT-10 | My debts: type chips, sort by due/balance/rate, "no matching debts" + "Show all debts", and a Closed section. | Must | T | `states-denied.spec.ts` ("a filter left with nothing in it offers Show all") |
| FR-DEBT-11 | Edit, close, reopen, delete (with confirm) each debt; its payment history shows in the detail sheet. | Must | T | `debts.spec.ts` |
| FR-DEBT-12 | Payoff plan (`payoff`): Avalanche or Snowball; extra ₹0–₹50,000 in ₹500 steps; debt-free date, total interest, close order, comparison of both strategies and minimums only. | Must | T | `debts.spec.ts` ("…see the plan…"), `core/payoff.test.ts` |
| FR-DEBT-13 | Breakdown (`breakdown`): totals by type, by lender (top 8), monthly interest table; rates ≥ 24% in red. | Should | T | `crawl.spec.ts`, `fit-sweep.spec.ts` |
| FR-DEBT-14 | Cards view (`cards`): §4.5. | Should | T | `debts.spec.ts` ("credit cards view…") |
| FR-DEBT-15 | Money lent is under "Money to collect" and not in total owed or the plan. | Must | T | `core/payoff.test.ts`, `core/debts.test.ts` |
| FR-DEBT-16 | Money lent and borrowed can also come from Split's "Track in Debts" (FR-SPLIT-08). | Should | T | `split.spec.ts` |
| FR-DEBT-17 (new) | (F) My debts shows the overview moved from Home at its top (FR-HOME-10, FR-HOME-11) and the Progress card and monthly summary at its bottom (FR-HOME-13, FR-HOME-18). On Debts the "Total owed" tile is the "You owe" hero; no separate hero. | Must | T | `debts.spec.ts`, `home.spec.ts` |
| FR-DEBT-18 (new) | A failed debts load is shown as an error, never as "No debts yet". | Must | T | `nav.spec.ts` ("a failed debts load is not shown as 'No debts yet'") |

**Rules used:** BR-DATE-01/02, BR-DEBT-01…07, BR-LOAN-01…03, BR-PAY-01…07. Tests:
`core/debts.test.ts`, `core/loans.test.ts`, `core/payoff.test.ts`, `core/dates.test.ts`,
`core/acceptance.test.ts` (reference values from the build spec §21).

### 4.5 Credit cards (CARD)

**Description.** Cards are a debt type with a limit, an issuing bank, a statement day and a due day.
The Cards view (`/debts/cards`) shows total usage with a 30% marker, each card's level, the minimum to
pay and the interest if only the minimum is paid. A spend paid by card does not change the card
balance; it is added to the next bill prefill.

**Priority:** Must (statement prompt and bill), Should (view).

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-DEBT-04 | New card: details first, bill later (see §4.4). | Must | T | `cards.spec.ts` |
| FR-DEBT-07 | Bill prompt the day after the statement; prefilled bill; saving sets balance, minimum and last bill date. | Must | T | `cards.spec.ts`, `core/cardbills.test.ts` |
| FR-DEBT-14 | Cards view: total usage with 30% marker; per card level Good / Caution / High, minimum to pay, interest if only the minimum is paid. | Should | T | `debts.spec.ts`, `core/cards.test.ts` |
| FR-SPEND-04 | A card spend is recorded against the card for the next bill prefill but does not change the card balance. | Must | T | `cards.spec.ts` ("+ → Add expense, paid with a card; the card balance does not change") |
| FR-CARD-01 (new) | A card without a statement day never asks for a bill. | Must | T | `cards.spec.ts` ("a card without a statement date never asks") |
| FR-CARD-02 (new) | A remembered "Paid from" card that no longer exists falls back to Savings / bank. | Should | T | `cards.spec.ts` ("a remembered card that is gone falls back…") |
| FR-CARD-03 (new) | `send-reminders` sends a statement reminder the day after the statement date. | Should | T | `api/functions/send-reminders.test.ts`, `core/reminders.test.ts` |

**Rules used:** BR-CARD-01…06, BR-SPEND-05. Tests: `core/cards.test.ts`, `core/cardbills.test.ts`,
`sql/90_cards`.

### 4.6 Spending, salary jars, funds and shop tabs (SPEND, BUD, TAB)

**Description.** The Spend tab (`/spend`) logs day-to-day spends in two taps, shows safe to spend,
the salary cycle, jars and "Where the money went". Income is split into salary jars from the budget
preset; funds are named pots. Shop tabs track credit at a local shop. Spends work offline.

**Priority:** Must.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Types an amount, taps a category | Saves the spend (date today, Paid from remembered); toast "Saved. …left today"; jars and safe to spend update. |
| 2 | Logs a spend while offline | Saves it to the per-user sync queue with its own id, shows "Waiting to sync"; sends it when back online (also every 30 s while changes wait and when the app returns to the front); a repeated send counts as sent. |
| 3 | Opens a tab, buys on it, pays the shop | Tab page shows Bought / Paid / Due and history; Home shows a shop-tabs notice and Due lists the tab. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-SPEND-01 | Two taps after typing the amount: amount, category, done. Date defaults to today; note optional. The Spend form is the tour target `data-tour="spend"`. | Must | T | `habits.spec.ts` ("spending: two-tap logging…") |
| FR-SPEND-02 | Categories: Needs — Rent, Groceries, Petrol, Bills, Health; Wants — Tea/snacks, Eating out, Shopping, Fun, Other; Savings — Saved; plus each fund. Chips show line icons (F). | Must | T | `core/spending.test.ts`, `habits.spec.ts` |
| FR-SPEND-03 | "Paid from" is one select: "Savings / bank", each open credit card, and a "Shop tabs" group with open tabs. Last choice remembered on the device (`dft.paidFrom`). | Must | T | `cards.spec.ts`, `tabs.spec.ts` |
| FR-SPEND-04 | Card spends do not change the card balance (see §4.5). | Must | T | `cards.spec.ts` |
| FR-SPEND-05 | A spend is on a card or a tab, never both (database check `expenses_card_or_tab`). | Must | T | `sql/85_tabs` |
| FR-SPEND-06 | Offline saves as in stimulus 2 (FR-PWA-02). | Must | T | `states-offline.spec.ts`, `offline-sync.spec.ts`, `user/sync/*.test.ts` |
| FR-SPEND-07 | The page shows safe to spend, spent by jar, the salary cycle dates and "Where the money went" by category for the cycle. | Must | T | `habits.spec.ts` |
| FR-SPEND-08 | Salary day 1–31, clamped to the month's last day. | Must | T | `core/spending.test.ts` |
| FR-SPEND-09 | Spends can be edited and deleted (delete with Undo; **Undo** brings the spend back with everything you can see (amount, date, category, note, event, tab, card), even if its event or shop tab was closed since (one deleted since comes back unlinked); it may move to the top of its day, and pressed twice gives one spend; 23 Dec). **Edit spend** (22 Dec): tap a spend in the entries list (the month chosen in "Where the money went") or on an event page; the Add form in edit mode with Amount, Paid from, Date, Note, Category and Event filled in; Save changes; two-tap Delete spend. Works offline (24 Dec): a spend still waiting to sync can be edited too, and its × removes it. A tab or card link survives a save that doesn't change Paid from. | Must | T | `habits.spec.ts` ("…delete with undo"), `spend-edit.spec.ts`; `api/spending` mapper tests |
| FR-SPEND-10 | Amount > ₹0 and ≤ ₹1,00,00,00,000 (1e9); note ≤ 120; date 1 Jan 2000 – tomorrow (database checks too). | Must | T | `sql/80_spending` |
| FR-SPEND-11 (new) | With no income set yet, Spending asks for it. | Should | T | `habits.spec.ts` ("no income yet: spending asks for it") |
| FR-SPEND-12 (new) | **Floating + (24 Dec).** Spend has the same lime + (see FR-BIZ-39); it opens Add an expense; the two-tap save is unchanged. | Should | T | `spend-fab.spec.ts` |
| FR-SPEND-14 (new) | The Spend page has the **Monthly expenditure** graph: Month (default), Quarter, 6 months, Year; Savings-jar money is left out and unpaid rent and bills count on their due date (BR-SPEND-06). | Should | T | `core/spending.test.ts` |
| FR-BUD-01 | Income split into Needs, Wants, Debt, Goals, Invest by the chosen preset (order Needs/Wants/Debt/Goals/Invest). | Must | T | `core/budget.test.ts` |
| FR-BUD-02 | Debt jar compared with actual monthly minimums (excluding the home loan); shows spare or short. | Should | T | `core/budget.test.ts` |
| FR-BUD-03 | Up to 12 funds; name ≤ 40; amount; jar Needs or Wants. | Should | T | `core/spending.test.ts`, `habits.spec.ts` |
| FR-BUD-04 | Each fund is a category `fund:<id>`; unspent fund money is held back from safe to spend. | Should | T | `core/spending.test.ts` |
| FR-BUD-05 | Deleting a fund keeps its past spends; they no longer count against a fund. | Should | T | `core/spending.test.ts` |
| FR-BUD-06 | Budget income starts as annual income ÷ 12; the public tools can push an income into it ("Use this income in my budget"). | Should | T | `tools.spec.ts` ("signed in: jars on the budget…") |
| FR-TAB-01 | Open a tab: shop name\* (≤ 60), purpose (≤ 80), clear-by date, first purchase amount and date, category. Opening stays on Spending. | Should | T | `tabs.spec.ts` |
| FR-TAB-02 | Tab page `/spend/tabs/:id`: Bought, Paid, Due, and the history. A tab that is not the user's shows "not found" with Back to Spending. | Should | T | `tabs.spec.ts` ("a tab that is not yours shows not found") |
| FR-TAB-03 | Pay the shop: amount (Full and Half chips), mode, note (≤ 120). | Should | T | `tabs.spec.ts` |
| FR-TAB-04 | "+ Purchase" adds an ordinary spend marked with the tab. | Should | T | `tabs.spec.ts` |
| FR-TAB-05 | Edit; Close (confirm if money still due); Reopen. | Should | T | `tabs.spec.ts` ("closing a tab with money still due asks first…") |
| FR-TAB-06 | Delete removes the tab and its payments; purchases stay as ordinary spends. | Should | T | `tabs.spec.ts` |
| FR-TAB-07 | At most 30 open tabs per user (`MAX_OPEN_TABS`; database check); a 31st shows the `tab_limit` message. | Should | T | `sql/85_tabs`, `core/tabs.test.ts` |
| FR-TAB-08 | A closed tab takes no new purchases (`tab_closed`) and is not offered in Paid from. | Should | T | `tabs.spec.ts`, `sql/85_tabs` |
| FR-TAB-09 | Open tab dues show on Home (a notice) and Due, are subtracted in net worth, and are in the month-end reminder. | Should | T | `core/tabs.test.ts`, `api/functions/send-reminders.test.ts` |

**Rules used:** BR-SPEND-01…05, BR-BUD-01…07. Tests: `core/spending.test.ts`, `core/budget.test.ts`,
`core/tabs.test.ts`, `sql/80_spending`, `sql/85_tabs`.

**Rent & bills** (`/bills`, More › Money; also the **+** menu) keeps repeating rent and utility bills, personal or for a business project (table `recurring_bills`). Requirements: REQUIREMENTS FR-BILL.

### 4.7 Savings: investments, goals, retirement, compare, budget (SAV)

**Description.** Savings (`/savings/*`, reached from More › Money › Savings or the Net worth tile on
Debts) has five sub-pages, each behind its own flag. It remembers the last sub-page
(`user_settings.last_savings_tab`). Investment dues feed Home, Reminders and the Calendar.

**Priority:** Should (Must for investment dues on Home and in reminders).

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | + → Investment or insurance → picks a kind → fills → Save | Saves with the kind's default return; totals update; dues appear from the "track dues from" date. |
| 2 | Marks an investment due paid (Home or Investments) | Records an `investment_payments` row for that due date (unique per due date). |
| 3 | Changes a Retirement/Compare/Budget input | Recalculates at once and saves the inputs per user shortly after typing stops. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-SAV-01 | Sub-pages and flags: Investments (`invest`), Goals (`goals`), Retirement (`retire`), Compare (`compare`), Budget (`budget`). | Must | T | `savings.spec.ts`, `help.spec.ts` |
| FR-SAV-02 | 17 kinds with default yearly return the user can change: SIP 12, Lump sum 12, Stocks 12, NPS 10, PPF 7.1, EPF 8.25, Gold 8, RD 6.5, FD 7, Post office 7.5, SSY 8.2, Savings account 3, Term 0, Health 0, LIC 0, Vehicle 0, ULIP 8. | Must | T | `core/investments.test.ts` |
| FR-SAV-03 | NPS, PPF and EPF count toward retirement by default; changeable per investment. | Should | T | `core/investments.test.ts` |
| FR-SAV-04 | An investment records kind, name, provider, amount, frequency (monthly, quarterly, half-yearly, yearly, one-time), start date, tenure, current value, return %, sum assured, "count for retirement", "track dues from". Return −50…100% (database check). | Must | T | `savings.spec.ts`, `layout.spec.ts`, `sql/20_rls_personal` |
| FR-SAV-05 | Investment dues appear on Home (next 15 days), in Reminders and on the Calendar, and can be marked paid. | Must | T | `savings.spec.ts`, `core/calendar.test.ts`, `core/reminders.test.ts` |
| FR-SAV-06 | Investments page: total invested, estimated value, monthly outflow, life cover. | Should | T | `core/investments.test.ts` |
| FR-SAV-07 | Goals: 20 categories (travel, house, education, wedding, festival, birthday, emergency, vehicle, gadget, medical, renovation, gold, pilgrimage, child, parents, yearly, business, charity, pet, other); name, category, target, saved so far, monthly amount, need-by month, savings-account option at 3%. | Should | T | `savings.spec.ts`, `states-forms.spec.ts` ("goal form…") |
| FR-SAV-08 | Each goal shows payments left and the monthly amount needed by the need-by month. | Should | T | `core/goals.test.ts` |
| FR-SAV-09 | Retirement inputs and outputs as REQUIREMENTS FR-SAV-09 (corpus, current path, gap, flat SIP, step-up SIP, run-out age). | Should | T | `savings.spec.ts` ("retirement, compare and budget"), `core/retirement.test.ts` |
| FR-SAV-10 | Compare (NPV): up to 4 options; discount rate; "round PV factors to 3 decimals"; NPV, verdict, IRR, payback each. | Could | T | `core/npv.test.ts`, `savings.spec.ts` |
| FR-SAV-11 | Budget: income; preset (Jars 50/30/0/10/10, Six jars 50/5/0/25/20, Five jars 55/5/10/15/15, India 50/5/20/10/15, Custom); jar amounts; housing, EMI and essentials checks; emergency fund target; freedom number. | Should | T | `core/budget.test.ts`, `tools.spec.ts` |
| FR-SAV-12 | A Custom split must total exactly 100% or it cannot be saved. | Should | T | `core/budget.test.ts` |
| FR-SAV-13 | Retirement, Compare and Budget settings are saved per user (`user_settings` JSON, each ≤ 32 KB). | Should | T | `api/savings.test.ts`, `sql/70_security_audit` |
| FR-SAV-14 (new) | Savings opens even when the settings request fails (falls back to defaults). | Should | T | `nav.spec.ts` ("Savings opens even when the settings request fails") |

**Rules used:** BR-INV-01…07, BR-GOAL-01…04, BR-RET-01…07, BR-NPV-01…05, BR-BUD-01…07. Tests:
`core/investments.test.ts`, `core/goals.test.ts`, `core/retirement.test.ts`, `core/npv.test.ts`,
`core/budget.test.ts`.

### 4.8 Split (SPLIT) — flag `split`

**Description.** Shared-cost groups (`/split/*`, from More › Money › Split or + → Shared expense).
Members are added by name with an optional email or Indian mobile. Live updates between members.
Settle up in the fewest payments; any line can become a Money lent/borrowed debt.

**Priority:** Should.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | New group → name and members → Save | Creates the group with the creator as owner; members with an email or phone become placeholders until linked. |
| 2 | Adds an expense with a split mode | Saves the expense and shares; other members see it live. |
| 3 | Settle up → Record | Adds a settlement; balances update. "Track in Debts" adds a lent/borrowed debt due in 30 days. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-SPLIT-01 | Create a group with a name (≤ 80) and members. | Must | T | `split.spec.ts` |
| FR-SPLIT-02 | Members by name, optional email or Indian mobile; placeholders until linked; email invites link at sign-up and to existing accounts, ignoring letter case. | Must | T | `sql/30_split`, `sql/97_business_phone_invite` |
| FR-SPLIT-03 | At most 30 invites per hour per inviter. | Should | T | `sql/70_security_audit` |
| FR-SPLIT-04 | Expense: title (≤ 120), amount, date, who paid, category, split mode equal / exact / percent / shares. | Must | T | `split.spec.ts`, `core/split.test.ts` |
| FR-SPLIT-05 | Members see others' changes live (Realtime). | Should | I | migration `…0600_seed_config` (publication) |
| FR-SPLIT-06 | Each member's balance and a Settle up list with the fewest payments. | Must | T | `core/split.test.ts`, `split.spec.ts` |
| FR-SPLIT-07 | Recording a settlement adds a payment between two members and updates balances. | Must | T | `split.spec.ts` |
| FR-SPLIT-08 | "Track in Debts" turns a settle-up line into a Money lent or Money borrowed debt due in 30 days. | Should | T | `split.spec.ts` ("…track in Debts") |
| FR-SPLIT-09 | Only the owner deletes the group (its expenses and settlements are removed first by a trigger). A member who appears in any expense cannot be removed. | Must | T | `sql/30_split`, `sql/98_split_delete`, `sql/99_app_deletes` |
| FR-SPLIT-10 | Groups the user owns are erased by "Erase all data"; groups others own are untouched. | Should | T | `more-items.spec.ts` ("your data: … erase…"), `sql/99_app_deletes` |

**Rules used:** BR-SPLIT-01…04. Tests: `core/split.test.ts`, `sql/30_split`, `sql/98_split_delete`.

### 4.9 Calendar (CAL) — flag `calendar`

**Description.** `/calendar` (More › Money › Calendar): a month grid of every due date.

**Priority:** Should.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-CAL-01 | Month grid starting Monday, with previous / next month. | Should | T | `home.spec.ts` ("calendar: month grid, day selection, navigation") |
| FR-CAL-02 | Marks debt due days, lump-sum due dates, gold renewal dates, investment due dates, rent and bills, and business order delivery dates. | Should | T | `core/calendar.test.ts`, `business-more.spec.ts` ("delivery dates show in Calendar and open the orders") |
| FR-CAL-03 | Tapping a day lists what is due that day with links (investment rows link to `/savings`). | Should | T | `home.spec.ts` |
| FR-CAL-04 (new) | An empty month says "No payments this month" and offers Add a debt (opens the add-debt form). | Should | T | `empty.spec.ts` ("the empty calendar and prepayment screens open the add-debt form") |

### 4.10 Business tracker (BIZ) — flag `business`

**Description.** Small partnerships (`/business`, its own tab and a More row). Projects with partners
and a profit split rule; bills (paid in full, in parts, or later) with receipts; products; orders
with lines, discount, delivery and status; customer payments; invoices and receipts as PDF; settle
up between partners; payouts; capital and drawings; GST; an activity log with an unseen dot; reports across projects and per-project statements.
Business forms are not kept through session expiry (ruling).

**Priority:** Should (Must for the money maths and access rules).

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | New business project → name, dates, split rule, partners → Save | Creates the project; the creator is owner; partners with an email or a mobile of an existing account are linked. Opens the project. |
| 2 | Adds a bill with "Paid?" = Part paid | `bpt_save_expense` saves the bill and its first payment in one transaction; Overview shows "to pay". |
| 3 | Adds an order with lines | `bpt_save_order` saves order and lines in one transaction (no half-saved order). |
| 4 | Order → Invoice → fill → Save | `bpt_save_invoice` gives the next number (or checks a typed one) and stores a frozen snapshot; the share menu makes the PDF when it opens and starts sharing inside the tap. |
| 5 | A partner records a payment | Other linked partners get a bell row (and push if on); the activity log gets a line; the unseen dot shows. |
| 6 | Owner closes the project | Every change is refused (`project_closed`) until reopened; screens are read-only with a banner. |

**Permissions.** Any partner reads everything and adds/edits money records; only the owner edits
the project, partners and shares, closes/reopens/deletes the project and deletes invoices. Receipts
are in `bpt-receipts/<project id>/…`, readable by partners through 5-minute signed links.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-BIZ-01 | Business list: projects (open first, then closed) with billed, received, profit; a link to Reports. Empty: "No business projects yet" + New business project. | Should | T | `business.spec.ts`, `empty.spec.ts` |
| FR-BIZ-02 | Project: name\* (≤ 80), description (≤ 500), start date, end date, split rule, partners, GST switch (off by default). | Should | T | `business.spec.ts`, `sql/95_business` |
| FR-BIZ-03 | Split rules Equal; By %; Fixed fee + rest (rest equally or by %). Percentages total 100% where used. | Must | T | `core/business.test.ts` |
| FR-BIZ-04 | Partner: name, share %, fixed fee, optional email or mobile for an invite. | Should | T | `business.spec.ts` |
| FR-BIZ-05 | Email invites link at sign-up or at once if the account exists (any letter case). Phone invites link only an account that already has that number. 30 invites / hour per inviter. | Must | T | `business.spec.ts` ("a partner invited by mobile number…"), `sql/97_business_phone_invite` |
| FR-BIZ-06 | Only the owner edits project, partners, shares; closes, reopens, deletes the project; deletes invoices. | Must | T | `sql/95_business` |
| FR-BIZ-07 | "Copy project" (any partner): a new project of their own with the same partners, products and business details, no money records. Toast "Copied. This is your new project." | Could | T | `business-more.spec.ts` ("copy a project…") |
| FR-BIZ-08 | A closed project refuses every change (`project_closed`) until reopened. | Must | T | `business.spec.ts` ("closed project is read-only until the owner reopens it"), `sql/95_business` |
| FR-BIZ-09 | Seven project tabs: Overview, Expenses, Products, Orders, Settle up, Reports, Settings. | Should | T | `business.spec.ts`, `fit-sweep.spec.ts` |
| FR-BIZ-10 | Overview: money in (received or billed), expenses, profit or loss, GST to pay or claim back, each partner's balance, bills paid and to pay, orders waiting for payment. The activity log ("Recent activity", last 20) is on Settings. | Must | T | `business.spec.ts`, `core/business.test.ts` |
| FR-BIZ-11 | Bill: title\*, amount\*, date, category (materials, packing, printing, delivery, marketing, commission, platform fees, other), supplier, optional order it was for, GST inside the amount (GST projects), Paid? (Paid in full / Part paid / Not paid yet), pay-by date, who paid, mode (UPI, cash, bank, card), personal tick box, optional receipt. | Must | T | `business-bills.spec.ts` |
| FR-BIZ-12 | A personal bill is not a business expense; the form always saves it as paid in full (no database check, GAP-06). | Should | T | `core/business.test.ts` |
| FR-BIZ-13 | Receipt: photo or PDF ≤ 2 MB (JPEG, PNG, WebP, PDF); phone photos shrunk before upload; private; 5-minute signed link to open. | Should | T | `business-more.spec.ts` ("a big phone photo is shrunk and attached as the receipt") |
| FR-BIZ-14 | A "Pay" sheet records a payment against a part-paid or unpaid bill; never more than the bill (`overpaid`); a bill cannot shrink below what is paid (`below_paid`). | Must | T | `business-bills.spec.ts`, `sql/95b_bill_payments` |
| FR-BIZ-15 | Expenses chips All / To pay / Paid; tags part paid, overdue, personal. | Should | T | `business-bills.spec.ts` |
| FR-BIZ-16 | Unpaid bills with a pay-by date trigger business bill reminders (FR-REM, kind `biz_bill`). | Should | T | `api/functions/send-reminders.test.ts` |
| FR-BIZ-17 | Product: name\*, specification (≤ 300), rate, cost; list shows margin %. | Should | T | `business.spec.ts`, `sql/96_business_product_spec` |
| FR-BIZ-18 | Order: customer name, phone, address, email (suggestions from earlier customers in the project), lines (product or free text, qty, rate; ≤ 100 lines), discount, delivery charge, status (To make / Ready / Delivered / Cancelled), delivery date, notes. | Must | T | `business.spec.ts` |
| FR-BIZ-19 | Order and lines saved in one server step (`bpt_save_order`). | Must | T | `sql/95_business` |
| FR-BIZ-20 | Orders with a delivery date appear on the Calendar. | Should | T | `business-more.spec.ts` |
| FR-BIZ-21 | "Record payment" adds a customer payment (amount, date, mode, who collected). Part-paid orders say so. | Must | T | `business-bills.spec.ts` ("orders paid in part say so") |
| FR-BIZ-22 | "Remind on WhatsApp" opens WhatsApp to the customer: "Hi {name}, a gentle reminder: {amount} is due for your order from {business}. UPI: {UPI id}. Thank you!" | Could | T | `business-invoice.spec.ts`, `user/share.test.ts` |
| FR-BIZ-23 | From an order: make an Invoice or a Receipt. | Should | T | `business-invoice.spec.ts` |
| FR-BIZ-24 | Builder: logo; business name, address, phone, email (shared across the project's documents, stored in `bpt_business`); bank details; UPI QR; show/hide number; title; dates; bill-to; items; tax %; discount; delivery; advance; signature; stamp; notes. | Should | T | `business-invoice.spec.ts` |
| FR-BIZ-25 | Logo, signature, stamp and QR images stored inside the document, each ≤ 150 KB and ≤ 600 px. | Should | I | `apps/user/src/business/images.ts` |
| FR-BIZ-26 | PDF drawn in the browser as JPEG pages; share menu Share…, WhatsApp, Save PDF; English only. | Should | T | `business-invoice.spec.ts` ("Share… opens the share sheet inside the tap…"), `user/share.test.ts` |
| FR-BIZ-27 | Numbers INV-YYYY-NNN / RCPT-YYYY-NNN (YYYY = project start year); auto-numbering skips hand-typed numbers; a reused number shows `number_taken`. | Must | T | `sql/95_business`, `core/invoice.test.ts` |
| FR-BIZ-28 | "Make a new version" creates a new document with the same number and marks the old one replaced. Saved documents never change and never include product costs. | Must | T | `sql/95_business`, `core/invoice.test.ts` |
| FR-BIZ-29 | Settle up lines like "Riya pays Anu ₹10,900", each with "Record this payout". | Must | T | `business.spec.ts`, `core/business.test.ts` |
| FR-BIZ-30 | "Add my profit to my income" adds, updates or removes the user's profit share as Other income (`incomes`), shown in the Monthly report. | Should | T | `business-more.spec.ts` ("profit share goes into income and the monthly report") |
| FR-BIZ-31 | (changed by F) Every change is written to the activity log (200 newest kept per project). A dot shows on the **More › Business tracker row** and in the project list when there is unseen activity; opening the project marks it seen (`bpt_mark_seen`). The Business tab itself has no badge. | Should | T | `business.spec.ts`, `sql/95_business` |
| FR-BIZ-32 | When a partner records a bill payment or a customer payment, the other linked partners get a bell row (and push if on) through the `bpt_notify` trigger. | Should | T | `sql/86_notifications`, `business-invoice.spec.ts` ("…partner sees it") |
| FR-BIZ-33 | Reports (`/business/reports`): period This month, Last month, This quarter, Calendar year, FY Apr–Mar (default), Custom. | Should | T | `business-reports.spec.ts` |
| FR-BIZ-34 | Partner picker (one or more people); projects without them hidden and counted "(n other projects hidden)". | Should | T | `business-reports.spec.ts`, `core/bizreport.test.ts` |
| FR-BIZ-35 | Totals (projects, received, billed, expenses, to pay, profit, the picked people's share, GST to pay when any) and a row per project. | Should | T | `business-reports.spec.ts`, `user/reportData.test.ts` |
| FR-BIZ-36 | Save as PDF statement or CSV (with BOM) named `business-report-<period>-<who>.csv`. | Should | T | `business-reports.spec.ts` |
| FR-BIZ-37 | No matching projects: "No projects for {names} in {period}" with "Show all partners". | Should | T | `business-reports.spec.ts` ("Sam in last month: nothing, then 'Show all partners'…") |
| FR-BIZ-38 (new) | The **?** on Business screens opens the Business tracker guide; on Reports it opens the reports guide. | Could | T | `business-more.spec.ts`, `help.spec.ts` |
| FR-BIZ-39 (new) | **Floating + (24 Dec).** Shared `Fab` and `FabMenu` (`@dft/ui`): a lime 54 px + floating above the glass bar on phones (≤ 760 px) and bottom-right on wider screens. Project Overview: + opens a glass menu (Add expense, New order); Expenses, Orders, Products: + opens that Add form. Hidden on Settle up, Reports, Settings, invoice, document, and every tab of a closed or locked project (back on reopening, no reload). Phones hide the top Add buttons; desktop shows both. Esc or an outside tap closes the menu; focus returns to the +. Label `bz_fab_menu` "Add to project". | Should | T | `business-fab.spec.ts`, `ui/components.test.tsx` |
| FR-BIZ-40 (new) | **GST rule:** money amounts include GST; profit leaves it out. Output GST is the tax on an order's invoice; input GST is what is entered on bills. "GST to pay" is shown when not zero. Settle up shares the actual cash, GST included. | Must | T | `core/review-gst.test.ts`, `business-gst.spec.ts` |
| FR-BIZ-41 (new) | **Capital and drawings** (Settle up tab): partner, capital or drawing, amount, date, mode, note (≤ 120); any partner can add, edit, delete; they never change who owes whom. | Should | T | `core/statements.test.ts` |
| FR-BIZ-42 (new) | **Statements** per project: Project P&L, Order-wise P&L, Cash flow, Money owed to you, Money you owe, Expense categories, Partner ledger, Tax / GST summary (GST projects); cash or accrual where it applies; PDF, Excel, CSV. | Should | T | `core/statements.test.ts`, `business-statements.spec.ts` |
| FR-BIZ-43 (new) | **Delete project** (owner, Settings) needs the project name typed (capitals ignored); receipt files are removed by the server afterwards. | Must | T | `business.spec.ts` |

**Rules used:** BR-BIZ-01…13. Tests: `core/business.test.ts`, `core/bizreport.test.ts`,
`core/invoice.test.ts`, `sql/95_business`, `sql/95b_bill_payments`, `sql/96_business_product_spec`,
`sql/97_business_phone_invite`.

### 4.11 Monthly report (REP)

**Description.** `/report` (More › Money › Monthly report): one month's income, spending, saving and
debt payments.

**Priority:** Should.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-REP-01 | Pick any of the last 12 months (even beyond the Spending screen's history). | Should | T | `report.spec.ts` ("Picking an earlier month…") |
| FR-REP-02 | Income (budget income + other income), Spent (Needs + Wants), Saved (Saved spends + investment dues paid), Debt payments (excluding card payments and money lent), Left over (BR-REP-01). | Must | T | `report.spec.ts`, `core/cardbills.test.ts` ("monthly report"), `core/business.test.ts` ("business in calendar and report") |
| FR-REP-03 | Spending by category, by Paid from, and what is owed today. | Should | T | `report.spec.ts` ("…what paid for them") |
| FR-REP-04 | Download CSV (formula cells neutralised, BOM) and print. | Should | T | `user/csv.test.ts`, `report.spec.ts` |
| FR-REP-05 (new) | A month with nothing logged says so and offers to log an expense. | Should | T | `report.spec.ts` ("A month with nothing logged says so…") |

**Rules used:** BR-REP-01, BR-FMT-04. Tests: `core/cardbills.test.ts` ("monthly report"), `user/csv.test.ts`.

### 4.12 Reminders, push and the bell inbox (REM)

**Description.** `send-reminders` runs every 30 minutes. For each user whose send time falls in the
current 30-minute window (in their own time zone, default Asia/Kolkata), it builds the due
reminders, writes each to the bell inbox (`app_notifications`) and, if push is on, sends a Web Push.
`notifications_log` stops repeats. The Reminders page (`/reminders`, More › Settings) holds the
settings; the bell (header) opens `/notifications`.

**Priority:** Must (bell and due reminders), Should (habit reminders).

**Stimulus/response.**

| # | Event | System does |
|---|---|---|
| 1 | Cron fires (every 30 min) with the correct `x-cron-secret` | Pages through all users 10 at a time; for each user in their send window builds reminders; writes inbox rows; sends push if on; logs each (a failed inbox write is not logged, so it retries next run); removes inbox rows older than 60 days and push subscriptions reported gone (404/410). One user failing is skipped and counted; the rest still run. |
| 2 | User turns push on | Asks the browser for permission, subscribes with the VAPID key, saves the subscription. If blocked: explains why, how to allow, and offers the calendar file; "Check again". |
| 3 | User taps Send test notification | `send-reminders` in test mode sends one push to the caller's devices at once. |
| 4 | User taps a bell row | Opens its link and marks it read. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-REM-01 | Reminders page: push on/off; days before (0–3); send time; goal deposit on the 1st; payday; morning safe-to-spend; Money Date and its day (1–28); evening spend check (7 PM or 8 PM); month-end summary; business bills; Send test notification; ".ics" export; iPhone hint (install first); unblock-notifications panel. | Must | T | `reminders.spec.ts`, `habits.spec.ts` ("…habit reminder switches") |
| FR-REM-01a | Defaults: push off, 1 day before, 08:00, Asia/Kolkata, goal off, payday on, morning off, Money Date on (day 28), evening on (20:00), month-end on, business bills on. The phone's time zone is saved when the app opens. | Must | T | `api/settings.test.ts`, `core/reminders.test.ts` |
| FR-REM-02 | Push on asks permission and saves the subscription; only FCM, Mozilla, Apple and Microsoft push hosts are accepted (database check). | Must | T | `reminders.spec.ts`, `sql/70_security_audit` |
| FR-REM-03 | The job runs every 30 minutes (`*/30 * * * *`, pg_cron + pg_net, Vault `project_url` and `cron_secret`), protected by a constant-time secret check. | Must | T, I | `api/functions/send-reminders.test.ts` ("needs the cron secret"); migration `…0900_reminders` |
| FR-REM-04 | Sends to users whose send time is in the current 30-minute window in their time zone; 10 users at a time; a bad saved time zone does not stop others. | Must | T | `api/functions/send-reminders.test.ts` |
| FR-REM-05 | Every reminder creates a bell row; push only if push is on. | Must | T | `api/functions/send-reminders.test.ts` ("a user without push still gets inbox rows…") |
| FR-REM-06 | The same reminder is never sent twice (unique log row per user, kind, ref, due date). | Must | T | `api/functions/send-reminders.test.ts` ("skips reminders already in the log") |
| FR-REM-07 | Inbox rows older than 60 days deleted; gone push subscriptions deleted. | Must | T | `api/functions/send-reminders.test.ts` |
| FR-REM-08 | Kinds: due, overdue, renewal (30/15/7/0 days), statement, invest, goal, payday, money_date, morning, evening, month_end, biz_bill (when each fires: REQUIREMENTS §3.12 table; rent and bills remind 2 days before, on the day, then daily until paid). | Must | T | `core/reminders.test.ts`, `api/functions/send-reminders.test.ts` |
| FR-REM-09 | Text like "Activa scooter loan · ₹3,450 due tomorrow", in the user's language. | Should | T | `api/functions/send-reminders.test.ts` ("writes Malayalam copy for Malayalam users") |
| FR-REM-10 | The bell shows the unread count, refreshed every 60 s. | Must | T | `notifications.spec.ts` |
| FR-REM-11 | `/notifications` shows up to 50 rows; tap opens and marks read; "Mark all read"; "Kept for 60 days". Empty: "No notifications yet." with what shows up here. | Must | T | `notifications.spec.ts` |
| FR-REM-12 | Test notification sends one push to the user's devices at once. | Should | T | `api/functions/send-reminders.test.ts` ("sends a test notification to the caller") |
| FR-REM-13 | ".ics export" downloads a calendar file of debt and investment dues (BR-FMT-05). | Should | T | `reminders.spec.ts`, `core/reminders.test.ts` ("ics") |

**Rules used:** BR-FMT-05 (`core/ics.ts`). Business bill reminders reuse the generic "due" text
(GAP-07).

### 4.13 Habits: banners, Money Date, streaks and progress (MD, HAB)

**Description.** Small nudges that build habits: salary-day and Money Date banners and the evening
notices on Home (FR-HOME-03…05), the Money Date checklist (`/money-date`, More › Money), the
salary-day streak and the Progress card on Debts.

**Priority:** Should.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-MD-01 | `/money-date`: "15 minutes once a month", 6 steps each with Open: (1) mark this month's EMIs and bills paid, (2) update balances and card bills, (3) see where the money went, (4) check jars against spending, (5) update savings, emergency fund and investments, (6) set next month's extra. "{n} of 6 done"; earlier months listed. | Should | T | `habits.spec.ts` ("…Money Date checklist") |
| FR-MD-02 | All 6 ticked: "Money Date done for this month. Well done!" and the month is recorded (in `user_settings.habits`, ≤ 8 KB). "Set a Money Date reminder" links to Reminders. | Should | T | `habits.spec.ts` |
| FR-HOME-03 | Salary-day and Money Date banners (see §4.3). | Should | T | `habits.spec.ts` |
| FR-HOME-04/05 | Evening banner and "Nothing today" (see §4.3). | Should | T | `notifications.spec.ts` |
| FR-HOME-13 | Progress card on Debts; share image hides amounts by default (NFR-PRIV-03). | Should | T | `habits.spec.ts` |

**Rules used:** BR-HAB-01 (salary-day streak: consecutive months with a debt payment within 3 days
of salary day), BR-HAB-02 (6 steps). Tests: `core/habits.test.ts`.

### 4.14 Help and the guided tour (HELP, ONB)

**Description.** Help (`/help`, More › Help): Getting started, Guides and FAQ. The header **?** opens
the guide for the current screen. The tour is offered once after sign-up, before the install sheet.

**Priority:** Should.

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Finishes sign-up | Sheet "Take a 1-minute tour?" (Start tour / Skip). |
| 2 | Start tour | Loads samples only if the account has no data of its own (button busy, double tap loads once; if samples fail, the tour does not start). Shows 6 stops with a spotlight. |
| 3 | Last stop | With samples loaded: "Clear samples and start mine" or "Keep exploring"; otherwise "Done". Remembers done per device and user. Then the install sheet (once). |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-ONB-01 | After first sign-up, "Take a 1-minute tour?" (Start tour, Skip), before the install welcome sheet. | Should | T | `tour.spec.ts` |
| FR-ONB-02 | Start tour loads samples only if the account has no data of its own. | Must | T | `tour.spec.ts` ("an empty account: samples load…", "Escape ends the tour; own debts are used, no samples") |
| FR-ONB-03 | (changed by F) Six stops, always: (1) Home debt-free card, (2) the + button, (3) the debts list, (4) the spending form, (5) the **More tab**, (6) the ? button. No stop is skipped when Savings is off. | Should | T | `tour.spec.ts` ("with Savings switched off the tour still has six stops (More stands for it)") |
| FR-ONB-04 | "n of 6" with Back, Next, Skip; Escape ends the tour (also after a click on the dimmed page). | Should | T | `tour.spec.ts` |
| FR-ONB-05 | A target not on screen within 2.5 s → the card shows in the middle of the screen; the card never runs off a short screen. | Should | T | `tour.spec.ts` |
| FR-ONB-06 | End: "Clear samples and start mine" / "Keep exploring" if the tour loaded samples, else "Done". | Should | T | `tour.spec.ts` |
| FR-ONB-07 | Done or skipped is remembered per device and user (`dft.tour.<user id>`); replay from Help → Getting started. | Should | T | `tour.spec.ts`, `help.spec.ts` |
| FR-ONB-08 | Tour targets: `data-tour` = `debtfree` (Home card), `add` (+), `help` (?), `debts` (list), `spend` (form); stop 5 uses `nav a[href$="/more"]`. | Should | I | `tour/TourProvider.tsx` |
| FR-HELP-01 | Help has Getting started (5 steps, each linking to its screen, plus "Replay the tour"), Guides and FAQ. | Should | T | `help.spec.ts` ("Help in the menu opens Getting started…") |
| FR-HELP-02 | 25 guides: home, debts, cards, plan, breakdown, spend, tabs, investments, goals, retirement, budget, compare, split, business, bills, bizreports, calendar, report, moneydate, reminders, notifications, data, tools, emi, profile. Guides for switched-off features are hidden; an unknown or hidden guide falls back to the list. | Should | T | `help.spec.ts`, `user/search.test.ts` |
| FR-HELP-03 | 26 FAQ entries; search forgives one typo; no match still offers common questions, Clear search and Browse the guides. | Should | T | `help.spec.ts` ("FAQ search forgives a typo…"), `user/search.test.ts` |
| FR-HELP-04 | The header ? opens the guide for the current screen (`guideForPath`). | Should | T | `help.spec.ts` ("'?' on the cards screen…", "v2: '?' on the bell inbox and on business reports…") |
| FR-HELP-05 (new) | Help text names buttons exactly as labelled; the Home and Debts guides describe the F layout. | Should | T | `i18n/help-copy.test.ts` |

### 4.15 Free tools, calculators, Learn and static pages (TOOL, LEARN, PAGE)

**Description.** Public tools and lessons that need no account, with link prefill for reels and
DMs (`docs/REEL_LINKS.md`); signed-in calculators; privacy and terms.

**Priority:** Should.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-TOOL-01 | `/tools` works without an account; nothing typed is saved or sent. | Must | T | `tools.spec.ts` ("signed out: the free tools open without an account"), `pages.spec.ts` |
| FR-TOOL-02 | Money rules `/tools/rules?income=&exp=`: income split by budget rules and emergency fund months. | Should | T | `tools.spec.ts`, `core/tools.test.ts` |
| FR-TOOL-03 | Loan payoff `/tools/loan?bal=&rate=&emi=&extra=&lump=`; defaults ₹48,600, 11%, EMI ₹1,809, extra ₹3,500, lump ₹10,000. | Should | T | `tools.spec.ts`, `core/tools.test.ts` |
| FR-TOOL-04 | Small expenses `/tools/small?amt=&times=&every=day\|week\|month`: cost per month, year and years. | Should | T | `tools.spec.ts` |
| FR-TOOL-05 | Salary hike `/tools/hike?old=&new=&share=&save=`: how much of a raise to save and what it grows to. | Should | T | `tools.spec.ts` |
| FR-TOOL-06 | Link values prefill the tool; non-numbers are ignored and the default used. | Should | T | `tools.spec.ts` ("links from the reels prefill the numbers; bad values are ignored") |
| FR-TOOL-07 | Signed-in users see "Use this income in my budget" on tools that take an income. | Should | T | `tools.spec.ts` ("signed in: …income from the tools") |
| FR-TOOL-08 | (changed by F) EMI calculator `/emi` (flag `emi`, on **More › Tools and learning**): amount, rate, tenure → EMI, total interest, total paid, schedule. Works offline. | Should | T | `more-items.spec.ts` ("language, currency and calculators"), `core/loans.test.ts` |
| FR-TOOL-09 | (changed by F) Prepayment calculator `/prepay` (flag `prepay`, on More › Tools and learning): loan + prepayment + "reduce tenure" or "reduce EMI" → new EMI or months and interest saved. Empty: "Add a debt first". | Should | T | `more-items.spec.ts`, `empty.spec.ts`, `core/loans.test.ts` |
| FR-TOOL-10 | Other calculators inside the app: Payoff plan, Retirement, Compare/NPV, Budget, Goals, Cards view. | Should | T | see §4.4, §4.5, §4.7 |
| FR-LEARN-01 | `/learn/basics`: 10 money rules. | Could | T | `habits.spec.ts` ("learn: lessons open without an account…") |
| FR-LEARN-02 | `/learn/safety`: 6 money-safety items (scams, OTP sharing, loan apps…). | Could | T | `crawl.spec.ts`, `a11y.spec.ts` |
| FR-LEARN-03 | `/learn/quiz`: 10 questions, 60-second timer, score, share (share blocked → copy box). | Could | T | `habits.spec.ts` ("…60-second quiz…", "quiz: time runs out at 60 seconds") |
| FR-LEARN-04 | Learn works signed out and signed in. | Could | T | `habits.spec.ts`, `nav.spec.ts` |
| FR-PAGE-01 | `/privacy` and `/terms` readable signed out and signed in (placeholder text; A9). | Must | T | `auth.spec.ts`, `crawl.spec.ts` |
| FR-PAGE-02 | Sign-up links to both (inside the app). | Must | T | `auth.spec.ts` ("sign-up links to Privacy Policy and Terms pages inside the app") |

**Rules used:** BR-LOAN-01…04, `core/tools.ts`. Tests: `core/tools.test.ts`, `core/loans.test.ts`.

### 4.16 Your data, backup, restore and sample data (DATA, ONB)

**Description.** `/data` (More › Settings › Your data): backup, restore, sample data, erase.
Sample data is a Kerala household used to explore the app.

**Priority:** Should (Must for sample isolation).

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Download backup | Builds the backup JSON (§5.4) and downloads it. Copy backup copies the same text (fallback box if the clipboard is blocked). |
| 2 | Restore from file | Checks the file is a version 1 or 2 Debt-Free Tracker backup ("bad file" toast if not); `restore_my_data` replaces, in one step, the personal sections the file has (debts, investments, goals, spends, events, shop tabs, incomes) and puts the settings back; never touches Split or Business; toast "Backup restored…". |
| 3 | Load sample data | Button says "Loading…" and is disabled; clears old samples, then loads every sample set (debts, investments, goals, Split, Business) by calling each loader directly. |
| 4 | Erase all data (two taps) | `erase_my_data` deletes all personal data (incl. spends and events) and resets settings. Shared Split groups and Business projects stay viewable to others but locked (no edits or additions). |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-DATA-03 | Your data offers Download backup, Copy backup, Restore from file, Load sample data, Erase all data. Clear samples is on Home's sample note, the debts list and the tour end, not here. | Should | T | `more-items.spec.ts` ("your data: sample, backup, erase, restore") |
| FR-DATA-04 | Backup = the full `export_my_data` export (version 2): debts, debt payments, investments, investment payments, goals, spends, events, shop tabs, tab payments, incomes, notifications, settings, plus Split groups and Business projects as a record. | Should | T | `more-items.spec.ts` ("your data: sample, backup, erase, restore") |
| FR-DATA-05 | Restore reads a version 1 or 2 backup file and replaces the personal tables the file has, all or nothing; Split and Business are never touched. | Should | T | `more-items.spec.ts` |
| FR-DATA-06 | Erase all data needs two taps; deletes all personal data incl. spends and events; shared Split groups and Business projects stay viewable to others but locked. | Should | T | `more-items.spec.ts`, `sql/99_app_deletes` |
| FR-DATA-07 | Clear samples deletes only sample rows (FR-ONB-14). | Must | T | `home.spec.ts` ("…clear"), `tour.spec.ts` |
| FR-DATA-09 (new) | The Data page says where the data is kept (Supabase, not the browser). | Should | T | `empty.spec.ts` ("the Data page says where the data is kept") |
| FR-ONB-11 | Load sample data adds the Kerala household: SBI home loan, overdue Activa scooter loan, HDFC and SBI cards, gold loan, KSFE chitty, phone EMI, Simpl Pay Later, money lent to Anil, money borrowed from Suresh; 9 investments; 5 goals; Split groups "Munnar trip" and "Flat 4B"; a plum-cake Business project. | Should | T | `api/sample.test.ts`, `core/demo.test.ts` |
| FR-ONB-12 | Plum-cake sample: products "1 kg" (₹900, cost ₹520) and "250 g" (₹350, cost ₹140); bills ₹18,000, ₹2,400, ₹1,200, ₹1,900 all paid; three orders; partners you and Riya 50/50 by %. | Should | T | `core/business.test.ts` ("plum cake summary"), `api/sample.test.ts` |
| FR-ONB-13 | Every sample row is marked `is_sample`; loading again clears old samples first (never doubles). | Must | T | `api/sample.test.ts`, `tour.spec.ts` ("a double tap … loads the samples once") |
| FR-ONB-14 | Clear samples removes only sample rows (debts, investments, goals, sample Split groups, sample Business project). | Must | T | `api/sample.test.ts`, `sql/99_app_deletes` |
| FR-ONB-15 | While samples exist, Home has a sample notice with Clear samples. | Should | T | `home.spec.ts` |
| FR-ONB-16 (new) | (F) Load sample data on Your data shows "Loading…" and is disabled until every sample set is in. | Should | T | `more.spec.ts` ("Your data: Load sample data shows it is working…") |

### 4.17 Profile, settings, language and currency (DATA, I18N)

**Description.** Profile and password (§4.1), language and currency, and the whole bilingual text
system.

**Priority:** Must.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-DATA-01 | (changed by F) Language and currency can be changed from **More** and Profile; the change applies at once and is saved to the profile. | Must | T | `more.spec.ts` ("language switches in place…"), `more-items.spec.ts` |
| FR-DATA-02 | Currencies INR, AED, SAR, QAR, KWD, OMR, BHD, USD, GBP, EUR (flag `currency`); only symbol and number format change. | Should | T | `more-items.spec.ts`, `core/format.test.ts` |
| FR-DATA-08 | (changed by F) Delete my account (bottom of **More**) removes everything (FR-AUTH-30…32). | Must | T | `more-items.spec.ts` ("delete my account") |
| FR-I18N-01 | Every visible text has English and Malayalam (2,032 keys in each file on 21 Dec 2026). | Must | T | `i18n/parity.test.ts`, `i18n/usage.test.ts` |
| FR-I18N-02 | (changed by F) The language switch on **More** (and on sign-in screens) changes the whole app at once and is saved to the profile. | Must | T | `more.spec.ts`, `auth.spec.ts` |
| FR-I18N-03 | (changed by F) Malayalam uses **Noto Sans Malayalam** (Noto Serif Malayalam is no longer used); the font files load only when Malayalam glyphs are drawn and are then cached; the Malayalam strings are a separate chunk downloaded when first chosen. | Should | T | `speed.spec.ts` ("Malayalam downloads only when chosen…"), `i18n/parity.test.ts` |
| FR-I18N-04 | Every screen fits without clipping in Malayalam and English at 320, 360 and 1280 px. | Must | T | `fit-sweep.spec.ts` |
| FR-I18N-05 | A test fails the build if a key or `{placeholder}` is missing in either language, or a used key does not exist. | Must | T | `i18n/parity.test.ts`, `i18n/usage.test.ts` |
| FR-I18N-06 | Reminders and notifications are sent in the user's language. | Should | T | `api/functions/send-reminders.test.ts` |
| FR-I18N-07 | Invoices and receipts are English only. | Should | I | `business/invoiceCanvas.ts` |

### 4.18 Admin app (ADM)

**Description.** A separate PWA at `/admin/` with its own sign-in. Never linked from the user app
except the More › Admin console row for admins. Admin status is checked on the server.

**Priority:** Must.

**Stimulus/response.**

| # | Admin does | System does |
|---|---|---|
| 1 | Signs in | If the account is not an admin: signed out with "This account has no admin access", why, and a link to the user app. Otherwise the dashboard. With no accounts yet, says so. |
| 2 | Opens a user | `admin_user_detail` returns the read-only profile and money data and writes an audit row. |
| 3 | Taps an action (reset, temporary password, role, disable, enable, delete) | Calls `admin-user-action`, which checks the caller is an active admin, applies the last-admin rule, performs it and audits it. |
| 4 | Changes a flag or the announcement | Writes `app_config` (admin-only RLS); open user apps update live. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-ADM-01 | Separate site at `/admin/`; only admins can use it; others are signed out with a message. | Must | T | `admin.spec.ts` ("no accounts yet, then members are turned away"), `pages.spec.ts` |
| FR-ADM-02 | User actions go through the **`admin-user-action`** Edge Function, which checks the caller is an active admin on every call; reads go through `admin_*` RPCs that call `require_admin()`; flags and the announcement are written to `app_config` under admin-only RLS. The browser never holds a service key. | Must | T | `api/functions/admin-user-action.test.ts`, `sql/60_admin_support` |
| FR-ADM-03 | Dashboard: total users, new users, active users, sign-ins, charts over time, screen usage. | Should | T | `admin.spec.ts` ("dashboard, users, detail…") |
| FR-ADM-04 | Users: 20 per page; search waits for typing to pause; filters role, status, verified; CSV (copy; blocked clipboard → copy box). No results: suggests a fixed spelling and other searches. | Should | T | `admin.spec.ts` ("users list: 20 a page…", "a search that finds nobody…", "CSV copy blocked…"), `admin-states.spec.ts`, `apps/admin/src/lib/searchHints.test.ts` |
| FR-ADM-05 | User detail: read-only profile and money data; each view audited. | Must | T | `admin.spec.ts`, `sql/60_admin_support` |
| FR-ADM-06 | Actions: send password reset; temporary password (shown once, signs out everywhere, forces a change); set role; disable; enable; delete. Each audited. Admins cannot act on their own account except send reset. | Must | T | `api/functions/admin-user-action.test.ts`, `admin.spec.ts` |
| FR-ADM-07 | Removing or demoting the last active admin is refused (409); also guarded by the `keep_one_admin` trigger. | Must | T | `api/functions/admin-user-action.test.ts`, `sql/40_admin_and_calcs` |
| FR-ADM-08 | Demo users only where `ALLOW_DEMO` is set (function secret) and `VITE_ALLOW_DEMO` (admin UI) — staging only. | Must | T | `api/functions/admin-user-action.test.ts` |
| FR-ADM-09 | Features page groups: Sign-in (registration, otp), Debts (payoff, breakdown, cards), Savings (invest, goals, retire, compare, budget), Other (split, business, calendar, emi, prepay, currency). | Must | T | `admin.spec.ts` ("feature controls and announcement") |
| FR-ADM-10 | Announcement up to 240 characters, shown on every user's Home; empty hides it. | Should | T | `admin.spec.ts`, `home.spec.ts` |
| FR-ADM-11 | Flag and announcement changes reach open user apps live, without a reload. | Should | I | `AuthProvider.tsx` (Realtime on `app_config`) |
| FR-ADM-12 | Admin forgot-password works like the user app's (code emailed at once). | Should | T | `admin.spec.ts` ("forgot password emails the code straight away") |
| FR-ADM-13 (new) | Admin session expiry on Users keeps the search; after signing in the admin is back on Users. The app name in the admin header goes to the dashboard. | Should | T | `admin-session.spec.ts`, `admin.spec.ts` |
| FR-ADM-14 (new) | An admin using the user app sees only their own debts and spending (admin read rights never leak into the user app). | Must | T | `admin-own-data.spec.ts` |

### 4.19 Feature flags (FLAG)

**Description.** Sixteen on/off switches stored in `app_config.features`, all on by default.

**Priority:** Must.

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-FLAG-01 | Exactly 16 flags (`FEATURE_KEYS` in `packages/api/src/settings.ts`): registration, otp, payoff, breakdown, cards, invest, goals, retire, compare, budget, split, business, calendar, emi, prepay, currency. A missing or non-boolean value counts as on. | Must | T | `api/settings.test.ts` |
| FR-FLAG-02 | (changed by F) When a flag is off, its tab (Business), More rows, routes, guides, + menu items, Home tools-grid items and tour/Calendar uses are hidden for everyone. | Must | T | `business.spec.ts`, `help.spec.ts`, `more.spec.ts`, `tour.spec.ts`, `auth.spec.ts` |
| FR-FLAG-03 | Turning a flag off never deletes data; on again shows it again. | Must | I | No delete path in the flag code |
| FR-FLAG-04 | Flags live in `app_config`, readable by everyone (also signed out), changeable only by admins. | Must | T | `sql/40_admin_and_calcs` |

| Flag | Hides |
|---|---|
| `registration` | Sign-up |
| `otp` | Password reset by email code |
| `payoff`, `breakdown`, `cards` | Debts sub-views (and their guides) |
| `invest`, `goals`, `retire`, `compare`, `budget` | Savings sub-pages; the More › Savings row hides when all five are off; `invest`/`goals` also hide + menu items and Home investment dues |
| `split` | Split route, More row, + Shared expense, guide |
| `calendar` | Calendar route, More row, guide |
| `business` | Business tab, More row, routes, calendar deliveries, guides |
| `emi`, `prepay` | Calculators, More rows, Home tools-grid items |
| `currency` | Currency row and picker |

### 4.20 Offline and PWA (PWA)

**Description.** The user app installs as a PWA, opens offline from the service worker and the
IndexedDB cache, saves every change offline and syncs it in the background (offline sync, 24 Dec;
spec `docs/superpowers/specs/2026-12-24-offline-sync-design.md`), and keeps drafts through
session expiry.

**Priority:** Must.

**Stimulus/response.**

| # | Event | System does |
|---|---|---|
| 1 | App opened with no network | Shell from the service worker; last-seen data from IndexedDB (≤ 7 days); offline banner. With nothing cached: says so at once and what still works. |
| 2 | Any form saved offline | Saves on the phone at once and closes; the row shows **Waiting to sync**; the banner counts what waits. Back online, the queue sends in order and toasts "Synced {n} changes." |
| 3 | Taps an online-only control offline | It is disabled, with "This needs the internet." under it. |
| 4 | A shared item was changed, deleted, closed or locked by someone else, or the user was removed, before the change synced | The change goes to **More › Sync** ("Couldn't sync") with the reason; Keep mine (changed, deleted) sends it anyway; closed, locked and removed offer Discard only. A toast says "Couldn't sync: {title}". |
| 5 | Signs out with changes waiting | First tap warns "{n} changes haven't synced. They stay on this phone and sync next time you sign in here."; a second tap signs out. Another account on the phone never sends them. |
| 6 | New version deployed | Update toast when ready; the first open after a deploy may still show the old version. |
| 7 | First sign-up done (after the tour) | Install welcome sheet once per user, matched to the platform. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-ONB-09 | Install welcome sheet appears once per user (`profiles.install_prompt_seen`), not when already installed. "Install the app" is also on More › Settings. | Should | T | `pwa.spec.ts` ("manifest, service worker file and install sheet") |
| FR-ONB-10 | Install guidance by platform: one-tap on Chrome/Edge/Android Chromium; Share → Add to Home Screen on iPhone/iPad; browser menu on other Android browsers; File → Add to Dock on Mac Safari; "Firefox can't install apps" on desktop Firefox; in-app browsers (Instagram, WhatsApp…) "Open in your browser" with Copy link. | Should | T | `user/install.test.ts` |
| FR-PWA-01 (new) | Manifest: name "Debt-Free Tracker", short name "Debt-Free", theme and background `#0A1233`, display standalone, icons 192 and 512 (any and maskable; navy with a lime arrow), relative start URL and scope so it works under a sub-path. | Must | T | `pwa.spec.ts`, `pages.spec.ts` ("service workers, install manifest and icons resolve under the sub-path") |
| FR-PWA-02 (changed 24 Dec) | **Offline sync.** Every save shows at once and goes to a per-user queue in IndexedDB (`dft-sync`), sent in order in the background by one tab (Web Locks) on save, online, back to the front, every 30 s while waiting and at sign-in; network errors back off 2–60 s. Ids are made on the phone and every send is safe to repeat (no duplicates after a lost answer). Split and Business queue too. Files (receipts, photo) are kept with their change. Without IndexedDB, changes are kept in memory and the banner says so. | Must | T | `offline-sync.spec.ts`, `offline-shared.spec.ts`, `offline-business.spec.ts`, `states-offline.spec.ts`, `user/sync/*.test.ts`, `api/sync.test.ts` |
| FR-PWA-03 (new) | Session expiry keeps drafts and returns to the same screen (FR-AUTH-33). | Must | T | `states-session.spec.ts` |
| FR-PWA-04 (new, 24 Dec) | **Clashes.** Own data: the change that reaches the server last wins. Shared items send the `updated_at` the phone last saw; if it changed, the change is "Couldn't sync" (reasons: changed, deleted, closed, view-only, removed, refused). A second edit of the same row, or an edit of a row made offline, never clashes with the first. | Must | T | `offline-shared.spec.ts`, `sync-problems.spec.ts`, `sql/99f_offline_sync_shared`, `user/sync/runner.test.ts` |
| FR-PWA-05 (new, 24 Dec) | **Sync page** `/sync` (More › Settings › **Sync**, with a count under it): one row per stuck change with its title, amount, area and reason; **Keep mine** (changed or deleted) or **Try again** (refused); a two-tap **Discard** ("Tap again to discard {n} changes") that also drops the changes depending on it; empty state "Everything is synced." Rows that wait on a stuck change say "Waits for “{t}”, which couldn't sync." | Must | T | `sync-problems.spec.ts` |
| FR-PWA-06 (new, 24 Dec) | **Online-only** (disabled offline with "This needs the internet."): sign in and sign up; change password or email; restore from a file, erase all data, delete account; turning on phone notifications; loading or clearing sample data; opening a receipt not kept on this phone. A receipt uploaded from this phone or opened here once is kept for that user and opens offline; signing out removes it. Invoices made offline show "Number given when synced" until they land. | Must | T | `states-offline.spec.ts`, `offline-business.spec.ts` |
| FR-PWA-07 (new, 24 Dec) | Sign out with changes waiting warns first (stimulus 5); the changes stay for that user and are never sent under another account. | Must | T | `states-offline.spec.ts` ("sign out with 2 waiting…"), `offline-sync.spec.ts` ("another user never sends my queue") |
| FR-PWA-08 (new, 24 Dec) | Sync banner and toasts as in §3.1.2 ("Synced {n} changes.", "Couldn't sync: {title}"). | Must | T | `offline-sync.spec.ts`, `sync-problems.spec.ts` |

Non-functional PWA requirements are in §6.4.

### 4.21 Events (EV)

**Description.** An **Event** is a label on spends (a trip, a wedding, a hospital stay). It groups
them into one report; every spend still counts once in the month, the jars, Safe to spend today,
card bills, shop tabs and the monthly report. Added 22 Dec 2026 from the v2.1 addendum §1
(addendum ids FR-CAUSE-01…07, BR-CAUSE-01…03; renamed Event by the owner, Malayalam ഇവന്റ്).
Design: `docs/superpowers/specs/2026-12-21-events-design.md`. Code: `apps/user/src/spend/`
(`Events.tsx`, `EventSheet.tsx`, `EventPage.tsx`, `eventsData.ts`, `eventExport.ts`),
`packages/api/src/events.ts`, `packages/core/src/events.ts`, migration
`20261222000100_events.sql`.

**Priority:** Should (the owner asked for it).

**Stimulus/response.**

| # | User does | System does |
|---|---|---|
| 1 | Spend › Events › + New event, fills name (and optionally type, dates, budget, notes), Create event | Saves `spend_events`; the card shows in the Events section; at 50 open events shows the `event_limit` message. |
| 2 | Adds an expense and picks the event | Saves the spend with `event_id`; toast "Saved ₹850 to Petrol & travel · Goa trip"; the pick stays for the next spend in the same sheet. |
| 3 | Opens an event | Event page: Spent, Budget, Left or Over, a bar, By category, Paid from, every spend newest first. |
| 4 | Taps a spend, changes the event or amount, Save changes | Edit spend (offline too, 24 Dec); the change syncs to the server. A spend in a closed event can be edited and keeps its event. |
| 5 | Closes, reopens or deletes (two taps) an event | Closed: Closed tag, no + Add spend, not offered on Add. Delete: spends keep existing with no event. |
| 6 | Taps PDF or CSV | Builds the file (English only) and shares it, or saves it if sharing isn't available. |
| 7 | Logs a spend offline with an event that is closed or deleted before it syncs | The spend is saved **without the event**; it is not marked failed. |

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-EV-01 | (FR-CAUSE-01) Event fields: name\* 1–60, type (Travel, Medical, Wedding, Festival, Home repair, Education, Other; default Other), start date\* (default today), optional end date ≥ start, optional budget 0–1,000,000,000, optional notes ≤ 300, open or closed. At most 50 open events per user (`event_limit`); reopening counts. Personal: not shared with Split or Business. | Should | T | `sql/99c_events`, `core/events.test.ts`, `events.spec.ts` |
| FR-EV-02 | (FR-CAUSE-02) Add an expense has **Event (optional)**: None, open events, "+ New event…" (comes back picked); picked when opened from an event page; stays for the next spend in the same sheet; Edit spend can add, change or clear it. | Should | T | `events.spec.ts`, `spend-edit.spec.ts` |
| FR-EV-03 | (FR-CAUSE-03) A spend in an event counts once in every existing total; no existing query reads `event_id`. | Should | T | `events.spec.ts`, `events-fake.spec.ts` |
| FR-EV-04 | (FR-CAUSE-04) Spend › Events section (`#events`, under Shop tabs): a card per open event with total, dates, and with a budget a bar (good under 85%, caution from 85%, high over 100%) and "left" / "over"; closed events folded; "+ New event"; empty state; More › Events opens it. | Should | T | `events.spec.ts`, `more-items.spec.ts` |
| FR-EV-05 | (FR-CAUSE-05) Event page `/spend/events/:id`: header, line (type · dates · spends), KPIs (no budget or 0: Spent and Spends only, no bar), By category, Paid from, Spends (any date). A deleted or foreign id shows the not-found state. | Should | T | `events.spec.ts`, `core/events.test.ts` |
| FR-EV-06 | (FR-CAUSE-06) + Add spend (hidden when closed), Edit, Close / Reopen, PDF, CSV. CSV: RFC 4180, formula guard, UTF-8 BOM, columns Date, Note, Category, Jar, Paid from, Amount, file `event-<slug>-<yyyy-mm-dd>.csv`. | Should | T | `spend/eventExport.test.ts`, `events.spec.ts` |
| FR-EV-07 | (FR-CAUSE-07) A closed event takes no new links (`event_closed`); a new or changed link is refused, other edits and clearing the event are allowed. Deleting an event keeps its spends (`on delete set null`). An **insert** linked to a closed or deleted event is saved with the event cleared, not refused (BR-EV-03, for spends logged offline). | Should | T | `sql/99c_events`, `sql/99_app_deletes`, `spend-edit.spec.ts`, `events-fake.spec.ts` |
| FR-EV-08 | Event dates are information only. Events are in `export_my_data`, `erase_my_data` and `restore_my_data` (events inserted before spends; closed events closed after); `parseBackup` accepts backups without events. No sample event in the demo (it has no sample spends, so the section shows its empty state). | Should | T | `sql/99c_events`, `sql/99b_your_data`, `api/account.test.ts`, `events.spec.ts` |

**Rules used:** BR-EV-01…04 (`REQUIREMENTS.md` §4.16): total = sum of linked spends; counted once;
offline keeps the event or drops it quietly; budget bar levels. Row-level security: owner and
admin read; owner writes; `owns_event()` stops a spend being linked to someone else's event.

---

### 4.22 Add and Edit forms (FORM)

**Description.** Every Add/Edit pair is one form; every form ends with the shared footer
(`FormActions`, `DeleteLink` in `packages/ui/src/components/Form.tsx`); every payment can be
edited. Added 25 Dec 2026 from the v2.1 addendum §3. Design:
`docs/superpowers/specs/2026-12-24-form-parity-design.md`. Migration
`20261225000100_form_parity.sql` (`update_debt_payment`, `bpt_save_expense` updating its own
payment, `split_save_group` refusing non-owners). **Status: done.**

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| FR-FORM-01 | One form per entity: Edit is the Add form prefilled (same fields, order, words); card form one list with "Bill details (optional)"; business bill Edit has Paid? chips, Paid by, Mode; shop tab Edit shows the first purchase. | Must | T | `forms.spec.ts`, `cards.spec.ts`, `business-bills.spec.ts`, `tabs.spec.ts` |
| FR-FORM-02 | Footer: Add one lime primary; Edit Save changes + two-tap Delete link (3.5 s); no Cancel anywhere; Spend Add has no primary. | Must | T | `ui/test/components.test.tsx`, `forms.spec.ts` |
| FR-FORM-03 | Delete inside Edit for debts, investments, goals, split expenses, shop tabs, spend funds; project delete by typing its name. | Must | T | `debts.spec.ts`, `savings.spec.ts`, `split.spec.ts`, `tabs.spec.ts`, `habits.spec.ts`, `business.spec.ts` |
| FR-FORM-04 | Payment Edit forms for debt, investment, tab, bill and order payments; limits count this payment as unpaid; server recalculates debt balances; queued and synced later; `payment_gone` to "Couldn't sync"; 5 s Undo on debt and bill payment deletes. | Must | T | `sql/99g_form_parity`, `core/debts.test.ts`, `sync/runner.test.ts`, `debts.spec.ts`, `savings.spec.ts`, `tabs.spec.ts`, `business-bills.spec.ts`, `business.spec.ts` |
| FR-FORM-05 | Owner-only controls disabled with the note and refused by the server; inline error when removing someone with entries; footers fit 320 px in Malayalam. | Must | T | `sql/99g_form_parity`, `split.spec.ts`, `business.spec.ts`, `forms.spec.ts` |

---

## 5. Data requirements

All data is in Supabase Postgres, schema `public`. **RLS is on for every table** (a migration loop
turns it on for all tables). The schema changes only through the 35 migration files in
`supabase/migrations` (latest `20261229000300_more_screens.sql`; the redesign added none). Money
columns are `numeric(14,2)`; every table has `created_at` and, except logs, `updated_at` (trigger
`set_updated_at`).

### 5.1 Access rules used below

| Rule | Meaning |
|---|---|
| Owner | Only the signed-in user whose id is on the row can read and change it. |
| Owner + admin read | As Owner; admins may also read (never write) through RLS. |
| Members | Members of the Split group or Business project can read; writes as stated. |
| Everyone read, admin write | Any visitor (anon or signed in) can read; only admins write. |
| Admin read | Only admins read; written by the server. |
| Service only | No browser access; only Edge Functions (service role) or `security definer` functions. |

### 5.2 Logical data model

```mermaid
erDiagram
  profiles ||--|| user_settings : has
  profiles ||--o{ debts : owns
  debts ||--o{ debt_payments : has
  profiles ||--o{ investments : owns
  investments ||--o{ investment_payments : has
  profiles ||--o{ goals : owns
  profiles ||--o{ expenses : logs
  debts |o--o{ expenses : "paid_with (card)"
  credit_tabs |o--o{ expenses : "tab_id"
  profiles ||--o{ credit_tabs : owns
  credit_tabs ||--o{ tab_payments : has
  profiles ||--o{ incomes : has
  split_groups ||--o{ split_members : has
  split_groups ||--o{ split_expenses : has
  split_expenses ||--o{ split_expense_shares : has
  split_groups ||--o{ split_settlements : has
  bpt_projects ||--o{ bpt_partners : has
  bpt_projects ||--|| bpt_business : details
  bpt_projects ||--o{ bpt_products : has
  bpt_projects ||--o{ bpt_expenses : has
  bpt_expenses ||--o{ bpt_expense_payments : has
  bpt_projects ||--o{ bpt_orders : has
  bpt_orders ||--o{ bpt_order_lines : has
  bpt_orders ||--o{ bpt_payments : has
  bpt_projects ||--o{ bpt_payouts : has
  bpt_projects ||--o{ bpt_capital : has
  bpt_projects ||--o{ bpt_invoices : has
  bpt_projects ||--o{ bpt_activity : logs
  profiles ||--o{ app_notifications : receives
  profiles ||--o{ push_subscriptions : has
```

### 5.3 Tables

| Table | Key columns | Access (RLS) | Limits and notes |
|---|---|---|---|
| `profiles` | `id` (= auth user), `full_name`, `email` (unique), `phone` (unique), `dob`, `annual_income`, `monthly_income` (generated, annual ÷ 12 rounded), `avatar_path`, `role` (user/admin), `lang` (en/ml), `currency`, `must_change_password`, `disabled`, `is_demo`, `install_prompt_seen`, `last_login_at`, `last_active_at`, `login_count` | Read: self or admin. Update: self, but `protect_profile_columns` stops self-changes to role, disabled and other protected columns. Insert by `handle_new_user`; delete by `delete-account`. View `member_profiles` lets Split co-members see name and avatar only. | Name 1–120; phone `^[6-9]\d{9}$`; currency one of 10; avatar path must be `{user id}/avatar.jpg`. |
| `user_settings` | `user_id`, `strategy` (avalanche/snowball), `extra_monthly`, `last_savings_tab`, `budget`, `retirement`, `npv`, `reminders`, `habits` (JSON) | Owner + admin read; update by owner; created by trigger. | Each JSON ≤ 32 KB; habits ≤ 8 KB. Reminders default `{"push": false, "days_before": 1, "time": "08:00", "tz": "Asia/Kolkata"}` plus app defaults (FR-REM-01a). |
| `debts` | `user_id`, `type`, `sub_type`, `name`, `lender`, `balance`, `original_amount`, `interest_rate`, `emi`, `tenure_months`, `due_day`, `monthly_interest`, `renewal_date`, `credit_limit`, `min_due`, `instalment`, `total_months`, `months_paid`, `chitty_value`, `prize_taken`, `due_date`, `statement_day`, `last_bill_on`, `notes`, `closed`, `closed_at`, `is_sample`, `split_group_id` | Owner + admin read. | Name 1–120; lender ≤ 120; notes ≤ 1,000; rate 0–60; days 1–31; no negatives. |
| `debt_payments` | `debt_id`, `user_id`, `paid_on`, `amount`, `interest_part`, `principal_part` | Owner + admin read; insert only on own debt (`owns_debt`). | Amount > 0; deleted with the debt. Owner set by trigger. |
| `investments` | `user_id`, `kind` (17), `name`, `provider`, `amount`, `freq`, `start_date`, `tenure_years`, `tenure_months`, `expected_return`, `cover_amount`, `maturity_benefit`, `current_value`, `for_retirement`, `track_from`, `stopped`, `is_sample` | Owner + admin read. | Return −50…100; provider ≤ 120. |
| `investment_payments` | `investment_id`, `user_id`, `due_date`, `paid_on`, `amount` | Owner + admin read. | Unique per investment and due date. |
| `goals` | `user_id`, `name`, `category` (20), `monthly_amount`, `target_amount`, `start_month`, `already_saved`, `need_by_month`, `savings_account`, `achieved`, `is_sample` | Owner + admin read. | Months start on the 1st; target > 0. |
| `expenses` | `id` (made by the client), `user_id`, `amount`, `jar` (needs/wants/savings), `category`, `note`, `spent_on`, `paid_with` (card debt id), `tab_id` | Owner + admin read; card must be the user's (`owns_card`), tab the user's and open. | 0 < amount ≤ 1e9; note ≤ 120; date 2000-01-01 … tomorrow (IST); category from the list or `fund:<id>`; card **or** tab, not both. A resend of the same id fails as a duplicate and is treated as sent. |
| `incomes` | `user_id`, `amount`, `received_on`, `source`, `bpt_project_id` | Owner only; a project link must be a project the user belongs to. | Source 1–80; one row per user and project. |
| `spend_events` | `user_id`, `name`, `kind`, `start_date`, `end_date`, `budget`, `notes`, `closed_at`; `expenses.event_id` | Owner + admin read; owner writes. | Name 1–60; notes ≤ 300; budget 0–1e9; end ≥ start; ≤ 50 open per user (`event_limit`); closed takes no new links (`event_closed`); an insert linked to a closed or deleted event is saved without it; delete sets spends' `event_id` to null. |
| `credit_tabs` | `user_id`, `shop`, `purpose`, `clear_by`, `opened_on`, `closed_at` | Owner + admin read. | Shop 1–60; purpose ≤ 80; ≤ 30 open per user; no sample flag. |
| `tab_payments` | `user_id`, `tab_id`, `amount`, `paid_on`, `mode`, `note` | Owner + admin read; insert only on own tab. | Amount ≤ 1e9; note ≤ 120. |
| `split_groups` | `name`, `created_by`, `is_sample` | Members read; owner updates and deletes; trigger removes expenses and settlements first. | Name 1–80. |
| `split_members` | `group_id`, `user_id` (null = placeholder), `display_name`, `invite_email`, `invite_phone`, `role` (owner/member), `joined_at` | Members; guards stop takeover and removing a member used in an expense. | Name 1–80; invites 30/hour per inviter. |
| `split_expenses` | `group_id`, `title`, `amount`, `paid_by`, `spent_on`, `category`, `mode` | Members. | Title 1–120; amount > 0. |
| `split_expense_shares` | `expense_id`, `member_id`, `value`, `share_amount` | Members of the expense's group. | Value ≥ 0. |
| `split_settlements` | `group_id`, `from_member`, `to_member`, `amount`, `paid_on` | Members. | From ≠ to; amount > 0. |
| `bpt_projects` | `name`, `description`, `start_date`, `end_date`, `status` (active/closed), `split_mode` (equal/percent/fixed), `rest_mode`, `gst_on`, `currency`, `next_invoice`, `next_receipt`, `created_by`, `is_sample` | Partners read; owner updates and deletes; closed projects refuse child writes (`project_closed`). | Name 1–80; description ≤ 500. |
| `bpt_partners` | `project_id`, `user_id`, `display_name`, `invite_email`, `invite_phone`, `role` (owner/partner), `share_pct`, `fixed_fee`, `joined_at`, `last_seen_at` | Partners read; owner inserts, updates, deletes (not the owner row). | Share 0–100; phone invites link existing accounts only. |
| `bpt_business` | `project_id`, `data` (business name, address, contact, bank, UPI, logo etc.) | Partners read and write. | JSON object ≤ 1 MB. |
| `bpt_products` | `project_id`, `name`, `spec`, `price`, `unit_cost`, `sort` | Partners. | Name 1–80; spec ≤ 300; amounts < 1e10. |
| `bpt_expenses` | `project_id`, `title`, `amount`, `spent_on`, `category`, `supplier`, `due_date`, `paid_by` (kept for old apps), `mode`, `is_personal`, `receipt_path`, `order_id`, `gst` | Partners. | Title 1–120; supplier 1–80; amount < 1e10; receipt path `<uuid>/<uuid>.<jpg, png, webp or pdf>`; cannot go below what is paid (`below_paid`). |
| `bpt_expense_payments` | `project_id`, `expense_id`, `amount`, `paid_on`, `paid_by`, `mode` | Partners. | Total never more than the bill (`overpaid`). Not in Realtime. |
| `bpt_orders` | `project_id`, `customer_name`, `customer_phone`, `customer_email`, `customer_address`, `order_date`, `delivery_date`, `status`, `discount`, `delivery_charge`, `notes` | Partners. | Name 1–80; phone ≤ 20; email ≤ 120; address ≤ 300; notes ≤ 500. |
| `bpt_order_lines` | `order_id`, `product_id`, `name`, `qty`, `unit_price`, `unit_cost`, `sort` | Partners of the order's project. | ≤ 100 lines per order; qty < 1e8. |
| `bpt_payments` | `project_id`, `order_id`, `amount`, `paid_on`, `received_by`, `mode` | Partners. | Amount < 1e10. |
| `bpt_payouts` | `project_id`, `from_partner`, `to_partner`, `amount`, `paid_on`, `mode` | Partners. | From ≠ to. |
| `bpt_capital` | `project_id`, `partner_id`, `kind` (capital/drawing), `amount`, `entry_date`, `mode`, `note` | Partners. | 0 < amount < 1e10; note ≤ 120; Realtime. |
| `recurring_bills` | rent and utility bills, a person's or a project's | Owner or project partners. | At most 50 per person and per project. |
| `file_trash` | receipt files waiting to be removed | Service only. | Emptied by `delete-account` and `send-reminders`. |
| `bpt_invoices` | `project_id`, `order_id`, `payment_id`, `kind` (invoice/receipt), `number`, `replaced_by`, `data` (frozen snapshot) | Partners read and insert (not as replaced); owner deletes; no update. | Data ≤ 1.5 MB; number ≤ 40, unique per project and kind. |
| `bpt_activity` | `project_id`, `actor`, `kind`, `detail` | Partners read; written by triggers. | Detail ≤ 2 KB; 200 newest kept per project. |
| `app_notifications` | `user_id`, `kind`, `vars`, `url`, `read_at` | Owner reads, marks read (only `read_at`), deletes; only the server inserts. | Vars ≤ 2 KB; url starts with `/`, ≤ 200 chars; deleted after 60 days. |
| `push_subscriptions` | `user_id`, `endpoint` (unique), `p256dh`, `auth`, `user_agent` | Owner only (hidden from admins). | Endpoint host FCM, Mozilla, Apple or Windows push. |
| `notifications_log` | `user_id`, `kind`, `ref_type`, `ref_id`, `due_date`, `sent_at` | Service only. | Unique (user, kind, ref type, ref id, due date). |
| `app_config` | `key` (`features`, `announcement`, `billing`), `value` | Everyone read (anon too), admin write. | Announcement ≤ 240. Realtime. |
| `admin_allowlist` | `email` (lower case) | Service only. | The first admin is added by SQL in the dashboard; never in the repo. |
| `admin_audit` | `admin_id`, `action`, `target_user`, `details`, `at` | Admin read; admin insert as self; written by the function. | — |
| `login_events` | `user_id`, `app` (user/admin), `at`, `user_agent` | Admin read. | — |
| `usage_daily` | `user_id`, `screen`, `day`, `count` | Admin read; written by `log_screen`. | Screen names from an allowed list (includes `business`). |
| `rate_limits` | `bucket`, `key`, `window_start`, `hits` | Service only. | Rows older than 1 day purged. |
| `must_change_snapshots` | password-hash snapshot | Service only. | Lets the must-change flag clear only on a real change. |
| `plans`, `subscriptions` | billing | Read active plans / own subscriptions. | Billing is off (NG4). |

`recovery_codes` was created on 7 Dec and dropped on 16 Dec.

**Storage buckets:** see §3.3.5.

### 5.4 Backup and restore format

The in-app backup (`exportData` in `packages/api/src/account.ts`) is the `export_my_data` result in one JSON object:

```json
{
  "app": "debt-free-tracker",
  "version": 2,
  "exported_at": "<ISO time>",
  "data": {
    "profile": {}, "settings": {},
    "debts": [], "debt_payments": [], "investments": [], "investment_payments": [], "goals": [],
    "expenses": [], "spend_events": [], "credit_tabs": [], "tab_payments": [],
    "notifications": [], "incomes": [],
    "split_groups": [], "business": []
  }
}
```

- Rows keep their ids (so payments and spend links stay intact).
- `split_groups` and `business` are the user's record of shared data; a restore never rewrites them,
  nor the profile or notifications.
- Restore (`parseBackup`, `importData`) rejects anything without `app = "debt-free-tracker"` and
  version 1 or 2. A version 1 file (`tables` + `settings`) must have its five arrays. Then
  `restore_my_data` (all or nothing) replaces the personal sections the file has (debts,
  investments, goals, spends, events, shop tabs, incomes) and puts the settings back. A section
  the file leaves out is kept. Spends the file does not carry keep their card, tab and event;
  events stay closed while spends link back to them.
- Erase all data (`erase_my_data`) deletes all personal data including spends and events, and
  resets settings. A shared Split group or Business project stays viewable to the others but
  locked (no edits or additions); one the user only joined, they leave.

### 5.5 Sample data

Defined in `packages/core/src/demo.ts` and loaded by `packages/api/src/sample.ts`, which calls every
sample set (debts, investments, goals, Split, Business) directly. Every sample row has
`is_sample = true` (not possible on `credit_tabs`, which has no sample flag). Contents: FR-ONB-11 and
FR-ONB-12. Loading clears old samples first; clearing deletes only sample rows. The demo build and
the e2e tests use the same household through the fake Supabase.

### 5.6 Data rules

| ID | Requirement | Ver | Verified in |
|---|---|---|---|
| DR-01 | Admins can read personal rows for support but RLS never lets them write them; admin changes go through `admin-user-action`. (Admins have no RLS read on Business tables, `incomes`, `push_subscriptions` or `app_notifications`.) | T | `sql/20_rls_personal`, `sql/60_admin_support` |
| DR-02 | Deleting an account deletes all personal rows by cascade after detaching shared Split and Business rows; solo Business projects and their receipt files are removed. | T | `api/functions/delete-account.test.ts`, `sql/99_app_deletes` |
| DR-03 | `export_my_data` returns every table's rows for the user, events included; it is the backup. | T | `sql/80_spending`, `sql/85_tabs` |
| DR-04 | Sample rows carry `is_sample = true` (not on `credit_tabs`). | T | `api/sample.test.ts` |
| DR-05 | Realtime is on for `app_config`, the five Split tables, the eleven Business tables from 18 Dec and `bpt_capital`; **not** for `bpt_expense_payments`, `credit_tabs`, `app_notifications` or personal tables. | I | migrations `…0600_seed_config`, `…20261218000100_business_tracker` |
| DR-06 | Retention: inbox 60 days; rate-limit rows 1 day; activity 200 per project; everything else until the user deletes it or the account. | T | `api/functions/send-reminders.test.ts`, `sql/95_business` |
| DR-07 | The browser keeps a TanStack Query cache in IndexedDB (`keyval-store`) for up to 7 days; changing `CACHE_VERSION` discards it; signing out clears it. | T | `pwa.spec.ts` |
| DR-08 | Device-only keys: `dft.remember`, `dft.paidFrom`, `dft.tour.<uid>`, session drafts and return address (sessionStorage, tagged with the user id), and the sync queue in IndexedDB `dft-sync` (`op.<uid>.<seq>`, `blob.<opId>`, kept receipts `seen.<uid>.<path>`). The old localStorage outbox `dft.outbox.<uid>` is moved into the queue on first start. | T | `user/sync/store.test.ts`, `user/sync/migrateOutbox.test.ts`, `user/drafts.test.ts` |
| DR-09 (new) | The backup format is version 2 as in §5.4 (the file still reads version 1); any change to it needs a new version number and a reader for the earlier ones. | I | `packages/api/src/account.ts` |
| DR-10 (new) | Every delete the app makes is run against the real schema with data attached in `sql/99_app_deletes`; add a line there for any new delete (the fake Supabase does not enforce keys or triggers). | T | `sql/99_app_deletes` |

### 5.7 Limits summary

| Limit | Value | Enforced by |
|---|---|---|
| Spend amount | > 0 and ≤ 1e9 | DB check, form |
| Notes (spend, tab payment) | ≤ 120 | DB check |
| Debt notes | ≤ 1,000 | DB check |
| Interest rate | 0–60% | DB check, form |
| Funds | ≤ 12, name ≤ 40 | `core/spending.ts` |
| Open shop tabs | ≤ 30 per user | DB trigger, `MAX_OPEN_TABS` |
| Open events | ≤ 50 per user; name 1–60; notes ≤ 300; budget ≤ 1e9 | DB trigger `guard_spend_event`, checks, `core/events.ts` |
| Order lines | ≤ 100 | `bpt_save_order`, form |
| Business amounts | < 1e10 | DB checks |
| Invoice data | ≤ 1.5 MB; images ≤ 150 KB, ≤ 600 px | DB check, `images.ts` |
| Business details | ≤ 1 MB | DB check |
| Receipt file | ≤ 2 MB | Storage bucket, upload code |
| Avatar | ≤ 300 KB (sent as 192 px JPEG) | Storage bucket, `photo.ts` |
| Announcement | ≤ 240 | DB check, admin form |
| Settings JSON | ≤ 32 KB each; habits ≤ 8 KB | DB checks |
| Inbox vars / url | ≤ 2 KB / ≤ 200 chars | DB checks |
| Activity detail | ≤ 2 KB | DB check |
| Invites | 30 / hour per inviter | `enforce_rate_limit` |
| Bell list | 50 newest | `packages/api/src/notifications.ts` |
| Admin users page | 20 | `admin_users` |
| Payoff simulation | ≤ 600 months; amortisation ≤ 1,200 months | `core/payoff.ts`, `core/loans.ts` |

---

## 6. Non-functional requirements

IDs from `REQUIREMENTS.md` §6 are kept. New areas (reliability, usability, maintainability,
portability) use new prefixes and are marked (new).

### 6.1 Performance (PERF)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-PERF-01 | A loading screen inside `index.html` shows before any script runs (about 0.5 s on a slow phone over slow 3G; was 6.9 s). Navy in F. | Must | T | `speed.spec.ts` ("the loading screen is in the page before any script runs") |
| NFR-PERF-02 | Mark paid updates the screen within about 0.2 s by updating before the server answers (was 2.8 s); a failure puts the screen back and names the network. | Must | T | `speed.spec.ts` |
| NFR-PERF-03 | Requests time out after 20 s; elapsed time after 3 s; "taking longer than usual" with a lighter option after 12 s. | Must | T | `states-loader.spec.ts`, `api/client.test.ts` |
| NFR-PERF-04 | Fonts self-hosted; Malayalam strings and font files load only when needed. | Should | T | `speed.spec.ts` ("Malayalam downloads only when chosen…") |
| NFR-PERF-05 (new) | Code split per area (`React.lazy` for every screen except Sign in, Shell and Home); Savings and Split sheets load after the app shows; `modulepreload` for the app chunk; main tabs prefetched 2 s after sign-in. | Should | I | `Routes.tsx`, `Shell.tsx`, `vite-preload-app.ts` |
| NFR-PERF-06 (new) | Home data is fetched in parallel with the profile at sign-in; the admin users list is paged at 20 with debounced search. | Should | T | `admin.spec.ts` ("users list: 20 a page, and search waits for typing to pause") |
| NFR-PERF-07 (new) | Repeat visits load from the service worker; hashed assets are cached for a year (immutable) where headers can be set. | Should | I | `sw.ts`, `vercel.json` |

### 6.2 Security (SEC)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-SEC-01 | RLS on every table; SQL tests prove each access rule. | Must | T | `sql/20_rls_personal`, `sql/30_split`, `sql/70_security_audit`, `sql/85_tabs`, `sql/86_notifications`, `sql/95_business` |
| NFR-SEC-02 | The browser holds only the public anon key (GitHub **Variables**, `.env.local`); the service-role key exists only inside Edge Functions. | Must | I | `pages.yml`, `.env.example` |
| NFR-SEC-03 | (corrected) Every admin **user action** goes through `admin-user-action`, which checks the admin role on every call and writes `admin_audit`; admin reads use `admin_*` RPCs that check `is_admin()`; flag writes use admin-only RLS on `app_config`. | Must | T | `api/functions/admin-user-action.test.ts`, `sql/60_admin_support` |
| NFR-SEC-04 | Input limits (§5.7) are enforced by database checks, not only in the browser. | Must | T | `sql/70_security_audit` |
| NFR-SEC-05 | Rate limits: phone sign-in 30/10 min per IP and 10/10 min per number; reset lookup 10/hour per IP, 5/hour per number, 300/hour total; phone-available 30/10 min; invites 30/hour per inviter; auth emails 1 per 60 s per address. | Must | T | `sql/50_auth_support`, `sql/70_security_audit` |
| NFR-SEC-06 | CSP (§3.4) limits scripts, styles, connections, frames and images to the app, Supabase and Turnstile; on Pages it is a `<meta>` tag. | Must | T | `pages.spec.ts`, `apps/user/vite-static-host.ts` |
| NFR-SEC-07 | The app refuses to run inside a frame (`frame-ancestors 'none'` + `X-Frame-Options: DENY` where headers work; a `window.top` check on Pages). | Must | I | `main.tsx`, `vercel.json` |
| NFR-SEC-08 | Production builds have no source maps and no debug logs; the `?state=` switch and gallery are not in them. | Must | T | `states-dev.spec.ts` (and a search of `dist/`) |
| NFR-SEC-09 | `send-reminders` cron runs need the right `x-cron-secret`, compared in constant time. | Must | T | `api/functions/send-reminders.test.ts` ("needs the cron secret") |
| NFR-SEC-10 | Push endpoints limited to known push services. | Must | T | `sql/70_security_audit` |
| NFR-SEC-11 | CSV exports neutralise formula cells (=, +, −, @, tab, CR get a leading apostrophe). | Must | T | `core/bizreport.test.ts` ("quotes and guards against spreadsheet formulas"), `user/csv.test.ts` |
| NFR-SEC-12 | Admin promotion needs an allowlisted **and confirmed** email (`promote_confirmed_admin`). | Must | T | `sql/50_auth_support` |
| NFR-SEC-13 | Temporary passwords are shown once, sign the user out everywhere and force a change. | Must | T | `api/functions/admin-user-action.test.ts`, `auth.spec.ts` |
| NFR-SEC-14 (new) | Mobile sign-in reveals the email only after the password is checked; an unknown mobile is treated as a wrong password. Reset by mobile still reveals whether a number is registered (rate-limited; GAP-05). | Must | T | `api/auth.test.ts`, `sql/50_auth_support` |
| NFR-SEC-15 (new) | Password reset and disabling an account revoke every session (`revoke_user_sessions`). | Must | T | `sql/50_auth_support`, `api/functions/admin-user-action.test.ts` |
| NFR-SEC-16 (new) | Split and Business guards stop takeover: a member cannot make themself owner; ownership passes to the earliest-joined member when the owner leaves; a phone invite never links a later sign-up. | Must | T | `sql/30_split`, `sql/95_business`, `sql/97_business_phone_invite` |
| NFR-SEC-17 (new) | No `dangerouslySetInnerHTML` with user input; business image fields should be `data:` URLs (not enforced; §8.2). | Must | I | code search |
| NFR-SEC-18 (new) | Secrets handling: names and places only, never values, in docs and the repo; `.env` gitignored; git history checked for secrets; `pnpm audit` clean. Never paste URLs that contain `access_token` or `refresh_token`. | Must | I, A | `pnpm audit`; HANDOFF §9, §13 |

**Where settings and secrets live (names only):**

| Name | Kind | Where |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_USER_APP_URL`, `VITE_ADMIN_APP_URL`, `VITE_ALLOW_DEMO` | Public build settings | GitHub repo → Settings → Secrets and variables → Actions → **Variables**; `.env` / `.env.local` locally (never committed). Pages defaults: admin URL `./admin/`, user URL `../`. |
| `USER_APP_URL`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `ALLOW_DEMO` (staging only) | Server secrets | Supabase → Edge Functions → Secrets (`npx supabase@2 secrets set NAME=value`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server secret | Given to Edge Functions by Supabase automatically |
| `project_url`, `cron_secret` | Database secrets for the cron job | Supabase Vault |
| SMTP login (app password) | Email sending | Supabase → Authentication → Emails → SMTP Settings |
| First admin email | Allowlist row | SQL insert into `admin_allowlist` in the dashboard; never in the repo |
| Database password | Linking the CLI | The owner only; asked by `npx supabase@2 link` |

### 6.3 Reliability and availability (REL) (new)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-REL-01 | No screen spins forever: every load ends in data, empty, error, offline, slow or denied state. | Must | T | `states-loader.spec.ts`, `nav.spec.ts` |
| NFR-REL-02 | Each screen has an error boundary that resets on route change, with Try again. | Must | T | `nav.spec.ts` ("a screen that fails to load says so and can try again") |
| NFR-REL-03 | Multi-row saves are atomic on the server: order + lines (`bpt_save_order`), bill + first payment (`bpt_save_expense`), invoice numbering (`bpt_save_invoice`); since 24 Dec also debt payment + balance (`record_debt_payment`, `delete_debt_payment`), Split group + members and expense + shares (`split_save_group`, `split_save_expense`), project + partners (`bpt_save_project`, `bpt_copy_project`). | Must | T | `sql/95_business`, `sql/95b_bill_payments`, `sql/99e_offline_sync_personal`, `sql/99f_offline_sync_shared` |
| NFR-REL-04 | Every queued change lands exactly once: client ids, a repeated insert counts as sent, a lost answer is checked before calling it a clash, a change found `sending` after a crash is sent again safely, and two tabs never both send. | Must | T | `states-offline.spec.ts` ("a queued expense sent twice still makes one row"), `offline-sync.spec.ts` ("two tabs send once", "…reloads mid-send…"), `user/sync/runner.test.ts` |
| NFR-REL-05 | `send-reminders` keeps going when one user fails or has a bad time zone; a failed inbox write is retried next run; it pages past the 1,000-row API cap. | Must | T | `api/functions/send-reminders.test.ts` |
| NFR-REL-06 | Availability follows GitHub Pages and Supabase free tier (no SLA). A paused Supabase project must be resumed by the owner (GAP-11). | Should | A | — |
| NFR-REL-07 | Focus moves to the first wrong field only if the user has not moved focus since Save (stops typing landing in the wrong box). | Should | T | `user/fieldErrors.test.ts` |

### 6.4 Offline and PWA (PWA)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-PWA-01 | Installs as a PWA with its own icon and opens full screen (standalone). | Must | T | `pwa.spec.ts`, `pages.spec.ts` |
| NFR-PWA-02 | App shell and last-seen data open offline (cache ≤ 7 days). | Must | T | `pwa.spec.ts` ("offline: data is kept for reading…") |
| NFR-PWA-03 | (changed 24 Dec) Every change can be made offline and is sent later; only the online-only list (FR-PWA-06) needs a connection and says so. A save never waits on the network (requests still time out at 20 s). | Must | T | `states-offline.spec.ts`, `offline-sync.spec.ts` ("slow network: the sheet closes at once…") |
| NFR-PWA-04 | A custom service worker shows push notifications and opens the right screen on tap. | Should | T | `user/push.test.ts` |
| NFR-PWA-05 | A new version is picked up on the next open; an update toast appears when one is ready (`registerType: 'prompt'`). | Should | I | `app/SwUpdates.tsx`, `vite.config.ts` |
| NFR-PWA-06 (new) | The `pnpm dev` server has no service worker (no install option there); install is tested on the built app. | Could | I | `vite.config.ts` (`devOptions.enabled: false`) |

### 6.5 Accessibility (A11Y)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-A11Y-01 | Main screens pass axe for WCAG 2.1 AA (Home, Debts, Plan, Investments, Budget, Split, Business, Calendar, EMI, Your data, Reminders, Spending, Report, Money Date, tools, Learn, sign-in). | Must | T | `a11y.spec.ts` |
| NFR-A11Y-02 | Touch targets at least 44 × 44 px (exception: header buttons 34–38 px on screens ≤ 380 px; §8.2). | Must | T, A | `fit-sweep.spec.ts`, CSS |
| NFR-A11Y-03 | Inputs use at least 16 px text (no iPhone zoom). | Must | I | `packages/ui/src/styles.css` |
| NFR-A11Y-04 | Everything works by keyboard; sheets trap focus, focus the first field and close with Escape; the tour ends with Escape. | Must | T | `design-system.spec.ts` ("add sheet opens with focus on the first field and closes on Esc"), `tour.spec.ts` |
| NFR-A11Y-05 | Colour is never the only signal (statuses have text). | Must | I | screens |
| NFR-A11Y-06 (new) | Text contrast at least 4.5:1 for normal text and 3:1 for field borders in both themes (`--field-line` chosen for this); text on lime is navy (14.1:1). Known misses: light `--warn` on `--surf2` 4.33:1; armed red confirm button 2.26:1 in dark (§8.2). | Must | A, T | `UI_UX_SPEC.md` B5; `a11y.spec.ts`; `more.spec.ts` (navy on lime) |
| NFR-A11Y-07 (new) | Live regions announce toasts and status; reduced motion is respected. | Should | I | `Toast.tsx`, CSS |
| NFR-A11Y-08 (new) | Form fields in one row line up even when a label wraps. | Should | T | `layout.spec.ts` |

### 6.6 Usability (USE) (new)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-USE-01 | Copy is plain, short and friendly; every error says what happened and what to do next; never a bare "Something went wrong". | Must | I, T | `states-loader.spec.ts`, review |
| NFR-USE-02 | Button names in help text match the real labels. | Should | T | `i18n/help-copy.test.ts` |
| NFR-USE-03 | Logging a spend takes two taps after typing the amount (G4). | Must | T | `habits.spec.ts` |
| NFR-USE-04 | Each screen has one lime main action; Home shows at most three main blocks (FR-UX-02, FR-UX-06). | Should | I, T | `design-system.spec.ts`, `home.spec.ts` |
| NFR-USE-05 | Empty screens show a message and one next step, never a loader. | Must | T | `empty.spec.ts` |
| NFR-USE-06 | Toasts wrap (message on its own line, buttons under it) and never push buttons off the screen; Undo stays 5 s. | Should | T | `cards.spec.ts` (toast fits), `design-system.spec.ts` |

### 6.7 Browsers, devices and layout (DEV)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-DEV-01 | Works on current Chrome, Edge, Safari (iOS, Mac), Firefox, Samsung Internet. | Must | D | manual |
| NFR-DEV-02 | Layouts fit at 320, 360 and 1280 px in both languages: nothing past the screen or cut by its box, short button labels on one line, no "…" on short names, no text over text. | Must | T | `fit-sweep.spec.ts` |
| NFR-DEV-03 | e2e tests run on a phone (390 × 844, touch) and desktop (1280 × 900). | Must | I | `apps/user/playwright.config.ts` |
| NFR-DEV-04 | Push on iPhone works only after install to the Home Screen (iOS 16.4+); the app says so. | Should | T | `reminders.spec.ts` |
| NFR-DEV-05 (new) | Date boxes fit their column on iPhone Safari. | Should | D, I | `packages/ui/src/styles.css` |

### 6.8 Localisation (LOC)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-LOC-01 | English and Malayalam, complete (2,032 keys each). | Must | T | `i18n/parity.test.ts` |
| NFR-LOC-02 | Indian grouping (12,34,567) for INR; locale grouping for others; short money L/Cr for INR, K/M/B otherwise (BR-FMT-01, BR-FMT-02). | Must | T | `core/format.test.ts` |
| NFR-LOC-03 | Dates shown in the user's language; reminder times in the user's time zone (default Asia/Kolkata; the phone's zone is saved). | Must | T | `core/dates.test.ts`, `api/functions/send-reminders.test.ts` |
| NFR-LOC-04 (new) | Malayalam titles are smaller on phones and break rather than overflow; tab labels share the width at 320 px. Body line height ≥ 1.5 for Malayalam. | Should | T | `fit-sweep.spec.ts` |
| NFR-LOC-05 (new) | Durations read like "5 yrs 4 mo" (BR-FMT-03), in both languages. | Should | T | `core/format.test.ts` |

### 6.9 Privacy and compliance (PRIV)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-PRIV-01 | Money data visible only to its owner (read-only to admins, audited for user detail). | Must | T | `sql/20_rls_personal`, `admin-own-data.spec.ts` |
| NFR-PRIV-02 | Public tools save and send nothing. | Must | T | `tools.spec.ts` |
| NFR-PRIV-03 | The progress share image hides amounts by default. | Must | T | `habits.spec.ts` |
| NFR-PRIV-04 | Users can delete their account and all data themselves. | Must | T | `more-items.spec.ts`, `api/functions/delete-account.test.ts` |
| NFR-PRIV-05 | No analytics or ad trackers. Usage counts are per screen per day, not per action. | Must | I | `log_screen`, CSP |
| NFR-PRIV-06 | Business invoices never include product costs. | Must | T | `core/invoice.test.ts` |
| NFR-PRIV-07 (new) | Data export for the user (India DPDP Act intent): the full backup (`export_my_data`, events included) is exposed in Your data. Privacy policy and Terms need real text and a contact address before launch (A9). | Should | I | `account.ts`; legal pages |

### 6.10 Maintainability (MNT) (new)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-MNT-01 | Prettier formatting (`pnpm format`, `pnpm format:check` last). | Must | T | CI `format:check` |
| NFR-MNT-02 | ESLint 9 (typescript-eslint, react-hooks, react-refresh), **0 warnings** (`--max-warnings=0`). `packages/core` may not import React, Supabase or `@dft/*`. | Must | T | CI `lint` |
| NFR-MNT-03 | TypeScript ~5.7 strict in every package; the service worker has its own tsconfig. | Must | T | CI `typecheck` |
| NFR-MNT-04 | Generated `database.types.ts` matches the schema (CI fails on a diff). | Must | T | CI `database` job |
| NFR-MNT-05 | New behaviour is built test first, on a branch, with a design doc and plan in `docs/superpowers/` and a fresh review before merge. | Should | I | HANDOFF §4 |
| NFR-MNT-06 | Layering: `core` depends on nothing; `api` on `core` and supabase-js; `ui` on `core`; apps on all four. Edge Functions use generated copies of `core`, `i18n` and the api mappers. | Must | I | package.json files, ESLint |
| NFR-MNT-07 | Monorepo: pnpm 10.28.0 workspaces + Turborepo (`dev`, `build`, `test`, `typecheck`, `e2e` cached per package). | Should | I | `package.json`, `turbo.json` |

### 6.11 Portability and hosting (OPS)

| ID | Requirement | Pri | Ver | Verified in |
|---|---|---|---|---|
| NFR-OPS-01 | Both apps are static sites on GitHub Pages, deployed by `pages.yml` on every push to `main`, only after the CI checks pass. | Must | T | `pages.spec.ts` |
| NFR-OPS-02 | Backend: Supabase free tier (Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron + pg_net, Vault). | Must | I | migrations |
| NFR-OPS-03 | Auth email through custom SMTP (dedicated Gmail account). | Must | I | Supabase settings |
| NFR-OPS-04 | `vercel.json` (per app) is kept so the apps can move to Vercel with no code change. | Could | I | `apps/*/vercel.json` |
| NFR-OPS-05 | Stack: pnpm 10 + turbo, React 18, Vite 6, TypeScript strict, react-router 7, TanStack Query 5, vite-plugin-pwa 1.3, Workbox 7.4, supabase-js 2. | Must | I | `package.json` files |
| NFR-OPS-06 (new) | The Pages build works under any sub-path (relative paths, `#/` routes, manifest and icons relative). | Must | T | `pages.spec.ts` (served under `/debt-free/`) |
| NFR-OPS-07 (new) | Three builds: normal (`pnpm build`), Pages (`pnpm pages:build`, HashRouter, CSP meta, admin under `/admin/`), demo (`pnpm demo:build`, fake Supabase in the browser, no service worker). | Must | T | CI, `pages.spec.ts`, demo build |

---

## 7. Verification

### 7.1 Test levels

| Level | Tool | Where | What it proves |
|---|---|---|---|
| Unit | Vitest 4 (jsdom and Testing Library for `packages/ui`) | `packages/*/test`, `packages/i18n/src/*.test.ts`, `apps/*/src/**/*.test.ts` | Calculations (with the build spec's §21 reference values), API mappers and form rules, Edge Function handlers, i18n parity and usage, UI components, small app helpers. |
| Database | Plain SQL on a throwaway Postgres (15+; CI uses 16) | `supabase/tests/*.test.sql`, run by `scripts/db-test.sh` | Every migration applies; RLS, triggers, RPCs, limits and every app delete behave on the real schema. |
| End-to-end | Playwright 1.63 + @axe-core/playwright | `apps/user/e2e`, `apps/admin/e2e`, `apps/user/e2e-pages` | Real browser flows on phone (390 × 844) and desktop (1280 × 900) against the fake Supabase (`apps/user/e2e/fake-supabase.ts`), accessibility, layout fit, Pages build under a sub-path, a click-everything crawl. |
| Static | Prettier, ESLint, tsc | whole repo | Format, 0 lint warnings, strict types. |
| Supply chain | `pnpm audit` | whole repo | No known vulnerabilities. |
| Functions | `deno check` | `supabase/functions/*/index.ts` | Edge Functions type-check under Deno. |

The e2e tests run on a build made with `--mode e2e` (`.env.e2e` points at the made-up host
`dft-e2e.supabase.co`, which the fake Supabase intercepts; "blocked host" lines in a sandbox are
expected). Service workers are blocked in e2e so every request is seen. One retry locally, two in CI.

### 7.2 The full check sequence

Run in this order from the repo root; each must pass (HANDOFF §7):

```bash
pnpm -s format        # then:
pnpm -s lint && pnpm -s typecheck && pnpm -s test && pnpm -s build
pkill -f "vite preview"; (cd apps/user && npx playwright test --trace off)    # user e2e (port 5173)
(cd apps/admin && npx playwright test --trace off)                            # admin e2e
(cd apps/user && pkill -f serve-static.mjs; pnpm -s e2e:pages && pnpm -s e2e:crawl)  # Pages + crawl
pnpm -s db:test && pnpm -s db:types && git diff --stat   # needs Postgres 15+ binaries
pnpm demo:build && pnpm audit
node scripts/copy-core-to-functions.mjs    # before checking or deploying functions
pnpm -s format:check  # last
```

To type-check the Edge Functions in a sandbox: `npm i deno`, copy the functions with `_shared`, then
`deno check */index.ts`.

**CI** (`.github/workflows/ci.yml`, on pull requests and called by `pages.yml` on push to `main`): job `check` runs
install, `format:check`, `lint`, `typecheck`, `test`, `build`, Playwright Chromium install, `e2e`,
and `e2e:pages`; job `database` runs `pnpm db:types` (all migrations + SQL tests on Postgres 16) and
fails if `database.types.ts` changed. **Pages** (`pages.yml`, on push to `main` or by hand) waits for CI, then checks the
two Supabase Variables exist, runs `pnpm pages:build` and publishes `apps/user/dist-pages`.

### 7.3 Latest results (22 December 2026, branch `claude/events`)

| Check | Result |
|---|---|
| `pnpm format:check` | pass |
| `pnpm lint` | pass (0 warnings) |
| Unit tests | pass: core 212, api 143, user 61, ui 16, i18n 11, admin 5 (448 in total) |
| User app e2e (phone + desktop) | **359 passed, 6 skipped** (one desktop events test flaked once under load, passed on retry and 16 of 16 alone) |
| Admin e2e | 22 passed |
| Pages build e2e | 5 passed |
| Click-everything crawl | 76 passed |
| `pnpm db:test` | pass (559 assertions) |
| `pnpm db:types` | pass (no diff) |
| `pnpm demo:build` | pass |
| `pnpm audit` | no known vulnerabilities |

Previous full run (21 Dec, `redesign-f`): core 204, api 131, user 53, ui 16, i18n 11, admin 5; user
e2e 280 passed, 6 skipped; admin e2e 22; pages 5; crawl 76.

Earlier full run (18 Dec, before v2 and F): core 180, api 108, user 44, ui 16, i18n 7, admin 5; user
e2e 236; admin e2e 22; pages 5; crawl 76.

### 7.4 Test inventory

**User app e2e** (`apps/user/e2e`, each runs on phone and desktop):

| Spec | Covers |
|---|---|
| `a11y.spec.ts` | axe WCAG 2.1 AA on the main screens; screen logging |
| `admin-own-data.spec.ts` | An admin sees only their own data in the user app |
| `auth.spec.ts` | Sign up with code, taken mobile, mobile sign-in, rate limit, keep me signed in, disabled, forgot password, old recovery URL, temporary password, flags hide sign-up/reset, language on sign-in, no horizontal scroll, legal links |
| `business.spec.ts` | Business tab and More row, full plum-cake flow, closed project, flag off, phone invite |
| `business-bills.spec.ts` | Bill paid in two parts by two partners; part-paid orders |
| `business-invoice.spec.ts` | Invoice from order, numbering, PDF, receipt, WhatsApp remind, partner view; share inside the tap |
| `business-more.spec.ts` | Calendar deliveries, profit to income, copy project, help, receipt photo shrink |
| `business-reports.spec.ts` | FY default, partner filter, CSV and PDF; no match and Show all partners; custom dates |
| `cards.spec.ts` | Card spend leaves balance; missing remembered card; statement prompt and prefill; no statement day; new card details first; edit card |
| `debts.spec.ts` | Add loan, record payment, plan, delete; cards view and add menu |
| `design-system.spec.ts` | Tab indicator and current page; sheet focus and Esc; avatar opens More; toast undo; Midnight Minimal look |
| `empty.spec.ts` | Empty screens; empty calendar and prepay open add debt; Data page wording |
| `fit-sweep.spec.ts` (+ `fits.ts`) | Every screen, tab, form and preview fits at 320/360/1280 px in English and Malayalam |
| `habits.spec.ts` | Spending two-tap, jars, funds, undo; no income; banners and Money Date; progress share; Learn and quiz |
| `help.spec.ts` | Getting started; ? for cards, bell, reports; FAQ typo; hidden guides; fallback |
| `home.spec.ts` | Home and Due, samples, clear; calendar grid |
| `layout.spec.ts` | Inputs in a row line up |
| `more.spec.ts` | Five tabs; four without Business; avatar → More; every old menu item on More; language, sign out, delete; navy on lime; Load sample busy |
| `more-items.spec.ts` | Profile and password; language, currency, calculators; Your data; delete account; app name → Home; money tools on empty Home |
| `nav.spec.ts` | Frame on every screen; from a tool; failed load with Try again; failed debts load; Savings with failed settings |
| `notifications.spec.ts` | Bell list, read, mark all; empty inbox; evening banner |
| `pwa.spec.ts` | Manifest, service worker, install sheet; offline reading and + |
| `reminders.spec.ts` | Settings, push fallback, calendar export; blocked notifications |
| `report.spec.ts` | Report figures and Paid from; empty month; earlier month |
| `savings.spec.ts` | Investments and goals with samples; retirement, compare, budget |
| `speed.spec.ts` | Loading screen in HTML; instant Mark paid and rollback; Malayalam on demand |
| `split.spec.ts` | Group, expenses, settle up, track in Debts; samples and add menu |
| `states-denied.spec.ts` | Clipboard blocked; filter with Show all |
| `states-dev.spec.ts` | Every `?state=` preview; not in production |
| `states-forms.spec.ts` | Field messages on debt, goal and payment forms |
| `states-loader.spec.ts` | Slow network, no access, server error |
| `states-offline.spec.ts` | Queued spend sends once; duplicate send; online-only controls disabled; sign out with changes waiting; kept receipts |
| `offline-sync.spec.ts` | Personal data offline: spends, edits and deletes in order, reload mid-send, outbox migration, another user, two tabs, tabs, events, debts and payments, profile, photo, notifications, funds |
| `offline-shared.spec.ts` | Split offline: group and expense, clashes, locked, removed |
| `offline-business.spec.ts` | Business offline: receipts, closed project, invoice numbers, copy project, business details clash |
| `sync-problems.spec.ts` | The Sync page: Try again, Discard with dependents, Discard only, empty state, Malayalam at 320 px |
| `states-session.spec.ts` | Session ends mid-form; sign-out forgets drafts |
| `tabs.spec.ts` | Shop tab life cycle; close with money due; not your tab |
| `tools.spec.ts` | Tools signed out; link prefill; signed-in budget, split and income |
| `tour.spec.ts` | Samples and six stops; Escape; double tap; samples fail; Savings off; click outside |

**Admin e2e** (`apps/admin/e2e`): `admin.spec.ts` (no accounts / non-admins turned away; dashboard,
users, detail, actions, audit; flags and announcement; forgot password; header link; paging and
debounced search; typo hints; CSV copy fallback), `admin-session.spec.ts` (session ends on Users),
`admin-states.spec.ts` (no results; error).

**Pages e2e** (`apps/user/e2e-pages`): `pages.spec.ts` (reel links signed out; `#/` routes under
`/debt-free/`; admin under `/debt-free/admin/`; service worker, manifest and icons under the
sub-path), `crawl.spec.ts` (every link and button on every screen, phone and desktop; each screen
reloaded fresh).

**Unit tests:**

| Package | Files |
|---|---|
| `packages/core/test` (204) | acceptance, auth, billing, bizreport, budget, business, calendar, cardbills, cards, dates, debts, demo, format, goals, habits, investments, invoice, loans, npv, payoff, reminders, retirement, spending, split, tabs, tools |
| `packages/api/test` (131) | auth, business, client, debts, devstates, mappers, sample, savings, screens, settings, states, v2; `functions/` admin-user-action, delete-account, send-reminders |
| `apps/user/src` (53) | business/reportData, business/share, help/search, lib/drafts, lib/fieldErrors, lib/install, lib/redirect, report/csv, sw/push, sync (queue, runner, store, outbox migration, undo patch, overlays) |
| `packages/i18n/src` (11) | parity, usage, help-copy |
| `packages/ui/test` (16) | components |
| `apps/admin/src` (5) | lib/searchHints |

**SQL tests** (`supabase/tests`): `00_supabase_shim`, `01_test_helpers`, `10_auth_profiles`,
`20_rls_personal`, `30_split`, `40_admin_and_calcs`, `50_auth_support`, `60_admin_support`,
`70_security_audit`, `80_spending`, `85_tabs`, `86_notifications`, `90_cards`, `95_business`,
`95b_bill_payments`, `96_business_product_spec`, `97_business_phone_invite`, `98_split_delete`,
`99_app_deletes`.

### 7.5 How to check the live site

- Fetch `https://gptech-ctrl.github.io/debt-free-Tracker/` and look in `assets/App-*.js` /
  `index-*.js` for a new string; or load the `#/` routes with Playwright.
- Users may need to close and reopen the app once after a deploy (service worker).
- Do not create accounts on production without the owner's agreement.

### 7.6 Manual checks still needed

| Check | Why |
|---|---|
| Push end to end on a real phone (VAPID keys set, cron active) | Push cannot be tested in e2e. |
| `send-reminders` redeployed after v2 | Not confirmed (HANDOFF §12 item 0). |
| Production migrations all applied (`npx supabase@2 migration list --linked`) | Earlier ones were confirmed only up to 16 Dec; v2 tables were seen in production. |
| Browsers other than Chromium (Safari iOS, Firefox, Samsung Internet) | e2e runs Chromium only (NFR-DEV-01). |
| Malayalam wording by a native speaker | A8. |

---

## 8. Appendices

### 8.1 Traceability summary

| Module (§) | Requirement IDs | Rules | Main tests |
|---|---|---|---|
| Accounts (4.1) | FR-AUTH-01…36, FR-PAGE-01/02 | BR-AUTH-01…05 | `auth.spec.ts`, `states-session.spec.ts`, `more-items.spec.ts`, `core/auth.test.ts`, `api/auth.test.ts`, `api/functions/delete-account.test.ts`, `sql/10_auth_profiles`, `sql/50_auth_support` |
| Navigation and More (4.2) | FR-NAV-01…14, FR-UX-05, FR-UX-09…11 | — | `more.spec.ts`, `nav.spec.ts`, `design-system.spec.ts`, `crawl.spec.ts`, `pages.spec.ts`, `user/redirect.test.ts` |
| Home (4.3) | FR-HOME-01…19, FR-UX-06/07 | BR-PAY-06/07, BR-SPEND-03 | `home.spec.ts`, `empty.spec.ts`, `notifications.spec.ts`, `speed.spec.ts` |
| Debts and plan (4.4) | FR-DEBT-01…18 | BR-DATE-*, BR-DEBT-*, BR-LOAN-*, BR-PAY-* | `debts.spec.ts`, `states-forms.spec.ts`, `core/debts.test.ts`, `core/payoff.test.ts`, `core/loans.test.ts`, `api/debts.test.ts` |
| Credit cards (4.5) | FR-DEBT-04/07/14, FR-SPEND-04, FR-CARD-01…03 | BR-CARD-01…06 | `cards.spec.ts`, `core/cards.test.ts`, `core/cardbills.test.ts`, `sql/90_cards` |
| Spending, jars, tabs (4.6) | FR-SPEND-01…11, FR-BUD-01…06, FR-TAB-01…09 | BR-SPEND-*, BR-BUD-* | `habits.spec.ts`, `tabs.spec.ts`, `states-offline.spec.ts`, `core/spending.test.ts`, `core/budget.test.ts`, `core/tabs.test.ts`, `sql/80_spending`, `sql/85_tabs` |
| Savings (4.7) | FR-SAV-01…14 | BR-INV-*, BR-GOAL-*, BR-RET-*, BR-NPV-* | `savings.spec.ts`, `core/investments.test.ts`, `core/goals.test.ts`, `core/retirement.test.ts`, `core/npv.test.ts` |
| Split (4.8) | FR-SPLIT-01…10 | BR-SPLIT-01…04 | `split.spec.ts`, `core/split.test.ts`, `sql/30_split`, `sql/98_split_delete` |
| Calendar (4.9) | FR-CAL-01…04 | BR-DATE-02 | `home.spec.ts`, `empty.spec.ts`, `core/calendar.test.ts` |
| Business (4.10) | FR-BIZ-01…38 | BR-BIZ-01…13 | `business*.spec.ts`, `core/business.test.ts`, `core/bizreport.test.ts`, `core/invoice.test.ts`, `user/share.test.ts`, `user/reportData.test.ts`, `sql/95_business`, `sql/95b_bill_payments`, `sql/96_*`, `sql/97_*` |
| Monthly report (4.11) | FR-REP-01…05 | BR-REP-01, BR-FMT-04 | `report.spec.ts`, `core/cardbills.test.ts`, `user/csv.test.ts` |
| Reminders and bell (4.12) | FR-REM-01…13 (+01a) | BR-FMT-05 | `reminders.spec.ts`, `notifications.spec.ts`, `core/reminders.test.ts`, `api/functions/send-reminders.test.ts`, `sql/86_notifications` |
| Habits (4.13) | FR-MD-01/02, FR-HOME-03…05, FR-HOME-13 | BR-HAB-01/02 | `habits.spec.ts`, `core/habits.test.ts` |
| Help and tour (4.14) | FR-HELP-01…05, FR-ONB-01…08 | — | `help.spec.ts`, `tour.spec.ts`, `user/search.test.ts`, `i18n/help-copy.test.ts` |
| Tools and Learn (4.15) | FR-TOOL-01…10, FR-LEARN-01…04, FR-PAGE-01/02 | BR-LOAN-01…04 | `tools.spec.ts`, `habits.spec.ts`, `core/tools.test.ts` |
| Your data and samples (4.16) | FR-DATA-03…07/09, FR-ONB-11…16 | — | `more-items.spec.ts`, `more.spec.ts`, `api/sample.test.ts`, `core/demo.test.ts`, `sql/99_app_deletes` |
| Settings and language (4.17) | FR-DATA-01/02/08, FR-I18N-01…07 | BR-FMT-01…03 | `more.spec.ts`, `fit-sweep.spec.ts`, `speed.spec.ts`, `i18n/parity.test.ts`, `i18n/usage.test.ts` |
| Admin (4.18) | FR-ADM-01…14 | BR-FMT-06 | `admin.spec.ts`, `admin-session.spec.ts`, `admin-states.spec.ts`, `api/functions/admin-user-action.test.ts`, `sql/60_admin_support` |
| Feature flags (4.19) | FR-FLAG-01…04 | — | `api/settings.test.ts`, `business.spec.ts`, `help.spec.ts`, `tour.spec.ts`, `sql/40_admin_and_calcs` |
| Events (4.21) | FR-EV-01…08 | BR-EV-01…04 | `events.spec.ts`, `events-fake.spec.ts`, `spend-edit.spec.ts`, `nav.spec.ts`, `core/events.test.ts`, `api/events.test.ts`, `spend/eventExport.test.ts`, `sql/99c_events` |
| Offline and PWA (4.20) | FR-ONB-09/10, FR-PWA-01…08 | — | `pwa.spec.ts`, `states-offline.spec.ts`, `offline-*.spec.ts`, `sync-problems.spec.ts`, `user/sync/*.test.ts`, `user/install.test.ts`, `user/push.test.ts` |
| Design system (3.1) | FR-UX-01…11 | — | `design-system.spec.ts`, `more.spec.ts`, `a11y.spec.ts`, `fit-sweep.spec.ts`, `ui/components.test.tsx` |
| Screen states (3.1.4) | SS-01…10 | — | `states-*.spec.ts`, `empty.spec.ts`, admin `admin-states.spec.ts` |
| Data (5) | DR-01…10 | — | `sql/*`, `api/sample.test.ts`, `user/sync/store.test.ts`, `user/drafts.test.ts` |
| Non-functional (6) | NFR-PERF, SEC, REL, PWA, A11Y, USE, DEV, LOC, PRIV, MNT, OPS | — | as listed in §6 |

Every FR in `REQUIREMENTS.md` §3 appears above by ID: NAV 01–11, AUTH 01–34, ONB 01–15, HOME 01–19,
DEBT 01–16, SAV 01–13, BUD 01–06, SPEND 01–10, TAB 01–09, SPLIT 01–10, BIZ 01–37, REP 01–04,
REM 01–13 and 01a, CAL 01–03, TOOL 01–10, LEARN 01–04, HELP 01–04, DATA 01–08, MD 01–02, ADM 01–12,
I18N 01–07, FLAG 01–04, PAGE 01–02, and UX 01–09.

### 8.2 Open issues and known gaps

**Needs the owner** (HANDOFF §12):

| # | Item | Action |
|---|---|---|
| O-1 | `send-reminders` redeploy after v2 not confirmed. | On the Mac in the repo folder: `node scripts/copy-core-to-functions.mjs && npx supabase@2 functions deploy send-reminders --project-ref <project ref>` (ref in HANDOFF §2). |
| O-2 | GitHub Actions runs CI #12 and Deploy #15 failed on the "delete fixes" push; details never read (403 from the session). Later runs went live. | Open each failed run and read the red step. |
| O-3 | Confirm production migrations `…000400_admin_users_paged`, `…20261217000100_cards_paid_with`, `…20261218000100_business_tracker` and later are applied. | `npx supabase@2 migration list --linked`; if missing, `npx supabase@2 db push --linked`. |
| O-4 | Push end to end: VAPID keys in function secrets and the GitHub Variable; cron active; a real phone test. | Owner. |
| O-5 | Malayalam review by a native speaker (Help, tour, screen states, cards, spending, More, redesign text). | Owner. |
| O-6 | Privacy policy and Terms need real legal text and a contact email; FAQ has no contact address. | Before public launch. |
| O-7 | Same-origin risk on github.io (other Pages sites on the account share storage). | Don't publish untrusted Pages sites from that account, or use a custom domain. |
| O-8 | If Supabase moves to a custom domain, add it to the CSP (`vercel.json` files and the Pages meta CSP). | When needed. |
| O-9 | Redesign open questions in `UI_UX_SPEC.md` B6 (Q1 amber vs red for low jars — built as amber; Q3 ? placement — kept in header; Q4 categories; Q5 Savings page; Q6 card last 4 digits; Q7 Products/Settings menu; Q8 report PDF; Q12 shop tabs on Debts; Q13 money to collect; Q14 avatar). | Owner decides; current build choices are in HANDOFF §17. |

**Known gaps** (REQUIREMENTS §8.1, still true in the code on 21 Dec):

| ID | Gap | Suggested fix |
|---|---|---|
| GAP-01 | Backup covers only debts, debt payments, investments, investment payments, goals and settings. | **Fixed 21 Dec** (`20261221000100_your_data`): backup = `export_my_data`; `restore_my_data` puts personal data back. |
| GAP-02 | The restore toast says spending comes back too; it does not. | **Fixed 21 Dec** (`20261221000100_your_data`): message fixed. |
| GAP-03 | Erase all data leaves spends, shop tabs, incomes, Business projects and notifications. | **Fixed 21 Dec** (`20261221000100_your_data`): `erase_my_data()`. |
| GAP-04 | `export_my_data` is unused. | **Fixed 21 Dec** (`20261221000100_your_data`): wired to Download / Copy backup. |
| GAP-05 | Reset by mobile reveals whether a number is registered (rate-limited). | Send the code server-side and always show the same message. |
| GAP-06 | Personal business bills "paid in full" is enforced by the form only. | Add a database check if it must be a rule. |
| GAP-07 | No dedicated business bill reminder text (`rem_biz_bill`); generic "due" text used. | Add the key in both languages. |
| GAP-08 | Old prototype text left in `en.json`: `privacy`, `split_disc`, `au_first_admin`, `f_otp`, `fp_email_d`. | Review and update or remove. |
| GAP-09 | No sample shop tab and no part-paid sample bill (`credit_tabs` has no sample flag). | Add if wanted. |
| GAP-10 | Invoices English only. | Needs a Malayalam PDF approach. |
| GAP-11 | Supabase free tier pauses inactive projects; small quotas. | Watch usage; upgrade before growth. |
| GAP-12 | Billing tables unused. | Leave off until paid plans are decided. |
| GAP-13 | Invite emails are not sent; invites link on sign-up and the inviter must tell the person. | Consider an invite email. |

**Product and tech follow-ups** (HANDOFF §12):

- Offline writes are blocked only for form submits; other writes rely on the request failing.
- Calendar investment rows link to `/savings`, not to the investment.
- No push notifications for Split expenses.
- Forms use plain controlled React; validation lives in core and api helpers.
- The tour "done" flag is per device (could move to a profile column).
- Lighthouse 12 has no PWA score; PWA behaviour is covered by `pwa.spec.ts`.
- Editing a single-payment business bill makes two calls; a network failure between them leaves a
  half change that a retry heals.
- Business (final review, minor): a failed expense save with a file shows the file message and
  re-uploads on retry; deleting a project removes receipt files before the project row; the invoice
  total (tax, discount capped) can differ from the order total; a new invoice version saved without
  a number stays without one; percents under 100 show to partners as typed; share changes are not in
  the activity; image fields accept any URL (a non-`data:` URL would break PDF export); a sheet open
  when the owner closes the project vanishes without a message; "Delete project" text says "type the
  name" but the button is a two-tap confirm.
- Ideas from the reels: more Learn modules, a progress share card, income tracking beyond salary.

**Redesign F: deferred and rulings** (HANDOFF §17):

| Item | Status |
|---|---|
| More tab gets `aria-current="page"` on every page under More (Savings, Help…), and the page fade does not replay between them. | Deferred (minor) |
| Sample loaders run even when Savings, Split or Business are switched off. | Deferred |
| The Business tab has no "new activity" badge (the More row has it). | Deferred |
| Currency and Install rows don't say they open a sheet; Learn reuses the Help icon. | Deferred |
| The Home debt-free card reads "% paid" twice to screen readers. | Deferred |
| Debts runs the payoff calculation twice per render. | Deferred |
| Tour stop 5 text names Savings, Split and Calendar even when they are off. | Deferred |
| Contrast: light `--warn` on `--surf2` is 4.33:1; the armed red confirm button is 2.26:1 in dark. | Deferred |
| "Record payment" moved from the old Next-due panel to the debt detail sheet; no link from Debts to shop tabs. | Ruling |
| The Loans / Cards / Shop tabs layout on Debts and the Add spend keypad from the drawings were not built (existing sub-tabs and spend form restyled). | Ruling |
| Home keeps several banners at once (no "one strip by priority"). | Ruling |
| The avatar stays in the header (opens More); the avatar button and tab bar keep the accessible name "Menu". | Ruling |
| Card bill prompts and open shop tabs sit inside Due now. | Ruling |
| The money tools grid shows only on the empty Home. | Ruling |
| On Debts, the Total owed tile is the "You owe" hero. | Ruling |
| Selected chips/tiles are navy, not lime; warnings amber. | Ruling |
| The More › Admin console row is not covered in e2e (needs `VITE_ADMIN_APP_URL`). | Known |
| Shell sheets stay open across a route change (e.g. Back with Add expense open); same as before F. | Known |
| Header buttons are 34–38 px on screens ≤ 380 px (below 44 px). | Ruling (v2) |
| `app.config.ts` still lists the old theme colour `#1d2bd8`; the manifest and `index.html` use navy `#0A1233`. The admin `theme-color` is still `#14110f`. | Cosmetic; `app.config.ts` is only read for the legal links. |

### 8.3 Where `REQUIREMENTS.md` (20 Dec version) disagreed with the code

The code wins; this SRS follows the code. The list compares the 20 Dec `REQUIREMENTS.md` with the
code on 21 Dec. `REQUIREMENTS.md` is being updated to match; check each row against its current text
before acting on it.

| ID | REQUIREMENTS.md (20 Dec) said | The code does |
|---|---|---|
| FR-NAV-02 | Tabs Home · Debts · Savings · Split · Calendar | Home · Spend · Debts · Business · More |
| FR-NAV-03 | Savings, Split, Calendar tabs hidden by flags | They are More rows hidden by flags; the Business tab hides with `business` |
| FR-NAV-04 | Drawer list (partly notes the More page) | No drawer; More page groups as §3.1.3; Spending is a tab, not a menu row |
| FR-HOME-01, 09–18 | 16-part Home with hero, chart, tiles, progress, tools, Next payment, dues table, monthly summary | Three blocks (safe to spend, debt-free card, Due now); chart, tiles, progress and summary on Debts; tools only on empty Home; Next payment removed (Record payment in the detail sheet) |
| FR-ONB-03 | Six stops, Savings stop skipped when Savings is off | Always six stops; stop 5 is the More tab |
| FR-ONB-09 / FR-NAV-04 | "Install the app" in the drawer | In More › Settings |
| FR-BIZ-31 | Unseen dot in the drawer and list | Dot on the More row and the list; none on the Business tab |
| FR-DATA-01, FR-DATA-08, FR-I18N-02, FR-TOOL-08/09 | "from the drawer" / "in the drawer" | From More |
| FR-I18N-03 | Noto Sans / Noto Serif Malayalam | Noto Sans Malayalam only (plus Urbanist) |
| FR-I18N-01 | About 2,000 keys | 2,032 keys in each language |
| FR-ADM-02, NFR-SEC-03 | Every admin action through the `admin` Edge Function | The function is `admin-user-action` (user actions only); reads use `admin_*` RPCs; flags and announcement are written to `app_config` under admin-only RLS |
| FR-UX-06 | Home shows only three things | Three main blocks, but banners (announcement, sample note, habit, evening) can also show, several at once |
| FR-UX-07 | Add spend opens a number keypad | No keypad; the restyled spend form opens (Add an expense button on Home, + menu) |
| §5.2 table names | `bpt_bills`, `bpt_bill_payments`, `bpt_documents`, `split_shares` | `bpt_expenses`, `bpt_expense_payments`, `bpt_invoices`, `split_expense_shares` |
| §5.2 `bpt_projects` | Holds business details for documents | Business details are in a separate table `bpt_business` (≤ 1 MB, any partner may write) |
| §5.2 `expenses` | "client id unique per user" | No separate client-id column: the client chooses the row's primary key `id`; a resend fails as a duplicate and is treated as sent |
| §5.2 `credit_tabs`, `tab_payments` | Access "Owner" | Owner + admin read |
| DR-05 | Realtime for `app_config`, Split and "the bpt tables" | Not for `bpt_expense_payments` (added in v2), nor `credit_tabs` or `app_notifications` |
| BR-FMT-04 | CSV with CRLF line ends | True for `core/csv.ts` and business reports; the Monthly report CSV uses LF (with a BOM) |
| NFR-CI-02 | Last run 18 Dec (core 180, api 108, user 44, i18n 7, user e2e 236) | 21 Dec: core 204, api 131, user 53, ui 16, i18n 11, admin 5; user e2e 280 passed + 6 skipped |
| §9 / GAP-14 | Redesign "built, not merged" | Applied to the owner's repos (21 Dec) |
| §7 vs `SCREEN_STATES.md` | SS-01…10 as Loading, Loaded, Empty, No results, Error, Offline, Saving, Success, Validation, Not allowed | `SCREEN_STATES.md` and the `?state=` switch use Empty, Loading, Error, Offline, Slow, No results, Denied, Session, Validation, Success (documents differ; behaviour is covered either way) |

### 8.4 Release and operations quick reference

1. Work on a branch; run §7.2; merge to `main`.
2. Get the code into the public repo `gptech-ctrl/debt-free-Tracker`: push directly, or (as done so
   far) make the `debt-free-public.zip` / `debt-free-private.zip` packages; the owner unzips them in
   Downloads and runs `bash ~/Downloads/debt-free-public/update-public.sh <public repo folder>` (and
   `update-private.sh <private repo folder>`), then commits and pushes in GitHub Desktop. The scripts
   never touch `.git`, `node_modules` or `.env`, refuse the wrong repo, delete removed files and macOS
   duplicates (`name 2.ext`).
3. If migrations changed: `npx supabase@2 db push --linked` (first time: `npx supabase@2 login`,
   then `npx supabase@2 link --project-ref <ref>`).
4. If functions changed: `node scripts/copy-core-to-functions.mjs`, then
   `npx supabase@2 functions deploy <name> --project-ref <ref>` for each changed function.
5. Pages deploys automatically on push to `main`, after the CI checks pass. Check the live bundle.

The F redesign added no migration and changed no Edge Function, so it needed only step 2 and step 5.

### 8.5 Change history

| Date (2026) | Change |
|---|---|
| 7 Dec | **Version 1 built** from the build spec, phases 0–13: monorepo, core maths, Supabase schema/RLS/RPCs, design system, auth, Debts, Home and Calendar, Savings, Split, drawer pages, Admin, Reminders, PWA, hardening. Supabase project created and migrated; first admin added. |
| 8–10 Dec | BRD/FRD, user stories, pitch deck (outside the repo); browser demo (`pnpm demo:build`); UI sweep; test report (460 checks). |
| 14–15 Dec | **Security pass**: RLS fixes (Split owner takeover, unverified-phone invite linking), admin only after email confirmation, mobile sign-in checks the password first, sessions revoked on reset and disable, database input limits, rate limits, constant-time cron secret, strict CSP and headers, no source maps or debug output, `pnpm audit` clean. Migrations `security_hardening`, `input_limits`. |
| 16 Dec | **Hosting**: GitHub Pages (HashRouter, CSP meta tags, admin at `/admin/`), new public repo; custom SMTP (Gmail) and branded templates; 6-digit codes, 600 s. Reel phases A–D: salary jars, free tools with link prefill, spending log, habits, Learn. **Recovery codes removed.** Forgot password sends the code at once. 25 speed fixes. QA pass. Migrations `salary_jars`, `spending_habits`, `remove_recovery_codes`, `admin_users_paged`. |
| 17 Dec | Empty states; **cards** (bank, statement day, bill prompt), Paid from, Monthly report with CSV and print; **the 10 screen states** (`?state=`, outbox, drafts); alignment fixes; new card details-first; **Help (25 guides, 26 FAQ) and the guided tour**. Migration `cards_paid_with`. |
| 18 Dec | **Business tracker** (projects, partners, expenses with receipts, products, orders, payments, invoices/receipts as PDF, settle up, payouts, activity, copy/close project, WhatsApp reminders, profit as income); phone invites; iPhone date boxes; layout sweep in both languages; Split delete fix; invite email any case. Migrations `business_tracker`, `business_product_spec`, `business_phone_invites`, `invite_email_any_case`, `delete_group_with_expenses`. |
| 19–20 Dec | **Version 2.0**: shop credit tabs, business bills paid later or in parts, the bell inbox with evening and month-end reminders, business reports (PDF, CSV). Merged as `0602c64` and live. Migration `v2_tabs_bills`. |
| 20 Dec | Redesign design stage: directions A–F; owner chose **F · Midnight Minimal**. `PROJECT_ARCHIVE.md`, `REQUIREMENTS.md`, `UI_UX_SPEC.md`, HANDOFF update. |
| 20–21 Dec | **F redesign built** on `redesign-f`: tokens, Urbanist, pill buttons, lime main button, line icons in tiles; five tabs and the More page (drawer removed); Home in three blocks with the overview moved to Debts; sign-in card, category icons, navy app icon and theme colour; admin sign-in and loading screen; sample loaders called directly; review fixes (navy text on lime in dark, help copy for the new Home); Load sample data busy state; crawler reloads each screen. Applied to the owner's repos. This SRS written (21 Dec). |
| 22 Dec | **Events, Edit spend, Split in the bar** built on `claude/events`: `spend_events` and `expenses.event_id` (migration `20261222000100_events`), the Events section and event page with PDF / CSV, the Event field on Add an expense, Edit spend, and the bar Home · Spend · Debts · Business · Split · More (Split left More; Events added there). Not yet applied by the owner. |
| 24 Dec | **Offline sync** built on `claude/glass-undo`: every save is instant and syncs in the background through one IndexedDB queue; Split and Business queue too; clashes on shared items go to **More › Sync** ("Couldn't sync": Keep mine, Try again, Discard); only an approved list needs the internet. Migrations `20261224000100_offline_sync_personal`, `20261224000200_offline_sync_shared` (§4.20, FR-PWA-02, 04–08). |
| Since 24 Dec | Form parity (§4.22); Rent & bills and the monthly expenditure graph; statements, order costs, new categories, GST, capital and drawings; new Home and the `/due` page; receipt-file clean-up on delete, debt payment limits, and the Pages deploy waiting for CI. |

---

_End of document._
