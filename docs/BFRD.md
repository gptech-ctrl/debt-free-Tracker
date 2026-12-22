# Debt-Free Tracker — Business and Functional Requirements Document (BFRD)

## 1. Document control

| | |
|---|---|
| Document | Business and Functional Requirements Document (BFRD) |
| Product | Debt-Free Tracker: user app (installable web app, PWA) and admin app |
| Version of the product described | 2.0 plus the "F · Midnight Minimal" redesign (branch `redesign-f`, built 20–21 Dec 2026, applied to the repos by the owner on 21 Dec 2026), plus **Events, Edit spend and Split in the bottom bar** (branch `claude/events`, built 22 Dec 2026, not yet applied; sections 5.13, 7.25 and 8.16) |
| Document version | 1.0 |
| Date | 22 December 2026 (Events added; other sections as of 21 December) |
| Status | Baseline. Describes what is built and shipped. Open items are listed in Appendix C. |
| Owner role | Product owner and first admin of the service (a single owner who is not a developer and works through Claude sessions and GitHub Desktop) |
| Audience | The owner, any developer or Claude session that continues the work, testers, and anyone judging whether the product meets its business aims |
| Live site | https://gptech-ctrl.github.io/debt-free-Tracker/ (admin console at `/admin/`) |
| Rule of precedence | **The code is the final word.** Where this document, `REQUIREMENTS.md` or an older document disagree with the code, the code wins. Each known disagreement is listed in §7.0 and Appendix C.3. |
| Secrets | None. No key, password, token or personal email appears here. Where a secret is needed, only its name and where it is kept are given (see `REQUIREMENTS.md` §6.1 and `HANDOFF.md` §9). |

### 1.1 Related documents (all in `docs/`)

| Document | What it holds | Relation to this BFRD |
|---|---|---|
| `REQUIREMENTS.md` | Product requirements with IDs: FR (functional), BR (business rules), DR (data), NFR (non-functional), SS (screen states) | This BFRD **reuses its IDs**. It does not renumber them. Where `REQUIREMENTS.md` predates the redesign, this BFRD states current behaviour and flags the difference. |
| `SRS.md` | Software Requirements Specification (written in parallel): interfaces, data model, NFR detail, how each FR is verified | Technical companion. This BFRD points to it for non-functional and design detail. |
| `HANDOFF.md` | How to continue: set-up, testing (§7), releasing (§8), production set-up (§9), full history (§10), decisions (§11), open items (§12), redesign (§17) | Source for the release process, decisions and open items here. |
| `UI_UX_SPEC.md` | Every screen (Part A, before the redesign) and the F redesign spec (Part B) | Source for screen-level detail and open design questions (B6). |
| `BUILD_SPEC.md` | The original build specification of 7 Dec 2026 | Original intent; superseded where the code differs. |
| `SCREEN_STATES.md` | The 10 screen states | Referenced by §11. |
| `GITHUB_PAGES.md` | Free hosting on GitHub Pages | Referenced by §12. |
| `REEL_LINKS.md` | Links to the free tools for Instagram reels and DMs | Referenced by §3 and §9. |
| `PROJECT_ARCHIVE.md` | One file with status, design boards, every document and the owner's messages in order | Source of the owner's own words and reasons. |
| `superpowers/specs`, `superpowers/plans` | Design and plan for each feature since 16 Dec 2026 | Detail behind each feature. |

### 1.2 How to read this document

- **BRQ-nn** = business requirement (a business need). New in this document.
- **FR-…**, **BR-…**, **DR-…**, **NFR-…**, **SS-…** = IDs from `REQUIREMENTS.md`.
- **G1…G7** = product goals from `REQUIREMENTS.md` §1.3. **NG1…NG7** = its non-goals.
- **Must / Should / Could** = priority (MoSCoW). Must = the product fails its purpose without it. Should = important, a work-around exists. Could = nice to have.
- Money is in rupees in the Indian format: ₹1,00,000 is one lakh; ₹1,00,00,000 is one crore.
- "Today" in examples is 21 December 2026 unless stated.
- People named in examples (Asha, Anu, Riya, Rahul, Joseph, Anil, Suresh) are made-up sample people from the app's sample data.

---

## 2. Executive summary

Debt-Free Tracker is a free, installable web app for ordinary households in India, Kerala first. It puts every kind of household debt in one place — bank EMIs, gold loans, credit cards, chitty/kuri, Pay Later accounts, money borrowed from or lent to people, and credit at the local shop — and answers three questions every day:

1. **When will I be debt-free?** A payoff simulation (avalanche or snowball, with an extra amount each month) gives a month and year, and how much sooner it is than paying minimums only.
2. **What is due now?** One list of what is overdue and due this month, with one-tap Mark paid and Undo, backed by push reminders, an in-app bell inbox and a phone-calendar export.
3. **How much can I safely spend today?** Income is split into salary jars (50/30/20 by default), and a "safe to spend today" figure is worked out from what is left until the next salary day.

Around that core the app adds savings (investments, insurance, goals, retirement planner, an NPV compare tool, budget rules), a monthly report and a monthly "Money Date" habit, cost sharing with friends (Split), and a tracker for small side businesses run by partners (orders, bills, invoices, profit sharing and settle-up). Everything works in **English and Malayalam**. Free money tools and short lessons work without an account and can be linked from Instagram reels.

The product runs at **zero cost**: static hosting on GitHub Pages and a Supabase free-tier backend. There is no app store, no bank connection and no paid plan. Personal money data is private to its owner; admins can only read it for support, and every admin view is logged.

As of 21 Dec 2026 the product is at version 2.0 with the F · Midnight Minimal redesign: a calm navy-and-lime look, a labelled bar of Home, Spend, Debts, Business, Split and More (Split joined the bar on 22 Dec), a More page in place of the side drawer, and a Home screen of a few blocks (four since 26 Dec). Every automated check passed on 21 Dec 2026 (§13).

---

## 3. Business context

### 3.1 The problem

Household debt in Kerala and across India is spread across many lenders and many forms, most of them not visible in one place:

| Form of debt | How it works | Why it hurts |
|---|---|---|
| Bank loans paid by EMI | Home, vehicle (scooter, car), personal, education, phone, co-operative bank loans. Fixed monthly instalment. | Several EMIs on different days; people lose track of total owed and how long is left. |
| Gold loans | Gold pledged at a bank or NBFC. Usually only the monthly interest is paid; the full amount is paid or renewed on a renewal date. | The renewal date arrives unnoticed; the principal never goes down. |
| Credit cards | A limit, a monthly statement, a minimum due. Interest around 36–42% a year. | Paying only the minimum keeps the debt alive for years at very high interest. |
| Chitty / kuri | Kerala savings-and-credit scheme (KSFE or a private firm). A fixed instalment every month; one member takes the prize money each month. | After taking the prize, the remaining instalments are a real debt that is easy to forget. |
| Pay Later | Amazon Pay Later, Flipkart Pay Later, Simpl, LazyPay. Paid in one lump on a due date. | Small amounts pile up across apps with different due dates. |
| Informal borrowing and lending | Money borrowed from or lent to friends and relatives, sometimes with interest. | Not written down anywhere; lent money is forgotten. |
| Shop credit ("pattu" / "kadam" book) | Buying on credit at a local shop and clearing it later, for example paint for a house painting job that runs for weeks. | The running total is only in the shopkeeper's book. |

People also lack a simple daily signal of how much they can spend without breaking the month, and they rarely review their money monthly. Most finance apps are built for urban, English-speaking users, connect to banks, or show ads; few speak Malayalam or understand chitty, gold-loan renewals or shop credit.

### 3.2 The opportunity

- Phones are universal; installable web apps (PWAs) work without an app store and are free to publish.
- Finance content on Instagram reels has a large Malayalam audience. Reels that say "comment LINK" can send people straight to a free tool with the reel's numbers already filled in (`REEL_LINKS.md`).
- Free tiers (GitHub Pages, Supabase) make it possible to run the service at no cost while it grows.
- Small home businesses (Christmas plum cakes, stalls) run by two or three partners need simple profit-sharing and invoices, and shared trips or flats need cost splitting. Both connect naturally to household debt (who owes whom).

### 3.3 Vision

> Every household can see all it owes, knows the month it will be debt-free, never misses a due date, and knows each day how much it can safely spend — in its own language, for free.

### 3.4 Origin of the product

The product began as a clickable browser-only prototype (`reference/index.html`, `reference/admin.html`), described as a reverse-engineered version of an existing debt tracker and extended with ideas from finance reels (money rules, budget multipliers, the freedom number, NPV). The build specification of 7 Dec 2026 (`BUILD_SPEC.md`) turned it into two production PWAs on Supabase. Later rounds added, in order: GitHub Pages hosting and email codes (16 Dec), salary jars and free tools from reels (16 Dec), cards/spending/monthly report, the 10 screen states, Help and the guided tour (17 Dec), the Business tracker (18 Dec), version 2.0 with shop tabs, part-paid bills, the bell inbox and business reports (19–20 Dec), and the F · Midnight Minimal redesign (20–21 Dec). Full history: `HANDOFF.md` §10.

### 3.5 Business objectives and success measures

The product has no revenue target (it is free, NG4). Its objectives are reach, usefulness and safety at zero cost. Success measures are stated so they can be checked; the admin dashboard (§9.6) provides most of the numbers.

| Objective | Goal | Success measure | How it is measured |
|---|---|---|---|
| O1. A new user sees their debt-free date quickly | G1 | A user can add 5 typical debts and see a debt-free month in under 5 minutes; the date shows on Home as soon as the first debt is saved | Tour and e2e tests (`debts.spec.ts`, `home.spec.ts`); usability check with real users |
| O2. Users never miss a due date | G2 | Every active due produces a bell entry on the "days before" day and the due day; no reminder is sent twice; push reaches installed phones | `reminders.test.ts`, `notifications.spec.ts`; "Users who may need help" (overdue) on the admin dashboard trends down |
| O3. Users know daily what they can spend | G3 | Safe to spend shows on Home and Spend for every user with a budget income; the figure follows BR-SPEND-03 exactly | `spending.test.ts`, `habits.spec.ts` |
| O4. Spend logging is effortless and works offline | G4 | Two taps after typing the amount; spends logged offline are sent later with no duplicates | `outbox.test.ts`, `states-offline.spec.ts` |
| O5. Full Malayalam | G5 | 100% of text keys exist in both languages (build fails otherwise); every screen fits at 320/360/1280 px in Malayalam | i18n parity test; `fit-sweep.spec.ts` |
| O6. Data is private and every admin read is audited | G6 | RLS on every table; SQL tests prove no user can read another's rows; every admin view writes an audit row | `supabase/tests` (`20_rls_personal`, `70_security_audit`), `admin.spec.ts` |
| O7. Zero running cost | G7 | Hosting and backend bills stay at ₹0 (GitHub Pages + Supabase free tier) | Supabase usage page; GitHub billing |
| O8. Reach through reels | — | Reel links open the right tool with numbers filled, signed out, in under 2 s on a slow phone | `tools.spec.ts`; `speed.spec.ts`; admin "Most used features" |
| O9. Habit forming | G2, G3 | Share of active users with a salary-day streak ≥ 1 and a Money Date done each month grows | Salary-day streak (BR-HAB-01) and Money Date records per user |

### 3.6 Scope

**In scope (built):**

- User app: accounts (email or mobile sign-in, email codes), onboarding (tour, sample data, install guidance), Home, Debts (7 types, payments, plan, breakdown, cards), Spend (salary jars, safe to spend, funds, offline outbox, shop tabs), Savings (investments and insurance, goals, retirement, compare/NPV, budget), Split, Business tracker (projects, partners, products, orders, bills, invoices/receipts, settle-up, payouts, reports), Monthly report, Money Date, Calendar, Reminders (push, bell, .ics), free money tools, Learn and quiz, Help and FAQ, Your data (backup, restore, samples, erase), delete account, English and Malayalam, display currency.
- Admin app: dashboard, users (search, filters, detail, actions), feature flags, announcement.
- Backend: Supabase Postgres with RLS, Auth, Storage, Realtime, three Edge Functions, a 30-minute reminder schedule.

**Out of scope (by decision, see non-goals in `REQUIREMENTS.md` §1.4):**

| ID | Out of scope | Reason |
|---|---|---|
| NG1 | Bank connection, SMS reading, moving money | Privacy and cost; everything is typed by hand |
| NG2 | Tax, legal or investment advice | Figures are estimates |
| NG3 | Currency conversion | Currency changes only the symbol and number format |
| NG4 | Paid plans | Billing tables exist but are switched off; every entitlement check says yes (BR-FMT-06) |
| NG5 | GST-compliant tax invoices; Malayalam invoices | Invoices are simple English bills with an optional tax % |
| NG6 | Native Android / iOS apps; app stores | The PWA is installed from the browser |
| NG7 | SMS sending | All codes go by email |

**Deferred ideas** (not built; see Appendix C.2): SMS/WhatsApp OTP, paid plans, property and vehicles in net worth, net-worth history, insurance adequacy and tax-saving checks, family profiles, bank/SMS import, more languages, push for Split expenses, invite emails, PDF monthly report.

### 3.7 Constraints

| Constraint | Effect on requirements |
|---|---|
| Free product, no budget | Only free tiers and free tools. No paid email, SMS or analytics service. |
| No app store | Distribution is a link. Install is from the browser (Add to Home Screen). iPhone push works only after install (iOS 16.4+). |
| GitHub Pages hosting | Static files only; free only for a **public** repo, so the code is public and must hold no secrets. Pages cannot rewrite paths, so the app uses `#/` links. Security headers are set as meta tags. |
| Supabase free tier | Small quotas; projects pause after inactivity; custom SMTP needed to send real emails and edit templates (a dedicated Gmail account is used). |
| Owner is not a developer | Releases are done by running a script and committing in GitHub Desktop; instructions must be one command at a time. |
| No push access from the build sessions (so far) | Code has been delivered as zip "update packages" with scripts (§12.2). |
| Kerala first | Malayalam everywhere, Indian number format, IST dates, Kerala-specific debt types. |

### 3.8 Assumptions

| # | Assumption |
|---|---|
| A1 | Users have a smartphone with a modern browser and an email address. Many are on slow mobile data and low-cost Android phones. |
| A2 | Users are willing to type their debts and spends by hand. |
| A3 | Users are 13 or older (sign-up enforces 13–110). |
| A4 | Most users have a monthly salary on a known day; those without one get calendar-month cycles. |
| A5 | Debt figures typed by users are roughly right; the app does not verify them with lenders. |
| A6 | The Supabase free tier is enough for the early user base. |
| A7 | Business partners trust each other enough to share one set of books; the app records, it does not enforce payment. |
| A8 | The Malayalam text, written by Claude, is understandable; a native review is still pending (Appendix C.1). |

### 3.9 Risks and mitigations

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | A data leak of personal money data | Low | Very high | RLS on every table with SQL tests; only the public anon key in the browser; admin actions only through an Edge Function that checks the role; strict CSP; no source maps; rate limits; security pass of 14–15 Dec (`HANDOFF.md` §10). |
| R2 | Supabase free tier pauses or runs out of quota | Medium | High | Watch usage; upgrade before growth (GAP-11). `vercel.json` is kept so hosting can move without code changes. |
| R3 | Users lose data because backup and erase are incomplete | Medium | High | GAP-01–04 fixed 21 Dec: backup is `export_my_data`, erase removes everything personal. Account deletion is complete. |
| R4 | Reminders stop (function not redeployed, cron not running, VAPID keys missing) | Medium | High | Bell inbox works without push; release checklist (§12.3) includes the function deploy; open item to confirm the redeploy after v2. |
| R5 | Wrong maths gives wrong advice | Low | High | All maths in `packages/core`, pure and unit-tested against reference values; "figures are estimates" (NG2). |
| R6 | Users do not trust or understand Malayalam text | Medium | Medium | Native-speaker review (open item). |
| R7 | Another Pages site on the same GitHub account shares browser storage | Low | Medium | Do not publish untrusted Pages sites from that account, or move to a custom domain (`HANDOFF.md` §12). |
| R8 | Account takeover through a typed phone number in an invite | Low | High | Phone invites link only accounts that already have that mobile; email invites need a confirmed email. |
| R9 | Forgot password reveals whether a mobile number is registered | Medium | Low | Rate-limited (GAP-05); full fix is to send the code server-side. |
| R10 | Owner updates the wrong folder or the service worker serves an old version | Medium | Medium | Update scripts refuse a folder whose git remote is wrong; users close and reopen the app once after a release. |
| R11 | Privacy policy and terms are placeholders | High | Medium | Real legal text and a contact email are open items before wider launch. |
| R12 | Single owner, single admin | Medium | Medium | The last admin cannot be removed or demoted (FR-ADM-07, FR-AUTH-31); allowlist lets the owner add admins. |

---

## 4. Stakeholders and user personas

### 4.1 Stakeholders

| Stakeholder | Interest | Involvement |
|---|---|---|
| Product owner (first admin) | A useful free product for Kerala households; reach through reels; no running cost; no security incidents | Decides scope and design (approves designs before build), runs releases, administers the service |
| Personal users | Clarity and control over debts and spending | Use the user app |
| Split members and business partners | Fair, visible shared accounts | Use Split and Business inside the user app; may be invited before they have an account |
| Admins (owner or trusted people) | Help users, control features, post notices | Use the admin app |
| Visitors from reels | Try a tool or lesson quickly | Use public tools and Learn signed out |
| Developers / Claude sessions | Continue the work safely | Follow `HANDOFF.md` §4 rules and this BFRD |
| Platform providers (GitHub, Supabase, Google for SMTP, Cloudflare Turnstile, push services) | Terms of use, quotas | External dependencies |

### 4.2 Personas

#### P1. Personal user — "Asha" (primary)

| | |
|---|---|
| Profile | 32, salaried in Kochi, ₹6,00,000 a year (₹50,000 a month), salary on the 1st. Prefers Malayalam on the phone. |
| Debts | SBI home loan, a scooter loan that is overdue, two credit cards (HDFC, SBI), a gold loan due for renewal, a KSFE chitty where the prize is taken, a phone EMI, a Simpl Pay Later, ₹ lent to a friend, ₹ borrowed from a relative, a tab at the paint shop. |
| Goals | Know the month she will be free of debt; stop paying late fees; stop the month running out before salary; start an emergency fund. |
| Pain points | EMIs on different days; card minimums that never end; forgets the gold renewal; no idea where money goes; English-only apps; worries about sharing bank data. |
| What the app gives | Debt-free date and plan; Due now with Mark paid; reminders the day before; safe to spend today; salary jars; monthly report; Money Date. |

#### P2. Split member — "Rahul"

| | |
|---|---|
| Profile | A friend on a Munnar trip, or a flatmate in "Flat 4B". May not have an account yet. |
| Goals | Add shared costs quickly, see who owes whom, settle in the fewest payments. |
| Pain points | Long WhatsApp threads about who paid what; rounding arguments; people forgetting to pay back. |
| What the app gives | Groups with live updates, four split modes, fewest-payments settle up, "Track in Debts" to turn a balance into money lent or borrowed. |

#### P3. Business partner — "Anu" and "Riya"

| | |
|---|---|
| Profile | Two friends baking Christmas plum cakes at home (1 kg and 250 g cakes), sharing profit 50/50. One buys ingredients, the other collects money from customers. |
| Goals | Record bills and orders, send invoices and receipts on WhatsApp, chase unpaid orders, know the profit, and know who pays whom at the end. |
| Pain points | Bills paid by different partners, some paid later or in parts; customers paying late; no invoice format; disputes over who owes what. |
| What the app gives | Projects with partners and split rules, products with margin, orders, bills (paid, part paid, unpaid) with receipts, invoices/receipts as PDF, WhatsApp reminders, Settle up and payouts, "Add my profit to my income", reports across projects by period and partner. |

#### P4. Admin — the owner or a trusted helper

| | |
|---|---|
| Profile | Runs the service. Uses the admin app on a laptop or phone. |
| Goals | See usage; help a locked-out user; turn a feature off quickly if it breaks; post a notice to all users. |
| Pain points | No support desk; must not see or change more than needed; must not lose admin access. |
| What the app gives | Dashboard, user search and filters, read-only user detail (audited), reset/temporary password/role/disable/enable/delete (audited), 16 feature flags, announcement. |

#### P5. Visitor — someone from a reel

| | |
|---|---|
| Profile | Watched a finance reel, commented "LINK", got a DM. Signed out. On a slow phone. |
| Goals | See their own numbers in the tool from the reel; maybe take the quiz. |
| Pain points | Does not want to sign up first; does not want data collected. |
| What the app gives | Public tools prefilled from the link, Learn and the 60-second quiz, nothing saved or sent; a path to sign up. |

---
## 5. Business processes

Each process below gives the situation before the product ("as is"), the situation with it ("to be"), and the step flow as it works in the shipped app.

### 5.1 Onboarding: sign up, tour, sample data, install

**As is:** A new user faces an empty finance app and does not know where to start. Many give up before adding anything.

**To be:** The user signs up with an email code, is offered a one-minute tour with ready-made sample data, sees what the app can do, then clears the samples and adds their own debts. Install guidance follows.

```mermaid
flowchart TD
  A[Open link] --> B{Registration flag on?}
  B -- no --> B1[Sign-up page says registration is closed]
  B -- yes --> C[Fill sign-up form: name, email, mobile, DOB, password, optional photo and income, tick Terms]
  C --> D{Valid? mobile unique? password Good or Strong? Turnstile passed?}
  D -- no --> C
  D -- yes --> E[6-digit code emailed]
  E --> F[Enter code on /verify]
  F --> G[Account created: defaults set, invites linked, admin only if allowlisted and confirmed]
  G --> H[Sheet: Take a 1-minute tour?]
  H -- Skip --> K
  H -- Start tour --> I{Account has own data?}
  I -- no --> I1[Load sample Kerala household]
  I -- yes --> J
  I1 --> J[6 stops: debt-free card, + button, debts list, spend form, More tab, ? button]
  J --> J1{Samples loaded by tour?}
  J1 -- yes --> J2[Clear samples and start mine / Keep exploring]
  J1 -- no --> J3[Done]
  J2 --> K[Install welcome sheet, once per user, platform-specific steps]
  J3 --> K
  K --> L[Home]
```

Steps:

1. The visitor opens the app and taps Create an account (only while the `registration` flag is on, FR-AUTH-01).
2. They fill the form (FR-AUTH-02–10). The form shows the monthly income and age as they type, checks the mobile is new, and accepts only a Good or Strong password.
3. If a Turnstile key is configured, the bot check must pass (FR-AUTH-11).
4. A 6-digit code is emailed; they enter it on `/verify` (FR-AUTH-12, FR-AUTH-13).
5. The server creates the profile and settings with defaults (BR-AUTH-03), links any waiting Split or Business invites for that email, and makes them admin only if the email is on the allowlist and confirmed (FR-AUTH-14).
6. The tour offer appears first (FR-ONB-01). Start tour loads samples only if the account is empty (FR-ONB-02) and walks six stops (FR-ONB-03–05).
7. At the end they clear the samples or keep exploring (FR-ONB-06). The tour does not show again on that device (FR-ONB-07); Help → Getting started replays it.
8. The install welcome sheet appears once (FR-ONB-09) with the right steps for their platform (FR-ONB-10).

