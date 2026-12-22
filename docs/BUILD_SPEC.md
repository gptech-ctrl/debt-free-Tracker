# Debt-Free Tracker — Build Specification

Version 1.0 · 7 Dec 2026 · Owner and first admin: **you@example.com**

> **Change, 16 Dec 2026:** recovery codes are removed everywhere (sign-up, sign-in, forgot password, change password, admin switches, Edge Function and the `recovery_codes` table). Password reset is by the emailed 6-digit code only. Sections below that mention recovery codes describe the original design.

This is the full specification for building **Debt-Free Tracker** as two production Progressive Web Apps: a **user app** and a separate **admin app**. Both use a **Supabase** backend. It records every decision made while designing and testing the clickable prototype.

> **For the AI coding tool (Claude Code / Cursor):** read this whole file before writing code. Build in the phase order in §19. The prototype in `reference/` (`index.html` = user app, `admin.html` = admin app) is the **source of truth for UI, copy, Malayalam text and calculation behaviour**. Where this spec and the prototype disagree, **this spec wins**. Never invent copy: port the English and Malayalam strings from the prototype's `S.en` / `S.ml` objects. Keep every calculation in `packages/core` as pure, tested TypeScript.

---

## Contents

1. Product summary
2. Final decisions
3. Architecture and repository layout
4. Tech stack and conventions
5. Design system, layout and motion
6. User app: navigation map
7. User app: screens and behaviour
8. Admin app
9. Data model (Supabase Postgres) and security (RLS)
10. Authentication and account flows
11. Business logic and formulas (`packages/core`)
12. Feature flags and announcement
13. Reminders: web push and calendar export
14. PWA, install prompt and offline
15. Internationalisation and currency
16. Analytics and usage tracking
17. Subscription-ready billing (off in v1)
18. Privacy, security and compliance
19. Build phases
20. Environment, setup and deployment
21. Acceptance tests and reference values
22. Out of scope for v1 / later
23. Open items

---

## 1. Product summary

Debt-Free Tracker helps Indian households, Kerala first, keep every loan, EMI, gold loan, credit card, chitty, Pay Later account and informal debt in one place. It shows what is due this month and when the user will be debt-free. It also covers investments and insurance, savings goals, retirement planning, budget rules, an NPV comparison tool and Splitwise-style shared expenses. It is fully **bilingual (English / Malayalam)**.

The product began as a reverse-engineered version of the "Debt-Free Tracker" by Wiz Designs. It was extended with features from finance reels: money rules, budget multipliers, the freedom number and NPV.

**Two apps:**

| App | Who | URL (placeholder) |
|---|---|---|
| User app | Everyone | `https://app.<domain>` |
| Admin app | Users with `role = admin` only | `https://admin.<domain>` |

---

## 2. Final decisions

| Topic | Decision |
|---|---|
| Frontend | React 18 + Vite + TypeScript (strict), two PWAs in one pnpm monorepo |
| Backend | Supabase: Postgres + RLS, Auth, Storage, Edge Functions, pg_cron, Realtime |
| Supabase region | `ap-south-1` (Mumbai) |
| Hosting | Vercel, two projects (user and admin) |
| Email sender | Resend, through Supabase custom SMTP |
| OTP channels (v1) | **Email only** (6-digit codes). SMS and WhatsApp later |
| Password reset | Self-service email code. Optional recovery code as backup. Admin can also act (§8.4). The prototype's "ask admin" request flow is **removed** |
| Split | **Real shared groups**: invite by email or phone, everyone sees and adds expenses, realtime |
| Pricing | **Free in v1**. Plans, subscriptions and entitlements are designed and stubbed so a subscription can be switched on later (§17) |
| Reminders (v1) | **Web push** to the installed PWA, and **calendar export (.ics)** |
| Languages | English and Malayalam, switchable at any time |
| Currency | Display-only choice: INR (default), AED, SAR, QAR, KWD, OMR, BHD, USD, GBP, EUR. No conversion |
| App name | Working name "Debt-Free Tracker". Final name and domain to be decided (§23). Keep them in one config file |
| First admin | `you@example.com`, auto-promoted on sign-up through an allowlist (§9.4) |

### 2.1 What changes from the prototype

| Prototype (reference/) | Production |
|---|---|
| Data kept in the browser on one device | Data stored per account in Supabase, so it's the same on every device |
| Admin sees only accounts on the same device | Admin sees every user, through admin-only RPCs |
| One-time code shown on screen (demo) | Real 6-digit email codes sent by Supabase through Resend |
| Text-me-a-code option | Removed in v1; SMS comes later |
| Ask-the-admin reset requests | Removed. Self-service email code or recovery code; admin can still send a reset email or set a temporary password |
| No email check at sign-up | Email verified with a 6-digit code at sign-up |
| Split members are just names | Real shared groups with invites and realtime updates |
| "Add 12 demo users" button | Staging only (`VITE_ALLOW_DEMO`) |
| Investment dues tracked from the day the feature launched | Tracked from the month each investment was added (`track_from`) |
| No reminders | Web push + .ics export, with a new **Reminders** drawer item |
| No billing | Plans, subscriptions and entitlements stubbed, switched off |
| `#hash` views | URL routes (React Router) |
| Hashed passwords stored in the browser | Supabase Auth handles passwords; recovery codes hashed server-side |

---

## 3. Architecture and repository layout

```
debt-free-tracker/
├─ apps/
│  ├─ user/                 # User PWA (Vite + React)
│  └─ admin/                # Admin PWA (Vite + React)
├─ packages/
│  ├─ core/                 # Pure TS: all calculations, due logic, formatters. No React, no Supabase
│  ├─ ui/                   # Design tokens (CSS variables), shared components, icons, animations
│  ├─ i18n/                 # en.json, ml.json + tiny t() helper
│  └─ api/                  # Supabase client, generated DB types, typed queries/mutations, hooks
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/           # SQL migrations (schema, RLS, functions, triggers, seed config)
│  ├─ functions/            # Edge Functions (Deno)
│  │  ├─ _shared/core/      # Build-time copy of packages/core (pure TS)
│  │  ├─ admin-user-action/
│  │  ├─ delete-account/
│  │  ├─ verify-recovery-code/
│  │  ├─ send-reminders/
│  │  └─ (future) razorpay-webhook/, create-subscription/
│  └─ seed/                 # sample data generator, staging demo users
├─ reference/               # Prototype: index.html, admin.html, icons (read-only reference)
├─ docs/BUILD_SPEC.md       # This file
├─ app.config.ts            # App name, short names, domains, theme colours, support email
└─ package.json / pnpm-workspace.yaml / turbo.json
```

- **The apps never compute business numbers inline.** They call `packages/core`.
- **The Edge Functions reuse `packages/core`.** A script copies it to `supabase/functions/_shared/core` before deploying, so `packages/core` must stay dependency-free.
- **Branding lives in `app.config.ts`:** the name, domains and theme colours. Nothing is hard-coded.

---

## 4. Tech stack and conventions

- **Routing:** React Router v6 (data routers). URL routes, not the prototype's `#hash` views.
- **Server state:** TanStack Query v5, persisted to IndexedDB for offline reading (`@tanstack/query-persist-client`).
- **Forms:** React Hook Form + Zod, with schemas shared with the API layer.
- **Client state:** keep it minimal. Use Zustand only for UI state (drawer, sheets, toasts, language).
- **Styling:** CSS custom properties from `packages/ui/tokens.css`, plus CSS Modules. Reproduce the prototype's look exactly (§5).
- **Charts:** small custom SVG components ported from the prototype: payoff area chart, vertical and horizontal bars, meters. No heavy chart library.
- **Dates:** `date-fns` with local dates only. Never use `toISOString()` for a calendar date, because date-only strings parse as UTC.
- **Money:** store `numeric(14,2)` in the DB. Calculate in JS numbers and round only for display.
- **PWA:** `vite-plugin-pwa` (Workbox, `generateSW`).
- **Tests:** Vitest for core and units, Playwright for end-to-end on a phone (390×844) and desktop (1280×900).
- **Lint/format:** ESLint + Prettier, with `noUncheckedIndexedAccess` turned on.
- **Accessibility:**
  - 44px touch targets and 16px inputs, so phones don't zoom.
  - Visible focus states and labelled controls.
  - Colour is never the only signal: "Overdue" is always written out as text too.

---

## 5. Design system, layout and motion

Match the prototype closely.

### 5.1 Colours (light / dark via `light-dark()`)

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#ffffff` | `#0d0e18` |
| `--ink` | `#14110f` | `#ecebf2` |
| `--mute` | `#5d5a66` | `#a4a3b6` |
| `--line` | `#e4e4ea` | `#252838` |
| `--panel` | `#f4f5f9` | `#151827` |
| `--blue` (primary) | `#1d2bd8` | `#8d96ff` |
| `--blue-soft` | `#e3e6fd` | `#1c2150` |
| `--red` (overdue only) | `#c4261c` | `#ff7d72` |
| `--red-soft` | `#fde8e6` | `#3a1618` |
| `--amber` (caution) | `#a86400` | `#f2b450` |
| `--ok` (paid / good) | `#1b7447` | `#5fd39a` |

**Category colours:**
- **Debt types:** loan `#1d2bd8`, gold `#b07a00`, card `#7a3fb8`, chitty `#0b8b88`, paylater `#d4561b`, lent `#2f8a4e`, borrowed `#6b6f80`.
- **Investment groups:** investments `#1b7447`, savings `#0b8b88`, insurance `#7a3fb8`. Goal `#b07a00`, split `#0b6e99`.
- **Budget buckets:** essentials `#1d2bd8`, fun `#c2185b`, debt `#d4561b`, goals `#b07a00`, investing `#1b7447`.
- **Goal categories:** see the prototype's `CCOL`.