### 5.2 Adding debts and seeing the debt-free date

**As is:** Debts live in passbooks, card statements, chitty cards, apps and memory. Nobody knows the total or the end date.

**To be:** Each debt is added once, in a form fitted to its type. The debt-free month appears on Home immediately and Debts shows the plan against paying minimums only.

```mermaid
flowchart TD
  A[+ button or Debts] --> B[Debt or loan]
  B --> C[Choose type: Loan/EMI, Gold, Card, Chitty, Pay Later, Lent, Borrowed]
  C --> D[Fill fields for that type]
  D --> E{Valid? required filled, no negatives, days 1-31, rate 0-60%}
  E -- no --> D
  E -- yes --> F[Saved]
  F --> G[Payoff simulation: plan vs minimums only]
  G --> H[Home: You can be debt-free by Month Year, months sooner, share paid]
  G --> I[Debts: totals, payoff chart, list, progress, month summary]
  I --> J[Plan: choose avalanche or snowball, extra 0 to 50,000]
  J --> G
```

Steps:

1. The user taps **+** → Debt or loan, or adds from Debts (FR-NAV-05, FR-DEBT-01).
2. They pick a type and sub-type (FR-DEBT-02) and fill the fields (FR-DEBT-03). A loan's EMI is worked out from the tenure if left blank; a gold loan's monthly interest from balance × rate ÷ 1200.
3. A new credit card asks only for its details; the current bill comes later (FR-DEBT-04).
4. Validation stops bad input with messages next to the field (FR-DEBT-05, SS-09).
5. The payoff simulation runs (BR-PAY-01–07). Home shows the debt-free month and how much sooner than minimums only (FR-HOME-09).
6. Debts shows the totals, the payoff chart, the list with filters, the progress card and this month's summary.
7. On Plan the user changes strategy and extra; the date updates at once (FR-DEBT-12).

### 5.3 Paying a due and marking it paid

**As is:** The user pays at the bank, on UPI or in cash and forgets to note it; late fees come from simple forgetting.

**To be:** Every due shows once in **Due now** on Home. One tap records it, with 5 seconds to undo. Closing a debt is celebrated.

```mermaid
flowchart TD
  A[Reminder: bell entry and push, the day before and on the day] --> B[Home: Due now]
  B --> C{Action}
  C -- Mark paid --> D[Pay the amount due, dated today]
  C -- Open row --> E[Debt detail sheet: Record payment with any amount and date]
  E --> D2[Pay chosen amount]
  D --> F[Screen updates at once, toast with Undo for 5 s]
  D2 --> F
  F --> G{Balance at or below 0.50?}
  G -- yes --> H[Debt closed: Closed. One debt down!]
  G -- no --> I[Row shows Paid for this month]
  F -- Undo within 5 s --> J[Payment deleted; balance, months paid and open state restored]
```

Steps:

1. The due appears on Home in Due now: overdue first, then upcoming, then paid (FR-HOME-16).
2. **Mark paid** pays the amount due for the type (BR-DEBT-03, FR-DEBT-08). For money lent the button reads "Received".
3. **Record payment** (in the debt detail sheet) takes any amount and date.
4. The payment is applied by type (BR-DEBT-05): interest first for loans and gold, months paid for chitty, straight reduction for the rest.
5. The screen changes before the server answers (NFR-PERF-02) and a toast offers Undo for 5 seconds (BR-DEBT-07, SS-08).
6. A balance at or below ₹0.50 closes the debt (BR-DEBT-06, FR-DEBT-09).
7. The due status becomes Paid for the month (BR-DEBT-04); the reminders stop for that month.

### 5.4 Credit card statement to bill

**As is:** The card bill arrives by email or SMS; the user pays the minimum or forgets. Card spends are counted twice if tracked both as spends and as the bill.

**To be:** Card spends are logged as spends (they do not change the card balance). The day after the statement date the app asks for the bill, prefilled with the carried balance plus spends logged on the card. Entering the bill sets the balance and minimum.

```mermaid
flowchart TD
  A[Spend logged with Paid from = card] --> B[Recorded against the card; balance unchanged]
  C[Statement day passes] --> D[Next day: statement reminder and Home prompt: card statement is out]
  D --> E[Enter bill]
  E --> F[Bill sheet prefilled: balance before statement + spends on the card since last bill]
  F --> G[User corrects to the real bill and minimum due]
  G --> H[Saved: balance, minimum due, last bill date set]
  H --> I[Card appears in Due now with full amount; Cards view shows level, minimum and interest if only minimum is paid]
```

Steps:

1. Spends paid by card are stored against the card for the next bill prefill (FR-SPEND-04, BR-SPEND-05).
2. From the day after the statement day, Home shows "{card} statement is out." with Enter bill (FR-HOME-06, BR-CARD-05); a statement reminder fires the day after the statement date (FR-REM-08).
3. The bill sheet is prefilled (BR-CARD-06); the user enters the real bill and minimum (FR-DEBT-07).
4. Saving sets the balance, minimum due and the last bill date; the prompt goes away until the next statement.
5. The Cards view shows usage level, the minimum to pay and the interest if only the minimum is paid (FR-DEBT-14, BR-CARD-01–04).
6. The monthly report leaves card bill payments out of Debt paid because the spends are already in Spent (BR-REP-01).

### 5.5 Daily spend logging and salary jars

**As is:** Money runs out before salary day; nobody knows where it went.

**To be:** Income is split into jars (Needs, Wants, Debt, Goals, Invest). Each spend takes two taps after typing the amount. Home and Spend show how much is safe to spend today. In the evening the app asks whether anything was spent.

```mermaid
flowchart TD
  A[Budget income: annual income / 12 at sign-up] --> B[Preset: Salary jars 50/30/0/10/10 by default]
  B --> C[Jar amounts per month]
  D[Salary day set on Spend] --> E[Salary cycle: salary day to day before next]
  C --> F[Safe to spend today]
  E --> F
  G[Spends this cycle] --> F
  H[Unspent fund money] --> F
  I[EMIs above the Debt jar] --> F
  F --> J[Home hero card and Spend page]
  J --> K[Add an expense: amount, category, Paid from]
  K --> L{Online?}
  L -- yes --> M[Saved]
  L -- no --> N[Saved to outbox: Waiting to send; retried every 30 s and on return]
  N --> M
  M --> F
  O[Evening 7 or 8 PM, nothing logged today] --> P[Banner and reminder: Did you spend anything today?]
  P --> K
  P -- Nothing today --> Q[No-spend day recorded; reminder stopped for today]
```

Steps:

1. The budget income starts at annual income ÷ 12 (BR-AUTH-03, FR-BUD-06) and can be changed in Savings → Budget, or pushed in from a public tool.
2. The preset splits it into jars (FR-BUD-01, BR-BUD-01). The user may add up to 12 funds, such as "School fees" (FR-BUD-03).
3. The user sets a salary day (FR-SPEND-08); the cycle runs to the day before the next salary day (BR-SPEND-01).
4. To log a spend: type the amount, tap a category; date defaults to today (FR-SPEND-01–03). Paid from can be Savings/bank, a card or an open shop tab.
5. Offline, the spend goes to an outbox and is sent later with no duplicates (FR-SPEND-06).
6. Safe to spend today is recalculated (BR-SPEND-03) and shown on Home and Spend (FR-HOME-08, FR-SPEND-07).
7. In the evening, if nothing was logged, a banner and reminder ask; "Nothing today" records a no-spend day (FR-HOME-04, FR-HOME-05).

**Shop tab sub-process** (buy now, pay the shop later):

1. Open a tab with the shop name, purpose, clear-by date and an optional first purchase (FR-TAB-01).
2. Each later purchase is a spend marked with the tab (FR-TAB-04).
3. "Pay the shop" records part or full payments (FR-TAB-03).
4. The tab page shows Bought, Paid and Due (FR-TAB-02); Home's Due now shows open tabs with money due; dues are subtracted from net worth and included in the month-end reminder (FR-TAB-09).
5. Close the tab when cleared (FR-TAB-05). At most 30 open tabs (FR-TAB-07).

### 5.6 Monthly report and Money Date

**As is:** No one looks back at the month; the same leaks repeat.

**To be:** At month end the report shows income, spent, saved, debts paid and left over. A 15-minute Money Date on a chosen day walks through six steps.

```mermaid
flowchart TD
  A[Money Date day, default 28th] --> B[Reminder and Home banner]
  B --> C[Money Date page: 6 steps]
  C --> C1[1 Mark this month's EMIs and bills paid]
  C1 --> C2[2 Update loan balances and card bills]
  C2 --> C3[3 See where the money went: Monthly report]
  C3 --> C4[4 Check jars against what was spent]
  C4 --> C5[5 Update savings, emergency fund, investments]
  C5 --> C6[6 Set next month's extra payment]
  C6 --> D[All 6 ticked: Money Date done for this month. Well done!]
  E[Month end: 2 days before and last day] --> F[Month-end reminder: open tab dues + unpaid business bills + unpaid debt dues]
```

Steps:

1. The Monthly report (More → Money) lets the user pick any of the last 12 months (FR-REP-01) and shows Income, Spent, Saved, Debt payments, Left over (FR-REP-02, BR-REP-01), by category, by Paid from and what is owed today (FR-REP-03). It can be downloaded as CSV or printed (FR-REP-04).
2. On the Money Date day a reminder fires and Home shows a banner (FR-HOME-03, FR-REM-08).
3. The user ticks the six steps; each has an Open link (FR-MD-01). All six done records the month (FR-MD-02, BR-HAB-02).
4. Two days before month end and on the last day, a month-end reminder lists what is still to clear (FR-REM-08).
5. The salary-day streak counts months in a row with a debt payment within 3 days of salary day (BR-HAB-01) and shows on the progress card on Debts.

### 5.7 Savings, goals and retirement

**As is:** Savings are scattered (SIP, RD, FD, PPF, chitty, LIC); premiums are missed; goals have no plan; retirement is a vague worry.

**To be:** Investments and policies are listed with their dues and estimated value; each goal shows when it will be ready and what is needed per month; the retirement planner shows the corpus, the gap and the SIP to close it.

```mermaid
flowchart TD
  A[More - Savings] --> B[Investments: add SIP, RD, FD, PPF, NPS, policies...]
  B --> B1[Dues on Home Due now, reminders, calendar; Mark paid]
  B --> B2[Totals: invested, estimated value, monthly outflow, life cover]
  A --> C[Goals: target, saved, monthly, need-by]
  C --> C1[Payments left, ready-by month; if late, monthly amount needed]
  A --> D[Retirement: ages, expenses, inflation, returns, step-up]
  D --> D1[Corpus needed, current path, gap, flat SIP, step-up SIP, run-out age]
  A --> E[Compare: up to 4 options, NPV, IRR, payback]
  A --> F[Budget: preset, jars, checks, emergency fund, freedom number]
```

Steps:

1. Investments: add one of 17 kinds with amount, frequency, start, tenure and return (FR-SAV-02–04). Dues count from the "track dues from" date (BR-INV-07) and appear on Home, in reminders and on the calendar (FR-SAV-05).
2. Goals: add from 20 categories (FR-SAV-07); the app shows payments left and, when late, the monthly amount needed (FR-SAV-08, BR-GOAL-01–04).
3. Retirement: enter inputs; read the outputs (FR-SAV-09, BR-RET-01–07). Investments marked "count for retirement" are included when "use my investments" is on.
4. Compare: enter up to 4 ideas; read NPV, verdict, IRR, payback (FR-SAV-10, BR-NPV-01–05).
5. Budget: pick a preset or a custom split that totals 100% (FR-SAV-11, FR-SAV-12); read the housing, EMI and essentials checks, the emergency fund target and the freedom number (BR-BUD-01–07).

### 5.8 Splitting a group expense and settling up

**As is:** A shared trip ends with a long chat, a spreadsheet and many small transfers.

**To be:** Members add expenses as they happen; everyone sees balances live; settle-up suggests the fewest payments; a balance can become a tracked debt.

```mermaid
flowchart TD
  A[More - Split - New group] --> B[Add members by name, optional email or mobile]
  B --> C[Placeholders until they sign up; email invites link at sign-up]
  A --> D[Add expense: title, amount, date, who paid, split mode]
  D --> E{Mode}
  E --> E1[Equal]
  E --> E2[Exact amounts, must total within 0.50]
  E --> E3[Percent, must total 100]
  E --> E4[Shares]
  E1 & E2 & E3 & E4 --> F[Balances update live for all members]
  F --> G[Settle up: fewest payments list]
  G --> H[Record settlement]
  G --> I[Track in Debts: Money lent or borrowed, due in 30 days]
```

Steps:

1. Create a group (FR-SPLIT-01) and add members (FR-SPLIT-02); invites are limited to 30 an hour (FR-SPLIT-03).
2. Add an expense with a split mode (FR-SPLIT-04, BR-SPLIT-01, BR-SPLIT-02).
3. Other members see it live (FR-SPLIT-05). Balances follow BR-SPLIT-03.
4. Settle up lists the fewest payments (FR-SPLIT-06, BR-SPLIT-04). Recording one updates balances (FR-SPLIT-07).
5. "Track in Debts" turns a line into money lent or borrowed, due in 30 days (FR-SPLIT-08, FR-DEBT-16).
6. Only the owner deletes the group; a member in any expense cannot be removed (FR-SPLIT-09).

### 5.9 Running a business project

**As is:** Partners keep bills in a bag, orders in WhatsApp, money in two bank accounts. At the end nobody agrees who owes whom.

**To be:** One shared project holds partners, products, orders, bills and payments. Invoices and receipts go out as PDFs. Settle up shows who pays whom from the cash profit; payouts are recorded; the project is closed and becomes read-only.

```mermaid
flowchart TD
  A[Business tab - New project] --> B[Name, dates, split rule: Equal, By %, Fixed fee + rest]
  B --> C[Partners: name, share or fee, optional email or mobile invite]
  C --> D[Products: name, spec, rate, cost; margin shown]
  D --> E[Orders: customer, lines, discount, delivery, status, delivery date]
  E --> F[Invoice or Receipt from an order: logo, bank, UPI QR, number; PDF share / WhatsApp / Save]
  E --> G[Record customer payment: amount, date, mode, who collected]
  E --> G1[Remind on WhatsApp for money due]
  H[Expenses: bills paid in full, part paid or not paid; receipt photo or PDF] --> H1[Pay sheet for part-paid or unpaid bills]
  H1 --> H2[Reminders before the pay-by date]
  G & H1 --> I[Overview: billed, received, pending, expenses, profit, projected, bills to pay, cash profit]
  I --> J[Settle up: X pays Y amount]
  J --> K[Record this payout]
  K --> L[Add my profit to my income: feeds the Monthly report]
  L --> M[Close project: read-only until reopened]
  M --> N[Reports across projects: period and partner filter, PDF and CSV]
```

Steps:

1. Create a project with a split rule (FR-BIZ-02, FR-BIZ-03) and partners (FR-BIZ-04). Invite by email or mobile (FR-BIZ-05).
2. Add products with rate and cost; the list shows margin (FR-BIZ-17, BR-BIZ-08).
3. Record bills: paid in full, part paid or not paid, with an optional receipt (FR-BIZ-11–15). Pay later with the Pay sheet. Reminders fire before the pay-by date (FR-BIZ-16).
4. Record orders with lines (FR-BIZ-18), saved in one server step (FR-BIZ-19). Deliveries show on the calendar (FR-BIZ-20).
5. Record customer payments (FR-BIZ-21); send WhatsApp reminders (FR-BIZ-22).
6. Make an invoice or receipt (FR-BIZ-23–28, BR-BIZ-12, BR-BIZ-13) and share it.
7. Read the overview (FR-BIZ-10, BR-BIZ-03–05) and Settle up (FR-BIZ-29, BR-BIZ-06, BR-BIZ-07); record payouts.
8. Add the profit share to personal income (FR-BIZ-30).
9. Partners see activity and get notified of payments (FR-BIZ-31, FR-BIZ-32).
10. The owner closes the project; it refuses changes until reopened (FR-BIZ-06, FR-BIZ-08). Any partner can copy it for the next season (FR-BIZ-07).
11. Reports compare projects for a period and chosen partners (FR-BIZ-33–37).

### 5.10 Reminders: push, .ics and bell

**As is:** Due dates are remembered by memory or bank SMS after the fact.

**To be:** A server job checks every 30 minutes; at each user's chosen time it writes bell entries and, if push is on, sends push notifications. Due dates can also be added to the phone calendar.

```mermaid
flowchart TD
  A[Database schedule every 30 min with shared secret] --> B[send-reminders function]
  B --> C[Users whose send time falls in this 30-min window, in their time zone, 10 at a time]
  C --> D[Work out reminders: due, overdue, renewal, statement, invest, goal, payday, money_date, morning, evening, month_end, biz_bill]
  D --> E{Already in send log?}
  E -- yes --> X[Skip]
  E -- no --> F[Write bell inbox row]
  F --> G{Push on?}
  G -- yes --> H[Send push to each subscription; delete gone ones]
  G -- no --> I[Bell only]
  H & I --> J[Log as sent]
  K[Reminders page: .ics export] --> L[Calendar file with repeating events and 9 AM alarms]
```

Steps:

1. The user sets reminders (FR-REM-01, defaults FR-REM-01a) and may turn on push (FR-REM-02).
2. The schedule runs every 30 minutes (FR-REM-03) and picks users in their send window (FR-REM-04).
3. Every reminder writes a bell entry; push goes only if on (FR-REM-05). No reminder repeats (FR-REM-06).
4. The bell shows the unread count (FR-REM-10); `/notifications` lists entries (FR-REM-11); entries older than 60 days are deleted (FR-REM-07).
5. The user can send a test push (FR-REM-12) and download an .ics file (FR-REM-13, BR-FMT-05).

### 5.11 Backup, restore, erase and delete account

**As is:** Data on a phone is lost with the phone; leaving a service leaves data behind.

**To be:** Data lives in the user's account on every device. The user can download a backup, restore it, erase data and delete the account themselves.

```mermaid
flowchart TD
  A[More - Settings - Your data] --> B[Download backup / Copy backup: JSON]
  A --> C[Restore from file]
  C --> C1[Replace the personal data the file has, in one step, then put the settings back; Split and Business are never touched]
  A --> D[Load sample data]
  A --> E[Erase all data: tap, then confirm]
  E --> E1[Deletes all personal data incl. spends and events; shared Split and Business records stay viewable to others but locked]
  F[More - Delete my account] --> G[Confirm]
  G --> H{Last admin and other users exist?}
  H -- yes --> H1[Refused: make someone else admin first]
  H -- no --> I[Split memberships become placeholders; Business partners become placeholders; ownership passes on; avatar removed; account and all personal rows deleted]
```

Steps:

1. Your data offers Download backup, Copy backup, Restore from file, Load sample data and Erase all data (FR-DATA-03).
2. The backup is the full export: personal data (debts, debt payments, investments, investment payments, goals, spends, events, shop tabs, tab payments, incomes, settings, notifications) plus the user's Split groups and Business projects as a record (FR-DATA-04, GAP-01 fixed).
3. Restore replaces the user's personal rows with the file, all or nothing, and puts the settings back (FR-DATA-05). It never touches Split or Business, which are shared with others. Spends keep their event, card and tab links.
4. Erase all data needs two taps (FR-DATA-06). It deletes all of the user's personal data, including spends and events, and resets settings. A shared Split group or Business project stays viewable to the others but locked (no edits or additions); one the user only joined, they leave.
5. Delete my account removes everything and detaches shared records so others keep their history (FR-AUTH-30–32, FR-DATA-08, DR-02).

### 5.12 Admin operations

**As is:** The owner would have to query the database by hand to help a user or switch a feature off.

**To be:** A separate admin app, checked on the server, gives the admin a dashboard, user support actions, feature flags and a notice to all users. Every view and action is logged.

```mermaid
flowchart TD
  A[Admin app /admin/ - sign in] --> B{Role admin?}
  B -- no --> B1[Signed out with a message]
  B -- yes --> C[Dashboard: counts and charts]
  B -- yes --> D[Users: search, filters, pages of 20, Copy as CSV]
  D --> E[User detail: read-only data; view audited]
  E --> F{Action}
  F --> F1[Send password reset]
  F --> F2[Temporary password: shown once; signs out everywhere; must change at next sign-in]
  F --> F3[Set role]
  F --> F4[Disable / Enable]
  F --> F5[Delete]
  F1 & F2 & F3 & F4 & F5 --> G[admin-user-action Edge Function checks role, acts, writes audit]
  B -- yes --> H[Feature controls: 16 flags; announcement up to 240 characters]
  H --> I[Open user apps update live]
```

**Help a user who cannot sign in:**

1. Search the user by name, email or mobile (FR-ADM-04).
2. Open the detail (read-only, audited) (FR-ADM-05).
3. Send a password reset, or set a temporary password and tell the user privately; it is shown once, signs them out everywhere and forces a change at next sign-in (FR-ADM-06, FR-AUTH-20, NFR-SEC-13).
4. If the account was disabled by mistake, Enable it.

**Turn a feature off (or roll it out in stages):**

1. Open Feature controls (FR-ADM-09).
2. Switch the flag. Open apps update live (FR-ADM-11). Menus, tabs, routes, guides and Home shortcuts for the feature hide for everyone; no data is deleted (FR-FLAG-02, FR-FLAG-03).

**Post an announcement:**

1. Type up to 240 characters in Announcement (FR-ADM-10) and save. It shows at the top of every user's Home, live. Clear the text to hide it.

### 5.13 Tracking one occasion as an event

**As is:** A trip, a wedding or a hospital stay is paid for over days or weeks, from several places. At the end nobody can say what it cost without going through the month's spends one by one.

**To be:** The user makes an **Event** and tags spends with it. The event page gives the total, the budget left, the split by category and by paid from, and every spend, as a PDF or CSV. Each spend still counts once in the month, the jars, Safe to spend today and the report.

```mermaid
flowchart TD
  A[Spend - Events - New event] --> B[Name, type, dates, optional budget]
  B --> C[Add an expense: pick the event]
  C --> D[Spend saved once; counts in the month as usual]
  D --> E[Event page: Spent, Left, by category, by paid from, all spends]
  E --> F[PDF or CSV]
  E --> G[Close the event]
  G --> H[No new spends can be linked]
  C --> I{Offline?}
  I -- yes --> J[Waits in the outbox with its event]
  J --> K{Event closed or deleted before it syncs?}
  K -- yes --> L[Saved without the event]
  K -- no --> D
```

Steps:

1. Create the event from Spend › Events or while adding an expense ("+ New event…") (FR-EV-01, FR-EV-02).
2. Pick the event on Add an expense; the pick stays for the next spend in that sheet (FR-EV-02).
3. Fix a wrong tag with Edit spend (needs the internet) (FR-SPEND-09).
4. Read the event page and share the PDF or CSV (FR-EV-05, FR-EV-06).
5. Close the event when it is over; delete it if it was a mistake: its spends stay (FR-EV-07).

---
## 6. Business requirements

Each business requirement states a business need, why it matters, its priority, and the functional requirements (§7) that satisfy it. The traceability matrix in Appendix B adds the tests.

| ID | Business need | Rationale | Priority | Goal | Satisfied by |
|---|---|---|---|---|---|
| BRQ-01 | A household can record every kind of debt it has, including Kerala-specific and informal ones, in one place. | Without a complete list there is no total and no plan. Chitty, gold loans, Pay Later and money between people are common and missing from other apps. | Must | G1 | FR-DEBT-01–06, FR-DEBT-10, FR-DEBT-11, FR-DEBT-15, FR-DEBT-16, FR-NAV-05 |
| BRQ-02 | The user sees, at once, the month they can be debt-free and how a plan and extra money bring it closer. | A concrete date motivates; comparing with minimums only shows the value of acting. | Must | G1 | FR-HOME-09, FR-HOME-10, FR-HOME-11, FR-HOME-12, FR-HOME-13, FR-DEBT-12, FR-DEBT-13 |
| BRQ-03 | The user never misses a due date. | Late fees, penalty interest and credit-score damage are the most avoidable losses. | Must | G2 | FR-HOME-15, FR-HOME-16, FR-HOME-17, FR-DEBT-08, FR-DEBT-09, FR-REM-01–13, FR-CAL-01–03, FR-SAV-05 |
| BRQ-04 | Recording a payment is instant and reversible. | Users on slow phones abandon slow actions; mistakes must be cheap. | Must | G2 | FR-DEBT-08, FR-DEBT-09, FR-HOME-15 |
| BRQ-05 | The user knows each day how much they can safely spend. | Most month-end shortfalls come from daily overspending, not big purchases. | Must | G3 | FR-HOME-08, FR-SPEND-07, FR-SPEND-08, FR-BUD-01–06 |
| BRQ-06 | Logging a spend is effortless and works without internet. | If logging is slow, people stop; mobile data drops often. | Must | G4 | FR-SPEND-01–06, FR-SPEND-09, FR-SPEND-10, FR-NAV-06, FR-HOME-04, FR-HOME-05 |
| BRQ-07 | Credit card use is kept under control without double counting. | Cards carry the highest interest; counting spends and bills twice makes figures wrong. | Must | G1, G2 | FR-DEBT-04, FR-DEBT-07, FR-DEBT-14, FR-HOME-06, FR-SPEND-04, FR-SPEND-05 |
| BRQ-08 | Credit at local shops is tracked like any other debt. | Shop credit is common (house painting, groceries) and otherwise only in the shopkeeper's book. | Should | G1 | FR-TAB-01–09, FR-HOME-07 |
| BRQ-09 | The household can plan savings, insurance, goals and retirement next to its debts. | Getting out of debt is half the job; the other half is not falling back in. | Should | — | FR-SAV-01–13 |
| BRQ-10 | The user reviews money monthly and builds habits. | A monthly look back and small nudges turn a tracker into change. | Should | G2, G3 | FR-REP-01–04, FR-MD-01, FR-MD-02, FR-HOME-03, FR-HOME-18 |
| BRQ-11 | Friends and families can share costs fairly and settle simply. | Shared trips and flats create informal debts; the app should resolve them and track what remains. | Should | — | FR-SPLIT-01–10 |
| BRQ-12 | Small partnerships can run their business books, bill customers and share profit fairly. | Home businesses are a common side income; disputes about money end partnerships. | Should | — | FR-BIZ-01–32 |
| BRQ-13 | Partners can see business results across projects and periods, including the Indian financial year. | Needed for personal planning and for tax-time summaries. | Could | — | FR-BIZ-33–37 |
| BRQ-14 | Everything works fully in Malayalam as well as English. | Kerala-first audience; many users read Malayalam more easily. | Must | G5 | FR-I18N-01–07, FR-DATA-01, FR-DATA-02 |
| BRQ-15 | Personal money data stays private and under the user's control. | Trust is the product; Indian DPDP Act expects consent, export and deletion. | Must | G6 | FR-AUTH-30–32, FR-DATA-03–08, FR-ADM-05, DR-01–08 |
| BRQ-16 | Accounts are safe and easy to recover without SMS cost. | Lost access means lost trust; SMS costs money. | Must | G6 | FR-AUTH-01–29, FR-AUTH-33, FR-AUTH-34 |
| BRQ-17 | New users understand the app within a minute and get help on any screen. | Empty finance apps lose users on day one. | Must | G1 | FR-ONB-01–15, FR-HELP-01–04, FR-HOME-19 |
| BRQ-18 | Anyone can use free money tools and lessons without an account, opened straight from reels. | Reels are the main channel; sign-up walls lose visitors. | Must | — | FR-TOOL-01–10, FR-LEARN-01–04, FR-PAGE-01, FR-PAGE-02 |
| BRQ-19 | The owner can operate and support the service and control features without code changes. | One person runs the service; problems must be fixable in minutes. | Must | G6 | FR-ADM-01–12, FR-FLAG-01–04, FR-HOME-02 |
| BRQ-20 | The app installs like an app, opens fast on slow phones and costs nothing to run. | No app store; low-cost phones and slow data; no budget. | Must | G4, G7 | FR-ONB-09, FR-ONB-10, FR-NAV-10, FR-NAV-11, NFR-PWA-*, NFR-PERF-*, NFR-OPS-* |
| BRQ-22 | The user can see what one occasion (a trip, a wedding, a hospital stay) cost, without losing any spend from the month. | People spend on one occasion over days or weeks and want one report; counting a spend twice, or taking it out of the month, would make every other figure wrong. | Should | G3, G4 | FR-EV-01–08, FR-SPEND-09 |
| BRQ-23 | The user pays rent and utility bills on time, personal and per business project. | They repeat, their amounts change, and a missed one costs a late fee or a disconnection. | Must | G2 | FR-BILL-01–06 (`REQUIREMENTS.md` §3.26) |
| BRQ-21 | The interface is calm, simple and clearly not generic, with one obvious next action on each screen. | The owner judged the earlier UI to look "AI generated" and too busy; simplicity keeps users. | Should | — | FR-UX-01–09, FR-NAV-01–09 |

---

## 7. Functional requirements

Requirements keep their `REQUIREMENTS.md` IDs. The text is updated to current behaviour (branch `redesign-f`, 21 Dec 2026). **Priority** is this document's MoSCoW rating. Acceptance criteria in Given/When/Then form are given for the key requirements; every other requirement is written so a tester can answer yes or no.

### 7.0 Where `REQUIREMENTS.md` differs from the code

`REQUIREMENTS.md` was first written on 20 Dec, before the redesign was built. On 21 Dec its navigation, Home and tour rows (FR-NAV-01–04, FR-ONB-03, FR-HOME-01–18, FR-UX-07) and its section 9 were updated to the redesign, and they now match this document. The rows below still differ from the code; this document follows the code. The same list is in Appendix C.3.

| ID | `REQUIREMENTS.md` says | The code does |
|---|---|---|
| FR-ONB-08 | Targets `debtfree`, `add`, `help`, `debts`, `spend` | Same five, plus stop 5 points at the More link in the tab bar (no `data-tour` mark) |
| FR-DATA-01, FR-I18N-02, FR-TOOL-08, FR-TOOL-09 | Language, currency, EMI and prepayment "in the drawer" | There is no drawer; they are rows on the **More page** |
| FR-BIZ-31 | Unseen-activity dot in the drawer and list | Dot on the **More › Business row** and the project list; **not on the Business tab** |
| FR-UX-03 | Red only for late | Warnings use **amber**; red is used for late and for the armed delete-confirm button |
| FR-REM-08 (renewal) | Renewal reminders for gold **and insurance** | Renewal reminders (30/15/7/0 days) are sent **for gold loans only**; insurance premiums come as `invest` reminders on their due date |
| BR-DEBT-04 | Gold "at renewal" is a lump-sum type using its due date | Lump types are **Pay Later, Money lent, Money borrowed** only. A gold loan's monthly due uses its due day and monthly interest; the renewal date is used in the payoff simulation (BR-PAY-02), reminders and the calendar |
| BR-BIZ-03 | Pending = billed − received, not below 0 | Pending = sum over orders not cancelled of (order total − payments on that order), each not below 0 |
| BR-BIZ-13 | Next number = highest auto number for that type and year + 1 | A stored per-project counter per type; numbers already in use are skipped |
| FR-BIZ-35 | Report totals include "pending" | Report totals are **billed, received, expenses, profit, to pay (unpaid bills)** and the chosen people's share; no customer "pending" |
| FR-CAL-02, FR-BIZ-20 | Orders with a delivery date appear on the calendar | Only orders **not yet delivered and not cancelled** appear |
| BR-RET-04 | Current path = other savings + investments | Other savings are **grown at the pre-retirement return** to the retirement date before adding |
| BR-AUTH-02 | "Kerala@2026" → Good (3+) | It scores **4 (Strong)**: 8+ characters, both cases, a number and a symbol |
| FR-ADM-02, NFR-SEC-03 | Admin actions go through the `admin` Edge Function | The function is named **`admin-user-action`** (reads use admin-only database functions) |
| FR-ADM-04 | Filters role, status, verified; CSV download | Filters are **All, Admins, Active 7 days, Disabled, Demo**; CSV is **copied to the clipboard** ("Copy as CSV"), up to 5,000 rows |
| FR-DATA-05 | Restore puts the backup's rows back | Fixed 21 Dec: restore replaces only the personal data the file has, in one step, and never touches Split or Business |

### 7.1 App frame and navigation (NAV)

**Current navigation (F · Midnight Minimal):**

- **Header** (every signed-in screen): avatar (opens More), app name (links to Home), **?** (help for this screen), **+** (add menu), **bell** with unread count. On phones at 380 px or less the header buttons are 34–38 px.
- **Tab bar** (bottom on phones, top on wide screens), labelled: **Home · Spend · Debts · Business · Split · More**. Business is hidden when the `business` flag is off and Split when the `split` flag is off. `/split` marks Split as current. Any page that is not Home, Spend, Debts, Business or Split (Savings, Calendar, reports, tools, settings, help) marks **More** as the current tab.
- **More page** (`/more`): profile card on top (photo, name, email, role; opens `/profile`), then four groups, each row with a sub-line and chevron:

| Group | Rows (in order) | Shown when |
|---|---|---|
| Money | Savings ("Investments, goals, budget, retirement") | any of `invest`, `goals`, `retire`, `compare`, `budget` is on |
| | Events ("Group spends for a trip or event"; opens `/spend#events`) | always |
| | Calendar ("Every due date in one place") | `calendar` on |
| | Monthly report ("Where the month went") | always |
| | Money Date ("A short monthly check-in") | always |
| | Business (with a "new activity" dot) | `business` on |
| Tools and learning | Free money tools ("Money rules, loan payoff, salary hike") | always |
| | EMI calculator | `emi` on |
| | Prepayment calculator | `prepay` on |
| | Learn ("Short lessons and quizzes") | always |
| Settings | Reminders ("What to remind you about, and when") | always |
| | Language (English \| മലയാളം switch, in the row) | always |
| | Currency (opens a sheet; shows the current code) | `currency` on |
| | Your data ("Backup, restore, erase") | always |
| | Change password | always |
| | Install the app ("Add to your home screen") | not already installed |
| Help | Help ("Guides, FAQ, take the tour again") | always |
| | Admin console (opens the admin app) | user is admin and the admin app address is configured |
| (bottom) | Sign out; Delete my account | always |

| ID | Requirement (current) | Priority |
|---|---|---|
| FR-NAV-01 | Signed-in screens show a header with: avatar (opens the More page; its accessible name stays "Menu"), the app name (links to Home; on phones the header shows the logo only), **?** (opens the guide for the current screen), **+** (opens the add menu) and a **bell** with the unread count. | Must |
| FR-NAV-02 | A labelled tab bar shows **Home · Spend · Debts · Business · Split · More**; bottom on phones, top on wide screens. Tabs share the width so they never widen the page at 320 px. | Must |
| FR-NAV-03 | The Business tab is hidden when the `business` flag is off and the Split tab when the `split` flag is off. Savings (all five savings flags off) and Calendar rows on More are hidden by their flags. | Must |
| FR-NAV-04 | Everything the old side drawer held is on the More page (`/more`), grouped as Money, Tools and learning, Settings and Help (table above), with Sign out and Delete my account at the bottom. Flagged rows hide when their flag is off. The Business row shows a dot when there is unseen partner activity. | Must |
| FR-NAV-05 | **+** opens "What do you want to add?" with, in order: Expense, Debt or loan, Investment or insurance, Savings goal, Shared expense. Items whose feature is off are hidden. | Must |
| FR-NAV-06 | Offline, **+** opens the Add expense sheet directly. | Must |
| FR-NAV-07 | Shared expense: with no Split groups the user is asked to create one; with one group its expense form opens; with several the user picks one. | Should |
| FR-NAV-08 | Any unknown address goes to Home (`/`). | Must |
| FR-NAV-09 | `/split/*`, `/calendar`, `/business/*`, `/emi`, `/prepay` exist only while their flag is on; visiting one while off returns to Home. | Must |
| FR-NAV-10 | On GitHub Pages the app uses hash links (`#/debts`); a normal build uses plain paths. Both have the same screens. | Must |
| FR-NAV-11 | `/dev/gallery` exists only in development builds. | Must |

Route map (current): signed out only `/signin`, `/signup`, `/verify`, `/forgot`, `/set-password`; open to all `/tools/*`, `/learn/*`, `/privacy`, `/terms`; signed in `/`, `/spend`, `/spend/tabs/:id`, `/spend/events/:id`, `/debts/*` (list, `plan`, `breakdown`, `cards`), `/savings/*`, `/more`, `/profile`, `/password`, `/data`, `/reminders`, `/notifications`, `/report`, `/money-date`, `/help/*`; signed in and flagged `/split/*`, `/calendar`, `/business`, `/business/reports`, `/business/:id` (Overview, Expenses, Products, Orders, Settle up, Settings), `/business/:id/invoice/:orderId`, `/business/:id/doc/:docId`, `/emi`, `/prepay`. Admin app: `/signin`, `/forgot`, `/`, `/users`, `/users/:id`, `/features`.

**Acceptance criteria**

- **FR-NAV-02/03** — *Given* the `business` flag is on, *when* a signed-in user opens any screen, *then* the tab bar shows Home, Spend, Debts, Business, Split (when `split` is on), More in that order. *Given* the admin turns `business` off, *when* the app receives the change, *then* the Business tab and the More › Business row disappear without a reload and `/business` returns to Home.
- **FR-NAV-04** — *Given* a signed-in non-admin user, *when* they open More, *then* they see the profile card, the four groups with the rows above, and no Admin console row.
- **FR-NAV-06** — *Given* the device is offline, *when* the user taps **+**, *then* the Add expense sheet opens directly.

### 7.2 Accounts and sign-in (AUTH)

| ID | Requirement | Priority |
|---|---|---|
| FR-AUTH-01 | Sign-up works only while the `registration` flag is on; otherwise the page says registration is closed. | Must |
| FR-AUTH-02 | Sign-up asks for: photo (optional), Full name\*, Email\*, Mobile\*, Annual income (optional), Date of birth\*, Password\*, Confirm password\*, and agreement to Terms and Privacy\*. | Must |
| FR-AUTH-03 | A chosen photo is resized in the browser to a 192 × 192 px square JPEG before upload. | Should |
| FR-AUTH-04 | Under Annual income the monthly figure shows live (₹6,00,000 → "≈ ₹50,000 a month"). | Could |
| FR-AUTH-05 | Under Date of birth the age shows live; it must be 13–110 (BR-AUTH-05). | Must |
| FR-AUTH-06 | The mobile field shows +91; spaces, a typed +91 or a leading 0 are removed; the stored number is 10 digits starting 6–9 (BR-AUTH-04). | Must |
| FR-AUTH-07 | A mobile number already in use shows "An account with this mobile number already exists." and the form does not submit. | Must |
| FR-AUTH-08 | An email already in use is reported (sign-up returns no new identity) and sign-in is offered. | Must |
| FR-AUTH-09 | A strength meter shows Too weak / Weak / Fair / Good / Strong; only Good or Strong is accepted (BR-AUTH-01). | Must |
| FR-AUTH-10 | Password and Confirm password must match. | Must |
| FR-AUTH-11 | With a Turnstile site key configured, a Cloudflare Turnstile check must pass before sign-up, sign-in and password reset; without the key, no check shows. | Should |
| FR-AUTH-12 | After sign-up the user enters the 6-digit emailed code on `/verify`; "Resend code" is active 60 s after the last email. | Must |
| FR-AUTH-13 | Codes are 6 digits, expire in 10 minutes; at most one email per 60 s per address. | Must |
| FR-AUTH-14 | On account creation the server sets defaults (BR-AUTH-03), links waiting Split and Business invites for that email (any letter case), and makes the user admin only if the email is on the allowlist **and** confirmed. | Must |
| FR-AUTH-15 | Sign-in accepts an email or an Indian mobile number. | Must |
| FR-AUTH-16 | For a mobile number the server checks the password first, then returns the email for sign-in; limits 30 per 10 min per IP, 10 per 10 min per number. | Must |
| FR-AUTH-17 | "Keep me signed in on this device" keeps the session in local storage when ticked, session storage when not; remembered as `dft.remember`. | Should |
| FR-AUTH-18 | Too many attempts shows "too many attempts, try again later". | Must |
| FR-AUTH-19 | A disabled account cannot sign in: "This account has been disabled. Contact your admin." | Must |
| FR-AUTH-20 | An account flagged "must change password" goes straight to Set a new password; the flag clears only when the password actually changed. | Must |
| FR-AUTH-21 | Each successful sign-in is recorded in the login log. | Should |
| FR-AUTH-22 | An unverified email at sign-in is taken to `/verify`. | Must |
| FR-AUTH-23 | Forgot password asks for email or mobile; on Continue a 6-digit code is emailed straight away, a toast says "Code sent to your registered email.", and the code-and-new-password form opens. | Must |
| FR-AUTH-24 | For a mobile number, the reset lookup is limited to 10/hour per IP, 5/hour per number, 300/hour in total. | Must |
| FR-AUTH-25 | With the `otp` flag off, Forgot password shows "Password reset is turned off. Contact your admin." | Must |
| FR-AUTH-26 | A successful reset signs the account out on every device. | Must |
| FR-AUTH-27 | The new password must meet the sign-up strength rule. | Must |
| FR-AUTH-28 | Profile edits photo, name, mobile (uniqueness checked), annual income, date of birth, language and currency; email is shown but not editable. | Must |
| FR-AUTH-29 | Change password (More › Settings) asks for the new password twice and applies the strength rule. | Must |
| FR-AUTH-30 | Delete my account (bottom of More) asks for confirmation, then calls the `delete-account` Edge Function. | Must |
| FR-AUTH-31 | If the user is the last admin and other users exist, deletion is refused ("last admin", HTTP 409) with advice to make someone else admin first. | Must |
| FR-AUTH-32 | On deletion: Split memberships become placeholders, the avatar file is removed, Business partner rows become placeholders and ownership passes to the earliest-joined remaining partner, then the account and its personal rows are deleted. | Must |
| FR-AUTH-33 | When a session expires mid-task, an open sheet's input is saved as a draft (session storage, tagged with the user id); after signing back in the user returns to the same screen with the sheet reopened and filled. | Should |
| FR-AUTH-34 | Signing out on purpose, or signing in as someone else, discards drafts. | Should |

**Acceptance criteria**

- **FR-AUTH-09** — *Given* the sign-up form, *when* the user types "kerala123", *then* the meter shows at most Weak and the form will not submit; *when* they type "Kerala@2026", *then* the meter shows Strong and the form accepts it.
- **FR-AUTH-16** — *Given* a registered mobile number, *when* someone signs in with that number and a wrong password, *then* the response reveals nothing about the account's email.
- **FR-AUTH-20** — *Given* an admin set a temporary password, *when* the user signs in with it, *then* they go straight to Set a new password and cannot use the app until they change it.
- **FR-AUTH-33** — *Given* a user is typing in the Add debt sheet, *when* their session expires and they sign in again, *then* they return to the same screen with the sheet open and their input restored.

### 7.3 Onboarding, sample data and guided tour (ONB)

| ID | Requirement | Priority |
|---|---|---|
| FR-ONB-01 | Right after first sign-up a sheet asks "Take a 1-minute tour?" (Start tour / Skip), before the install welcome sheet. | Should |
| FR-ONB-02 | Start tour loads sample data only if the account has no data of its own. | Must |
| FR-ONB-03 | The tour always has six stops in order: (1) the debt-free card on Home, (2) the **+** button, (3) the debts list, (4) the spending form, (5) the **More** tab, (6) the **?** button. | Should |
| FR-ONB-04 | Each stop shows "n of 6" with Back, Next and Skip; Escape ends the tour. | Should |
| FR-ONB-05 | A stop whose target is not on screen within 2.5 s shows its card in the middle of the screen. | Should |
| FR-ONB-06 | At the end: if the tour loaded samples, "Clear samples and start mine" and "Keep exploring"; otherwise "Done". | Should |
| FR-ONB-07 | Finished or skipped is remembered per device and user (`dft.tour.<user id>`); Help → Getting started replays it. | Should |
| FR-ONB-08 | Tour targets are marked `data-tour` = `debtfree`, `add`, `help`, `debts`, `spend`; stop 5 targets the More link in the tab bar. | Should |
| FR-ONB-09 | An install welcome sheet appears once per user (`install_prompt_seen`). | Should |
| FR-ONB-10 | Install guidance matches the platform: one-tap install on Chrome/Edge/Android Chromium; Share → Add to Home Screen on iPhone/iPad; the browser menu on other Android browsers; File → Add to Dock on Mac Safari; a "Firefox can't install apps" note on desktop Firefox; "Open in your browser" with Copy link inside in-app browsers (Instagram, WhatsApp…). | Should |
| FR-ONB-11 | "Load sample data" (empty Home, tour, Your data) adds a Kerala household: SBI home loan, an overdue Activa scooter loan, HDFC and SBI cards, a gold loan, a KSFE chitty, a phone EMI, a Simpl Pay Later, money lent to Anil, money borrowed from Suresh; 9 investments; 5 goals; Split groups "Munnar trip" and "Flat 4B"; a plum-cake Business project. Every sample set is loaded directly (Savings, Split and Business included), whether or not their screens have been opened. | Must |
| FR-ONB-12 | Plum-cake sample: products "1 kg" (rate ₹900, cost ₹520) and "250 g" (rate ₹350, cost ₹140); bills ₹18,000, ₹2,400, ₹1,200 and ₹1,900, all paid in full; three orders; partners "you" and Riya, 50/50 by percent. | Should |
| FR-ONB-13 | Every sample row is marked as sample; loading again first clears old samples, so samples never double. On Your data the button says "Loading…" and is disabled until done. | Must |
| FR-ONB-14 | "Clear samples" removes only sample rows (debts, investments, goals, sample Split groups, sample Business project); the user's own rows are untouched. | Must |
| FR-ONB-15 | While samples are present, Home shows a note that figures are samples, with Clear samples. | Must |