Admin brand colour: `#14110f`, the dark icon.

**Theme:** follows the device's light or dark setting automatically. There is no theme switch in the app.

### 5.2 Typography

- **Display (titles, big figures):** Spectral 500/600, falling back to Noto Serif Malayalam 600.
- **Text:** Inter 400/500/600, falling back to Noto Sans Malayalam 400/600.
- **Sizes:** body 16px. Titles 30–40px, page hero figure `clamp(38px,6vw,56px)`. Nothing smaller than 12px.
- **Numbers:** tabular numerals in figures, Indian digit grouping for INR (₹1,23,456).

### 5.3 Layout

- **Header (sticky):**
  - Left: the **avatar button**, which opens the drawer, then the brand mark and name.
  - Right: the primary **"+" button**, which opens the Add menu.
  - The language button appears in the header **only on sign-in screens**. Once signed in, language lives in the drawer.
- **Bottom navigation:** on phones and windows ≤760px it is **fixed at the bottom**. On wider screens it shows as top tabs under the header.
  - Final order: **Home · Debts · Savings · Split · Calendar**. Home is at the **left end**.
  - There is no "More" tab.
- **Drawer:** slides in from the left, opened by the avatar (§7.11).
- **Breakpoints:** 760px (navigation position), 860px (two-column layouts collapse), 600px (tables stack into labelled rows).
- **Content width:** max 1180px, side gutters at least 16px. No horizontal scrolling at 360px.
- **Sheets:** bottom sheets on phones, centred dialogs ≥700px. Close on backdrop tap, the × button or Esc.
- **Toasts:** bottom centre, above the tab bar on phones. Show for 5 seconds, with **Undo** after changes.
- **Destructive actions:** two-tap confirmation. The button turns red and reads "Tap again to delete".

### 5.4 Motion (user app)

Port from the prototype. Every animation must be disabled under `prefers-reduced-motion: reduce`.

- **Bottom navigation:**
  - A blue indicator **slides** to the active tab (transform transition 0.38s, `cubic-bezier(.2,.9,.25,1)`).
  - The active icon **pops** (scale 0.7 → 1.18 → 1).
  - On phones, a soft blue **pill** sits behind the active icon.
  - Icons shrink slightly on press.
- **Page change:** content fades up 12px over 0.34s.
- **Staggered entry:** list rows, stat tiles and cards fade up with a 40ms step.
- **Numbers:** stat figures **count up** (750ms, ease-out cubic) when a page opens.
- **Charts and bars:** the payoff line **draws in** (stroke-dashoffset, 1.2s) and the area fades in. Meters and bars **grow** from the left (scaleX).
- **Taps:** buttons, chips and cards press to scale 0.96–0.98. The "+" icon rotates 90°. Toasts slide up. Sheets slide up, and the drawer slides in from the left.
- **Repeat renders:** don't re-animate a page when only its data changes, for example after Mark paid.

### 5.5 Icons

Use simple stroke icons (1.8px) as in the prototype, one for each debt type, investment group, goal, split and drawer item. App icons are in `reference/`: `icon-192/512.png` (blue) and `icon-admin-192/512.png` (dark with a shield badge).

---

## 6. User app: navigation map

```
Sign in / Create account / Forgot password / Verify email code / Recovery code / Set new password
└─ App (signed in)
   ├─ Home
   ├─ Debts  ─ sub-tabs: My debts · Payoff plan · Breakdown · Credit cards
   ├─ Savings ─ sub-tabs: Investments · Goals · Retirement · Compare · Budget
   ├─ Split   ─ Groups list → Group detail
   ├─ Calendar
   ├─ "+" Add menu: Debt or loan · Investment or insurance · Savings goal · Shared expense
   └─ Drawer (avatar): Profile · Change password · Language · Currency · EMI calculator ·
                       Prepayment calculator · Your data · Reminders · Install the app ·
                       [Admin console ↗ — admins only] · Sign out · Delete account
```

- **Disabled features are hidden everywhere:** a feature switched off by an admin (§12) disappears from tabs, sub-tabs, the drawer and the Add menu. Its routes redirect to Home.
- **Remembered tab:** Savings remembers the last sub-tab the user opened.

---

## 7. User app: screens and behaviour

### 7.1 Home

Top to bottom:

1. **Announcement banner**, if the admin has set one (amber tint).
2. **Sample data note**, if sample data is loaded, with a "Clear samples" button.
3. **Hero:**
   - "You can be debt-free by **{Month YYYY}**".
   - Below it: "{duration} · with your plan: {Avalanche|Snowball} + {extra}/mo · **{x} sooner**".
   - If the debts never finish at current payments: "Not at these payments" in red.
4. **Payoff chart:** a filled area for "Your plan" and a dashed line for "Minimum payments only". The x-axis shows years, the y-axis compact amounts (₹12.5L), with an end label on the debt-free month.
5. **Stat tiles:**
   - Total owed, with the number of debts.
   - Still due this month, red if anything is overdue, with "{paid} paid so far this month".
   - Money to collect, with the number of people.
   - Saved and invested, with net worth (estimated) underneath. This tile links to Investments.
6. **Next payment card:** the next unpaid debt due, with "Mark paid" and "Record payment". The card turns red if overdue ("Overdue · N days late").
7. **This month's dues:** overdue first, then upcoming, then paid this month. Each row has a type icon, name, status and date, the amount, and a **Mark paid** button.
8. **Investments and premiums due:** tracked investment payments due in the next 15 days, overdue ones, and those paid this month, each with **Mark paid** (§11.6).
9. **Monthly summary · {Month YYYY}:** a table of name, status (Paid / Overdue / Upcoming) and amount. Totals show "Paid this month", "Still due" and "Total owed", with a **Copy summary** button that copies plain text for WhatsApp.

**Empty state:** "No debts yet", with "Add first debt" and "Load sample data".

### 7.2 Debts → My debts

- **Filter chips:** All plus each debt type the user actually has.
- **Sort:** by due date, balance or interest rate.
- **Each row:** type icon, name, a meta line that depends on type, balance, and due date or "Overdue".
  - Loan: "EMI ₹x · y%".
  - Gold: "Interest ₹x · Renew by {date}".
  - Card: "{n}% of limit used", with a usage meter.
  - Chitty: "{paid} of {total} months paid".
  - Lent and borrowed: "To collect / Due {date}".
- **Closed section:** closed debts are listed as "paid off".
- **Debt detail sheet:**
  - Type label and a progress bar (paid against the original amount).
  - Fields for the type. For loans, months left and the payoff month, or "Never: EMI is below the monthly interest".
  - Next due, notes, and the last 12 payments with the interest part shown.
  - Actions: Record payment (for money lent, "Record money received"), Edit, Mark as closed or Reopen, Delete (two-tap).
- **Add / edit debt:**
  - Step 1: pick one of 7 types from a grid.
  - Step 2: the fields for that type (§9.3 `debts`), with required fields marked `*`.
  - **Validation:** no negative amounts, due day 1–31, rate 0–60%.
  - **Auto-fill:** for a loan with no EMI but a tenure, the EMI is calculated. For a gold loan with no monthly interest, it's balance × rate ÷ 1200.
- **Payment sheet:**
  - Amount, pre-filled with the amount due, and date, defaulting to today.
  - Cards get chips for "Full bill · ₹x" and "Minimum · ₹y".
  - Mark-paid effects for each type are in §11.2.

### 7.3 Debts → Payoff plan

- **Strategy:** Avalanche ("Highest interest first. Saves the most money.") or Snowball ("Smallest balance first. Quick wins keep you going.").
- **Extra each month:** a slider from 0 to 50,000 in steps of 500, plus a number input. It's saved to the user's settings and also used on Home.
  - Note under it: "When a debt is paid off, its payment rolls on to the next debt."
- **Result hero:** the debt-free month, plus "{n} sooner, {₹} less interest than paying only the minimums".
- **Chart:** your plan against minimum payments only.
- **Comparison table:** Avalanche, Snowball and Minimum only, each with debt-free month and total interest. The cheaper strategy is tagged "saves more".
- **Payoff order:** a numbered list with each debt's payoff month.

### 7.4 Debts → Breakdown

- **By type:** horizontal bars with amount and %, in type colours.
- **By lender:** the top 8 lenders, falling back to the debt name.
- **What your debts cost each month:**
  - A table of name and balance, rate, and interest per month (balance × monthly rate).
  - Sorted highest first, with a total row. Rates ≥ 24% are shown in red.
  - Note: "This money does not reduce what you owe."

### 7.5 Debts → Credit cards

- **Totals:** overall usage %, total bill, and available credit out of the total limit. An overall meter shows a 30% marker.
- **Each card:**
  - Due status, plus a usage meter: ≤30% is "Good" (green), ≤70% "Caution" (amber), more is "High" (red).
  - Bill, minimum due (the larger of the stated minimum, ₹200, or 5% of the bill, capped at the bill), and limit.
  - Interest if only the minimum is paid: (bill − minimum) × APR ÷ 12, shown in red per month.
  - Buttons: **Pay bill** (payment sheet) and **Edit**.
- **No cards yet:** an empty state with "Add a credit card".

### 7.6 Savings → Investments

- **17 kinds in 3 groups:**