**Acceptance criteria**

- **FR-ONB-02/13/14** — *Given* an account with its own debts, *when* the user starts the tour, *then* no samples are loaded. *Given* an empty account, *when* the user loads samples twice and then clears them, *then* each sample appears once and after clearing none remain while every row the user added remains.
- **FR-ONB-03** — *Given* every Savings flag is off, *when* the tour runs, *then* it still has 6 stops and stop 5 points at the More tab.

### 7.4 Home (HOME)

**Current Home** (top to bottom): greeting ("Good morning/afternoon/evening, {first name}"); announcement; sample-data note; habit banners; evening spend banner; then the four blocks (order since 26 Dec): (1) **Safe to spend today** card with the lime **Add an expense** button; (2) **Monthly expenditure** (six bars, one per salary month; hidden until there is a spend); (3) **Due now** (card bill prompts, open shop tabs with money due, rent and bills overdue or due this month, then this month's debts — overdue, upcoming, paid — and investments due in the next 15 days, each once, with Mark paid); (4) the **debt-free card** (month and year, duration, strategy and extra, how much sooner, "% paid" and a thin bar; tapping opens Debts). Banners can show more than one at a time.

| ID | Requirement (current) | Priority |
|---|---|---|
| FR-HOME-01 | Home shows, in order: greeting, announcement, sample note, habit banners, evening banner, Safe to spend, Monthly expenditure, Due now, the debt-free card. Cards with nothing to show are hidden. | Must |
| FR-HOME-02 | **Announcement:** when the admin has set one, it shows at the top for every user. | Must |
| FR-HOME-03 | **Habit banners:** on salary day, a banner prompts paying debts and setting aside savings; on the Money Date day, a banner invites the Money Date. | Should |
| FR-HOME-04 | **Evening banner:** after the evening reminder time (7 PM or 8 PM), if no spend was logged today, "Did you spend anything today?" with "Add today's spend" and "Nothing today". | Should |
| FR-HOME-05 | "Nothing today" records a no-spend day, hides the banner, toasts "Okay. No spends today." and stops the evening reminder for today. | Should |
| FR-HOME-06 | **Card bill prompts** (inside Due now): for each card whose statement is out and not yet entered, "{card} statement is out." with Enter bill (BR-CARD-05). | Must |
| FR-HOME-07 | **Open tabs** (inside Due now): shown when any shop tab has money due, with the total and a link to each tab. | Should |
| FR-HOME-08 | **Safe to spend:** today's amount (BR-SPEND-03) and days left in the salary cycle, with the lime Add an expense button; links to Spend. | Must |
| FR-HOME-09 | **Debt-free card:** "You can be debt-free by {Month Year}" from the user's plan, with the duration, strategy and extra, and how much sooner than minimums only; "Not at these payments" (in red) when never. Tapping opens Debts. | Must |
| FR-HOME-10 | **Payoff chart** ("Your plan" vs "Minimum payments only", with the minimums-only end month) — now at the top of **Debts**. | Should |
| FR-HOME-11 | **Stat tiles** — now on **Debts**: Total owed (count of debts); Still due this month (red when anything is overdue; "paid so far"); Money to collect (money lent, number of people); Saved and invested with Net worth (est.) — the last shown only when Investments or Goals is on and there is data; it links to Savings. | Should |
| FR-HOME-12 | Net worth (est.) = value of investments + goals saved now + money to collect − total owed − open shop tab dues (BR-FMT-01 for display). | Should |
| FR-HOME-13 | **Progress card** — now on **Debts**: payments made, amount paid, debts closed, debt-free date, salary-day streak, and Share (makes an image in navy and Urbanist; amounts hidden by default, can be shown). | Could |
| FR-HOME-14 | **Money tools** (Spending, Monthly report, Money rules, Loan payoff, Small expenses, Salary hike, EMI, Prepayment, Money Date, Learn; flagged ones hidden) show **only on the empty Home**; otherwise the tools are under More › Tools and learning. | Should |
| FR-HOME-15 | Each unpaid row in Due now has **Mark paid** (pays the full amount due; "Received" for money lent). **Record payment** (any amount and date) is in the debt detail sheet opened by tapping the row. | Must |
| FR-HOME-16 | **Due now** lists this month's debts overdue first, then upcoming, then paid, by date; each with amount and date ("in n days", "today", "n days late"). With none: "All clear". | Must |
| FR-HOME-17 | Investments and premiums due in the next 15 days (Investments flag on) appear in Due now with Mark paid. | Should |
| FR-HOME-18 | **Monthly summary** table with "Copy summary" (plain text) — now at the bottom of **Debts**. | Could |
| FR-HOME-19 | **Empty state:** with no debts, Home shows "No debts yet" with "Add first debt" and "Load sample data", plus the banners, Safe to spend and the money tools. | Must |

**Acceptance criteria**

- **FR-HOME-09** — *Given* the sample debts and the avalanche strategy with ₹5,000 extra, *when* Home loads, *then* the debt-free card shows a month and year equal to BR-PAY-06 and a "sooner" duration equal to BR-PAY-07.
- **FR-HOME-15** — *Given* an upcoming loan due of ₹3,450 in Due now, *when* the user taps Mark paid, *then* within about 0.2 s the row shows Paid, a toast offers Undo, and tapping Undo within 5 s restores the row.
- **FR-HOME-16** — *Given* one overdue, one upcoming and one paid debt this month, *when* Home loads, *then* Due now lists them in that order, the overdue one marked "n days late" in the late colour.

### 7.5 Debts (DEBT)

**Current Debts screen:** title with a Sort control; sub-tabs (My debts, Plan, Breakdown, Cards — each flagged view hidden when off); the **plan overview** (four stat tiles and the payoff chart, moved from Home); filter chips by type; the list (cards show a usage meter); a "no matching debts" state; the Closed section; the progress card; this month's summary.

| ID | Requirement | Priority |
|---|---|---|
| FR-DEBT-01 | A debt is one of seven types: Loan / EMI, Gold loan, Card, Chitty / Kuri, Pay Later, Money lent, Money borrowed. A **debit card** (26 Dec) is kept in the same list but is never counted as a debt. | Must |
| FR-DEBT-02 | Sub-types: Loan — home, vehicle, personal, education, phone, co-operative, other. Chitty — KSFE, private. Pay Later — Amazon, Flipkart, Simpl, LazyPay, other. | Must |
| FR-DEBT-03 | Fields (\* required): **Loan** sub-type, name\*, lender, balance\*, rate, EMI or tenure (EMI from tenure if blank), due day\*, notes. **Gold** name\*, lender, balance\*, rate, monthly interest (balance × rate ÷ 1200 if blank), renewal date, due day, notes. **Card** name\*, bank, limit\*, balance\*, minimum due, rate, due day\*, statement day, notes. **Chitty** sub-type, name\*, instalment\*, total months\*, months paid, chitty value, prize taken, due day\*, notes. **Pay Later** sub-type, name\*, balance\*, due date\*, notes. **Lent** name\*, amount\*, expected-back date, notes. **Borrowed** name\*, amount\*, rate, due date, notes. | Must |
| FR-DEBT-04 | A **new card** asks only: name\*, bank, limit\*, rate, statement day\*, due day\*, notes. After saving, "Card added…" offers "Add current bill". Editing a card shows all card fields. | Must |
| FR-DEBT-05 | Validation: required fields; no negatives; due and statement day 1–31; rate 0–60%. Errors show next to the field and the first wrong field gets focus. | Must |
| FR-DEBT-06 | Chitty: months paid is capped at total months; balance = (total − paid) × instalment. | Must |
| FR-DEBT-07 | **Card bill:** from the day after the statement day a prompt asks for the bill; the sheet is prefilled with what the card owed plus card spends since; saving sets balance, minimum due and last bill date. | Must |
| FR-DEBT-08 | **Paying:** Mark paid pays the amount due (BR-DEBT-03); Record payment takes any amount and date. Both update the screen at once and offer Undo for 5 s. | Must |
| FR-DEBT-09 | A payment that brings the balance to ₹0.50 or less closes the debt: "Closed. One debt down!". | Must |
| FR-DEBT-10 | **My debts:** filter chips by type, sort by due date / balance / rate, "no matching debts" with "Show all debts", and a Closed section. | Must |
| FR-DEBT-11 | Each debt can be edited, closed, reopened and deleted (delete asks to confirm); its payment history shows in the detail sheet. | Must |
| FR-DEBT-12 | **Payoff plan** (`payoff` flag): Avalanche or Snowball; extra ₹0–₹50,000 in ₹500 steps; debt-free date, total interest, the order debts close, and a comparison of both strategies and minimums only. | Must |
| FR-DEBT-13 | **Breakdown** (`breakdown` flag): totals by type, by lender (top 8), monthly interest cost; rates of 24% or more in red. | Should |
| FR-DEBT-14 | **Cards view** (`cards` flag): total card usage with a 30% marker; per card its level (Good / Caution / High), minimum to pay and interest if only the minimum is paid. | Must |
| FR-DEBT-15 | Money lent shows under "Money to collect" and is not in total owed or the payoff plan. | Must |
| FR-DEBT-16 | Money lent and borrowed can also be created from Split's "Track in Debts" (FR-SPLIT-08). | Should |

**Acceptance criteria**

- **FR-DEBT-04** — *Given* the Add debt form with type Credit card, *when* it opens for a new card, *then* it shows only name, bank, limit, rate, statement day, due day and notes; *when* saved, *then* a toast "Card added…" offers "Add current bill" and the toast fits on a 320 px screen.
- **FR-DEBT-07** — *Given* a card with statement day 10, *when* the user opens Home on the 11th and has not entered this statement's bill, *then* Due now shows "{card} statement is out." and the bill sheet is prefilled with the balance before the statement plus card spends since the last bill.
- **FR-DEBT-12** — *Given* debts in the plan, *when* the user switches Avalanche to Snowball or moves the extra slider, *then* the debt-free date, total interest and close order update immediately and match BR-PAY-*.

### 7.6 Savings (SAV)

Savings is reached from More › Money › Savings (`/savings`), with sub-pages for each switched-on part.

| ID | Requirement | Priority |
|---|---|---|
| FR-SAV-01 | Sub-pages each with a flag: Investments (`invest`), Goals (`goals`), Retirement (`retire`), Compare (`compare`), Budget (`budget`). | Must |
| FR-SAV-02 | 17 investment kinds with a default yearly return the user can change: SIP 12%, Lump sum 12%, Stocks 12%, NPS 10%, PPF 7.1%, EPF 8.25%, Gold 8%, RD 6.5%, FD 7%, Post office 7.5%, SSY 8.2%, Savings account 3%, Term 0%, Health 0%, LIC 0%, Vehicle 0%, ULIP 8%. | Must |
| FR-SAV-03 | NPS, PPF and EPF count toward retirement by default; changeable per investment. | Should |
| FR-SAV-04 | An investment records: kind, name, provider, amount, frequency (monthly, quarterly, half-yearly, yearly, one-time), start date, tenure, current value (optional), return %, sum assured (insurance), "count for retirement", "track dues from". | Must |
| FR-SAV-05 | Investment dues appear on Home (Due now, next 15 days), in reminders and on the calendar, and can be marked paid. | Must |
| FR-SAV-06 | The Investments page shows total invested, estimated value, monthly outflow and life cover (BR-INV-*). | Should |
| FR-SAV-07 | Goals: 20 categories (e.g. emergency fund, education, wedding, house, vehicle, travel, gadget); name, category, target, saved so far, monthly amount, need-by month, optional savings account at 3%. | Should |
| FR-SAV-08 | Each goal shows payments left and, if it would be late, the monthly amount needed by the need-by month (BR-GOAL-*). | Should |
| FR-SAV-09 | Retirement: inputs current age, retirement age, life expectancy, monthly expenses today, inflation, return before and after retirement, yearly step-up, other savings, "use my investments"; outputs corpus needed, current path, gap, flat SIP, step-up SIP, and the age money runs out on the current path. | Should |
| FR-SAV-10 | Compare (NPV): up to 4 options, each with money in and yearly money out; discount rate; "round PV factors to 3 decimals"; outputs NPV, verdict, IRR, payback. | Could |
| FR-SAV-11 | Budget: monthly income; preset (Jars 50/30/0/10/10, Six jars 50/5/0/25/20, Five jars 55/5/10/15/15, India 50/5/20/10/15, Custom); jar amounts; housing, EMI and essentials checks; emergency fund target; freedom number (BR-BUD-*). | Must |
| FR-SAV-12 | A custom split must total exactly 100% or it cannot be saved. | Must |
| FR-SAV-13 | Retirement, Compare and Budget settings are saved per user. | Must |

**Acceptance criteria**

- **FR-SAV-05** — *Given* a monthly SIP due in 3 days and the Investments flag on, *when* Home loads, *then* it appears in Due now with Mark paid; *when* marked paid, *then* it no longer shows as due and the monthly report's Saved includes it.
- **FR-SAV-12** — *Given* the Custom preset with 50/30/10/5/0 (95%), *when* the user saves, *then* saving is refused with a message that the split must total 100%.

### 7.7 Budget, salary jars and funds (BUD)

| ID | Requirement | Priority |
|---|---|---|
| FR-BUD-01 | Income is split into five jars — Needs, Wants, Debt, Goals, Invest — by the preset, in that order. On Spend the Debt, Goals and Invest jars together form the savings side. | Must |
| FR-BUD-02 | The Debt jar is compared with actual monthly minimums excluding the home loan; the difference shows as spare or short. | Should |
| FR-BUD-03 | Up to 12 funds (named pots), each with a name ≤ 40 characters, an amount and a jar (Needs or Wants). | Should |
| FR-BUD-04 | Each fund is a spending category (`fund:<id>`); unspent fund money is held back from safe to spend. | Should |
| FR-BUD-05 | Deleting a fund keeps past spends; they no longer count against a fund. | Should |
| FR-BUD-06 | Budget income starts as annual income ÷ 12; public tools can push an income into it ("Use this income in my budget"). | Should |

### 7.8 Spending (SPEND)

| ID | Requirement | Priority |
|---|---|---|
| FR-SPEND-01 | Logging a spend takes two taps after typing the amount: amount, category, done. Date defaults to today; note optional. | Must |
| FR-SPEND-02 | Categories: **Needs** Rent, Groceries, Petrol, Bills, Health; **Wants** Tea/snacks, Eating out, Shopping, Fun, Other; **Savings** Saved; plus each fund. Category chips have line icons. | Must |
| FR-SPEND-03 | "Paid from" is one dropdown: "Savings / bank", each open card, and a "Shop tabs" group of open tabs; the last choice is remembered on the device (`dft.paidFrom`). | Must |
| FR-SPEND-04 | A card spend is recorded against the card for the next bill prefill and does **not** change the card balance. | Must |
| FR-SPEND-05 | A spend is on a card or on a shop tab, never both. | Must |
| FR-SPEND-06 | Offline, the spend is saved to a per-user outbox with its own id and tagged "Waiting to send"; retried every 30 s and when the app returns to the front; a spend the server already has counts as sent. | Must |
| FR-SPEND-07 | The Spend page shows safe to spend, spent so far by jar (labels in ink with a colour dot), the salary cycle dates, and "Where the money went" by category for the cycle. | Must |
| FR-SPEND-08 | The user sets the salary day (1–31, clamped to the month's last day). | Must |
| FR-SPEND-09 | Spends can be edited and deleted. Edit spend opens from the Spend page's entries list (the chosen month) or an event page; it is the Add form in edit mode with a two-tap Delete spend. It needs the internet (offline note, Save disabled); a spend waiting in the outbox can only be deleted. A tab or card link survives a save that doesn't change Paid from. | Must |
| FR-SPEND-10 | Amount > ₹0 and ≤ ₹1,00,00,00,000 (1e9); note ≤ 120 characters; date between 1 Jan 2000 and tomorrow. | Must |

**Acceptance criteria**

- **FR-SPEND-01** — *Given* the Add expense sheet, *when* the user types 120 and taps Tea/snacks, *then* the spend is saved for today and safe to spend drops by the right amount.
- **FR-SPEND-06** — *Given* the device is offline, *when* the user logs two spends, *then* both show "Waiting to send"; *when* the device is back online, *then* both are sent once, a toast confirms, and no duplicate appears even if a send was retried.

### 7.9 Shop tabs (TAB)

| ID | Requirement | Priority |
|---|---|---|
| FR-TAB-01 | "Open a tab": shop name\* (≤ 60), purpose (≤ 80), clear-by date, first purchase amount and date, category. Opening stays on Spend. | Should |
| FR-TAB-02 | The tab page (`/spend/tabs/:id`) shows Bought, Paid, Due and the history of purchases and payments, newest first. | Should |
| FR-TAB-03 | "Pay the shop": amount (Full and Half quick chips), mode (cash, UPI…), note (≤ 120). | Should |
| FR-TAB-04 | "+ Purchase" adds a spend on this tab; purchases are ordinary spends marked with the tab and count in spending. | Should |
| FR-TAB-05 | Edit changes details; Close asks to confirm if money is due; a closed tab can be reopened. | Should |
| FR-TAB-06 | Delete removes the tab and its payments; its purchases stay as ordinary spends. | Should |
| FR-TAB-07 | At most 30 open tabs per user; a 31st shows the tab-limit message. | Should |
| FR-TAB-08 | A closed tab refuses new purchases (`tab_closed`). | Should |
| FR-TAB-09 | Home's Due now shows open tabs with money due; open tab dues are subtracted from net worth and included in the month-end reminder. | Should |

### 7.10 Split (SPLIT) — flag `split`

| ID | Requirement | Priority |
|---|---|---|
| FR-SPLIT-01 | Create a group with a name (≤ 80) and members. | Should |
| FR-SPLIT-02 | Members are added by name with an optional email or Indian mobile; placeholders until linked; email invites link at sign-up, ignoring letter case. | Should |
| FR-SPLIT-03 | At most 30 invites per hour per inviter. | Must |
| FR-SPLIT-04 | An expense has title (≤ 120), amount, date, who paid, and a mode: equal, exact, percent or shares (BR-SPLIT-*). | Should |
| FR-SPLIT-05 | Members see each other's changes live. | Should |
| FR-SPLIT-06 | The group shows each member's balance and a Settle up list with the fewest payments. | Should |
| FR-SPLIT-07 | Recording a settlement adds a payment between two members and updates balances. | Should |
| FR-SPLIT-08 | "Track in Debts" turns a settle-up line into money lent or borrowed, due in 30 days, with the group name as its note. | Could |
| FR-SPLIT-09 | Only the group owner can delete the group; a member in any expense cannot be removed. Deleting a group with expenses works. | Must |
| FR-SPLIT-10 | "Erase all data" erases Split groups the user owns; groups others own are untouched. | Must |

**Acceptance criteria**

- **FR-SPLIT-06** — *Given* the Munnar group with balances You −₹2,000, Rahul −₹1,800, Anu +₹5,800, Joseph −₹2,000, *when* Settle up opens, *then* it lists exactly three payments, all to Anu, totalling ₹5,800.

### 7.11 Business tracker (BIZ) — flag `business`

| ID | Requirement | Priority |
|---|---|---|
| FR-BIZ-01 | The Business tab lists the user's projects (open first, then closed) with billed, received and profit, and links to Reports. | Should |
| FR-BIZ-02 | A project has name\* (≤ 80), description (≤ 500), start date, end date, split rule and partners. | Should |
| FR-BIZ-03 | Split rules: **Equal**; **By %**; **Fixed fee + rest** (fees first, then the rest equally or by %). Percentages must total 100% where used. | Should |
| FR-BIZ-04 | A partner has name, share %, fixed fee, optional email or mobile for an invite. Every form box has a visible label and a real example placeholder. | Should |
| FR-BIZ-05 | Email invites link at sign-up or at once if the account exists (any letter case). **Mobile invites link only an account that already has that number.** 30 invites per hour per inviter. | Must |
| FR-BIZ-06 | Only the project owner edits the project, partners and shares; closes, reopens or deletes the project; deletes invoices. | Must |
| FR-BIZ-07 | Any partner can "Copy project": a new project of their own with the same partners, products and business details, no money records. Toast "Copied. This is your new project." | Could |
| FR-BIZ-08 | A closed project refuses every change (`project_closed`) until reopened. | Must |
| FR-BIZ-09 | Six tabs: Overview, Expenses, Products, Orders, Settle up, Settings. | Should |
| FR-BIZ-10 | Overview: billed, received, pending, expenses, profit, projected profit, bills to pay, cash profit, and the activity log. | Should |
| FR-BIZ-11 | A bill: title\*, amount\*, date, category (materials, packing, printing, delivery, marketing, other), supplier, Paid? (Paid in full / Part paid / Not paid yet), pay-by date, who paid, mode, "personal", optional receipt. | Should |
| FR-BIZ-12 | A personal bill is not a business expense; the form says a personal bill should be paid in full (not enforced, GAP-06). | Could |
| FR-BIZ-13 | Receipt: photo or PDF ≤ 2 MB (JPEG, PNG, WebP, PDF); phone photos shrunk before upload; stored privately; opened by a link valid 5 minutes. | Should |
| FR-BIZ-14 | A Pay sheet records a payment on a part-paid or unpaid bill. Editing a fully paid single-payment bill moves that payment; a bill with several payments cannot go below what is paid. | Should |
| FR-BIZ-15 | Expenses list: chips All / To pay / Paid; tags part paid, overdue, personal. | Should |
| FR-BIZ-16 | Unpaid bills with a pay-by date trigger business bill reminders (the day before setting and on the day). | Should |
| FR-BIZ-17 | A product: name\*, specification (≤ 300), rate, cost; the list shows margin % (BR-BIZ-08). | Should |
| FR-BIZ-18 | An order: customer name, phone, address, email (suggestions from earlier customers in the project), lines (product or free text, qty, rate; ≤ 100 lines), discount, delivery charge, status (To make / Ready / Delivered / Cancelled), delivery date, notes. | Should |
| FR-BIZ-19 | An order and its lines are saved together in one server step (`bpt_save_order`); a half-saved order never exists. | Must |
| FR-BIZ-20 | Orders with a delivery date that are not delivered or cancelled appear on the Calendar. | Could |
| FR-BIZ-21 | "Record payment" adds a customer payment (amount, date, mode, who collected). | Should |
| FR-BIZ-22 | "Remind on WhatsApp" opens WhatsApp to the customer with "Hi {name}, a gentle reminder: {amount} is due for your order from {business}. UPI: {UPI id}. Thank you!" | Could |
| FR-BIZ-23 | From an order the user can make an Invoice or a Receipt. | Should |
| FR-BIZ-24 | The builder: logo; business name, address, phone, email (shared by all the project's documents); bank details; UPI QR; show/hide number; title; dates; bill-to; items; tax %; discount; delivery; advance; signature; stamp; notes. | Should |
| FR-BIZ-25 | Logo, signature, stamp and QR images are stored in the document, each ≤ 150 KB and ≤ 600 px. | Should |
| FR-BIZ-26 | The PDF is drawn in the browser as JPEG pages; the share menu offers Share…, WhatsApp and Save PDF; the PDF is made when the menu opens so sharing works on iPhone. English only. | Should |
| FR-BIZ-27 | Numbers INV-YYYY-NNN and RCPT-YYYY-NNN (YYYY = project start year); auto-numbering skips hand-typed numbers; reusing a number shows `number_taken`. | Should |
| FR-BIZ-28 | "Make a new version" creates a new document with the same number and marks the old one replaced. Saved documents never change and never include product costs. | Must |
| FR-BIZ-29 | Settle up shows lines like "Riya pays Anu ₹10,900" (BR-BIZ-*), each with "Record this payout". | Should |
| FR-BIZ-30 | "Add my profit to my income" adds, updates or removes the user's profit share as "Other income" in the Monthly report. | Could |
| FR-BIZ-31 | Every change is written to the activity log (200 newest kept per project). A dot shows on More › Business and the project list when there is unseen activity; opening the project marks it seen. | Could |
| FR-BIZ-32 | When a partner records a bill payment or a customer payment, the other linked partners get a bell entry (and push if on). | Could |
| FR-BIZ-33 | Reports (`/business/reports`): This month, Last month, This quarter, Calendar year, FY Apr–Mar (default), Custom. | Could |
| FR-BIZ-34 | Reports has a partner picker (one or more people, matched across projects by BR-BIZ-11); projects without them are hidden and counted ("(n other projects hidden)"). | Could |
| FR-BIZ-35 | Reports shows totals (billed, received, expenses, profit, to pay, and the chosen people's share) and one row per project (dates, status active/settled, partners). | Could |
| FR-BIZ-36 | Reports saves as a PDF statement or a CSV with a byte-order mark, named `business-report-<period>-<who>.csv`. | Could |
| FR-BIZ-37 | With no matching projects: "No projects for {names} in {period}" with "Show all partners". | Could |

**Acceptance criteria**

- **FR-BIZ-05** — *Given* a partner invited by mobile 98470 12345 and no account with that number, *when* someone signs up with that number, *then* they are **not** linked to the project (phones are not verified); *given* an account that already has the number, *when* the invite is saved, *then* it links at once.
- **FR-BIZ-08** — *Given* a closed project, *when* any partner tries to add a bill, order, payment or payout, *then* the server refuses with `project_closed` and the screens are read-only.
- **FR-BIZ-19** — *Given* an order being edited with 3 lines, *when* the save fails half-way, *then* the order still has its old lines exactly; no line is lost or doubled.
- **FR-BIZ-28** — *Given* a saved invoice, *when* product costs change or the order changes, *then* the saved document shows exactly what it showed when saved, and its data never contains a cost field.
- **FR-BIZ-29** — *Given* the v1 example in BR-BIZ-09, *when* Settle up opens, *then* it shows "Riya pays Anu ₹10,900".

### 7.12 Monthly report (REP)

| ID | Requirement | Priority |
|---|---|---|
| FR-REP-01 | Pick any of the last 12 months (month arrows). | Should |
| FR-REP-02 | Shows Income (budget income + other income), Spent (Needs + Wants), Saved (Savings-jar spends + investment dues paid), Debt payments (not card payments, not money lent), Left over (BR-REP-01). | Should |
| FR-REP-03 | Shows spending by category, by "Paid from", and what is owed today. | Should |
| FR-REP-04 | CSV download (formula-safe, BR-FMT-04) and Print. | Should |

### 7.13 Reminders, push and the bell inbox (REM)

| ID | Requirement | Priority |
|---|---|---|
| FR-REM-01 | Reminders page: push on/off; days before a due date (0–3); send time; goal reminder on the 1st; payday; morning safe to spend; Money Date and its day (1–28, default 28); evening spend check (7 PM or 8 PM); month-end summary; business bill reminders; "Send test notification"; ".ics calendar export"; an iPhone hint (install first); a panel on unblocking notifications. | Must |
| FR-REM-01a | New-user defaults: push off, 1 day before, 08:00, Asia/Kolkata, goal off, payday on, morning off, Money Date on (28), evening on (20:00), month-end on, business bills on. The phone's time zone is saved when the app opens. | Must |
| FR-REM-02 | Turning push on asks the browser and saves the subscription; only Google (FCM), Mozilla, Apple and Microsoft push services are accepted. | Must |
| FR-REM-03 | `send-reminders` runs every 30 minutes, started by a database schedule with a shared secret checked in constant time. | Must |
| FR-REM-04 | It serves users whose send time falls in the current 30-minute window in their time zone (default Asia/Kolkata), 10 users at a time, paging through every table. | Must |
| FR-REM-05 | Every reminder writes a bell entry; push is sent only if the user has push on. A reminder counts as sent even if the push fails. | Must |
| FR-REM-06 | The same reminder is never sent twice (send log). | Must |
| FR-REM-07 | Bell entries older than 60 days are deleted; subscriptions reported gone (404/410) are deleted. | Must |
| FR-REM-08 | Kinds and when they fire — table below. | Must |
| FR-REM-09 | Example text: "Activa scooter loan · ₹3,450 due tomorrow". Texts are in the user's language. | Must |
| FR-REM-10 | The bell shows the unread count, refreshed every 60 s. | Must |
| FR-REM-11 | `/notifications` shows up to 50 entries; tapping one opens its screen and marks it read; "Mark all read"; "Kept for 60 days". | Must |
| FR-REM-12 | The test notification sends one push to the user's devices at once. | Should |
| FR-REM-13 | ".ics export" downloads a calendar file of debt and investment dues (BR-FMT-05). | Should |

| Kind | When it fires (code) | Opens |
|---|---|---|
| due | On the "days before" day and on the due day (debts except money lent) | Debts |
| overdue | The first day after the due date, if unpaid | Debts |
| rent or bill | 2 days before, on the day, then every day until marked paid (26 Dec); a project's bill reminds every linked partner while the project is open | Rent & bills, or the project's Expenses |
| renewal | Gold loans: 30, 15, 7 and 0 days before the renewal date (each logged separately) | Debts |
| statement | Cards: the day after the statement date, if the bill is not entered | Debts › Cards |
| invest | On the "days before" day and the due day of an unpaid investment or premium due | Savings › Investments |
| goal | On the 1st of the month for active goals with a monthly amount (if on) | Savings › Goals |
| payday | On salary day (if on) | Spend |
| money_date | On the Money Date day (if on) | Money Date |
| morning | Each morning with today's safe to spend (if on) | Spend |
| evening | At 7 or 8 PM; skipped if a spend was logged today or "Nothing today" was tapped | Add today's spend |
| month_end | 2 days before month end and on the last day: open tab dues + unpaid business bills + unpaid debt dues; not sent if all are zero | Spend tabs, Business or Debts |
| biz_bill | On the "days before" day and on the pay-by day of an unpaid business bill (logged separately so both go) | Project › Expenses, To pay |

**Acceptance criteria**

- **FR-REM-05/06** — *Given* a user with push off and a loan due tomorrow with "1 day before", *when* the schedule runs in their send window, *then* exactly one bell entry "… due tomorrow" is written and no push is sent; *when* the schedule runs again that day, *then* no second entry is written.
- **FR-REM-08 (evening)** — *Given* evening on at 20:00, *when* the user taps "Nothing today" at 18:00, *then* no evening reminder is sent that day.

### 7.14 Calendar (CAL) — flag `calendar`

| ID | Requirement | Priority |
|---|---|---|
| FR-CAL-01 | A month grid starting Monday, with previous and next month. | Should |
| FR-CAL-02 | Marks debt due days (with paid state), lump-sum due dates, gold renewal dates, investment due dates (paid or before "track from" shown as paid) and business deliveries not yet delivered or cancelled. | Should |
| FR-CAL-03 | Tapping a day lists what is due that day with links (investment rows link to Savings). | Should |

### 7.15 Tools and calculators (TOOL)

| ID | Requirement | Priority |
|---|---|---|
| FR-TOOL-01 | Public tools at `/tools` work without an account; nothing typed is saved or sent. | Must |
| FR-TOOL-02 | **Money rules** `/tools/rules?income=&exp=`: income split by the rules (salary jars), emergency fund months. | Must |
| FR-TOOL-03 | **Loan payoff** `/tools/loan?bal=&rate=&emi=&extra=&lump=`: effect of extra each month and a one-off lump; defaults ₹48,600, 11%, EMI ₹1,809, extra ₹3,500, lump ₹10,000. | Must |
| FR-TOOL-04 | **Small expenses** `/tools/small?amt=&times=&every=day\|week\|month`: cost per month, year and over years. | Should |
| FR-TOOL-05 | **Salary hike** `/tools/hike?old=&new=&share=&save=`: how much of a raise to save and what it grows to. | Should |
| FR-TOOL-06 | Link values prefill the tool; non-numbers are ignored and the default used. | Must |
| FR-TOOL-07 | Signed-in users see "Use this income in my budget" on tools that take an income. | Should |
| FR-TOOL-08 | **EMI calculator** (`/emi`, flag `emi`, More › Tools and learning): amount, rate, tenure → EMI, total interest, total paid, schedule. | Should |
| FR-TOOL-09 | **Prepayment calculator** (`/prepay`, flag `prepay`, More › Tools and learning): loan details, a prepayment, "reduce tenure" or "reduce EMI" → new EMI or months, interest saved. | Should |
| FR-TOOL-10 | Other calculators in the app: Payoff plan (Debts), Retirement, Compare/NPV, Budget, Goals (Savings), Cards view. | Should |

**Acceptance criteria**

- **FR-TOOL-03/06** — *Given* a signed-out visitor, *when* they open `#/tools/loan?bal=48600&rate=11&emi=1809&extra=3500&lump=10000`, *then* the boxes are filled with those numbers and the results match BR-LOAN-04; *when* a value is "abc", *then* the default is used.

### 7.16 Learn and quiz (LEARN)

| ID | Requirement | Priority |
|---|---|---|
| FR-LEARN-01 | `/learn/basics`: 10 money rules. | Should |
| FR-LEARN-02 | `/learn/safety`: 6 money-safety items (scams, OTP sharing, loan apps…). | Should |
| FR-LEARN-03 | `/learn/quiz`: 10 questions, 60-second timer, score, share. | Should |
| FR-LEARN-04 | Learn works signed out and signed in. | Must |

### 7.17 Help (HELP)

| ID | Requirement | Priority |
|---|---|---|
| FR-HELP-01 | Help has Getting started (5 steps plus "Replay the tour"), Guides and FAQ. | Must |
| FR-HELP-02 | 25 guides: home, debts, cards, plan, breakdown, spend, tabs, investments, goals, retirement, budget, compare, split, business, bills, bizreports, calendar, report, moneydate, reminders, notifications, data, tools, emi, profile. Guides for switched-off features are hidden. The Home and Debts guides describe the new Home (unit-tested). | Must |
| FR-HELP-03 | 26 FAQ entries; search forgives one typo and always offers links when nothing matches. | Should |
| FR-HELP-04 | The header **?** opens the guide for the current screen. | Must |

### 7.18 Settings, Your data, export and erase (DATA)

| ID | Requirement | Priority |
|---|---|---|
| FR-DATA-01 | Language and currency change from More › Settings and from Profile; the change applies at once and is saved to the profile. | Must |
| FR-DATA-02 | Currencies: INR, AED, SAR, QAR, KWD, OMR, BHD, USD, GBP, EUR; only symbol and number format change. | Should |
| FR-DATA-03 | Your data: Download backup, Copy backup, Restore from file, Load sample data, Erase all data. Clear samples is on the Home sample note, the debts list and the tour end. | Must |
| FR-DATA-04 | The backup is the full JSON export (version 2): debts, debt payments, investments, investment payments, goals, spends, events, shop tabs, tab payments, incomes, notifications, settings, plus the user's Split groups and Business projects as a record. | Must |
| FR-DATA-05 | Restore reads a backup file (version 1 or 2) and replaces the personal data the file has (not Split or Business), all or nothing. | Must |
| FR-DATA-06 | Erase all data needs two taps; it deletes all the user's personal data, including spends and events. Shared Split groups and Business projects stay viewable to others but locked (no edits or additions). | Must |
| FR-DATA-07 | Clear samples deletes only sample rows (FR-ONB-14). | Must |
| FR-DATA-08 | Delete my account (More) removes everything (FR-AUTH-30–32). | Must |

### 7.19 Money Date (MD)

| ID | Requirement | Priority |
|---|---|---|
| FR-MD-01 | `/money-date` — "15 minutes once a month" — six steps with an Open link each: (1) mark this month's EMIs and bills paid, (2) update loan balances and card bills, (3) see where the money went, (4) check jars against spending, (5) update savings, emergency fund and investments, (6) set next month's extra payment. "{n} of 6 done"; earlier months listed (12 kept). | Should |
| FR-MD-02 | All 6 ticked shows "Money Date done for this month. Well done!" and records the month; "Set a Money Date reminder" links to Reminders (day 1–28). | Should |

### 7.20 Admin app (ADM)

| ID | Requirement (current) | Priority |
|---|---|---|
| FR-ADM-01 | A separate site at `/admin/`, never linked from the user app except the admin-only More row; only admins can use it; others are signed out with a message. | Must |
| FR-ADM-02 | Every admin action goes through the `admin-user-action` Edge Function, which checks the caller is an admin; reads use admin-only database functions. The browser never holds a service key. | Must |
| FR-ADM-03 | **Dashboard:** Users, Active in 7 days, New this month, Debt tracked, Invested, Average debt per user; charts Sign-ins (last 14 days), New users by month, Most used features, Debt by type, Users by age, Users by monthly income; and "Users who may need help" (EMIs above 40% of income, or payments overdue). | Should |
| FR-ADM-04 | **Users:** pages of 20, search by name, email or mobile (waits briefly while typing), filters All / Admins / Active 7 days / Disabled / Demo, and "Copy as CSV" (up to 5,000 rows). | Should |
| FR-ADM-05 | **User detail:** read-only profile and money data (monthly EMIs, invested, goals saved, Split groups, activity, sign-ins, features used); each view is audited. | Must |
| FR-ADM-06 | Actions: send password reset; temporary password (shown once; signs out everywhere; forces a change); set role; disable; enable; delete. Each audited. | Must |
| FR-ADM-07 | Removing or demoting the last admin is refused (409). | Must |
| FR-ADM-08 | "Add 12 demo users" / "Remove demo users" only where `ALLOW_DEMO` is set (staging); demo users fill the charts and cannot sign in. | Could |
| FR-ADM-09 | **Feature controls:** switches grouped Sign-in (registration, otp), Debts (payoff, breakdown, cards), Savings (invest, goals, retire, compare, budget), Other (split, business, calendar, emi, prepay, currency). | Must |
| FR-ADM-10 | **Announcement:** up to 240 characters on every user's Home; empty hides it. | Must |
| FR-ADM-11 | Flag and announcement changes reach open user apps live. | Must |
| FR-ADM-12 | Admin forgot-password works like the user app's. | Must |

**Acceptance criteria**

- **FR-ADM-05** — *Given* an admin opens a user's detail, *when* the page loads, *then* an audit row records which admin viewed which user and when, and no field on the page can be edited.
- **FR-ADM-07** — *Given* only one admin exists, *when* that admin tries to demote or delete themselves, *then* the action is refused with "last admin".

### 7.21 Malayalam and English (I18N)

| ID | Requirement | Priority |
|---|---|---|
| FR-I18N-01 | All user-facing text has English and Malayalam versions (about 2,030 keys each). | Must |
| FR-I18N-02 | The language switch (More › Settings › Language, and Profile) changes the whole app at once and is saved to the profile. | Must |
| FR-I18N-03 | Malayalam uses Noto Sans / Noto Serif Malayalam, loaded only when first needed and then cached. | Must |
| FR-I18N-04 | Every screen fits without clipping in Malayalam at 320, 360 and 1280 px. | Must |
| FR-I18N-05 | The build fails if any key is missing in either language or a `{placeholder}` differs. | Must |
| FR-I18N-06 | Reminders and notifications are in the user's language. | Must |
| FR-I18N-07 | Invoices and receipts are English only. | Must |

### 7.22 Feature flags (FLAG)

| ID | Requirement | Priority |
|---|---|---|
| FR-FLAG-01 | Exactly 16 flags (`FEATURE_KEYS`): registration, otp, payoff, breakdown, cards, invest, goals, retire, compare, budget, split, business, calendar, emi, prepay, currency. All default to on. | Must |
| FR-FLAG-02 | A flag off hides its tabs, More rows, routes, guides, **+** items and Home shortcuts for everyone. | Must |
| FR-FLAG-03 | Turning a flag off never deletes data; on again shows it again. | Must |
| FR-FLAG-04 | Flags live in `app_config`, readable by everyone, changeable only by admins. | Must |

### 7.23 Static pages (PAGE)

| ID | Requirement | Priority |
|---|---|---|
| FR-PAGE-01 | `/privacy` and `/terms` are readable signed out and signed in (today placeholders; real text is an open item). | Must |
| FR-PAGE-02 | Sign-up links to both. | Must |

### 7.24 Look and feel: F · Midnight Minimal (UX)

| ID | Requirement (as built) | Priority |
|---|---|---|
| FR-UX-01 | Dark background navy #0A1233; light background #F5F6FA; light or dark follows the phone. | Should |
| FR-UX-02 | One accent, lime #C6F24E with navy text, for the one main action on a screen; selected chips and tiles are navy (ink), not lime. | Should |
| FR-UX-03 | Red only for late; warnings use amber. | Should |
| FR-UX-04 | Font Urbanist (Malayalam keeps Noto Sans Malayalam); line icons in soft rounded tiles; no emoji. | Should |
| FR-UX-05 | Labelled tab bar Home / Spend / Debts / Business / Split / More (Split added 22 Dec); everything else under More. | Must |
| FR-UX-06 | Home shows four blocks: safe to spend, monthly expenditure, what is due now, the debt-free date (plus banners). | Must |
| FR-UX-07 | Add an expense is the lime button on Home and the first **+** item (one tap from **+** when offline). The keypad from the drawings was not built. | Should |
| FR-UX-08 | Money in ₹ Indian format with tabular digits. | Must |
| FR-UX-09 | No feature removed; all tests green; both languages fit at 320/360/1280 px; accessibility kept. | Must |

### 7.25 Events (EV)

Added 22 Dec 2026. The addendum ids FR-CAUSE-01…07 and BR-CAUSE-01…03 became FR-EV-01…07 and BR-EV-01…03 (Cause was renamed Event by the owner).

| ID | Requirement | Priority |
|---|---|---|
| FR-EV-01 | An event has a name\* (1–60), a type (Travel, Medical, Wedding, Festival, Home repair, Education, Others; none picked at first, one required), a start date\* (default today), an optional end date (not before the start), an optional budget (0 to 1,000,000,000), optional notes (≤ 300), and is open or closed. Personal: never shared with Split or Business. At most 50 open events (`event_limit`). | Must |
| FR-EV-02 | Add an expense has **Event (optional)**: None, the open events, "+ New event…" (the new event comes back picked). From an event page that event is picked. The pick stays for the next spend in the same sheet only. The toast names the event. Edit spend can add, change or clear it. | Must |
| FR-EV-03 | A spend in an event still counts once in the month, the jars, Safe to spend today, card bills, shop tabs and the monthly report. | Must |
| FR-EV-04 | Spend › **Events** (under Shop tabs): a card per open event with total, dates, and with a budget a bar (good under 85%, caution from 85%, high over 100%) and "₹x left" or "₹x over". Closed events fold under "1 closed event". More › Events opens it. | Must |
| FR-EV-05 | Event page `/spend/events/:id`: Spent, Budget, Left or Over (no budget or 0: Spent and Spends only, no bar); By category; Paid from; every spend newest first, whatever the date. A deleted or foreign event shows the not-found state. | Must |
| FR-EV-06 | **+ Add spend** (hidden when closed), Edit, Close / Reopen, **PDF** and **CSV** (English only). | Must |
| FR-EV-07 | A closed event takes no new links (`event_closed`). Deleting an event (two taps) keeps its spends. | Must |
| FR-EV-08 | Event dates are information only. Events are in backup, restore and erase. No sample event in the demo. | Should |

**Acceptance criteria**

- **FR-EV-03** — *Given* a ₹850 spend in "Goa trip", *when* the user opens Spend and Home, *then* the month's spent, the jar and Safe to spend today include ₹850 once.
- **FR-EV-05** — *Given* an event with no budget, *when* the user opens its page, *then* it shows Spent and Spends and no bar; *given* an id that was deleted, *then* it shows the not-found state.
- **FR-EV-07** — *Given* an event with 3 spends, *when* the user deletes it, *then* the 3 spends are still in the month with no event.

---
## 8. Business rules and calculations

All rules live in `packages/core` as pure functions with unit tests; the Edge Functions use a generated copy (`supabase/functions/_shared/core`). The worked examples below were checked against the code. "Today" is 21 Dec 2026 unless stated.

### 8.1 Sign-in rules (AUTH)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-AUTH-01 | **Password strength.** Checks: (a) ≥ 8 characters, (b) upper and lower case, (c) a digit, (d) a symbol. Score = checks met, +1 if ≥ 12 characters, capped at 4. If shorter than 8 or on the common list, score ≤ 1. Labels 0 Too weak, 1 Weak, 2 Fair, 3 Good, 4 Strong. Minimum accepted: 3. | "Kerala@2026": a, b, c, d met → 4 Strong, accepted. "Abcdefgh": a, b → 2 Fair, refused. "Kerala2026": a, b, c → 3 Good, accepted. |
| BR-AUTH-02 | **Common passwords** always score ≤ 1 (case ignored): password, 12345678, 123456789, qwerty123, iloveyou, admin123, welcome1, password1, 11111111, abc12345, india123, kerala123. | "Kerala123" → matches "kerala123" → at most Weak, refused. |
| BR-AUTH-03 | **Defaults at account creation.** Budget income = round(annual income ÷ 12); preset Salary jars; custom split 50/5/20/10/15; real return 5%; withdrawal rate 4%. Retirement: age from DOB; retirement age = max(60, age); life expectancy = max(85, age + 1); expenses ₹45,000; inflation 6%; return before 10%, after 7%; step-up 10%; other savings ₹0; use investments on. Compare: discount 10%, rounding on. Reminders as FR-REM-01a. | Income ₹6,00,000 → budget ₹50,000 a month. Age 32 → retire at 60, plan to 85. Age 63 → retire at 63, plan to 85. |
| BR-AUTH-04 | **Mobile number.** Remove non-digits; drop a leading 91 when 12 digits, a leading 0 when 11 digits; result must match `^[6-9]\d{9}$`. | "+91 98470 12345" → 9847012345 ✔. "098470 12345" → 9847012345 ✔. "5847012345" ✘ (starts with 5). |
| BR-AUTH-05 | **Age** = full years from date of birth to today; must be 13–110. | Born 15 Jan 1994 → 32 on 21 Dec 2026 ✔. Born 1 Jan 2014 → 12 ✘. |

### 8.2 Dates and debts (DATE, DEBT)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-DATE-01 | All dates are the user's local calendar dates; no time-zone shift (never `toISOString()` for calendar dates). | A payment marked at 11:30 PM IST on 31 Dec is dated 31 Dec, not 1 Jan. |
| BR-DATE-02 | **Due date in a month** = due day, clamped to the month's last day. | Due day 31 in February 2027 → 28 Feb 2027; in April → 30 Apr. |
| BR-DEBT-01 | **Active** = not closed and balance > ₹0.50. | Balance ₹0.40 → not active (not in totals, plan or dues). |
| BR-DEBT-02 | **Monthly rate** = yearly rate ÷ 1200; 0 for chitty, Pay Later and money lent. | 12% → 0.01. Card at 42% → 0.035. Chitty at any rate → 0. |
| BR-DEBT-03 | **Amount due this month:** Loan = min(EMI, balance); Gold = monthly interest; Chitty = instalment; Card, Pay Later, Borrowed, Lent = full balance (card minimum shown separately, BR-CARD-02). | Loan EMI ₹3,450, balance ₹2,000 → ₹2,000. Gold ₹1,00,000 at 9% (monthly interest ₹750) → ₹750. Chitty instalment ₹5,000 → ₹5,000. Simpl ₹3,000 → ₹3,000. |
| BR-DEBT-04 | **Due status.** Monthly types: a payment dated in the due date's month → Paid (next due shown); else today after the due date → Overdue; else Upcoming. Lump types (Pay Later, Money lent, Money borrowed) use their due date: after it → Overdue, else Upcoming. A gold loan's monthly due uses its due day; its renewal date is handled by BR-PAY-02, the renewal reminders and the calendar. | Due day 5, today 21 Dec, no December payment → Overdue, 16 days late. Same with a payment on 3 Dec → Paid, next due 5 Jan 2027. Pay Later due 10 Jan 2027 → Upcoming, in 20 days. |
| BR-DEBT-05 | **Applying a payment.** Loan: interest = balance × monthly rate; balance −= (payment − interest). Gold: same with the stored monthly interest. Chitty: months paid += max(1, round(payment ÷ instalment)), capped at total; balance = (total − paid) × instalment. Others: balance −= payment. Balance never below 0. | Loan ₹1,00,000 at 12%, payment ₹8,885 → interest ₹1,000, balance ₹92,115. Chitty ₹5,000 × 20 months, 8 paid, payment ₹10,000 → 10 paid, balance ₹50,000. |
| BR-DEBT-06 | Balance ≤ ₹0.50 after a payment → set to ₹0 and the debt is closed. | Balance ₹3,000.40, payment ₹3,000 → ₹0.40 → ₹0, closed: "Closed. One debt down!" |
| BR-DEBT-07 | **Undo** within 5 s deletes the payment and restores balance, months paid and open/closed state. | The payment above undone → balance ₹3,000.40, debt open again. |

### 8.3 Loans, EMI and prepayment (LOAN)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-LOAN-01 | **EMI** = P × r × (1 + r)^n ÷ ((1 + r)^n − 1); r = monthly rate, n = months; if r = 0, P ÷ n. | ₹1,00,000 at 12% for 12 months: r = 0.01, (1.01)^12 = 1.126825 → ₹8,885. ₹60,000 at 0% for 12 → ₹5,000. |
| BR-LOAN-02 | **Schedule:** each month interest = balance × r, principal = EMI − interest. At most 1,200 months. If the payment does not exceed the month's interest, the loan is never paid off. | ₹50,000 at 24% (r = 0.02) with EMI ₹900: first interest ₹1,000 ≥ ₹900 → "never". |
| BR-LOAN-03 | **Prepayment.** Keep EMI ("reduce tenure"): balance − prepayment, same EMI, fewer months. Keep months ("reduce EMI"): balance − prepayment, same months, EMI recalculated. Interest saved = old total interest − new total interest. | ₹48,600 at 11%, EMI ₹1,809 → 31 months, interest ₹7,449. Prepay ₹10,000, reduce tenure → 24 months (7 fewer), interest saved ₹2,898. Reduce EMI → new EMI ₹1,436, interest saved ₹1,530. |
| BR-LOAN-04 | **Public loan tool defaults:** ₹48,600 at 11%, EMI ₹1,809, extra ₹3,500 a month, one-off ₹10,000. | As it is: 31 months, free by Jun 2029, interest ₹7,449. With ₹3,500 extra (₹5,309 a month): 10 months, interest ₹2,399 → 21 months and ₹5,050 saved. With ₹10,000 one-off: 24 months → 7 months and ₹2,898 saved. |

### 8.4 Payoff simulation (PAY)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-PAY-01 | Money lent is left out. At most 600 months. | Money lent to Anil ₹15,000 is not in the plan. |
| BR-PAY-02 | **Lump month** (month index when paid in full): gold = months to renewal (12 if none); Pay Later = months to due date (0 if none); Borrowed = months to due date (12 if none). | Today Dec 2026, Simpl due 10 Jan 2027 → month 1. Gold loan without a renewal date → month 12. |
| BR-PAY-03 | **Each month:** (1) add interest to every balance; (2) pay each minimum — loan EMI, gold monthly interest, card max(₹200, 5% of balance), chitty instalment; (3) pay lump debts in full in their lump month; (4) put the pool (extra + minimums of debts already closed) on debts in strategy order. | Card ₹40,000 at 42%: month 1 interest ₹1,400 → ₹41,400; minimum max(200, 2,070) = ₹2,070. |
| BR-PAY-04 | **Avalanche:** highest rate first; equal rates → smaller balance first. **Snowball:** smallest balance first. | Card 42% before scooter loan 12% (avalanche). Simpl ₹3,000 before card ₹40,000 (snowball). |
| BR-PAY-05 | **Base minimum** (frees into the pool when a debt closes): card = max(stated minimum, ₹200, 5% of balance); gold = balance × rate ÷ 1200; loan EMI; chitty instalment; others 0. | Card ₹40,000 with stated ₹2,000 → ₹2,000. Gold ₹1,00,000 at 9% → ₹750. |
| BR-PAY-06 | **Debt-free month** = this month + (months − 1). | Started Dec 2026, 30 months → May 2029. |
| BR-PAY-07 | **Minimums-only baseline** = same simulation, no extra, no pool. Sooner = baseline months − plan months. Either over 600 months → "Not at these payments". | Scooter loan ₹60,000 at 12% (EMI ₹3,000), HDFC card ₹40,000 at 42% (stated min ₹2,000), Simpl ₹3,000 due 10 Jan 2027, extra ₹5,000. **Avalanche:** 12 months → **Nov 2027**, interest ₹10,848. **Snowball:** 13 months → Dec 2027, interest ₹11,669. **Minimums only:** 172 months (14 yrs 4 mo), interest ₹85,480. Avalanche is 160 months (13 yrs 4 mo) sooner and saves ₹74,632. |

### 8.5 Credit cards (CARD)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-CARD-01 | **Usage** = balance ÷ limit. ≤ 30% Good; ≤ 70% Caution; above High. | ₹48,200 on ₹1,50,000 = 32% → Caution. |
| BR-CARD-02 | **Minimum to pay** = min(bill, max(stated minimum, ₹200, 5% of bill)). | Bill ₹48,200, stated ₹2,000 → 5% = ₹2,410 → ₹2,410. Bill ₹150 → ₹150. |
| BR-CARD-03 | **Interest if only the minimum is paid** (one month) = (bill − minimum) × APR ÷ 1200. | (₹48,200 − ₹2,410) × 42 ÷ 1200 = ₹1,603. |
| BR-CARD-04 | **Total usage** = Σ balances ÷ Σ limits of open cards; marker at 30%. | ₹48,200/₹1,50,000 and ₹12,000/₹50,000 → ₹60,200 ÷ ₹2,00,000 = 30.1% → Caution. |
| BR-CARD-05 | **Bill due prompt:** take the latest statement date on or before yesterday; prompt unless the last bill entered is on or after it, or the card was added after it. | Statement day 10. On 11 Dec → statement 10 Dec, prompt shows. On 10 Dec → statement 10 Nov; prompt only if November's bill was never entered. Card added 15 Dec → no prompt until 11 Jan. |
| BR-CARD-06 | **Bill prefill** = card balance before the statement + spends logged on the card from the day after the previous statement. | Balance ₹12,000; card spends ₹1,200 + ₹2,250 logged → prefill ₹15,450. |

### 8.6 Investments (INV)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-INV-01 | **Months between payments:** monthly 1, quarterly 3, half-yearly 6, yearly 12, one-time 0. | — |
| BR-INV-02 | **Number of payments:** one-time 1; no tenure = ongoing; else max(1, floor(tenure months ÷ months between)). | RD for 5 years, quarterly → 20 payments. |
| BR-INV-03 | **Estimated value** = Σ over payments made of payment × (1 + yearly return)^(years since that payment). With a current value entered: current value grown from today plus later payments grown. | SIP ₹5,000 monthly from 5 Jan 2026 at 12% → 12 payments by 21 Dec 2026 → about ₹63,549. |
| BR-INV-04 | Term, health, LIC and vehicle insurance have no growth value; ULIP grows. | LIC premium ₹12,000 → adds ₹0 to value. |
| BR-INV-05 | **Monthly outflow** = amount × payments per year ÷ 12. | ₹12,000 yearly premium → ₹1,000 a month. |
| BR-INV-06 | **Life cover** = sum assured of term, LIC and ULIP. | Term ₹1,00,00,000 + LIC ₹5,00,000 → ₹1.05 Cr. |
| BR-INV-07 | Dues count only from "track dues from", so payments before using the app are not overdue. | SIP since 2020 added in Dec 2026 → no overdue dues before Dec 2026. |

### 8.7 Goals (GOAL)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-GOAL-01 | **Payments left** = ceil((target − saved) ÷ monthly). | ₹25,000 at ₹3,000 a month → 9 payments. |
| BR-GOAL-02 | **Savings-account option:** every third month (index m with m mod 3 = 2) add principal × 3% ÷ 4. | ₹30,000 saved + ₹3,000 a month: after the third deposit, principal ₹39,000 → interest ₹292.50. |
| BR-GOAL-03 | **Monthly amount needed** by the need-by month: 40-step halving search, rounded **up** to the next ₹10. | ₹3,00,000 from Dec 2025, needed by Jun 2030 (55 months) → ₹5,460 a month. |
| BR-GOAL-04 | Goal months start on the 1st. | Start "Dec 2026" = 1 Dec 2026. |

### 8.8 Retirement (RET)

| ID | Rule and formula | Worked example (age 32, retire 60, plan to 85, ₹45,000 a month, inflation 6%, 10% before, 7% after, step-up 10%, other savings ₹2,00,000, investments not used) |
|---|---|---|
| BR-RET-01 | **Monthly rate** = (1 + yearly)^(1/12) − 1. | 10% → 0.797% a month. |
| BR-RET-02 | **Expense at retirement** = today's expense × (1 + inflation)^years. | ₹45,000 × 1.06^28 ≈ ₹2,30,026 a month. |
| BR-RET-03 | **Corpus** = Σ over each retirement month m of (expense at retirement × (1 + monthly inflation)^m) ÷ (1 + monthly post-retirement return)^m. | 25 years × 12 months → ≈ ₹6,15,30,534 (₹6.15 Cr). |
| BR-RET-04 | **Current path** = other savings grown at the pre-retirement return to retirement + (if on) value at retirement of investments marked for retirement. **Gap** = corpus − current path, not below 0. | ₹2,00,000 × 1.1^28 ≈ ₹28,84,199 → gap ≈ ₹5,86,46,335. |
| BR-RET-05 | **Flat SIP** = gap × p ÷ (((1 + p)^n − 1) × (1 + p)), p = monthly pre-retirement rate, n = months to retirement. | n = 336 → ≈ ₹34,569 a month. |
| BR-RET-06 | **Step-up SIP** = first-year monthly SIP that, rising by the step-up % each year, reaches the gap. | ≈ ₹12,639 a month in year 1, +10% each year. |
| BR-RET-07 | **Run-out age** = age at which the current path reaches zero while paying inflating expenses; "never" if it lasts past life expectancy. | ≈ 61. |

### 8.9 Compare / NPV (NPV)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-NPV-01 | **PV factor** year t = 1 ÷ (1 + rate)^t, rounded to 3 decimals if rounding is on. | 10%: 0.909, 0.826, 0.751. |
| BR-NPV-02 | **NPV** = −money in + Σ money out × PV factor. Verdict on the rounded NPV: > 0 worth it, < 0 not, 0 indifferent. | See BR-NPV-05. |
| BR-NPV-03 | **IRR**: halving between −99% and 1000%, 80 steps; none if no sign change. | Electric auto ≈ 11.01%; Rambutan ≈ 8.66%. |
| BR-NPV-04 | **Payback** = year money in is earned back, part-year in proportion. | Auto ₹3,00,000 in; ₹1,60,000 + ₹1,20,000 after 2 years; ₹20,000 of ₹80,000 → 2.25 years. Rambutan → 2.63 years. |
| BR-NPV-05 | Examples at 10%: "Electric auto" ₹3,00,000 in, ₹1,60,000 / ₹1,20,000 / ₹80,000 out; "Rambutan farm lease" ₹3,00,000 in, ₹80,000 / ₹1,20,000 / ₹1,60,000 out. | Rounded factors: Auto **+₹4,640** (worth it), Rambutan **−₹8,000** (not). Exact factors: +₹4,733 and −₹7,889. |

### 8.10 Budget (BUD)

| ID | Rule and formula | Worked example (income ₹50,000) |
|---|---|---|
| BR-BUD-01 | **Presets** (Needs / Wants / Debt / Goals / Invest): Jars 50/30/0/10/10; Six jars 50/5/0/25/20; Five jars 55/5/10/15/15; India 50/5/20/10/15; Custom (total 100). | Jars → ₹25,000 / ₹15,000 / ₹0 / ₹5,000 / ₹5,000. India → ₹25,000 / ₹2,500 / ₹10,000 / ₹5,000 / ₹7,500. |
| BR-BUD-02 | **Housing check:** rent or home EMI ≤ 30% fine, ≤ 35% caution, above high (blank housing uses home-loan EMIs). | ₹15,000 = 30% fine; ₹17,500 = 35% caution; ₹20,000 = 40% high. |
| BR-BUD-03 | **EMI check:** all monthly minimums of recurring debts ≤ 30% fine, ≤ 40% caution, above high. | ₹18,000 = 36% caution. |
| BR-BUD-04 | **Essentials check:** essentials spend ≤ 100% of the Needs jar fine, ≤ 110% caution, above high. | ₹26,000 vs ₹25,000 = 104% caution. |
| BR-BUD-05 | **Debt jar difference** = Debt jar − monthly minimums excluding the home loan (rounded); positive can be used as Payoff extra. | India preset Debt jar ₹10,000, minimums ex home ₹8,500 → ₹1,500 spare. |
| BR-BUD-06 | **Emergency fund** target 3–6 × monthly essentials. **Months to 3×** = ceil(gap ÷ Goals jar). | Essentials ₹25,000, saved ₹30,000 → target ₹75,000–₹1,50,000; gap ₹45,000; Goals jar ₹5,000 → 9 months. |
| BR-BUD-07 | **Freedom number** = (income − investing) × 12 × 100 ÷ withdrawal rate. | (₹50,000 − ₹7,500) × 1200 ÷ 4 = ₹1,27,50,000. |

The public **Money rules** tool uses the same rules from one income: essentials 50%, fun 5%, invest 20%, rent cap 35%, emergency fund = 3 × monthly expenses (default: the essentials amount), freedom number = (income − 20%) × 300. Example ₹30,000 → essentials ₹15,000, fun ₹1,500, invest ₹6,000, rent cap ₹10,500, emergency ₹45,000, freedom number ₹72,00,000; salary jars ₹15,000 / ₹9,000 / ₹6,000.

### 8.11 Spending and safe to spend (SPEND, HAB)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-SPEND-01 | **Salary cycle** = salary day (clamped) to the day before the next salary day; no salary day → calendar month. | Salary day 25, today 21 Dec → 25 Nov to 24 Dec; 4 days left (today included). |
| BR-SPEND-02 | **Jar budget:** Needs and Wants from the preset; savings side = Debt + Goals + Invest. | ₹50,000 on Jars → Needs ₹25,000, Wants ₹15,000, savings ₹10,000. |
| BR-SPEND-03 | **Safe to spend today** = floor((Needs + Wants − max(0, monthly minimums − Debt jar) − spent on Needs and Wants this cycle − unspent fund money) ÷ days left including today), never below ₹0. Monthly minimums = base minimums of active recurring debts (not lump types, not lent). | Needs + Wants ₹40,000; minimums exceed the Debt jar by ₹2,000; spent ₹18,000; unspent funds ₹4,000; 12 days left → floor(₹16,000 ÷ 12) = ₹1,333. |
| BR-SPEND-04 | "Saved" spends count as saving, not spending. | ₹2,000 "Saved" → not in Spent; in the report's Saved. |
| BR-SPEND-05 | A card spend does not change the card balance; it goes into the next bill prefill. | ₹1,200 on HDFC → balance unchanged; prefill +₹1,200. |
| BR-HAB-01 | **Salary-day streak** = months in a row with a debt payment within 3 days after salary day; the current month breaks the streak only after its window passes. | Salary day 1; payments 2 Oct, 3 Nov, 1 Dec → streak 3. A payment on 5 Sep (4 days after) does not count. |
| BR-HAB-02 | Money Date has 6 steps; 12 months of records kept; its day is 1–28 (default 28). | Ticks on 4 of 6 → "4 of 6 done". |

### 8.12 Monthly report (REP)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-REP-01 | Income = budget income + other income that month. Spent = Needs + Wants spends. Saved = "Saved" spends + investment dues paid. Debt paid = debt payments except card bills and money lent. **Left over = Income − Spent − Saved − Debt paid** (may be negative). | Income ₹50,000 + business profit ₹8,200 = ₹58,200; Spent ₹31,000; Saved ₹6,000; Debt paid ₹15,000 → Left over ₹6,200. |

### 8.13 Split (SPLIT)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-SPLIT-01 | **Equal and shares:** each share rounded to the paisa; the last member takes the remainder. | ₹1,000 ÷ 3 → ₹333.33, ₹333.33, ₹333.34. Shares 2:1 on ₹900 → ₹600, ₹300. |
| BR-SPLIT-02 | **Percent** must total 100; **exact** must total the amount within ₹0.50. | Exact ₹400 + ₹599.40 on ₹1,000 → off by ₹0.60 → refused. |
| BR-SPLIT-03 | **Balance** = paid − share + settlements sent − settlements received; all add to 0. | Anu paid ₹8,000 and Anu's share of the group's costs is ₹2,200, with no settlements → +₹5,800. |
| BR-SPLIT-04 | **Settle up:** match the person owed most with the one who owes most, repeatedly, rounded to rupees. | You −₹2,000, Rahul −₹1,800, Anu +₹5,800, Joseph −₹2,000 → You pays Anu ₹2,000, Joseph pays Anu ₹2,000, Rahul pays Anu ₹1,800. |

### 8.14 Business (BIZ)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-BIZ-01 | All business maths in paise (whole numbers). | ₹333.33 × 3 adds to ₹999.99 exactly, never ₹1,000.0000001. |
| BR-BIZ-02 | **Order total** = Σ (qty × rate) − discount + delivery, never below ₹0. | 3 × 1 kg (₹900) + 2 × 250 g (₹350) = ₹3,400 − ₹200 + ₹100 = ₹3,300. |
| BR-BIZ-03 | **Billed** = totals of orders not cancelled. **Received** = all customer payments. **Pending** = Σ over orders not cancelled of max(0, order total − payments on that order). | Orders ₹3,300 (paid ₹3,300) and ₹1,800 (paid ₹500) → billed ₹5,100, received ₹3,800, pending ₹1,300. |
| BR-BIZ-04 | **Expenses** = bills not personal. **Profit** = received − expenses. **Projected** = billed − expenses. | Received ₹30,500, expenses ₹23,500 → profit ₹7,000; billed ₹35,000 → projected ₹11,500. |
| BR-BIZ-05 | **Bills paid** = paid so far on non-personal bills. **To pay** = expenses − bills paid. **Cash profit** = received − bills paid. | v2 example: to pay ₹9,400; cash profit ₹16,400. |
| BR-BIZ-06 | **Shares of cash profit:** Equal; By % (share ÷ real total of shares); Fixed fee + rest (fees first, rest equally or by %). Largest-remainder rounding so parts add exactly. | ₹16,400 at 50/50 → ₹8,200 each. ₹10,000 with Riya's fee ₹3,000 and the rest equal among 3 → ₹5,333.33, ₹2,333.33, ₹2,333.34. |
| BR-BIZ-07 | **Partner balance** = paid for the business + share of cash profit − money collected from customers + payouts sent − payouts received; all add to 0; settle-up as BR-SPLIT-04. | v1: "Riya pays Anu ₹10,900". |
| BR-BIZ-08 | **Margin** = (rate − cost) ÷ rate. | 1 kg ₹900, cost ₹520 → 42%. 250 g ₹350, cost ₹140 → 60%. |
| BR-BIZ-09 | **Reference examples.** v1: billed ₹35,000, received ₹30,500, pending ₹4,500, expenses ₹23,500, profit ₹7,000, projected ₹11,500 → "Riya pays Anu ₹10,900". v2 (part-paid bills): to pay ₹9,400, cash profit ₹16,400. | Unit-tested in `business.test.ts`. |
| BR-BIZ-10 | **Report period:** only money dated inside the period counts (payments by date, bills by date, orders by date). FY = 1 Apr to 31 Mar. | On 21 Dec 2026 the default period is "FY 2026–27": 1 Apr 2026 to 31 Mar 2027. |
| BR-BIZ-11 | **Same person across projects:** first of linked account id; phone digits (91 added to 10-digit numbers); email lower case; name. | "Riya" with phone 98470 12345 in one project and +91 98470 12345 in another → same person (919847012345). |
| BR-BIZ-12 | **Invoice totals:** subtotal = Σ items; discount capped at subtotal; tax = (subtotal − discount) × tax %; total = subtotal − discount + tax + delivery; due = max(0, total − advance). Stamp suggested: Paid when due is 0, Partially paid when an advance exists, else Unpaid. | Items ₹3,400, discount ₹200, tax 5% = ₹160, delivery ₹100 → total ₹3,460; advance ₹1,500 → due ₹1,960, "PARTIALLY PAID". |
| BR-BIZ-13 | **Document numbers:** a per-project counter per type; the number is TYPE-YEAR-NNN (3 digits) with the project's start year; numbers already in use (typed by hand) are skipped; a typed duplicate in the project is refused (`number_taken`); a new version keeps the old number. | INV-2026-001 and 002 made automatically; someone typed INV-2026-003 → the next automatic number is INV-2026-004. |

### 8.15 Formatting and files (FMT)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-FMT-01 | **Money** rounded to whole units, grouped by locale; negatives "−₹500". | 1234567 → ₹12,34,567. −500 → −₹500. |
| BR-FMT-02 | **Short money:** INR Cr from ₹1,00,00,000 (2 decimals), L from ₹1,00,000 (1 decimal), K from ₹1,000 (no decimals); other currencies B / M (2 decimals) / K (1 decimal). | ₹1,25,00,000 → ₹1.25Cr; ₹4,50,000 → ₹4.5L; ₹12,345 → ₹12K. |
| BR-FMT-03 | **Durations** like "5 yrs 4 mo" ("5 വർഷം 4 മാസം"). | 64 months → "5 yrs 4 mo". |
| BR-FMT-04 | **CSV**: RFC 4180, CRLF; a text cell starting with =, +, −, @, tab or CR gets a leading apostrophe. | Note "=SUM(A1)" → "'=SUM(A1)". |
| BR-FMT-05 | **.ics**: loans repeat for their remaining amortised months, chitties for months left, other monthly debts 24 months; lump debts once on their due date; gold renewal as its own event; investments repeat with COUNT = payments left (24 if ongoing); each event has an alarm at 09:00 the chosen days before; UIDs are stable so re-importing updates. | Scooter EMI due day 5, 18 months left → a monthly event on the 5th, 18 times, alarm 9 AM the day before. |
| BR-FMT-06 | **Billing** is off: every "can the user do this?" check returns yes. | Any feature is allowed for every user. |

### 8.16 Events (EV)

| ID | Rule and formula | Worked example |
|---|---|---|
| BR-EV-01 | **Event total** = sum of the linked spends' amounts; **Left** = budget − total (Over when negative); no budget or a budget of 0 → no Left, no bar. | Budget ₹50,000, spends ₹12,000 + ₹8,500 → total ₹20,500, Left ₹29,500. |
| BR-EV-02 | **Counted once.** Linking adds to no other total; deleting an event deletes no spend. | Delete "Goa trip" with 9 spends → 9 spends stay in the month. |
| BR-EV-03 | **Offline keeps the event.** A queued spend keeps its event; if the event is closed or deleted before it syncs, the spend is saved without it (never failed). Editing a spend already in a closed event works; a new or changed link to a closed event is refused. | Spend queued offline for "Goa trip"; trip closed on another phone → spend saved, no event. |
| BR-EV-04 | **Budget bar:** good under 85%, caution from 85%, high over 100%. | ₹42,500 of ₹50,000 = 85% → caution; ₹50,001 → high. |

---

## 9. Reports and outputs

### 9.1 Monthly report (`/report`)

| Part | Content |
|---|---|
| Month picker | Any of the last 12 months |
| Totals | Income (budget + other income such as business profit), Spent, Saved, Debt payments, Left over (BR-REP-01) |
| Spent on | Needs and Wants spends by category, largest first |
| Paid from | Spends by card, and "Savings / bank" for the rest (shop-tab purchases are counted here too; see Appendix C.1) |
| Owed today | Total of open debts, not counting money lent |
| Outputs | CSV download (formula-safe), Print |

### 9.2 CSV files

| File | Where | Notes |
|---|---|---|
| Monthly report CSV | Monthly report | RFC 4180, CRLF, formula-safe (BR-FMT-04) |
| Business report CSV | Business › Reports | Byte-order mark so Excel opens ₹ correctly; named `business-report-<period>-<who>.csv` |
| Users CSV | Admin › Users | Copied to the clipboard ("Copy as CSV"), up to 5,000 rows |
| Backup | Your data | JSON, not CSV (Download backup or Copy backup) |
| Calendar | Reminders | `.ics` file (BR-FMT-05) |

### 9.3 Printouts

- Monthly report: browser Print.
- Business report: PDF statement with the full project table.

### 9.4 Invoices and receipts (PDF)

- Built from an order (Invoice) or a payment (Receipt) in the Business tracker (FR-BIZ-23–28).
- A4 pages drawn on a canvas in the browser and wrapped as JPEG pages, so ₹ and any name print correctly with no font files.
- Content: logo, business name/address/phone/email, title, number (optional), date, due date (invoice), BILL TO / RECEIVED FROM, items, subtotal, discount, tax, delivery, advance and payments, total, due, stamp (PAID / PARTIALLY PAID / UNPAID), bank details, UPI ID and QR, signature, notes.
- Never includes product costs. Saved documents are frozen; "Make a new version" keeps the number.
- Share menu: Share… (system sheet), WhatsApp, Save PDF. English only.

### 9.5 Share images

- **Progress card** (Debts): an image in navy and Urbanist with payments made, amount paid, debts closed, debt-free date and streak; **amounts hidden by default**, shown only if the user chooses (NFR-PRIV-03).
- **Quiz score** (Learn › Quiz): shareable score card.
- **Copy summary** (Debts › this month's summary): plain text of this month's dues, paid, still due and total owed.

### 9.6 Admin dashboard metrics

| Metric | Meaning |
|---|---|
| Users | Total accounts |
| Active in 7 days | Users active in the last 7 days |
| New this month | Accounts created this calendar month |
| Debt tracked | Sum of open debts across users |
| Invested | Sum of investment values across users |
| Average debt per user | Debt tracked ÷ users |
| Sign-ins, last 14 days | Chart from the login log |
| New users by month | Chart |
| Most used features | Screen usage per day (counts per screen, not per action, NFR-PRIV-05) |
| Debt by type, all users | Totals by the 7 debt types |
| Users by age | Bands from date of birth |
| Users by monthly income | Bands from annual income ÷ 12 |
| Users who may need help | EMIs above 40% of income, or payments overdue |

---

## 10. Data and privacy

### 10.1 What personal data is kept, why, and where

| Data | Why it is needed | Where it is kept | Who can see it |
|---|---|---|---|
| Name, email, mobile, date of birth, photo | Account, sign-in by mobile, age checks, greeting | Supabase Auth and `profiles`; photo in the `avatars` bucket (`{user id}/avatar.jpg`, ≤ 300 KB) | The user; admins read-only (audited) |
| Annual income | Default budget income and admin income bands | `profiles` | The user; admins read-only |
| Language, currency, install-prompt flag, role, disabled, must-change flag | App behaviour and access control | `profiles` | The user (role and disabled changed only by the admin function) |
| Debts and payments | The core service | `debts`, `debt_payments` | Owner; admins read-only |
| Investments, policies, dues paid, goals | Savings features | `investments`, `investment_payments`, `goals` | Owner; admins read-only |
| Spends, funds, salary day, budget, retirement, compare, reminder and habit settings | Spending and planning | `expenses`, `user_settings` | Owner; admins read-only |
| Other income (e.g. business profit) | Monthly report | `incomes` | Owner |
| Shop tabs and payments | Shop credit | `credit_tabs`, `tab_payments` | Owner |
| Split groups, members, expenses, shares, settlements | Shared costs | `split_*` tables | Group members; only the owner deletes the group |
| Business projects, partners, products, bills, bill payments, orders, lines, customer payments, documents, payouts, activity | Business tracker | `bpt_*` tables; receipts in the private `bpt-receipts` bucket (5-minute links) | Partners of that project |
| Customer names, phones, addresses, emails (entered by partners) | Orders and invoices | `bpt_orders` | Partners of that project |
| Bell inbox entries, push subscriptions | Reminders | `app_notifications`, `push_subscriptions` | Owner |
| Reminder send log | No duplicate reminders | `notifications_log` | Service only |
| Sign-in times, daily screen counts | Admin dashboard, support | `login_events`, `usage_daily` | Admins |
| Admin views and actions | Accountability | `admin_audit` | Admins |
| Rate-limit counters | Abuse protection | `rate_limits` | Service only |
| On the device only | Remembered choices and offline work | `dft.remember`, `dft.paidFrom`, `dft.tour.<uid>`, the spend outbox, session drafts; a 7-day query cache in IndexedDB | The device |

Rules (from `REQUIREMENTS.md` §5): RLS is on for every table (NFR-SEC-01); admins can read personal rows for support but never write them (DR-01); there are no analytics or advertising trackers (NFR-PRIV-05); public tools save and send nothing (NFR-PRIV-02); invoices never include costs (NFR-PRIV-06). The privacy policy is meant to state that admins can view data for support and that every view is logged (`BUILD_SPEC.md` §18); the current page is a placeholder (Appendix C.1).

### 10.2 Retention (DR-06, DR-07)

| Data | Kept for |
|---|---|
| Bell inbox entries | 60 days |
| Rate-limit rows | 1 day |
| Business activity | 200 newest per project |
| Query cache on the device | Up to 7 days; cleared at sign-out or when `CACHE_VERSION` changes |
| Everything else | Until the user deletes it or deletes the account |

### 10.3 Export, erase and delete

| Action | What it does today | Gap |
|---|---|---|
| Download / Copy backup | The full `export_my_data` JSON (version 2): personal data incl. spends, events, shop tabs, incomes, plus Split and Business as a record | None. |
| Restore from file | Replaces the personal data the file has (incl. spends and events) in one step, and the settings; never touches Split or Business | None. |
| Erase all data | Deletes all personal data incl. spends and events; settings reset to defaults; shared Split groups and Business projects stay viewable to others but locked | None. |
| Clear samples | Deletes only `is_sample` rows (debts, investments, goals, sample Split groups, sample Business project) | No sample shop tab exists (GAP-09). |
| Delete my account | Everything: shared Split and Business rows are detached (placeholders, ownership passes on), avatar removed, all personal rows deleted by cascade (DR-02) | None. Last admin with other users is refused. |

### 10.4 Demo and sample data rules

- **Sample data** is a fictional Kerala household; every row carries `is_sample = true` (not on shop tabs) (DR-04). It is loaded only on request or by the tour for an empty account, never mixed silently into real data, and cleared without touching real rows.
- **Demo users** (admin "Add 12 demo users") exist only where `ALLOW_DEMO` is set (staging). They fill the dashboard and cannot sign in.
- **Demo account** `asha@demo.in / Demo@2026` holds sample data only and exists only on test (staging) setups where demo users are allowed. It must never be created on production.
- The **browser demo** (`pnpm demo:build`) runs on a fake Supabase in the browser and stores nothing on a server.
- Builders must not create accounts or write data on production Supabase without the owner's permission; read-only anonymous checks are fine.

---

## 11. Non-functional business requirements (summary)

Detail, measures and verification are in `SRS.md` and `REQUIREMENTS.md` §6.

| Area | Business requirement | Key references |
|---|---|---|
| Languages | Full English and Malayalam, switchable at any time; Malayalam fonts load only when needed; layouts fit at 320/360/1280 px in both | NFR-LOC-01–03, FR-I18N-* |
| Accessibility | WCAG 2.1 AA (axe checks), 44 × 44 px touch targets, 16 px inputs, keyboard use, focus trapped in sheets, colour never the only signal | NFR-A11Y-01–05 |
| Offline | App shell and last data open offline (7-day cache); spends queue offline; other changes say they need the internet | NFR-PWA-02, NFR-PWA-03, SS-06 |
| Speed on slow phones | Something on screen in about 0.5 s; Mark paid in about 0.2 s; 20 s request timeout with "taking longer" at 12 s; code split by area; self-hosted fonts | NFR-PERF-01–04 |
| Install | Installs as a PWA with its own icon (navy with a lime arrow); push via a custom service worker; new versions picked up on next open | NFR-PWA-01, 04, 05 |
| Devices | Current Chrome, Edge, Safari (iOS and Mac), Firefox, Samsung Internet; push on iPhone only after install (iOS 16.4+) | NFR-DEV-01–04 |
| Security | RLS everywhere with tests; only the anon key in the browser; admin actions only through an Edge Function; strict CSP; no framing; no source maps; rate limits; constant-time cron secret; known push services only; formula-safe CSV; allowlisted and confirmed admins; one-time temporary passwords | NFR-SEC-01–13 |
| Privacy | Owner-only data, audited admin reads, no trackers, user-controlled deletion | NFR-PRIV-01–06 |
| Screen states | Every screen handles the 10 states: loading, loaded, empty, no results, error, offline, saving, success/undo, validation, not allowed/turned off/session expired | SS-01–SS-10 |
| Cost | ₹0 running cost: GitHub Pages, Supabase free tier, Gmail SMTP, free Turnstile | NFR-OPS-01–05 |
| Quality gates | Every push runs format, lint (0 warnings), typecheck, unit, build, e2e, Pages build, SQL and DB-type checks | NFR-CI-01, NFR-CI-02 (latest counts in §13.2) |

---
## 12. Release and roll-out

### 12.1 How a release reaches users

```mermaid
flowchart LR
  A[Work on a branch, test first] --> B[All checks in section 13 pass]
  B --> C[Owner reviews, merges to main]
  C --> D{Push access?}
  D -- yes --> E[Push to the public repo main]
  D -- no --> F[Update packages: debt-free-public.zip and debt-free-private.zip]
  F --> G[Owner unzips into Downloads and runs the update scripts]
  G --> H[Owner commits and pushes each repo in GitHub Desktop]
  E --> I[GitHub Actions pages.yml builds both apps, about 2 min]
  H --> I
  I --> J[Live on GitHub Pages]
  J --> K[Users close and reopen the app once: the service worker picks up the new version]
  C --> L{Migrations or functions changed?}
  L -- migrations --> M[npx supabase@2 db push --linked]
  L -- functions --> N[copy-core-to-functions, then npx supabase@2 functions deploy]
```

| Element | How it works |
|---|---|
| Repos | **Public repo** `gptech-ctrl/debt-free-Tracker` hosts the site (Pages is free only for public repos). **Private repo** `gptech-ctrl/debt-free` is the original. Same code; the private copy has no Pages workflow. |
| Hosting | GitHub Pages, built by `.github/workflows/pages.yml` on every push to `main` of the public repo; user app at the root, admin app at `/admin/`. Links use `#/`. |
| Build settings | Public values only, in the public repo's Settings → Actions **Variables** (Supabase URL and anon key, optional Turnstile site key, VAPID public key). |
| Update packages | `debt-free-public.zip` holds `files/` (a `git archive` of `main`) and `update-public.sh`; `debt-free-private.zip` holds the same without the Pages workflow and `update-private.sh <folder>`. |
| What the scripts do | Copy `files/` over the repo, never touching `.git`, `node_modules` or `.env`; delete files removed from the project; remove macOS duplicates ("name 2.ext" beside "name.ext"); refuse a folder whose git remote is wrong (the private script refuses the public repo); print "Done…". |
| Owner's commands (21 Dec) | Unzip first (`unzip -o`), then `bash ~/Downloads/debt-free-public/update-public.sh ~/Github/debt-free-tracker` (the script's default folder does not exist on the owner's Mac, so always pass the folder), then commit to `main` and Push origin in GitHub Desktop. |
| Database changes | Only by new migration files (never edit an applied one): `npx supabase@2 db push --linked` from the repo folder. The F redesign changed **nothing** in Supabase. |
| Edge Function changes | `node scripts/copy-core-to-functions.mjs`, then `npx supabase@2 functions deploy <name> --project-ref <ref>` for `send-reminders`, `admin-user-action` or `delete-account`. Use supabase@2 (v3.6.0 failed to bundle `_shared`). |
| After release | Check the live site: the new JS bundle name appears and contains the new strings. Users may need to close and reopen the app once. |

### 12.2 Staged roll-out with feature flags

The 16 feature flags (FR-FLAG-01) let the owner control what users see without a release:

1. Ship the feature with its flag (new features should get a flag where they can be hidden).
2. If a problem appears, the admin turns the flag off in Feature controls; open apps update live (FR-ADM-11); data is kept (FR-FLAG-03).
3. Turn it back on after the fix is released.
4. `registration` can close sign-ups (for example while quotas are tight); `otp` can stop password-reset emails.

There is no per-user or percentage roll-out: a flag is on or off for everyone.

### 12.3 Release checklist (business view)

| Step | Who | Done when |
|---|---|---|
| Design approved | Owner | The owner has seen the designs or mockups and said yes (owner's rule: "show me the designs first and get my approval") |
| Built on a branch, test first | Builder | Branch with tests written before code |
| Fresh review | A separate reviewer | Whole branch read; findings fixed with a failing test first |
| All checks pass | Builder | §13.1 list all green |
| Merged | Owner | Branch merged to `main` |
| Delivered | Owner | Packages applied or pushed; Pages deploy green |
| Backend updated | Owner | Migrations pushed / functions deployed if changed |
| Verified live | Builder or owner | New bundle and strings on the live site, pages load on phone and desktop |
| Docs updated | Builder | `HANDOFF.md`, `REQUIREMENTS.md`, this BFRD and `SRS.md` reflect the change |

### 12.4 Support process

| Situation | What happens |
|---|---|
| "How do I…?" | In-app Help: Getting started, 25 guides, 26 FAQ with typo-tolerant search, the **?** on every screen. The tour can be replayed. |
| Forgot password | Self-service: Forgot password emails a 6-digit code (FR-AUTH-23). If `otp` is off, the user is told to contact the admin. |
| Locked out, no email access | Admin searches the user, sends a reset or sets a temporary password (shown once), tells the user privately; the user must change it at next sign-in (FR-ADM-06). |
| Account disabled | Admin enables it (audited). |
| Feature misbehaving | Admin turns its flag off; builder fixes and releases. |
| Notice to everyone | Admin announcement (≤ 240 characters), live on every Home. |
| Data concerns | User exports, erases or deletes the account themselves (§10.3). |
| Contact address | **None yet**: Help's FAQ has no contact email; the privacy and terms pages are placeholders (Appendix C.1). |
| Leaked session link | Delete that user's rows in `auth.sessions` (`HANDOFF.md` §13). Never paste links with access tokens. |

---

## 13. Acceptance and sign-off

### 13.1 What "done" means for a release

A release is done only when every check below passes, in this order (`HANDOFF.md` §7), and the release checklist in §12.3 is complete.

| # | Check | Command | Pass means |
|---|---|---|---|
| 1 | Format | `pnpm -s format` | Files formatted |
| 2 | Lint | `pnpm -s lint` | 0 errors, 0 warnings |
| 3 | Types | `pnpm -s typecheck` | No type errors (TypeScript strict) |
| 4 | Unit tests | `pnpm -s test` | All pass (core, api, user, ui, i18n, admin) |
| 5 | Build | `pnpm -s build` | Both apps build |
| 6 | User app end-to-end | `pkill -f "vite preview"; (cd apps/user && npx playwright test --trace off)` | All pass on phone (390 × 844) and desktop (1280 × 900), including the fit sweep at 320/360/1280 px in English and Malayalam, accessibility (axe) and the screen states |
| 7 | Admin end-to-end | `(cd apps/admin && npx playwright test --trace off)` | All pass |
| 8 | Pages build and crawl | `(cd apps/user && pkill -f serve-static.mjs; pnpm -s e2e:pages && pnpm -s e2e:crawl)` | Hash-router build works; every link clicked with no error |
| 9 | Database | `pnpm -s db:test && pnpm -s db:types && git diff --stat` | SQL (RLS) tests pass; generated types have no diff (needs Postgres 15+) |
| 10 | Demo and audit | `pnpm demo:build && pnpm audit` | Browser demo builds; no known vulnerabilities |
| 11 | Edge Functions | `node scripts/copy-core-to-functions.mjs`, then `deno check --node-modules-dir=auto */index.ts` on a copy | All three functions type-check |
| 12 | Format check | `pnpm -s format:check` (last) | No unformatted file |

Also required: every new text key in both languages; every new table with RLS and a SQL test; every app delete added to `99_app_deletes`; every API call the apps use handled in the fake Supabase.

### 13.2 Latest results (21 Dec 2026, branch `redesign-f`)

| Suite | Result |
|---|---|
| Format, lint (0 warnings), typecheck | Pass |
| Unit: core | 204 passed |
| Unit: api | 131 passed |
| Unit: user | 53 passed |
| Unit: ui | 16 passed |
| Unit: i18n | 11 passed (includes `help-copy.test.ts`) |
| Unit: admin | 5 passed |
| User app e2e | **280 passed, 6 skipped** by design (phone + desktop, including the layout sweep in both languages) |
| Admin e2e | **22 passed** |
| Pages build test | **5 passed** |
| Click-everything crawl | **76 passed** |
| `db:test` and `db:types` | Pass; no type diff |
| `demo:build` | Pass |
| `pnpm audit` | No known vulnerabilities |
| Deno check of the 3 Edge Functions | Pass |

Earlier full runs on 18 Dec (layout sweep) and 20 Dec (v2.0) were also all green.

### 13.3 Sign-off

| Release | Approved by | Date | Basis |
|---|---|---|---|
| v2.0 (shop tabs, part-paid bills, bell inbox, business reports) | Owner | 20 Dec 2026 | Designs approved ("yes approved, go ahead and build it"); merged as `0602c64`; live |
| F · Midnight Minimal redesign | Owner | 20–21 Dec 2026 | Design approved ("F seems good"); built and checked (§13.2); applied to the repos by the owner with the update packages on 21 Dec |

---

## Appendix A. Glossary

| Term | Meaning |
|---|---|
| Avalanche | Payoff strategy: extra money goes to the highest-interest debt first. Saves the most interest. |
| Base minimum | The monthly minimum that frees into the payoff pool when a debt closes (BR-PAY-05). |
| Bell / inbox | In-app list of notifications, kept 60 days (`/notifications`). |
| Bill (business) | A business expense; paid in full, part paid or not paid yet. |
| Bill date / statement day | The day each month a credit card bill is made. |
| Breakdown | Debts view with totals by type and lender and monthly interest cost. |
| Card level | Usage band: Good (≤ 30%), Caution (≤ 70%), High. |
| Cash profit | Money received from customers − business bills actually paid. |
| Chitty / Kuri | Kerala savings-and-credit scheme (KSFE or private): fixed monthly instalments for fixed months; one member takes the prize each month. After taking it, the rest is a debt. |
| Corpus | The money needed on retirement day for the rest of life. |
| Cover | Life cover: sum assured of term, LIC and ULIP policies. |
| Crore (Cr) | 1,00,00,000 (ten million). |
| Debt-free date | The month the payoff simulation shows every debt (except money lent) at zero. |
| Due now | The third block on Home: what is overdue or due this month, once each, rent and bills included. |
| Edge Function | A small server program on Supabase used where the browser cannot be trusted (`admin-user-action`, `delete-account`, `send-reminders`). |
| EMI | Equated Monthly Instalment: fixed monthly loan payment of interest plus principal. |
| EPF | Employees' Provident Fund (default return 8.25%). |
| Extra | Money paid each month on top of all minimums, used by the payoff plan. |
| FD | Fixed Deposit (default return 7%). |
| Feature flag | An on/off switch the admin uses to show or hide a feature for everyone. |
| Freedom number | The investment that would replace monthly spending at a safe withdrawal rate (4% → × 300). |
| Fund | A named pot inside the Needs or Wants jar, up to 12 (e.g. School fees). |
| FY | Indian financial year, 1 April to 31 March. |
| Gold loan | A loan against gold: usually monthly interest only, principal paid or renewed on the renewal date. |
| IRR | Internal Rate of Return: the yearly return that makes NPV zero. |
| Jars / salary jars | Income split into Needs, Wants, Debt, Goals, Invest; Salary jars preset is 50/30/20 (20 = 10 goals + 10 invest). |
| KSFE | Kerala State Financial Enterprises, a government chitty provider. |
| Lakh (L) | 1,00,000 (one hundred thousand). |
| Lump-sum debt | Paid in one go on a date: Pay Later, money borrowed, money lent (and gold at renewal in the payoff plan). |
| Margin | (rate − cost) ÷ rate of a business product. |
| Minimum due | The least a card company accepts for the month. |
| Minimums-only baseline | The payoff simulation with no extra, used to show how much sooner the plan finishes. |
| Money Date | A 15-minute monthly money check-in in 6 steps, alone or with a partner. |
| Money lent | Money the user gave someone and expects back; tracked, not counted as owed. |
| More | The fifth tab: profile and everything not on the other tabs. |
| NPS | National Pension System (default return 10%; counts for retirement). |
| NPV | Net Present Value: today's value of future money minus the money put in. |
| Outbox | Spends saved on the phone while offline, waiting to be sent. |
| Paid from | Where a spend's money came from: Savings / bank, a card, or a shop tab. |
| Payback | How long until the money put in is earned back. |
| Pay Later | Buy-now-pay-later accounts (Amazon, Flipkart, Simpl, LazyPay), paid in one lump. |
| Payout | A settle-up payment between business partners. |
| Personal bill | A cost a partner pays for themselves; not a business expense. |
| Placeholder member | A person added by name, email or phone who has not joined yet. |
| Post office scheme | Small-savings schemes at India Post (default return 7.5%). |
| PPF | Public Provident Fund (default return 7.1%; counts for retirement). |
| Prepayment | A one-off extra loan payment: keep EMI and shorten, or keep months and lower EMI. |
| Projected profit | Money billed − business expenses. |
| PWA | Progressive Web App: a website that installs like an app and works offline. |
| RD | Recurring Deposit (default return 6.5%). |
| RLS | Row Level Security: database rules on who can read or change each row. |
| Safe to spend | What can be spent today without breaking the budget for the rest of the salary cycle. |
| Salary cycle | From salary day to the day before the next salary day. |
| Salary-day streak | Months in a row with a debt payment within 3 days of salary day. |
| Sample data | A made-up Kerala household for exploring; every row marked and clearable. |
| Settle up | The fewest payments that clear everyone's balances. |
| Shop tab | Credit at a local shop ("pattu" / "kadam" book): buy now, pay the shop later. |
| SIP | Systematic Investment Plan: a fixed monthly mutual-fund investment (default 12%). |
| Snowball | Payoff strategy: extra money goes to the smallest balance first. Quick wins. |
| Split rule | How business profit is shared: Equal, By %, Fixed fee + rest. |
| SSY | Sukanya Samriddhi Yojana, a girl-child savings scheme (default 8.2%). |
| Step-up SIP | A SIP that rises by a fixed % each year. |
| Track dues from | The date from which an investment's dues are counted. |
| ULIP | Unit Linked Insurance Plan: insurance with investment; grows (default 8%). |
| UPI | Unified Payments Interface, India's instant payment system; invoices can carry a UPI ID and QR. |
| Utilisation | Card balance ÷ card limit. |

---

## Appendix B. Requirement traceability matrix

Test files: user app e2e in `apps/user/e2e/`, admin e2e in `apps/admin/e2e/`, core unit tests in `packages/core/test/`, api unit tests in `packages/api/test/`, user app unit tests next to their source in `apps/user/src/`, SQL tests in `supabase/tests/`.

| BRQ | Functional requirements | Business rules | Tests |
|---|---|---|---|
| BRQ-01 All debts in one place | FR-DEBT-01–06, 10, 11, 15, 16; FR-NAV-05 | BR-DEBT-01–03, BR-DATE-01–02 | `debts.spec.ts`, `cards.spec.ts`, `states-forms.spec.ts`; `debts.test.ts`, `dates.test.ts`; api `debts.test.ts`, `mappers.test.ts`; SQL `20_rls_personal`, `90_cards` |
| BRQ-02 Debt-free date and plan | FR-HOME-09–13; FR-DEBT-12, 13 | BR-PAY-01–07, BR-LOAN-01–02, BR-FMT-02–03 | `home.spec.ts`, `debts.spec.ts`; `payoff.test.ts`, `loans.test.ts`, `acceptance.test.ts`, `habits.test.ts` |
| BRQ-03 Never miss a due | FR-HOME-15–17; FR-DEBT-08, 09; FR-REM-01–13; FR-CAL-01–03; FR-SAV-05 | BR-DEBT-04, BR-INV-07, BR-FMT-05 | `home.spec.ts`, `reminders.spec.ts`, `notifications.spec.ts`; `reminders.test.ts`, `calendar.test.ts`, `investments.test.ts`; `sw/push.test.ts`; api `v2.test.ts`; SQL `86_notifications` |
| BRQ-04 Instant, reversible payments | FR-DEBT-08, 09; FR-HOME-15 | BR-DEBT-05–07 | `debts.spec.ts`, `home.spec.ts`, `speed.spec.ts`; `debts.test.ts` |
| BRQ-05 Safe to spend | FR-HOME-08; FR-SPEND-07, 08; FR-BUD-01–06 | BR-SPEND-01–03, BR-BUD-01, BR-BUD-05 | `habits.spec.ts`, `savings.spec.ts`; `spending.test.ts`, `budget.test.ts`; SQL `80_spending` |
| BRQ-06 Effortless, offline spend logging | FR-SPEND-01–06, 09, 10; FR-NAV-06; FR-HOME-04, 05 | BR-SPEND-04, 05 | `habits.spec.ts`, `states-offline.spec.ts`, `nav.spec.ts`; `lib/outbox.test.ts`; SQL `80_spending` |
| BRQ-07 Card control | FR-DEBT-04, 07, 14; FR-HOME-06; FR-SPEND-04, 05 | BR-CARD-01–06, BR-SPEND-05 | `cards.spec.ts`, `report.spec.ts`; `cards.test.ts`, `cardbills.test.ts`; SQL `90_cards` |
| BRQ-08 Shop credit | FR-TAB-01–09; FR-HOME-07 | (tab totals, net worth) | `tabs.spec.ts`; `tabs.test.ts`; SQL `85_tabs` |
| BRQ-09 Savings, goals, retirement | FR-SAV-01–13 | BR-INV-01–07, BR-GOAL-01–04, BR-RET-01–07, BR-NPV-01–05, BR-BUD-01–07 | `savings.spec.ts`; `investments.test.ts`, `goals.test.ts`, `retirement.test.ts`, `npv.test.ts`, `budget.test.ts`; api `savings.test.ts` |
| BRQ-10 Monthly review and habits | FR-REP-01–04; FR-MD-01, 02; FR-HOME-03, 18 | BR-REP-01, BR-HAB-01–02, BR-FMT-04 | `report.spec.ts`, `habits.spec.ts`; `habits.test.ts`; `report/csv.test.ts` |
| BRQ-11 Shared costs | FR-SPLIT-01–10 | BR-SPLIT-01–04 | `split.spec.ts`; `split.test.ts`; SQL `30_split`, `98_split_delete` |
| BRQ-12 Business books | FR-BIZ-01–32 | BR-BIZ-01–09, 12, 13 | `business.spec.ts`, `business-bills.spec.ts`, `business-invoice.spec.ts`, `business-more.spec.ts`; `business.test.ts`, `invoice.test.ts`; `business/share.test.ts`; api `business.test.ts`; SQL `95_business`, `95b_bill_payments`, `96_business_product_spec`, `97_business_phone_invite` |
| BRQ-13 Business reports | FR-BIZ-33–37 | BR-BIZ-10, 11 | `business-reports.spec.ts`; `bizreport.test.ts`; `business/reportData.test.ts` |
| BRQ-14 Malayalam | FR-I18N-01–07; FR-DATA-01, 02 | BR-FMT-01–03 | `fit-sweep.spec.ts`, `layout.spec.ts`; i18n parity tests, `help-copy.test.ts`; `format.test.ts` |
| BRQ-15 Privacy and control | FR-AUTH-30–32; FR-DATA-03–08; FR-ADM-05 | BR-FMT-04 | `more-items.spec.ts`, `admin-own-data.spec.ts`, `empty.spec.ts`; api `sample.test.ts`; SQL `20_rls_personal`, `70_security_audit`, `99_app_deletes` |
| BRQ-16 Safe accounts | FR-AUTH-01–29, 33, 34 | BR-AUTH-01–05 | `auth.spec.ts`, `states-session.spec.ts`; `auth.test.ts`; api `auth.test.ts`; `lib/drafts.test.ts`, `lib/redirect.test.ts`; SQL `10_auth_profiles`, `50_auth_support` |
| BRQ-17 Easy start and help | FR-ONB-01–15; FR-HELP-01–04; FR-HOME-19 | — | `tour.spec.ts`, `help.spec.ts`, `empty.spec.ts`, `pwa.spec.ts`; `help/search.test.ts`, `lib/install.test.ts`; api `sample.test.ts`; `demo.test.ts` |
| BRQ-18 Public tools and lessons | FR-TOOL-01–10; FR-LEARN-01–04; FR-PAGE-01, 02 | BR-LOAN-03, 04, BR-BUD-06, 07 | `tools.spec.ts`; `tools.test.ts`, `loans.test.ts`; Pages test, crawl |
| BRQ-19 Operate and support | FR-ADM-01–12; FR-FLAG-01–04; FR-HOME-02 | BR-FMT-06 | `admin.spec.ts`, `admin-session.spec.ts`, `admin-states.spec.ts`; `nav.spec.ts`; api `settings.test.ts`; `billing.test.ts`; SQL `40_admin_and_calcs`, `60_admin_support` |
| BRQ-20 Installable, fast, free | FR-ONB-09, 10; FR-NAV-10, 11 | — | `pwa.spec.ts`, `speed.spec.ts`, `states-loader.spec.ts`; Pages test (`e2e:pages`), crawl (`e2e:crawl`) |
| BRQ-22 Occasion report | FR-EV-01–08, FR-SPEND-09 | BR-EV-01–04 | `events.spec.ts`, `events-fake.spec.ts`, `spend-edit.spec.ts`, `nav.spec.ts`; core `events.test.ts`; api `events.test.ts`; `spend/eventExport.test.ts`; SQL `99c_events`, `99_app_deletes` |
| BRQ-23 Rent and utility bills | FR-BILL-01–06 | BR-BILL-01 | `recurring.spec.ts`; core `recurring.test.ts`, `reminders.test.ts`; api `functions/send-reminders-data.test.ts`; SQL `99i_recurring_bills` |
| BRQ-21 Calm, simple UI | FR-UX-01–09; FR-NAV-01–09 | — | `more.spec.ts`, `more-items.spec.ts`, `nav.spec.ts`, `design-system.spec.ts`, `a11y.spec.ts`, `fit-sweep.spec.ts`, `states-denied.spec.ts`, `states-dev.spec.ts` |

---

## Appendix C. Open items, known gaps and future ideas

### C.1 Open items (need action)

**Need the owner:**

| # | Item | Why it matters |
|---|---|---|
| O-1 | Confirm `send-reminders` was redeployed after v2 (evening, month-end and business-bill reminders and the bell depend on it). | Without it, v2 reminders do not go out. |
| O-2 | Read the two old failed GitHub Actions runs (CI #12, Deploy #15 on the "delete fixes" push); later runs went live, so they may already be fixed. | Hidden failures. |
| O-3 | Confirm production migrations are all applied (`npx supabase@2 migration list --linked`), including `…000400_admin_users_paged`, `…20261217000100_cards_paid_with`, `…20261218000100_business_tracker` and the v2 migration. | Features fail to save without them. |
| O-4 | Push reminders end to end: VAPID keys in the function secrets and the GitHub Variable, the cron job active, a real phone test. | G2. |
| O-5 | Malayalam review by a native speaker, especially text added after the first build (Help, tour, states, cards, spending, business, v2, redesign). | G5, R6. |
| O-6 | Real privacy policy and terms, with a contact email and the admin-access disclosure; a support contact in Help. | Legal and trust; R11. |
| O-7 | Same-origin risk on github.io: do not publish untrusted Pages sites from the same account, or move to a custom domain. | R7. |
| O-8 | If Supabase moves to a custom domain, add it to the CSP (`vercel.json` files and the Pages meta CSP). | The app would be blocked. |
| O-9 | Decide the redesign's remaining open questions (`UI_UX_SPEC.md` B6), e.g. PDF for the monthly report (Q8), a Savings hero page (Q5), optional card last-4 digits (Q6), a "⋯" menu for Business Products/Settings (Q7). Q1 (amber for warnings), Q2 (4 tabs when Business is off), Q3 (? in the header) and Q11 (labelled tabs) were settled in the build. | Design completeness. |

**Product and data gaps (need a fix):**

| # | Gap | Suggested fix |
|---|---|---|
| GAP-01 | Backup leaves out spends, shop tabs, tab payments, incomes, Split, Business and notifications. | **Fixed 21 Dec** (`20261221000100_your_data`): backup = `export_my_data`. |
| GAP-02 | The restore toast says spending comes back; it does not. | **Fixed 21 Dec** (`20261221000100_your_data`): message fixed. |
| GAP-03 | Erase all data leaves spends, shop tabs, incomes, Business projects and notifications. | **Fixed 21 Dec** (`20261221000100_your_data`): `erase_my_data()`; shared groups/projects the user owns become view-only. |
| GAP-04 | `export_my_data` is unused. | **Fixed 21 Dec** (`20261221000100_your_data`): wired. |
| GAP-04a | Restore erases owned Split groups and does not bring them back. | **Fixed 21 Dec** (`20261221000100_your_data`): restore never touches Split or Business. |
| GAP-05 | Forgot password reveals whether a mobile number is registered (rate-limited). | Send the code server-side and always show the same message. |
| GAP-06 | "Personal bills paid in full" is form text only. | Add a database check if it must be a rule. |
| GAP-07 | No dedicated business-bill reminder text; the generic "due" text is used. | Add `rem_biz_bill` in both languages. |
| GAP-08 | Old prototype text in the English file (`privacy`, `split_disc`, `au_first_admin`, `f_otp`, `fp_email_d`). | Review and update or remove. |
| GAP-09 | No sample shop tab, no part-paid sample bill (`credit_tabs` has no sample flag). | Add if samples should show these. |
| GAP-10 | Invoices are English only. | Needs a Malayalam PDF font. |
| GAP-11 | Supabase free tier pauses inactive projects; small quotas. | Watch usage; upgrade before growth. |
| GAP-12 | Billing tables unused. | Leave off until paid plans are decided. |
| GAP-13 | Invite emails are not sent; inviters must tell people. | Send an invite email. |
| GAP-15 | Shop-tab purchases appear under "Savings / bank" in the monthly report's Paid from. | Show a "Shop tabs" line. |

(GAP-14 in `REQUIREMENTS.md`, "redesign waiting for review", is closed: the owner applied it on 21 Dec 2026.)

**Smaller follow-ups:**

- Offline writes other than spends rely on the form submit being blocked; others rely on the request failing.
- Calendar investment rows link to `/savings`, not to the investment.
- No push notifications for Split expenses.
- The tour "done" flag is per device; it could move to the profile.
- Lighthouse 12 has no PWA score; PWA behaviour is covered by `pwa.spec.ts`.
- Business tracker review points: a failed expense save with a file shows the file message and uploads again on retry; deleting a project removes receipt files before the project row; the invoice total (tax, capped discount) can differ from the order total; a new version saved without a number stays without one; percents under 100 are shown as typed and share changes are not in the activity; business image fields accept any URL (a non-`data:` URL would break PDF export); a sheet open when the owner closes the project vanishes without a message; the "Delete project" text says "type the project name" but the button is a two-tap confirm.
- v2 deferred: editing a single-payment bill makes two calls, so a network failure leaves a half change (a retry heals it).
- Redesign deferred (minor): More tab is marked current on pages under More and the page fade does not replay between them; sample loaders run even when Savings, Split or Business are off; no "new activity" badge on the Business tab; Currency and Install rows do not say they open a sheet; Learn reuses the Help icon; the Home debt-free card reads "% paid" twice to screen readers; Debts runs the payoff calculation twice per render; tour stop 5 names Savings, Split and Calendar even when off; light `--warn` on `--surf2` is 4.33:1 and the armed red confirm button is 2.26:1 in dark; no link from Debts to shop tabs; Home can show several banners at once (the "one strip by priority" plan was not built); the Debts Loans / Cards / Shop tabs layout and the Add spend keypad from the drawings were not built; the Admin console row cannot be covered in e2e.

### C.2 Future ideas (not planned)

From the build spec (§22), the reels and later reviews:

- More sign-in channels: SMS OTP (with DLT registration), WhatsApp OTP.
- Paid plans (Razorpay subscriptions) using the existing billing tables.
- Assets (property, gold, vehicles) in net worth; net-worth history with monthly snapshots.
- Record actual goal deposits and SIP values (NAV) instead of assuming the schedule.
- Insurance adequacy (term cover 10–15× annual income); tax-saving tracker (80C/80D); inflation-adjusted goal targets.
- Family profiles (spouse view).
- Bank or SMS transaction import (conflicts with NG1 today).
- More languages (Tamil, Hindi).
- More Learn modules; income tracking beyond salary.
- Malayalam invoices; GST invoices.
- PDF of the monthly report.
- Invite emails for Split and Business.

### C.3 Where `REQUIREMENTS.md` disagrees with the code

Code wins in each case. The FR and BR rows are listed in §7.0 (FR-ONB-08, FR-DATA-01, FR-I18N-02, FR-TOOL-08, FR-TOOL-09, FR-BIZ-31, FR-UX-03, FR-REM-08, BR-DEBT-04, BR-BIZ-03, BR-BIZ-13, FR-BIZ-35, FR-CAL-02, FR-BIZ-20, BR-RET-04, BR-AUTH-02, FR-ADM-02, FR-ADM-04, FR-DATA-05). Other differences:

| Ref | `REQUIREMENTS.md` says | The code does |
|---|---|---|
| NFR-SEC-03 | Admin actions through the `admin` Edge Function | `admin-user-action` |
| §5.2 data table | Saved invoices in `bpt_documents` | The table is `bpt_invoices` |
| NFR-CI-02 | Last full run 18 Dec with older counts | Last full run 21 Dec (§13.2) |
| Section 8.2 D-14 | Drawer contents as in FR-NAV-04 | There is no drawer; More page (FR-NAV-04 as updated) |

---

## Appendix D. Decision log summary

### D.1 Product and platform decisions (`HANDOFF.md` §11)

| Decision | Reason |
|---|---|
| GitHub Pages, not Vercel | Free with no domain; `vercel.json` kept so a move needs no code change. |
| Hash links (`#/`) on Pages | Pages cannot rewrite every path to `index.html`. |
| Public repo hosts; private repo kept | Pages is free only for public repos; there are no secrets in the code. |
| Only the anon key in GitHub Variables | It is public by design; RLS protects the data. |
| Custom SMTP through a dedicated Gmail account | The free tier needs it to edit templates and reach real users; keeps the personal email private. |
| 6-digit email codes, not links | Work in an installed PWA; avoid the localhost link problem. |
| Recovery codes removed (16 Dec) | Owner's call: email codes are enough and simpler. |
| A card spend does not change the card balance | Otherwise the bill counts spends twice; the report leaves card bills out for the same reason. |
| A new card asks only for its details first | Owner's call: details first, bill later. |
| Calculations only in `packages/core` | Testable in isolation; shared with the Edge Functions. |
| Sample data only for empty accounts during the tour | Never mix samples into real data; clearing deletes only `is_sample` rows. |
| Tour done stored per device | No migration needed; a new device may offer the tour again. |
| Tour before the install prompt | Learn the app first, then install it. |
| Business PDFs drawn on a canvas as JPEG pages | ₹ and any names print correctly with no font files. |
| A mobile invite links only an existing account | Phones are not verified; linking at sign-up would hand the project to whoever typed the number. |
| Order + items saved by one database function (`bpt_save_order`) | One transaction: no lost or doubled items; RLS and the closed lock still apply. |
| `npx supabase@2` for deploys | v3.6.0 failed to bundle `_shared`. |
| Two zip packages with update scripts | No push access from the sessions; scripts protect `.git`, `node_modules`, `.env`, guard the folder, remove stale and duplicate files. |
| Free in v1; billing stubbed and off | No revenue model yet; can switch on later. |
| English and Malayalam; display-only currency | Kerala first; Gulf diaspora currencies without conversion. |
| Invoices in English only | Owner: "invoice doesn't need to be in malayalam". |
| Partners invited like Split; business details shared by all partners | Owner's calls (18 Dec). |
| Share menu: system share, WhatsApp, Save PDF | Owner's call (18 Dec). |

### D.2 Version 2.0 rulings (19–20 Dec)

| Ruling | Cost if wrong |
|---|---|
| Add spend keeps one "Paid from" select with open tabs in a "Shop tabs" group, not a three-way segment | Small UI change |
| Opening a tab stays on Spending | One extra tap |
| Editing a fully paid single-payment bill moves that payment; a bill with several payments cannot go below what is paid | — |
| Every reminder writes a bell row and counts as sent even if push fails | A failed push is not retried |
| Header buttons 34–38 px on phones ≤ 380 px | — |
| Business reports use one responsive project list; the PDF carries the full table | — |
| Partner notifications only for bill payments and customer payments | Fewer notifications than the v2 spec |
| Personal bills "paid in full" not enforced | See GAP-06 |

### D.3 Redesign rulings (F · Midnight Minimal, 20–21 Dec, `HANDOFF.md` §17)

| Ruling |
|---|
| Direction F chosen over A Ledger, B Momentum, C Neighbourhood, D Midnight and E Mint: D's look, E's icons, much less on each screen ("F seems good"). |
| The avatar stays in the header and opens More (not beside the greeting); its accessible name stays "Menu". |
| Card bill prompts and open shop tabs sit inside Due now. |
| The tour always has 6 stops; stop 5 is the More tab. |
| The money tools grid shows only on the empty Home; otherwise More › Tools and learning. |
| On Debts the Total owed tile is the "You owe" hero; no separate hero. |
| Selected chips and tiles are navy (ink), not lime, so lime stays for the one main action. |
| Warnings use amber; red only for late. |
| The Debts Loans / Cards / Shop tabs layout and the Add spend keypad were not built; the existing Debts sub-tabs and spend form were restyled to keep every feature and test path. |
| Home keeps its banners and may show several; "one strip by priority" was not built. |
| Labelled tabs (not icon-only); Business tab hidden when its flag is off (4 tabs). |
| Sample data loaders are called directly so Business samples load even before their screen code has loaded (bug found during the build). |
| White text on lime in dark mode fixed to navy (`var(--on-blue)`); Home and Debts help text rewritten for the new Home. |
| "Load sample data" on Your data shows "Loading…" and is disabled until all sample sets are in. |
| No database or Edge Function change was needed; Supabase did not need updating for the redesign. |

### D.4 Owner's standing rules

- Security first, for the whole build. Never ask for, paste or commit the database password, service-role key, Gmail app password or tokens; only the anon key goes in GitHub Variables; `.env` is never committed.
- Do not create accounts or write data on production Supabase without asking; read-only anonymous checks are fine.
- Do not send the owner's name, email or personal details to outside services.
- Design first: show the designs and get approval before building.
- Work on a branch; the owner merges. Pushing to `main` deploys the site.
- Give one command at a time, each in its own code block, and say what to look for.
- No model names in code or commits.

---

*End of document.*