| Group | Kinds (default expected return %) |
|---|---|
| Investments | Mutual fund SIP (12), lump sum (12), stocks (12), NPS (10)\*, PPF (7.1)\*, EPF/VPF (8.25)\*, gold/SGB (8) |
| Savings and deposits | RD (6.5), FD (7), post office (7.5), Sukanya Samriddhi (8.2), savings account (3) |
| Insurance | Term life, health, LIC/endowment, ULIP (8), vehicle |

  \* "Counts toward my retirement" is ticked by default for these.

  The default rates are typical figures. Label them "typical rate, change it to yours".

- **Fields:**
  - Name\*, provider, amount each time\* ("Premium each time" for insurance), how often (monthly, quarterly, half-yearly, yearly, one-time), start date\*.
  - Tenure in years and months (0–11). **Blank means ongoing until stopped.**
  - Expected return % (not for insurance, except ULIP).
  - Insurance only: cover / sum assured, and an optional maturity benefit.
  - Current value (optional; blank means estimate it), counts toward retirement, notes.
- **Live preview while typing:** "Ends {date} · {n} payments · ₹{total} in total" and "Value at maturity (est.)". Ongoing investments show "Ongoing · ₹{per year} a year · in 10 years ≈ ₹x".
- **Stat tiles:**
  - Estimated value now, with gain underneath.
  - Invested so far (growing types only), with "+ ₹x premiums paid".
  - Going out each month (normalised), and life cover (term, LIC, ULIP).
- **Due in the next 30 days:** rows with **Mark paid**.
- **Group lists:** each row shows amount and frequency, the end date or ongoing/matured/stopped/starts, the value or cover on the right, and a progress bar of payments made out of the total.
- **Detail sheet:**
  - Provider, frequency, start, end, payments ("k of n paid"), next payment, invested, value now, maturity value, rate, total you put in, cover, maturity benefit.
  - **"Mark next payment paid"**, Edit, Stop/close or Resume, Delete.

### 7.7 Savings → Goals

- **20 categories:** Travel, House / down payment, Education, Wedding, Festivals, Birthdays and gifts, Family emergency fund, Vehicle, Phone and gadgets, Medical, Home repairs, Gold and jewellery, Pilgrimage, Child's future, Parents' care, Yearly bills (insurance, fees), Own business, Charity and offerings, Pets, Other.
- **Fields:** goal name\*, category, saving each month\*, amount you need\*, starting month\*, already saved, need it by (optional month).
  - A tick box: **"Keep it in a savings account (adds 3% a year simple interest, credited every quarter)"**, on by default.
- **Live preview:** payments needed (and "without interest: n" when they differ), ready by month, interest earned. If the goal will be late: "That's after you need it. Save ₹x a month to be ready in time."
- **Stat tiles:** going into goals each month, saved so far (%), all goals together.
- **Budget note:** "Your goals take ₹x a month. Your budget's Cushion and goals line is ₹y." It turns red if goals exceed the line.
- **Timeline:** one bar per active goal on a shared month axis, with year ticks, a "today" line, the bar filled to the saved %, and a red marker at the need-by month.
- **Goal cards:** category dot, name, saved of target, a progress bar, and "₹x/mo · n payments · Ready by {Mon YYYY} · +₹interest". A "3%" tag shows for savings-account goals.
- **Detail sheet:** Edit, Mark as achieved or Reopen, Delete.
- **Assumption (v1):** the saved amount assumes every monthly payment since the start was made. Show this note: "Saved amounts assume you have kept up every monthly payment since the start."

### 7.8 Savings → Retirement

- **Inputs, all editable:**

| Input | Default |
|---|---|
| Your age | From date of birth |
| Retirement age | 60 |
| Plan until age | 85 |
| Monthly expenses today | 45,000 |
| Inflation | 6% |
| Return before retirement | 10% |
| Return after retirement | 7% |
| Yearly step-up for the new SIP | 10% |
| Other retirement savings now | 0 |
| Include investments marked for retirement | On (shows the count and current value) |

- **Outputs:**
  - "₹{today} a month today becomes ₹{then} a month at {age}".
  - Big: "You need ₹{corpus} by age {retirement age}".
  - Chart: "With the new SIP" (area) and "Current path" (dashed, drawn on top).
  - Tiles: your investments could grow to ₹x (from ₹y today), shortfall (or "Your current investments cover it"), and "Add a monthly SIP of ₹flat, or start lower and raise it {s}% a year: ₹stepUp".
  - "On your current path, the money lasts until age N", or "past age {plan-until}".
  - Note: "Assumes returns and inflation stay steady… review this once a year."
- **Formulas:** §11.9.

### 7.9 Savings → Compare (NPV)

This comes from the "Learn with Lukman" CMA reel.

- **Options:** up to 4, each with a name, initial outlay (year 0, never discounted) and yearly cash inflows. Years can be added and removed.
- **Discount rate:** a big input plus chips for FD 7%, 10%, Equity 12%, and "Your loan X%" (the user's highest active loan rate).
- **Rounding toggle:** "Use 3-digit PV factors (exam tables)", **on by default** so results match CA/CMA answers.
- **Each option shows:**
  - Bars of inflow by year, and a table of year, inflow, PVF (3 decimals) and PV, with Σ.
  - Present value of inflows and the initial outlay.
  - An **NPV box**: Accept (green) if > 0, Reject (red) if < 0, Indifferent (amber) if = 0.
  - Simple profit (not discounted), IRR, payback period and discounted payback.
- **Verdict:** "{best} has the highest NPV: worth ₹x more than it costs, in today's money at r%". If every option is negative: "None of these options earns more than r%…". If simple profits are equal: "Each option shows the same simple profit of ₹x. Timing is what separates them."
- **Extras:** a "How NPV works" panel with 5 points (port from the prototype) and "Load the auto vs rambutan example".
- **Default example:** Electric auto (cost 3,00,000; inflows 1,60,000 / 1,20,000 / 80,000) against Rambutan farm lease (3,00,000; 80,000 / 1,20,000 / 1,60,000) at 10%.

### 7.10 Savings → Budget

Budget rules come from three money-rules reels.

- **Monthly take-home income:** defaults to profile annual income ÷ 12, and can be edited here.
- **Rule sets:**

| Preset | Essentials | Fun | Debt | Cushion and goals | Investing |
|---|---|---|---|---|---|
| Six money rules | 50 | 5 | 0 | 25 | 20 |
| Five multipliers | 55 | 5 | 10 | 15 | 15 |
| India, debt first | 50 | 5 | 20 | 10 | 15 |
| Custom | user % (must total 100; error if not) | | | | |

- **Display:** a split bar, plus a row for each bucket with a description, %, and ₹ per month.
- **Check against your debts:**
  - Inputs: rent or home loan EMI (pre-filled from home loans), and what you spend on essentials.
  - **Housing % of income:** ≤30% Good, ≤35% Caution, otherwise High.
  - **All EMIs and minimums % of income:** ≤30% Good, ≤40% Caution, otherwise High. Note: "Lenders usually see more than 40–50% of take-home as high".
  - **Essentials** against the essentials bucket.
  - **Debt payoff budget** against minimums excluding the home loan. If there's money left over, a button reads "Use ₹x as the extra payment in my Plan" and sets the Payoff extra. If it's short, explain how much and suggest taking it from goals or fun. The "Six money rules" preset has no debt line, so say so.
- **Emergency fund:** savings you have now. Target is 3–6 months of essentials, with the months covered and the time to reach 3 months using the Cushion and goals amount.
- **Freedom number:**
  - Monthly spending (income − investing) × multiplier, where multiplier = 12 ÷ withdrawal rate.
  - Withdrawal-rate chips: 4% (×300), 3.5% (×343), 3% (×400), with a note that the reels use 4% but Indian planners often suggest 3–3.5%.
  - Inputs: investments now, and return after inflation (default 5%).
  - "Investing ₹x a month gets you there in about {duration}".

### 7.11 Drawer (avatar, top left)

- **Header:** avatar, name, email and role tag.
- **Items, in order:**
  1. **Profile:** photo (upload, resized to 192px, or remove), full name, email, Indian mobile (+91), **annual income** with "≈ ₹x a month" worked out live, date of birth with age worked out live, and "Save profile". Shows role and "Member since".
  2. **Change password:** current password, new password with a strength meter, confirm. Below it, the recovery code panel ("Get a new recovery code"; the old one stops working) if that feature is on.
  3. **Language:** an inline **English | മലയാളം** switch that applies instantly.
  4. **Currency:** a sheet listing the 10 currencies with code and name. Display only.
  5. **EMI calculator:** principal, rate and tenure give monthly EMI, total interest and total paid, plus a **year-by-year table** (principal against interest bars, then the balance).
  6. **Prepayment calculator:** pick a loan, enter a prepay amount, then choose shorter tenure or lower EMI. Shows months saved, interest saved and new EMI.
  7. **Your data:** download backup (JSON), restore from file, load sample data, erase all my data (two-tap), plus the privacy note and disclaimer.
  8. **Reminders** *(new for v1, §13)*: push on/off, days before, time, test notification, and "Export to calendar (.ics)".
  9. **Install the app:** hidden when already installed (§14.2).
  10. **Admin console ↗:** **only rendered when `profile.role = 'admin'`**. It opens the admin app URL. Non-admins must never see it, and the user app has no admin routes.
  11. **Sign out.**
  12. **Delete my account:** a confirm sheet, then two-tap. Deletes the profile and all data. If this is the last admin and other users exist, it's blocked with "Keep at least one admin."

### 7.12 "+" Add menu

| Item | Opens |
|---|---|
| Debt or loan | Type grid |
| Investment or insurance | Kind grid |
| Savings goal | Goal form |
| Shared expense | No groups: create a group first. One group: its expense form. Several: pick a group |

### 7.13 Split (shared expenses)

**Groups list:**
- Tiles: "Others owe you" and "You owe others" across all groups.
- Group cards: name, members, expense count, total spent, and your balance ("You are owed ₹x" green / "You owe ₹x" red / "Settled up").
- A "New group" button.

**Group detail:**
- "‹ All groups", the group name, **Add expense**, **Settle up**, member chips and Edit.
- Tiles: your balance, total spent, and your share.
- **Balances:** a diverging bar for each member, centred on zero.
- **Fewest payments to settle:** a simplified debt list (§11.12). Each row has **Record payment**, plus **Track in Debts** when you're one of the two people.
  - Track in Debts creates a "Money borrowed" or "Money lent" debt, due in 30 days, with the group name as its note.
- **Copy summary:** plain text of balances and suggested payments.
- **Activity:** expenses and payments, newest first.
  - Each expense row shows a date block, title, "{payer} paid ₹x · category", and on the right "you lent ₹x" / "you borrowed ₹y" / "not involved".

**Forms:**
- **Expense:** what it was for\*, amount\*, paid by, date, and category (Food, Travel, Stay, Fuel, Groceries, Rent, Bills, Shopping, Fun, Other).
  - Split modes: **Equally**, **Exact amounts**, **Percent**, **Shares**. Members are tick boxes; non-equal modes add a value input for each.
  - Live check: "₹x each for n people", "₹x still to assign", "too much", or "x% / 100%". Saving is blocked until the split is valid.
  - Switching mode pre-fills equal values.
- **Expense detail:** each member's share, Edit, Delete.
- **Payment (settle up):** who paid, to whom, amount, date. Edit and delete are allowed.
- **Group form:**
  - Group name\* and members (you + at least one other).
  - **Invite by email or Indian mobile.** Members who don't have an account yet appear as placeholders.
  - Members who appear in expenses can't be removed. Only the group owner can delete the group.

**Shared behaviour (new with Supabase):**
- Every member who has joined sees the same group in realtime and can add expenses and payments.
- An invite is linked automatically when that email or phone signs up (§9.6).
- Optional push notification "Rahul added Dinner ₹2,400 to Munnar trip", respecting reminder preferences.

### 7.14 Calendar

- **Month grid** starting Monday, with previous/next buttons. Today is outlined, the selected day filled.
- **Dots:** one per due item, in its type colour. Paid items show a grey dot.
- **Overdue days** in the current month get a red tint.
- **Shown:** debt due days (dates clamped to the month's length), lump-sum due dates (Pay Later, lent, borrowed), gold loan renewal dates, and investment or premium payment dates.
- **Side panel:** the selected day's items. Tapping one opens its detail.
- **Legend:** only the types present that month.

### 7.15 Sample data

"Load sample data" inserts a Kerala household and marks every inserted row `is_sample = true`. "Clear samples" deletes just those rows. Port the exact sample set from the prototype's `sample()`, `sampleWealth()` and `sampleSplit()`:
- SBI home loan, Activa scooter loan (overdue), HDFC and SBI cards, a 24 g gold loan, a KSFE chitty, a phone EMI, Simpl, money lent to Anil, money borrowed from Suresh.
- 9 investments, including a term plan, health cover and LIC.
- 5 goals: Onam, Goa trip, emergency fund, school fees, new phone.
- 2 split groups, Munnar trip and Flat 4B. The other members are placeholders.

---

## 8. Admin app

A separate PWA with its own URL, manifest, dark icon and service worker. Its name is "Debt-Free Tracker Admin", shortened to "DFT Admin".

### 8.1 Access

- **Sign-in only, with no sign-up link.** Email or mobile plus password, and "Forgot password" (the same email-code flow).
- **Members are turned away:** after signing in, if `profile.role !== 'admin'`, sign out straight away and show "This account does not have admin access."
- **No accounts at all:** show "There are no accounts yet. Create the first account in the user app. It becomes the admin." with a link to the user app.
- **Header:** brand "DFT Admin", a language toggle and Sign out.
- **Navigation:** a left sidebar on desktop, scrollable tabs on phones.
  - Items: **Dashboard · Users · Feature controls · Open the user app ↗ · Sign out**.

### 8.2 Dashboard

**KPI tiles** (2 across on phones, 3 on desktop):
- Users (Admins: n).
- Active in 7 days (% of users).
- New this month.
- Debt tracked (average debt per user who has debts).
- Invested.
- Users who may need help (EMI burden > 40%).

**Charts:**
- Sign-ins over the last 14 days (vertical bars).
- New users by month, last 6 months.
- Most used features, top 10, from screen views.
- Debt by type across all users (amount, in type colours).
- Users by age: under 25, 25–34, 35–44, 45–54, 55+.
- Users by monthly income: under ₹25K, ₹25K–50K, ₹50K–1L, ₹1L–2L, ₹2L+.

**Users who may need help:** EMI burden over 40% of monthly income, **or** any overdue payment. Sorted by burden, top 8. Each row shows burden % and overdue count, and opens the user's detail.

**Demo users:** staging only, behind the env flag `VITE_ALLOW_DEMO=true`. "Add 12 demo users" and "Remove demo users". Demo users have `is_demo = true` and can't sign in. Port the generator from the prototype's `addDemo()`, with loan sizes scaled to income.

### 8.3 Users

- **Search:** name, email or mobile.
- **Filter chips:** All, Active 7 days, Admins, Disabled, Demo.
- **Count** shown as "n / total".
- **Table:** User (avatar, name, email), Mobile, Joined, Last active ("Today", "Yesterday", "n days ago", "Never"), Owes, and Status tags (Admin, Disabled, Demo, Active). On phones the table stacks into labelled rows.
- **Copy as CSV:** name, email, mobile, joined, last active, role, status, owes, monthly EMIs, income.

### 8.4 User detail (read-only view of their data)

- **Profile:** avatar, name, email, mobile, age, monthly income, and role/status tags.
- **Actions:**
  - **Send password reset email** (preferred).
  - **Set temporary password:** generates a strong password, shows it once with Copy, and sets `must_change_password`.
  - **Make admin / Remove admin:** at least one admin must always remain.
  - **Disable / Enable:** bans or unbans in Supabase Auth.
  - **Delete:** two-tap.
- **Notice:** "Read-only view of this user's data."
- **Tiles:** Owes (number of debts, overdue count), Monthly EMIs (EMI burden %), Invested, Goals saved (goals count and split groups count).
- **Tables:**
  - Debts: name, type, balance, rate, status. Full width.
  - Investments: name and kind, amount and frequency, value or cover.
  - Goals: name, saved of target, ready by.
- **Activity:** sign-ins, last sign-in, last active, joined, and the top 6 features used.
- **Audit log:** every view of a user's data and every action is written to `admin_audit` (§9.3).

### 8.5 Feature controls

Switches that apply instantly to every user through Realtime:

| Group | Flags |
|---|---|
| Sign-in | New sign-ups · Reset with an email code · Reset with a recovery code |
| Debts | Payoff plan · Debt breakdown · Credit cards |
| Savings | Investments · Goals · Retirement planner · Compare (NPV) · Budget rules |
| Other tools | Split expenses · Calendar · EMI calculator · Prepayment calculator · Currency choice |

**Announcement:** a text area (max 240 characters) shown at the top of every user's Home. Blank hides it. Save with "Save announcement".

---

## 9. Data model (Supabase Postgres) and security (RLS)

All tables live in `public` and have **RLS enabled**. Money columns are `numeric(14,2)`, and every table has `created_at` / `updated_at` (keep `updated_at` current with a trigger).

### 9.1 Enums

```sql
create type user_role   as enum ('user','admin');
create type debt_type   as enum ('loan','gold','card','chitty','paylater','lent','borrowed');
create type pay_freq    as enum ('monthly','quarterly','half','yearly','once');
create type invest_kind as enum ('sip','lumpsum','stocks','nps','ppf','epf','gold','rd','fd','postoffice','ssy','savings','term','health','lic','ulip','vehicle');
create type goal_cat    as enum ('travel','house','education','wedding','festival','birthday','emergency','vehicle','gadget','medical','renovation','gold','pilgrimage','child','parents','yearly','business','charity','pet','other');
create type split_mode  as enum ('equal','exact','percent','shares');
create type split_cat   as enum ('food','travel','stay','fuel','groceries','rent','utilities','shopping','fun','other');
```

### 9.2 Helper functions

```sql
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin' and not disabled);
$$;

create function public.is_group_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from split_members where group_id = g and user_id = auth.uid());
$$;
```

### 9.3 Tables (columns)

**profiles** (1:1 with `auth.users`, created by trigger)
`id uuid pk → auth.users on delete cascade`, `full_name text not null`, `email text not null unique`, `phone text unique check (phone ~ '^[6-9][0-9]{9}$')`, `dob date not null`, `annual_income numeric(14,2)`, `monthly_income numeric(14,2) generated always as (round(coalesce(annual_income,0)/12)) stored`, `avatar_path text`, `role user_role default 'user'`, `lang text default 'en' check (lang in ('en','ml'))`, `currency text default 'INR'`, `must_change_password bool default false`, `disabled bool default false`, `is_demo bool default false`, `install_prompt_seen bool default false`, `last_login_at timestamptz`, `last_active_at timestamptz`, `login_count int default 0`.

**user_settings** (1:1)
`user_id pk → profiles`, `strategy text default 'avalanche' check in ('avalanche','snowball')`, `extra_monthly numeric default 0`, `last_savings_tab text`, `budget jsonb` (preset, custom split, housing override, essentials spend, emergency savings, investments now, real return, withdrawal rate), `retirement jsonb` (ret_age 60, life 85, exp 45000, infl 6, pre 10, post 7, step 10, other 0, use_inv true), `npv jsonb` (rate 10, round true, options[]), `reminders jsonb` (push bool, days_before 1, time '08:00', tz 'Asia/Kolkata').

**debts**
`id uuid pk default gen_random_uuid()`, `user_id uuid not null → profiles on delete cascade`, `type debt_type not null`, `sub_type text` (loan: home/vehicle/personal/education/phone/coop/other; chitty: ksfe/private; paylater: amazon/flipkart/simpl/lazypay/other), `name text not null`, `lender text`, `balance numeric not null check (balance>=0)`, `original_amount numeric`, `interest_rate numeric(5,2) default 0 check (interest_rate between 0 and 60)`, `emi numeric`, `tenure_months int`, `due_day smallint check (due_day between 1 and 31)`, `monthly_interest numeric`, `renewal_date date`, `credit_limit numeric`, `min_due numeric`, `instalment numeric`, `total_months int`, `months_paid int`, `chitty_value numeric`, `prize_taken bool`, `due_date date`, `notes text`, `closed bool default false`, `closed_at timestamptz`, `is_sample bool default false`, `split_group_id uuid null`.

**debt_payments**
`id`, `debt_id → debts on delete cascade`, `user_id`, `paid_on date not null`, `amount numeric not null check (amount>0)`, `interest_part numeric`, `principal_part numeric`.

**investments**
`id`, `user_id`, `kind invest_kind`, `name`, `provider`, `amount numeric not null`, `freq pay_freq not null`, `start_date date not null`, `tenure_years int`, `tenure_months int check (tenure_months between 0 and 11)`, `expected_return numeric(5,2)`, `cover_amount numeric`, `maturity_benefit numeric`, `current_value numeric`, `for_retirement bool default false`, `notes`, `track_from date not null default date_trunc('month', now())::date`, `stopped bool default false`, `stopped_on date`, `is_sample bool default false`.

**investment_payments** (marks a scheduled due date as paid)
`id`, `investment_id → investments cascade`, `user_id`, `due_date date not null`, `paid_on date not null default current_date`, `amount numeric`, `unique (investment_id, due_date)`.

**goals**
`id`, `user_id`, `name`, `category goal_cat`, `monthly_amount numeric not null`, `target_amount numeric not null`, `start_month date not null` (first of the month), `already_saved numeric default 0`, `need_by_month date`, `savings_account bool default true`, `achieved bool default false`, `is_sample bool default false`.

**split_groups**: `id`, `name`, `created_by uuid → profiles`, `is_sample bool default false`.

**split_members**: `id`, `group_id → split_groups cascade`, `user_id uuid null → profiles` (null means a placeholder that hasn't joined), `display_name text not null`, `invite_email text`, `invite_phone text`, `role text default 'member' check in ('owner','member')`, `joined_at timestamptz`.

**split_expenses**: `id`, `group_id`, `title`, `amount numeric not null check (amount>0)`, `paid_by uuid → split_members`, `spent_on date`, `category split_cat`, `mode split_mode`, `created_by uuid → profiles`.

**split_expense_shares**: `expense_id → split_expenses cascade`, `member_id → split_members`, `value numeric not null` (weight, %, or exact ₹, depending on mode), `share_amount numeric not null` (worked out by `core.shares`), `primary key (expense_id, member_id)`.

**split_settlements**: `id`, `group_id`, `from_member`, `to_member`, `amount numeric check (amount>0)`, `paid_on date`, `created_by`.

**recovery_codes**: `user_id pk`, `code_hash text`, `salt text`. **No client access**: only the Edge Function may read or write it.

**app_config**: `key text pk` (`features`, `announcement`, `billing`), `value jsonb`, `updated_by`, `updated_at`.

**login_events**: `id bigserial`, `user_id`, `app text check in ('user','admin')`, `at timestamptz default now()`, `user_agent text`.

**usage_daily**: `user_id`, `screen text`, `day date`, `count int`, `primary key (user_id, screen, day)`.

**push_subscriptions**: `id`, `user_id`, `endpoint text unique`, `p256dh`, `auth`, `user_agent`.

**notifications_log**: `id`, `user_id`, `kind`, `ref_type`, `ref_id`, `due_date`, `sent_at`, `unique (user_id, kind, ref_type, ref_id, due_date)`.

**admin_allowlist**: `email text pk`. Seeded with `you@example.com`.

**admin_audit**: `id`, `admin_id`, `action`, `target_user`, `details jsonb`, `at`.

**plans** and **subscriptions**: future billing (§17). Create the tables now; leave them unused.

### 9.4 Triggers and seed

**`handle_new_user` (after insert on `auth.users`):**
- Insert a `profiles` row from `raw_user_meta_data`: full_name, phone, dob, annual_income, lang.
- Set `role = 'admin'` if the email is in `admin_allowlist`.
- Insert a `user_settings` row.
- **Link split invites:** `update split_members set user_id = new.id, display_name = <name>, joined_at = now() where user_id is null and (lower(invite_email) = lower(new.email) or invite_phone = <phone>)`.

**Protect sensitive columns:** a `before update` trigger on `profiles` blocks non-admins from changing `role`, `disabled`, `is_demo` and `must_change_password`. Users may clear their own `must_change_password` through an RPC after setting a new password.

**Seed:**
- `insert into admin_allowlist values ('you@example.com');`
- `app_config.features`: every flag `true`.
- `app_config.announcement = ''`.
- `app_config.billing = {"enabled": false}`.

### 9.5 RLS policies (summary)

| Table | Select | Insert / Update / Delete |
|---|---|---|
| profiles | own row, or `is_admin()`; also co-members of a shared group (name and avatar only, through a view `member_profiles`) | update own (guarded by trigger); admin changes go through an Edge Function |
| user_settings, debts, debt_payments, investments, investment_payments, goals | `user_id = auth.uid()` or `is_admin()` (read-only for admin) | `user_id = auth.uid()` only |
| split_groups | `is_group_member(id)` or admin | insert by any signed-in user (who becomes owner); update or delete by owner only |
| split_members | `is_group_member(group_id)` | insert or update by group members; delete only if the member isn't referenced and you're the owner |
| split_expenses, split_expense_shares, split_settlements | `is_group_member(group_id)` | insert, update or delete by group members |
| app_config | everyone, including signed-out visitors (needed for the `registration` flag before sign-in) | `is_admin()` only |
| login_events, usage_daily | admin | insert own (through RPC) |
| push_subscriptions | own | own |
| notifications_log, recovery_codes | none (service role only) | none |
| admin_audit | admin | admin (insert only) |

### 9.6 RPC / SQL functions

**User side:**
- `email_for_identifier(id text) returns text`: resolves a mobile number to an email for login. Security definer, rate-limited, and returns null without revealing whether the account exists.
- `log_login(app text)`.
- `log_screen(screen text)`: upserts `usage_daily` (+1) and updates `last_active_at`.
- `clear_must_change()`.

**Admin side** (all check `is_admin()`):
- `admin_dashboard()`: KPIs and chart series as JSON.
- `admin_users(search text, filter text)`: the users list with "owes" and last active.
- `admin_user_detail(uid uuid)`: profile, debts, investments, goals and activity. Also writes `admin_audit` "view_user".

---

## 10. Authentication and account flows

**Supabase Auth settings:**
- Email + password, with **Confirm email** turned on.
- Email templates use **6-digit codes** (`{{ .Token }}`) for sign-up confirmation and password recovery. Code lifetime 10 minutes.
- Custom SMTP through Resend.
- Leaked-password protection on, if your Supabase plan includes it.
- Cloudflare Turnstile CAPTCHA on sign-up, sign-in and reset.

### 10.1 Sign up (user app only; hidden when the `registration` flag is off)

**Fields** (from the prototype, with "Monthly income" **replaced by "Annual income (₹)"**):
- Profile photo (optional; resized client-side to a 192px JPEG).
- Full name\*, email\*.
- Mobile number\*: shows a "+91" prefix and accepts spaces, +91 or a leading 0. Normalised to 10 digits and validated against `^[6-9]\d{9}$`.
- Annual income (₹), with "≈ ₹x a month" worked out live.
- Date of birth\*, with age worked out live. Age must be 13–110.
- Password\* with a **strength meter**, and confirm password\*.

**Password strength** (same as the prototype):
- Checklist: 8+ characters, upper and lower case, a number, a symbol, not a common password.
- Score 0–4, plus a bonus point at 12+ characters. Labels: Too weak / Weak / Fair / Good / Strong.
- **Must reach "Good"**: a score of at least 3, with length ≥8 and not common.

**Steps:**
1. Call `supabase.auth.signUp({ email, password, options: { data: { full_name, phone, dob, annual_income, lang } } })`.
2. **Verify email** screen: enter the 6-digit code, checked with `verifyOtp({ email, token, type: 'email' })`. Offer "Resend code" after 60 seconds.
3. **Recovery code** screen (if the `recovery` flag is on): show a 12-character code once (format `XXXX-XXXX-XXXX`, from an alphabet without 0/O/1/I), with Copy and "I've saved it". It's stored hashed through the Edge Function `verify-recovery-code` (mode `create`).
4. **Welcome install sheet** (once per user, §14.2).
5. Copy profile values into settings: Budget income = annual ÷ 12, Retirement age = age.

**Errors:** reuse the prototype's copy, for example "An account with this mobile number already exists."

### 10.2 Sign in

- **Identifier:** email or mobile. A mobile number goes through `email_for_identifier` first, then `signInWithPassword`.
- **Remember me:** "Keep me signed in on this device" uses persistent storage when ticked, session storage when not.
- **Too many attempts:** show "Too many attempts. Try again in N minutes" from Supabase rate limits / 429, with Turnstile on top.
- **Disabled (banned) user:** "This account has been disabled. Contact your admin."
- **Must change password:** if `must_change_password` is set, go to **Set a new password** (with strength meter) before entering the app.
- **Record the sign-in:** call `log_login('user'|'admin')`.

### 10.3 Forgot password (self-service)

1. Enter the email or mobile used on the account. A mobile number is resolved to the email, and only the masked address `s•••@example.com` is shown.
2. Choose a method (each hidden when its flag is off):
   - **Email me a code:** `resetPasswordForEmail(email)` sends a 6-digit code. Then `verifyOtp({ email, token, type: 'recovery' })` and `updateUser({ password })`.
   - **Use my recovery code:** the Edge Function `verify-recovery-code` (mode `redeem`) checks the hash and sets the new password with the service role. Rate-limit it.
3. When done: "Password changed. Sign in with your new password."

If both flags are off: "Password reset is turned off. Contact your admin."

**Not in v1:** SMS / WhatsApp codes and "ask admin" requests.

### 10.4 Admin-initiated actions

Through the Edge Function `admin-user-action`, which uses the service role, checks the caller is an admin, and writes `admin_audit`:
- `send_reset`: send a reset email.
- `temp_password`: set `must_change_password = true`.
- `set_role`: blocked if it would leave no admins.
- `disable` / `enable`: through `auth.admin.updateUserById(id, { ban_duration: '876000h' | 'none' })`, plus `profiles.disabled`.
- `delete`: through `auth.admin.deleteUser`.

### 10.5 Delete account

The Edge Function `delete-account` checks the last-admin rule, deletes storage files (avatar), then `auth.admin.deleteUser(uid)`. Data cascades from there. Split memberships become placeholders (`user_id = null`) so other members' history still balances.

### 10.6 Sessions

The user app and admin app are on different subdomains, so their sessions are naturally separate. Signing out of one doesn't affect the other.

---

## 11. Business logic and formulas (`packages/core`)

Port these from the prototype exactly. Every function is pure, gets unit tests, and takes "today" as a parameter.

### 11.1 Dates and due status

- **Clamped due date:** `dueOn(y, m, day)` = that month with day `min(day, daysInMonth)`.
- **Recurring debts** (loan, gold, card, chitty) use `due_day`.
  - This cycle's due date is `cur = dueOn(thisYear, thisMonth, due_day)`.
  - **Paid** if any payment's date falls in the same year-month as `cur`. Then the next due date is next month's.
  - Otherwise **overdue** if today > `cur`, with "N days late". If not, **upcoming**, with "in N days" / "Due today" / "Due tomorrow".
- **Lump-sum debts** (paylater, lent, borrowed) use `due_date`: overdue if today > that date, otherwise upcoming.
- **Amount due:**

| Type | Amount due |
|---|---|
| Loan | min(EMI, balance) |
| Gold | monthly interest |
| Chitty | instalment |
| Card, paylater, lent, borrowed | balance |

- **Closed debts** (closed, or balance ≤ 0.5) have no status.

### 11.2 Mark paid / record payment effects

| Type | Effect |
|---|---|
| Loan | interest = balance × r (r = rate ÷ 1200). Principal part = amount − interest. Balance −= principal part. Store the interest part. |
| Gold | interest part = min(monthly interest, amount). Balance −= any amount above the interest. |
| Chitty | months_paid += max(1, round(amount ÷ instalment)), capped at the total. Balance = (total − paid) × instalment. |
| Card, paylater, lent, borrowed | balance −= amount |

- When the balance reaches ≤ 0.5, set it to 0, close the debt, and show the toast "Closed. One debt down!".
- **Quick "Mark paid"** records the amount due, dated today.
- **Every change shows a toast with Undo** for 5 seconds. Undo restores the previous rows.

### 11.3 Loans

- **EMI:** `EMI = P·r(1+r)^n / ((1+r)^n − 1)`, where r = annual% ÷ 1200. If r = 0, EMI = P ÷ n.
- **Amortisation** (`amort(B, r, E)`): repeat `i = B·r`; if `E ≤ i` the loan never finishes (∞); otherwise `B = B + i − E`, counting months and total interest, up to 1,200 months.

### 11.4 Payoff simulation (`sim(debts, extra, strategy | null)`)

- **Included:** active debts, excluding money lent. Monthly rate r = rate ÷ 1200, but 0 for chitty and paylater.
- **Lump-sum month:** gold uses its renewal date (default 12 months); paylater, borrowed and lent use their due date (paylater default 0, borrowed default 12). The month index counts from the current month.
- **Base minimum** (counts toward the freed-up pool once a debt is paid off): loan EMI, gold monthly interest, card max(min due, 200, 5% of balance), chitty instalment, others 0.
- **Each month, up to 600 months:**
  1. Add interest (balance × r) to every active debt.
  2. Pay each debt its minimum: loan EMI, gold this month's interest, card max(200, 5% of current balance), chitty instalment, others 0. Pay the full balance in its lump-sum month.
  3. If a strategy is set, pool = extra + the base minimums of debts already paid off. Apply the pool in order: avalanche = rate descending (ties: smaller balance first), snowball = balance ascending.
  4. Record the month each debt reaches zero, and the total balance for the chart series.
- **Result:** `months` (∞ if anything is left after 600), total interest, series and payoff months.
- **Debt-free month** = current month + (months − 1).
- **Baseline** = `sim(debts, 0, null)`. Months sooner and interest saved come from comparing the plan with the baseline.

### 11.5 Credit cards

- **Usage:** ≤30% Good, ≤70% Caution, more is High.
- **Minimum shown:** the larger of the stated minimum, 200, or 5% of the bill, capped at the bill.
- **Interest if only the minimum is paid:** (bill − minimum) × APR ÷ 1200.

### 11.6 Investments

- **Step in months:** monthly 1, quarterly 3, half-yearly 6, yearly 12, one-time 0.
- **Tenure** in months tm = years × 12 + months. Count n = 1 for one-time, ∞ if ongoing (no tenure), otherwise max(1, floor(tm ÷ step)).
- **End date** = start + tm (if a tenure is set). Payment i is due on start + i × step months, clamped to the month's length.
- **Paid so far (schedule)** k = number of payment dates ≤ today (or ≤ the stop date). Next payment = payment k, if k < n and not stopped. **Matured** when today ≥ end.
- **Value at date D:** the sum of each payment made by D, times (1 + r)^(years from payment to D). If `current_value` is set, use current_value × (1 + r)^(years from today) instead, plus future payments.
  - Insurance (except ULIP) doesn't grow: show premiums paid and cover.
  - Maturity value = value at the end date.
- **Normalised monthly outflow** = amount × payments per year ÷ 12, for active, non-one-time, non-matured items.
- **Tracked dues** (Mark paid): due dates on or after `track_from` (the month the investment was added). Paid when a row exists in `investment_payments`, otherwise overdue if the date is in the past.
  - Home shows the next 15 days, overdue items and those paid this month. Investments shows the next 30 days.

### 11.7 Goals

- **Plain payments:** ceil((target − saved) ÷ monthly).
- **With savings account:** simulate monthly. Each month, add the deposit to the balance and the principal. At the end of each quarter (months 2, 5, 8…), add interest of **principal × 0.03 ÷ 4**. This is simple interest on deposits only, not on earlier interest. Stop when the balance reaches the target.
- **Ready by** = start month + (n − 1).
- **Saved now:** deposits made so far (months from start + 1, capped at n), plus interest for completed quarters, capped at the target.
- **Need-by check:** if ready-by is after need-by, find the required monthly amount by binary search (40 iterations) so that payments ≤ the months available. Round up to the nearest ₹10.

### 11.8 Budget rules

As in §7.10. The emergency target is essentials × 3 to essentials × 6. Freedom number = (income − investing amount) × 12 ÷ withdrawal rate. Years to reach it come from a monthly loop with real return r ÷ 1200, starting from investments now and adding the monthly investing amount.

### 11.9 Retirement

- Years to retirement y = retire age − age. Retirement length N = plan-until − retire age.
- Monthly rates: `im = (1 + infl)^(1/12) − 1`, `pm` (before) and `qm` (after) the same way.
- **Expense at retirement:** `Er = exp × (1 + infl)^y`.
- **Corpus needed:** `Σ_{m=0}^{N·12−1} Er(1+im)^m / (1+qm)^m`. This is an annuity due with expenses growing at inflation.
- **At retirement:** the value of included investments at the retirement date (§11.6), plus other savings × (1 + pre)^y. **Shortfall** = max(0, corpus − that).
- **Flat SIP:** `gap·pm / (((1+pm)^n − 1)(1+pm))`, where n = y × 12.
- **Step-up SIP:** gap ÷ Σ (1 + step)^floor(m/12) × (1 + pm)^(n−m), summed for m from 0 to n − 1.
- **Paths:** monthly from now to plan-until. Build the accumulation, then draw down: `bal = (bal − E_t)(1 + qm)`, with E growing at inflation. The run-out age is the first month the balance goes negative on the current path.

### 11.10 NPV

- **Present value factor:** PVF_t = 1 ÷ (1 + r)^t, rounded to 3 decimals when the toggle is on.
- **NPV** = Σ inflow × PVF − cost.
- **IRR:** bisection over (−99%, 1000%), when the signs differ.
- **Payback:** the year cumulative inflow reaches the cost, interpolated. Discounted payback uses PVs.

### 11.11 Split shares

For mode `equal`, take the members with a weight above 0. Each share is round(amount ÷ count, 2), and the **last member takes the remainder** so the total is exact.

| Mode | Share |
|---|---|
| `shares` | Same as equal, but weighted, with the remainder on the last member |
| `percent` | amount × % ÷ 100 (must total 100) |
| `exact` | the given values (must total the amount within ₹0.5) |

**Balance** per member = Σ paid − Σ shares + Σ payments sent − Σ payments received, rounded to 2 decimals.

### 11.12 Simplify debts (fewest payments)

Greedy: sort creditors (balance > 0.5) and debtors (< −0.5) descending. Repeatedly match the largest debtor with the largest creditor for min(debt, credit), rounded to rupees.

### 11.13 Net worth (Home)

Saved and invested = value of growing investments + goals saved now. Net worth = that + money to collect − total owed. Property isn't counted yet (§22).

### 11.14 Formatting

- **INR:** grouped `en-IN`. Compact form: ≥1e7 → "₹x.xxCr", ≥1e5 → "₹x.xL", ≥1e3 → "₹xK".
- **Other currencies:** the symbol or code, the currency's locale, and compact B/M/K.
- **Negative amounts:** "−₹".
- **Durations:** "5 yrs 4 mo" / "5 വർഷം 4 മാസം".
- **Dates:** `Intl.DateTimeFormat('en-IN' | 'ml-IN')`.

---

## 12. Feature flags and announcement

`app_config.features` keys: `registration, otp, recovery, payoff, breakdown, cards, invest, goals, retire, compare, budget, split, calendar, emi, prepay, currency`. All default to `true`.

- **Hook:** `useFeature(key)`. A route guard redirects to Home when the feature is off.
- **Hide everywhere:** a feature that's off disappears from tabs, sub-tabs, the drawer and the Add menu.
  - The Savings tab is hidden when all of its sub-features are off.
  - If `registration` is off, the sign-up link is hidden.
  - If `currency` is off, everyone sees INR.
- **Live updates:** subscribe to `app_config` through Realtime so changes appear without a reload.
- **Announcement:** `app_config.announcement.text`, shown on Home.

---

## 13. Reminders: web push and calendar export

### 13.1 Web push

**VAPID keys:** the public key goes to the clients, the private key into Edge Function secrets.

**Reminders page (drawer):**
- An "Enable phone notifications" switch. Ask for permission **only when the user taps it**.
- Days before (0, 1, 2 or 3) and send time (default 08:00 IST).
- A "Send a test notification" button.
- On iPhone, push only works once the app is installed to the home screen (iOS 16.4+), so show that hint when it isn't installed.

**Edge Function `send-reminders`:** runs from `pg_cron` every 30 minutes and processes users whose local send time has come.
- **Debt due:** in "days before" days, today, and the first day it becomes overdue.
- **Card bills:** due-date reminders.
- **Gold loan renewals:** 30, 15 and 7 days before, then on the day.
- **Investment and premium dues:** tracked dues.
- **Goal deposits:** optional, monthly on the 1st.
- **No duplicates:** `notifications_log` makes sure each reminder is sent only once. Expired subscriptions (404 or 410) are deleted.
- **Copy** is bilingual, matching the user's language. Example: "Activa scooter loan · ₹3,450 due tomorrow". Tapping the notification opens the matching screen.

### 13.2 Calendar export (.ics)

"Export to calendar" on the Reminders page generates an `.ics` file in the browser:
- **Recurring debts:** `RRULE:FREQ=MONTHLY;BYMONTHDAY={due_day};COUNT={months remaining or 24}`.
- **Investments:** `FREQ=MONTHLY / INTERVAL=3 / INTERVAL=6 / FREQ=YEARLY`, with `COUNT` = remaining payments, or 24 if ongoing.
- **One-off dates:** lump-sum dues and gold loan renewals as single events.
- Each event has an alarm (`VALARM`) "days before" days ahead at 09:00. The UID is stable per item, so re-importing updates events instead of duplicating them.

---

## 14. PWA, install prompt and offline

### 14.1 Manifests

| | User app | Admin app |
|---|---|---|
| `id` | `/` | `/` |
| `name` | Debt-Free Tracker | Debt-Free Tracker Admin |
| `short_name` | Debt-Free | DFT Admin |
| `theme_color` | `#1d2bd8` | `#14110f` |
| `background_color` | `#ffffff` | `#ffffff` |
| `display` | standalone | standalone |
| `start_url` | `/` | `/` |
| Icons | `icon-192.png`, `icon-512.png` (any + maskable) | `icon-admin-192.png`, `icon-admin-512.png` |

Both apps also need `apple-touch-icon` and `theme-color` meta tags. They're separate origins, so they install as **two separate apps**.

### 14.2 Install prompt UX (port from the prototype)

**Where it appears:**
- The **"Get the app" card** under the sign-in and sign-up forms.
- The **welcome sheet** shown once after sign-up ("You're all set. Add the app to your phone"). `install_prompt_seen` makes sure it shows only once.
- The **"Install the app"** item in the drawer.
- All of these are hidden when running installed (`display-mode: standalone` or `navigator.standalone`).

**The sheet:** app icon and name, "Free · no app store needed", and three benefits (opens from the home screen; full screen and works offline; small).

**Behaviour by platform:**
- **Chromium (Android Chrome, Samsung Internet, desktop Chrome/Edge):** capture `beforeinstallprompt`, then **one tap on "Install now"** calls `prompt()`. Listen for `appinstalled` and show the toast "App installed. Find it on your home screen."
- **iOS / iPadOS:** three numbered steps: open in Safari, tap Share, then Add to Home Screen → Add.
- **Android without the prompt:** ⋮ menu → Install app / Add to Home screen.
- **macOS Safari:** File → Add to Dock.
- **Desktop (other):** the install icon in the address bar, or the browser menu → Install.
- **Firefox desktop:** it can't install. Suggest Chrome, Edge or Safari.
- **In-app browsers** (detect `Instagram|FBAN|FBAV|FB_IAB|Line/|Snapchat`):
  - Explain the limitation and say "Tap ⋯ → Open in browser".
  - Include a **Copy link** button. This matters because many users arrive from Instagram reels.

### 14.3 Offline

- **App shell:** `vite-plugin-pwa` precaches the app shell, with `navigateFallback` = `index.html`. Fonts use stale-while-revalidate.
- **Data:** TanStack Query is persisted to IndexedDB, so the last data can be read offline.
- **Offline writes (v1):** writing is disabled while offline. Show the banner "You're offline. You can view your data; changes will work when you're back online."
- **Offline writes (since 24 Dec 2026, offline sync; replaces the v1 rule above):** every save shows at once and syncs in the background through one per-user queue in IndexedDB (`apps/user/src/sync/`); Split and Business queue too. Own data: the change that reaches the server last wins. Shared items carry the `updated_at` last seen; a clash goes to **More › Sync** ("Couldn't sync": Keep mine, Try again, Discard). Rows show "Waiting to sync". Banner: "You're offline. Changes save on this phone and sync when you're back online." **Online-only** (disabled with "This needs the internet."): sign in and sign up, change password or email, restore, erase all data, delete account, turning on phone notifications, loading or clearing sample data, opening a receipt not on this phone. Invoice numbers are given when the invoice syncs. Full rules: `docs/superpowers/specs/2026-12-24-offline-sync-design.md`.
- **Updates:** when a new service worker is waiting, show a toast "Update available · Reload".

---

## 15. Internationalisation and currency

- **Languages:** English and Malayalam, with **full parity**. Port every key from the prototype's `S.en` / `S.ml`, including the auth, admin, install, budget and NPV strings.
- **Missing keys:** fall back to English in development, and log missing keys.
- **Saved choice:** the language is stored in `profiles.lang`. On sign-in screens, it's stored on the device.
- **Fonts:** bundle the Noto Sans/Serif Malayalam fonts.
- **Currency** (`profiles.currency`) changes only the symbol and format. Labels containing "₹" swap in the selected symbol, as the prototype's `t()` does.
- **Get the Malayalam reviewed** by a native speaker before launch (§23).

---

## 16. Analytics and usage tracking

- **Sign-ins:** `log_login(app)` on every sign-in.
- **Screen views:** `log_screen(screen)` on route change, skipping repeats of the same screen. It updates `last_active_at`. Screen keys: home, debts, plan, breakdown, cards, invest, goals, retire, compare, budget, split, calendar, profile, password, emi, prepay, data, reminders.
- **Admin dashboard metrics:**
  - Active = `last_active_at` within 7 days.
  - New = `created_at` this month.
  - Debt tracked = Σ active debt balances, excluding lent.
  - EMI burden = Σ base minimums of recurring debts ÷ monthly income.
  - Needs help = burden > 40% or any overdue payment.
- **No third-party analytics in v1.** Don't send any financial data to outside services.

---

## 17. Subscription-ready billing (off in v1)

- **Tables:**
  - `plans`: `id text pk`, `name`, `price_inr numeric`, `interval text ('month'|'year')`, `features jsonb`, `active bool`.
  - `subscriptions`: `id`, `user_id`, `plan_id`, `status ('active'|'past_due'|'cancelled'|'trialing')`, `provider 'razorpay'`, `provider_subscription_id`, `current_period_end`, `created_at`.
- **Config:** `app_config.billing = { enabled: false, premium_features: [] }`.
- **Entitlement helper:** `can(user, featureKey)` in `packages/core`. It returns `true` whenever billing is disabled. When enabled, it checks the active subscription's plan features. Every premium-able feature must already be wrapped in `can()`.
- **UI:** a hidden "Plans" page and drawer item, shown only when billing is enabled.
- **Later work** (documented, not built):
  - Razorpay Subscriptions: create plans, start Checkout from the client, and use the `create-subscription` Edge Function.
  - The `razorpay-webhook` Edge Function verifies the signature and updates `subscriptions`.
  - Add a billing view to the admin app.

---

## 18. Privacy, security and compliance

- **India's DPDP Act 2023:**
  - Explicit consent at sign-up: a tick box agreeing to the Privacy Policy and Terms, with links.
  - The Privacy Policy states that **admins can view user data for support**, and that every view is logged.
  - Data export ("Your data" → download JSON of all the user's rows) and full account deletion.
- **Keys and RLS:**
  - The service role key is never sent to a client.
  - Every table has RLS. Add tests that a user can't read another user's rows.
- **Headers (`vercel.json`):**
  - CSP allowing Supabase, Google Fonts and Turnstile.
  - `X-Frame-Options: DENY` and `Referrer-Policy: strict-origin-when-cross-origin`.
  - The service worker file is served with `Cache-Control: no-cache`.
- **Uploads:** avatars only accept JPG, PNG or WebP. Resize them in the browser and limit them to 300 KB.
- **Disclaimer** on Data and calculator screens: "All figures are estimates… not financial advice."
- **Rate limits:** on `email_for_identifier`, recovery code redemption and admin actions.

---

## 19. Build phases (do them in order; each ends with tests passing)

0. **Repo and tooling:** monorepo, TypeScript, lint, Vitest, Playwright, `app.config.ts`, CI.
1. **`packages/core`:** all of §11, with the unit tests in §21.
2. **Supabase:** migrations for all of §9 (enums, tables, RLS, functions, triggers, seed). Generate types into `packages/api`.
3. **Design system (`packages/ui`):** tokens, header, bottom navigation with indicator, drawer, sheets, toasts, chips, meters, stat tiles, charts, animations.
4. **Auth (user app):** sign up with email code and recovery code, sign in by email or mobile, forgot password, must-change, Turnstile, feature-flagged sign-up.
5. **Debts:** list, add, edit, payments, detail, payoff plan, breakdown, credit cards.
6. **Home and Calendar**, including the monthly summary, investment dues and announcement.
7. **Savings:** investments (with tracked dues), goals, retirement, compare (NPV), budget.
8. **Split** with shared groups, invites, realtime and Track in Debts.
9. **Drawer pages:** profile with avatar, change password, language, currency, EMI, prepayment, your data (export, import, sample, erase), delete account.
10. **Admin app:** access check, dashboard RPCs, users, user detail with audit, feature controls, announcement, staging demo data.
11. **Reminders:** push subscription, `send-reminders` with pg_cron, `.ics` export.
12. **PWA:** manifests, service workers, install prompt UX, offline read, update toast.
13. **Hardening:** i18n completeness check, accessibility pass, RLS tests, e2e on phone and desktop, Lighthouse PWA ≥ 90, deploy both apps.

---

## 20. Environment, setup and deployment

### 20.1 Supabase (project in region `ap-south-1`)

1. **Auth:**
   - Enable email; set **Confirm email** = on.
   - Edit the "Confirm signup" and "Reset password" templates to show `{{ .Token }}` (a 6-digit code). Code expiry 600 seconds.
   - Site URL = user app URL. Add the admin app URL to the redirect list.
2. **SMTP (Resend):**
   - Host `smtp.resend.com`, port `465`, username `resend`, password = Resend API key.
   - Sender `no-reply@<domain>`. The **domain must be verified in Resend**.
3. **CAPTCHA:** Cloudflare Turnstile. Put the secret in the Auth settings.
4. **Storage:** `avatars` bucket, public read, write limited to `{uid}/…`.
5. **Extensions:** `pg_cron` and `pg_net`, for the `send-reminders` schedule.
6. **Edge Function secrets:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:you@example.com`. `SUPABASE_SERVICE_ROLE_KEY` is provided automatically.
7. **Run migrations and the seed.** Then sign up with **you@example.com**, which becomes admin automatically through the allowlist.

### 20.2 Vercel

- **Two projects** from the same repo.
  - `apps/user`: build with `pnpm turbo build --filter=user`, output `apps/user/dist`.
  - `apps/admin`: the same with `--filter=admin`.
- **`vercel.json` in each app:** SPA rewrite to `/index.html`, the security headers, and no-cache for the service worker.
- **Client environment variables (both apps):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_USER_APP_URL`, `VITE_ADMIN_APP_URL`, and `VITE_ALLOW_DEMO` (admin app, staging only).
- **Domains:** `app.<domain>` and `admin.<domain>` once a domain is bought (§23). Until then, use the `*.vercel.app` URLs.

---

## 21. Acceptance tests and reference values

**Core unit tests (must pass):**

| Case | Expected |
|---|---|
| EMI, ₹1,00,000 at 12% for 12 months | **₹8,885** |
| NPV at 10%, 3-digit PVF: Auto (3L; 1.6L/1.2L/0.8L) | **+₹4,640**, Accept |
| NPV at 10%, 3-digit PVF: Rambutan (3L; 0.8L/1.2L/1.6L) | **−₹8,000**, Reject |
| NPV at 10%, exact PVF | Auto **+₹4,733**, Rambutan **−₹7,889** |
| NPV at 0% | both **+₹60,000** |
| Inflation: ₹45,000/month, 6% for 28 years | **≈ ₹2,30,026**/month |
| Goal: need ₹3,00,000, start Dec 2025, need by Jun 2030, no savings account | required **₹5,460**/month |
| Goal: ₹25,000 at ₹3,000/month | **9** payments |
| Split Munnar sample (Resort 12,000 equal ×4 paid by Anu; Fuel 3,200 equal ×4 by You; Dinner 2,400 equal You/Rahul/Anu by Rahul; Jeep 3,000 shares 1:1:1:2 by Joseph; settle Rahul → Anu 1,000) | You **−2,000**, Rahul **−1,800**, Anu **+5,800**, Joseph **−2,000** |
| Annual income ₹10,20,000 | monthly **₹85,000** |
| Card usage 48,200 / 1,50,000 | 32% → **Caution** |
| Mobile normalisation: "+91 98765 43210", "098765 43210" | **9876543210** |
| Password "password" / "Kochi@2026!" | Weak (rejected) / Strong |

**End-to-end flows (phone and desktop, EN and ML):**
1. **Sign up:** email code, recovery code, then the install sheet. Budget income = annual ÷ 12, Retirement age set.
2. **Sign in with a mobile number.** Wrong password ×N shows the rate-limit message.
3. **Forgot password:** by email code, then by recovery code.
4. **Admin sets a temporary password:** the user is forced to change it on sign-in.
5. **Debts:** add a loan with no EMI (auto-filled), Mark paid and Undo, card payment by "Full bill" chip, close and reopen.
6. **Payoff:** changing the extra amount updates Home's debt-free month.
7. **Investments:** add an RD with a 1-year tenure. The preview shows the end date and 12 payments. Mark paid on Home.
8. **Goals:** savings-account interest is shown, and the need-by warning gives the required amount.
9. **Split:** user A invites user B by email, B signs up and sees the group, B adds an expense, A sees it live and the balances update.
10. **Feature flags:** the admin turns off Split, and it disappears from the user app without a reload. The announcement appears on Home.
11. **Admin app:** a member is rejected. The admin dashboard loads, user detail is read-only and audited, and the last admin can't be removed.
12. **Delete account:** the user's data is gone and split history still balances.
13. **PWA:** Lighthouse installable. The offline banner appears and the last data is readable offline.
14. **Layout:** no horizontal scroll at 360px. The bottom navigation is fixed at the bottom on phones, in the order Home, Debts, Savings, Split, Calendar.

---

## 22. Out of scope for v1 / later

- **More sign-in channels:** SMS OTP (MSG91 / 2Factor, with DLT registration) and WhatsApp OTP.
- **Paid plans:** Razorpay subscriptions go live (§17).
- **Assets:** property, gold and vehicles, so net worth includes the house.
- **Tracking:** net worth history (monthly snapshots and a chart); recording actual goal deposits and SIP values (NAV) instead of assuming the schedule.
- **Checks:** insurance adequacy (term cover 10–15× annual income); tax-saving tracker (80C/80D, old regime); inflation-adjusted goal targets.
- **People:** family profiles (spouse view).
- **Data:** bank or SMS transaction import.
- **More languages:** Tamil, Hindi.
- **Offline:** an offline write queue.

---

## 23. Open items (decide before launch)

1. **App name and domain:** "none yet". Until there's a domain, **Resend can only send to your own address**, so buy and verify a domain before beta.
2. **Malayalam review** by a native speaker.
3. **Privacy Policy and Terms**, including the admin access disclosure and consent.
4. **Support contact** shown in the app. Default: you@example.com.
5. **Turnstile and VAPID keys**, and a Resend account.
