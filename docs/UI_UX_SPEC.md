# Debt-Free Tracker: UI/UX and functionality specification

Last written: 20 December 2026; Events, Edit spend and the Split bar item added 22 December 2026 (A2.7a, B2.5); offline sync and the Sync page added 24 December 2026 (A2.17 Sync, A3.4); Cards, Others, the new Home order, Spending pills, + menu icons and Rent & bills added 26 December 2026 (A1.7, A2.0, A2.2, A2.4, A2.6, A2.6a); brought up to date with the new tabs, More page, Home, Business GST, capital and reports on 23 December 2026. Written from the code in this repo (`apps/user`, `apps/admin`,
`packages/ui`, `packages/i18n`, `packages/api`, `packages/core`) and the "F · Midnight Minimal"
design board.

## How to read this document

This document has two parts.

- **Part A: how the app works today.** Every screen, sheet, button, message and state, as built.
  A designer or developer should be able to rebuild the current app from it.
- **Part B: the approved redesign, "F · Midnight Minimal".** Built on branch `redesign-f` (HANDOFF §17, "What was built"). The rules, the
  colours and sizes, the 8 drawn screens, and how every other screen should look in the new style.

Labels in "quotes" are the real English words from `packages/i18n/src/en.json`. The key is
sometimes shown in `code` so a developer can find it. Every label also exists in Malayalam
(`ml.json`, 2,162 keys in each file).

Related documents (read these for detail this document only points to):

| Document | What it holds |
|---|---|
| `docs/SCREEN_STATES.md` | The 10 screen states for every screen (empty, loading, error, offline, slow, no results, permission denied, session expired, validation, success) |
| `docs/HANDOFF.md` | Product overview, code map, routes, design system, decisions, known gaps |
| `docs/superpowers/specs/*` | Feature designs: business tracker, v2 (shop tabs, bills, reports, bell), help and tour, cards and spending report, screen states |
| `reference/index.html`, `reference/admin.html` | The original single-file prototype the app was built from |

### Words used in this document

| Word | Meaning |
|---|---|
| Screen / page | A full view with its own web address |
| Sheet | A panel that slides up from the bottom on phones and shows as a centred box on screens 700 px or wider. Closes with ×, a tap on the dark backdrop, or the Esc key |
| More / menu | The More tab (`/more`): profile, links, settings and Sign out. Your photo (avatar) in the header opens it. It replaced the slide-in drawer |
| Toast | A short message at the bottom centre, above the tab bar. One at a time; disappears after 5 seconds. Some have a button (Undo, View plan, Pay now) |
| Chip | A small rounded button; a row of chips works like a set of choices |
| Two-tap delete | Risky buttons (Delete, Erase) turn red and say "Tap again to delete" (or similar). Only the second tap acts. There are no browser pop-up confirmations |
| Tile / stat tile | A box with a label and one big number |
| Feature flag | An on/off switch the admin sets for everyone. When off, the screen, its tab, More row, help guide and Add-menu option disappear |
| Owner / partner | In the Business tracker: the person who created a project, and the people they added |
| L (loader) | The shared loading behaviour: skeleton → elapsed time after 3 s → "lighter option" after 12 s → error or offline panel with Try again (see A3.3) |
| D (draft) | What you typed is kept if your session ends; after signing in again the same form reopens with your text (see A3.4) |

---

# PART A: How the app works today

## A1. Navigation map

### A1.1 The two apps and their web addresses

| App | What it is | Where |
|---|---|---|
| User app | The app people use (`apps/user`) | Root of the site |
| Admin app | For the people who run the service (`apps/admin`) | `/admin/` on the same site. Never linked from the user app, except an "Admin console" row on More for admins when its address is configured |

- On GitHub Pages the app uses **hash addresses**: every path comes after `#`, for example
  `…/#/debts/cards` or `…/admin/#/users`. Pages cannot send every path to the app, so the hash
  form is used there. On other hosting (Vercel config kept) normal paths are used.
- Both apps are **installable web apps** (PWA): they can be added to the phone home screen and
  work offline for screens already opened; since 24 Dec every change also saves offline and
  syncs later (A3.4).

### A1.2 Signed-out pages (user app)

| Address | Screen | Notes |
|---|---|---|
| `/signin` | Sign in | The landing page when not signed in |
| `/signup` | Create your account | Hidden (sends you to Sign in) when the admin turns off "New sign-ups" |
| `/verify` | Check your email (6-digit code) | Reached after sign-up, or after signing in to an unverified account |
| `/forgot` | Reset your password | Two steps on one address |
| `/set-password` | Set a new password | Forced when the admin gave you a temporary password |
| `/tools/rules`, `/tools/loan`, `/tools/small`, `/tools/hike` | Free money tools | No account needed. Own simple header when signed out; inside the app frame when signed in |
| `/learn/basics`, `/learn/safety`, `/learn/quiz` | Learn | Same as tools |
| `/privacy`, `/terms` | Privacy Policy, Terms | Same as tools |
| `/dev/gallery` | Component gallery | Development builds only |

Any other address while signed out goes to Sign in. While signed in, the sign-in pages send you
to Home, or back to the screen you were on before your session ended.

### A1.3 Signed-in screens (user app)

All of these sit inside the **app frame** (header, tabs).

| Address | Screen | Feature flag | Reached from |
|---|---|---|---|
| `/` | Home | none | Home tab, app logo |
| `/due` | Due: every payment to make | none | Home "See all" |
| `/more` | More | none | More tab, avatar |
| `/sync` | Changes that couldn't sync | none | More › Sync, the header banner |
| `/debts` | Debts › My debts | none | Debts tab |
| `/debts/plan` | Debts › Payoff plan | `payoff` | Debts sub-tabs |
| `/debts/breakdown` | Debts › Breakdown | `breakdown` | Debts sub-tabs |
| `/debts/cards` | Debts › Cards | `cards` | Debts sub-tabs |
| `/savings` | Opens the last Savings sub-tab you used (first one the first time) | at least one of the five below | More › Savings, Home Money grid |
| `/savings/investments` | Investments and insurance | `invest` | Savings sub-tabs |
| `/savings/goals` | Goals | `goals` | Savings sub-tabs |
| `/savings/retirement` | Retirement planner | `retire` | Savings sub-tabs |
| `/savings/compare` | Compare options (NPV) | `compare` | Savings sub-tabs |
| `/savings/budget` | Budget rules (salary jars) | `budget` | Savings sub-tabs |
| `/split`, `/split/<group>` | Split expenses, one group | `split` | Split tab |
| `/calendar` | Calendar | `calendar` | More › Calendar, Home Money grid |
| `/bills` | Rent & bills | none | Home Money grid, More › Rent & bills |
| `/spend` | Spending | none | Spend tab, Home "+ Expense" |
| `/spend/tabs/<id>` | One shop tab | none | Spending › Shop tabs, Due |
| `/spend#events` | Spending, scrolled to Events | none | Spending, More › Events |
| `/spend/events/<id>` | One event | none | Spending › Events (22 Dec) |
| `/report` | Monthly report | none | Home Money grid, More |
| `/money-date` | Money Date | none | More, Home notice |
| `/business` | Business tracker home | `business` | Business tab, More |
| `/business/reports` | Business reports | `business` | Business home "Reports" |
| `/business/<id>` (+ `/expenses`, `/products`, `/orders`, `/settle`, `/reports`, `/settings`) | One business project and its tabs | `business` | Business home |
| `/business/<id>/invoice/<orderId>` | Invoice or receipt builder | `business` | Order card "Invoice" / "Receipt" |
| `/business/<id>/doc/<docId>` | A saved invoice or receipt | `business` | Order card saved list |
| `/notifications` | Notifications (the bell inbox) | none | Bell in the header |
| `/reminders` | Reminders (settings) | none | More, bell inbox "Reminder settings", Money Date |
| `/profile` | Profile | none | More |
| `/password` | Change password | none | More |
| `/data` | Your data | none | More |
| `/emi` | EMI calculator | `emi` | More, Home Money grid |
| `/prepay` | Prepayment calculator | `prepay` | More |
| `/help`, `/help/start`, `/help/guides`, `/help/guides/<id>`, `/help/faq` | Help | none | More, the **?** button |
| `/tools/*`, `/learn/*`, `/privacy`, `/terms` | as signed out, inside the frame | none | More, Home (before the first debt) |

If a flag is off, its address simply does not exist and falls back to Home. Unknown addresses go
to Home.

### A1.4 The header (every signed-in screen)

Sticky at the top. Left to right:

1. **Avatar** (your photo, or your initials on a soft disc; 34 px). Tap: opens More.
   Accessible name "Menu".
2. **App logo and name** "Debt-Free Tracker". Tap: Home.
3. (space)
4. **Bell** (a bell icon, 22 px). Shows a small count badge when something is unread (1–9, then
   "9+"). Accessible name "Notifications" or "Notifications, {n} unread". Tap: the
   Notifications screen.
5. **?** button, "Help for this screen". Tap: opens the help guide that matches the current
   screen (table in A2.16). Tour target `help`.
6. **+** button, "Add". Tap: opens the **Add menu** sheet, online or offline (since 24 Dec everything
   in it saves offline). Tour target `add`.
7. On wide screens the **tabs** sit inside the header row (see next).

### A1.5 Main tabs

- **Phones (760 px wide or less):** a fixed bar at the bottom. **Wider screens:** tabs in the top
  header. A blue indicator slides to the active tab; the active icon "pops".
- Tabs, in order: **Home**, **Spend**, **Debts**, **Business** (flag `business`), **Split** (flag
  `split`), **More**. Each has an icon and a label. Home stays active on Due; every page without
  its own tab (Savings, Calendar, Reminders, Your data and so on) shows More as active.
- Debts and Savings have their own **sub-tabs** under the page title (a row of text links):
  - Debts: "My debts", "Payoff plan", "Breakdown", "Cards".
  - Savings: "Investments", "Goals", "Retirement", "Compare", "Budget".
  - Sub-tabs for switched-off features are hidden; if only one remains, the row is hidden.

### A1.6 More (`/more`)

The More tab replaced the slide-in menu. At the top, a profile card (photo, name, email, tag "Admin"
or "Member") that opens Profile. Then four groups:

| Group | Rows, in order |
|---|---|
| Money | "Add a Card" (flag `cards`), "Rent & bills", "Savings" (if any Savings flag is on), "Events", "Calendar" (flag `calendar`), "Monthly report", "Money Date", "Business tracker" (flag `business`; shows "{n} new") |
| Tools and learning | "Free money tools", "EMI calculator" (flag `emi`), "Prepayment calculator" (flag `prepay`), "Learn" |
| Settings | "Reminders", "Language" (inline "English" / "മലയാളം" switch), "Currency" (flag `currency`; opens the sheet), "Your data", "Sync" (A2.17), "Change password", "Install the app" (hidden when already installed) |
| Help | "Help", "Admin console" (admins, when the admin address is set; opens in a new tab) |

At the bottom: "Sign out" (warns first when changes haven't synced) and "Delete my account".

### A1.7 The Add menu (+)

Sheet titled "What do you want to add?". Large option cards: an icon tile, a title and a one-line
description (icons and these descriptions since 26 Dec):

| Card | Description | Opens | Shown when |
|---|---|---|---|
| "Expense" | "Daily spending, bills & purchases" | Add an expense sheet | always |
| "Debt or loan" | "Loans, credit cards & repayments" | New debt (type picker) | always |
| "Rent & bills" | "Rent, electricity, water & more" | Add rent or bill sheet | always |
| "Investment or insurance" | "Portfolios & coverage policies" | Investment type picker | flag `invest` |
| "Savings goal" | "Targets for future dreams & funds" | New goal | flag `goals` |
| "Shared expense" | "Split costs with friends or family" | "Which group?" picker | flag `split` |

### A1.8 Deep links and address extras

| Link | Effect |
|---|---|
| `/spend?add=today` | Opens Spending ready to log today's spend (used by the evening banner and reminder) |
| `/spend?show=tabs` or `/spend#tabs` | Opens Spending scrolled to Shop tabs |
| `/tools/rules?income=…&exp=…` | Prefills Money rules |
| `/tools/loan?bal=…&rate=…&emi=…&extra=…&lump=…` | Prefills Loan payoff (when bal/rate/emi are given, extra and lump start at 0) |
| `/tools/small?amt=…&times=…&every=day|week|month` | Prefills Small expenses |
| `/tools/hike?old=…&new=…&share=…&save=…` | Prefills Salary hike |
| `/help/guides/<id>` | Opens one help guide expanded |
| Notification links | Each notification carries an in-app address; tapping it opens that screen (only addresses inside the app are followed) |
| `?state=<name>` | Dev and test builds only: previews a screen state (see SCREEN_STATES.md) |

### A1.9 Admin app routes

| Address | Screen |
|---|---|
| `/signin` | Admin sign in |
| `/forgot` | Reset password |
| `/` | Dashboard |
| `/users` | Users |
| `/users/<id>` | User detail |
| `/features` | Feature controls (and the announcement) |

Signed out → Sign in. Admin layout: header with "DFT Admin", the language button and "Sign out";
a side navigation titled "Admin console" with Dashboard, Users, Feature controls, and "Open the
user app" at the bottom.

---

## A2. Every screen, sheet and dialog

### A2.0 Rules that apply to every form

- **Required fields** end with " *". Optional ones say "(optional)" or have "optional" in the label.
- **Validation** happens on Save. The first problem shows **under that field** in red, saying how
  to fix it (for example "Enter the outstanding balance. It's needed to save." or "Enter a day
  from 1 to 31, for example 5."). Focus moves to that field, unless you have already tapped into
  another box. Common messages:
  - "Enter the {field}. It's needed to save." (`fx_req`)
  - "Enter 0 or more, for example 15000." (`fx_neg`)
  - "Enter a day from 1 to 31, for example 5." (`fx_day`)
  - "Enter a yearly rate from 0 to 60, for example 14." (`fx_rate`)
  - "Enter an amount above zero, for example {x}." (`fx_amt`)
- **Footer (Add/Edit parity, 25 Dec).** One form per entity: Edit is the Add form, prefilled.
  Add ends with one lime primary ("Create …" or "Save …"). Edit ends with **Save changes** and
  under it a red (`--late`) text **Delete**, 44 px tall: the first tap changes it to **Tap again
  to delete**, a second tap within 3.5 s deletes, otherwise it goes back (never a popup). A small
  muted note about deleting may sit above it. **No form has Cancel**; the sheet's × closes it.
  Spend Add keeps its two-tap save and has no primary.
- **Payments** are edited by tapping their row (debt, investment, shop tab, bill and order
  payments): the Add sheet opens titled "Edit payment", prefilled, with the Delete link. Amount
  limits count that payment as unpaid. Deleting a debt or bill payment shows "Deleted" with Undo
  for 5 s; the delete waits on the phone until then.
- **Owner-only** fields show disabled with "Only the owner can change this." once. Removing a
  member or partner who has entries keeps the button; a tap shows an inline error on that row.
  A business project is deleted on its Settings tab by typing its name.
- **Others (26 Dec).** Where a person can pick "Others" (spend category, loan or Pay Later type, goal,
  event, Split expense, Business expense), a field "Describe it *" ("e.g. Gift for Amma") appears.
  Saving it blank shows "Add a short description for Others." under it.
- **Saving** disables the Save button until the answer comes back (no double saves).
- **Success** is a toast saying what happened and what happens next.
- **Server errors** show as a toast or a red line under the heading, using:
  "Can't reach the server. Check your connection and try again." / "The server had a problem.
  Try again in a minute; if it keeps happening, reload the app." / "That didn't work. Try again;
  if it keeps happening, reload the app." / "Too many attempts. Try again in {n} minutes."
- **Offline (24 Dec):** every form saves at once and closes; the change syncs later (A3.4). Only
  the online-only controls are disabled, with "This needs the internet." under them.
- **Session ended mid-form (D):** the form text is kept; you sign in again and land back with the
  same sheet open. Business forms and passwords are not kept.

---

### A2.1 Sign-in and account screens (signed out)

All use the **auth layout**: a header with the app name and a language button (shows "മലയാളം" in
English, "English" in Malayalam; switches at once), then a centred card with the app's brand mark
above it.

#### Sign in (`/signin`)

Top to bottom:

1. Heading "Welcome back"; line "Track debts, savings and shared expenses in one place."
2. If your session had ended: a calm blue note "Your session ended, so you were signed out to keep
   your money data safe. Sign in again to go back to where you were; what you typed is kept."
3. Error line (red, announced) when sign-in fails.
4. Field "Email or mobile number" (one box for either).
5. Field "Password" with a "Show"/"Hide" button inside.
6. Checkbox "Keep me signed in on this device". Off = the session is not stored after the browser
   closes.
7. Security check (Cloudflare Turnstile) when configured.
8. Button "Sign in" (primary). Busy while working.
9. Link "Forgot password?".
10. Links "Try the free money tools" and "Learn the money basics".
11. Install strip "Get the app · Install it on your phone in seconds" with an "Install" button
    (opens the Install sheet).
12. "New here?" + link "Create an account" (hidden when sign-ups are off).

| Situation | Message |
|---|---|
| Empty email/mobile | "Enter your email or mobile number, for example asha@gmail.com or 9876543210." |
| Empty password | "Enter your password. Forgot it? Use Forgot password below." |
| Security check not done | "Complete the security check, then try again." |
| Wrong details | "That email or mobile number and password don't match. Check for typos, or use Forgot password below." |
| Disabled account | "This account has been disabled. Contact your admin." |
| Not verified yet | Goes straight to Check your email |
| Network | "Can't reach the server. Check your connection and try again." |
| Success | Home (or the screen you were on); if the admin set a temporary password, Set a new password |

#### Create your account (`/signup`)

1. Heading "Create your account".
2. Error line.
3. **Profile photo (optional)**: avatar preview, "Choose photo", "Remove". JPG or PNG; otherwise
   "Choose a JPG or PNG image." The photo is shrunk on the phone.
4. "Full name" (required).
5. "Email" (required).
6. "Mobile number" with a fixed "+91" prefix (required; 10 digits starting 6–9).
7. "Annual income (₹)" (optional). Shows "≈ {x} a month" under it as you type.
8. "Date of birth" (required). Shows "Age: {n} years".
9. "Password" with Show/Hide and a **strength meter**: a bar that fills in 5 steps, coloured red
   (Too weak, Weak), amber (Fair), green (Good, Strong), and a checklist that ticks as you go:
   "8 or more characters", "Upper and lower case letters", "A number", "A symbol, like ! @ #",
   "Not a common password".
10. "Confirm password" with Show/Hide.
11. Checkbox "I agree to the Privacy Policy and Terms." (both are links).
12. Security check.
13. Button "Create an account".
14. Install strip; "Already have an account?" + "Sign in".

Checks, in this order (first problem shown): "Enter your full name." → "Enter a valid email
address." → "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9." → "Enter a valid
date of birth (age 13 or over)." → "Choose a stronger password (at least Good): make it longer, or
add a number and a symbol." → "The passwords don't match. Type the same password in both boxes."
→ "Tick the box to agree to the Privacy Policy and Terms." → security check. Taken details: "An
account with this email already exists." / "An account with this mobile number already exists."

Success: goes to Check your email.

#### Check your email (`/verify`)

1. Heading "Check your email"; "We sent a 6-digit code to {email}. Enter it below."
2. Field "Code" (one-time-code keyboard).
3. Button "Verify".
4. Button "Resend code": disabled for 60 seconds, showing "Resend code in {s}s"; after resend,
   "A new code is on its way."
5. Link "Back to sign in".

Errors: empty → "Enter the 6-digit code from the email, for example 482913."; wrong or old →
"That code is wrong or has expired. Check the latest email, or ask for a new code."

Success: signed in, goes to Home with the **first-time welcome**: the tour offer (A2.16), then the
"Install the app" welcome sheet.

#### Reset your password (`/forgot`)

Step 1:
1. Heading "Reset your password"; "Enter the email or mobile number on your account. We'll email
   you a 6-digit code."
2. Field "Email or mobile number"; security check; button "Continue".
3. Link "Back to sign in".
- No account: "No account matches that email or mobile number."
- If the admin turned off email codes: only the note "Password reset is turned off. Contact your
  admin."

Step 2 (same address):
1. "We sent a 6-digit code to {email}." Toast "Code sent to your registered email."
2. "Code", "New password" (with strength meter), "Confirm password".
3. Button "Reset password"; button "Send a new code".
- Wrong code: "That code is wrong or has expired…". Success: signed in.

#### Set a new password (`/set-password`)

Shown when the admin reset your password. "Set a new password" / "Your admin reset your password.
Choose a new one to continue." Fields "New password" (meter) and "Confirm password"; buttons
"Save" and "Sign out". Success toast "Password changed".

---

### A2.2 Home (`/`)

Purpose: what can I spend today, what is due, when am I debt-free.

**Top to bottom when you have debts:**

1. **Greeting** ("Good morning / afternoon / evening," and your name).
2. **Safe to spend today** card: amount, a lime "+ Expense" (opens Spending), a bar of what is left,
   "{x} left", days to salary, and the unpaid bills set aside. With no monthly income set, the card
   says so and links to "Set income".
3. **Money** grid (heading "Money"): "Cards" (flag `cards`), "Loans", "Bills", "Savings", "Events",
   "Report", "Calendar" (flag `calendar`), "EMI" (flag `emi`).
4. **One notice at a time**, with "+{n} more" to show the rest and fold them again. In this order:
   announcement, card bill prompts, evening "Did you spend anything today?", salary day, Money Date,
   shop tabs due ("See all tabs →"), sample data note ("Clear samples").
5. **Overdue**: how many and the total, the three oldest with "Mark paid", and "See all" (`/due`).
   With nothing overdue, a "nothing overdue" card naming the next payment.
6. **Coming up**: the next three payments due within 15 days, with "See all". Hidden when empty.
7. **Monthly expenditure** at a glance (this salary month's total and days); tap opens Spending,
   where the full graph now lives (A2.6). Hidden until there is a spend.
8. **Debt-free card** (tour stop 1): the month you can be debt-free by (or "Not at these payments"
   in red), "{x} left to pay", a bar with "{n}% paid", "See plan". Opens Debts.

Overdue and Coming up cover debts, rent and bills, and investment dues.

**Empty Home (no debts yet):** Safe to spend, the Money grid, the notices, then Overdue and Coming up
if anything is due, the empty panel "No debts yet" ("Add first debt", "Load sample data"), Monthly
expenditure and quick tool links.

The payoff chart, the four tiles, Your progress and the monthly summary are on Debts (A2.4).

**States:** loading = skeleton; error/offline/slow = L; cached data stays offline.

#### Due (`/due`)

Title "Due now". Card bill prompts, open shop tabs, then one list: rent and bills overdue, due this month
or in the next 15 days; this month's debts (overdue, then upcoming, then paid) with "Mark paid" or
"Received", tap for the debt's detail; investment dues in the next 15 days with "Mark paid". When
nothing is listed it says all is clear.

---

### A2.3 Add an expense sheet (from + or the Spend +)

Title "Add an expense". Contains the same **expense form** as the Spending page (A2.6). Logging
closes the sheet. Works offline (the expense is queued, A3.4).

---

### A2.4 Debts

#### Debt types

| Type | Label | Sub-kinds ("Kind") |
|---|---|---|
| loan | "Loan / EMI" | Home loan, Vehicle loan, Personal loan, Education loan, Phone / gadget EMI, Co-op bank loan, Others |
| gold | "Gold loan" | — |
| card | "Card" (Credit or Debit) | — |
| chitty | "Chitty / Kuri" | KSFE, Private chitty |
| paylater | "Pay Later" | Amazon Pay Later, Flipkart Pay Later, Simpl, LazyPay, Others |
| lent | "Money lent" | — |
| borrowed | "Money borrowed" | — |

Each type has its own colour and icon (tokens `--c-loan`, `--c-gold`, `--c-card`, `--c-chitty`,
`--c-paylater`, `--c-lent`, `--c-borrowed`).

#### My debts (`/debts`)

1. Sub-tabs (A1.5).
2. Title "Debts" and, on the right, "Sort by" with a dropdown: "Due date" (default), "Balance",
   "Interest rate". Under it (moved from Home): four tiles ("Total owed", "Still due this month",
   "Money to collect", and "Saved and invested" with net worth when you have investments or goals)
   and the payoff chart against "Minimum payments only". After the list: **Your progress** (A2.13)
   and the **Monthly summary** table with "Copy summary".
3. Filter chips: "All" plus one chip per type you have.
4. If a filter has no matches: "No active debts of this type." + "Show all debts".
5. **List** (tour stop 3): each row has the type icon, name, a short line, and on the right the
   balance plus "Due d/m" or red "Overdue". Short lines:
   - Loan: "EMI ₹x · 14%"
   - Gold: "Interest ₹x · Renew by {date}"
   - Card: "32% of limit used" and a thin usage bar (green under 30%, amber, red over)
   - Chitty: "8/20 months paid · prize taken"
   - Lent: "To collect · {date}"
   - Others: "Due {date}" or the type name
6. **Closed** section: closed debts with "paid off" in green and the original amount.

Tap a row → **Debt detail sheet**. Empty → the "No debts yet" panel with "Add first debt" and
"Load sample data".

#### New debt: type picker sheet

Title "What kind of debt?". A grid of 7 buttons, each with the type icon and name. Tap one → the
form. (From Cards "Add a Card" the type is already chosen.)

#### New debt / Edit debt sheet

Title "New debt" or "Edit debt". Under it, the type icon and name. Then the fields for that type
(two columns where there is room; "Notes" spans the width). Footer as in A2.0.
Chitty also has a checkbox "Prize already taken".

| Type | Fields (required marked *) |
|---|---|
| Loan | Kind; Name *; Bank or lender; Outstanding balance (₹) *; Interest rate (% a year) *; Monthly EMI (₹); Months left ("fills in the EMI if left blank"); Due day of the month *; Notes (optional) |
| Gold loan | Name *; Bank or lender; Loan amount (₹) *; Interest rate *; Monthly interest (₹) ("worked out from the rate if blank"); Due day of the month; Renewal or closing date *; Notes |
| **Credit card, when adding** | Name *; Bank that issued the card; Credit limit (₹) *; Interest rate; Statement date (day of month) * ("The day your monthly statement is made. The next day, we'll ask for the bill."); Due day of the month *; Notes. **No bill amount yet.** |
| Credit card, when editing | Name *; Bank that issued the card; Credit limit *; Current bill (₹) *; Minimum due (₹); Interest rate; Due day *; Statement date; Notes |
| Chitty / Kuri | Kind; Name *; Monthly instalment (₹) *; Total months *; Months paid; Chitty value (₹); Due day *; Notes; checkbox Prize already taken |
| Pay Later | Kind; Name *; Amount (₹) *; Due date *; Notes |
| Money lent | Person *; Amount (₹) *; Expected back by; Notes |
| Money borrowed | Person *; Amount (₹) *; Interest rate; Return by; Notes |

Rules: numbers can't be negative; days must be 1–31; rate 0–60%. Text up to 120 characters, notes
up to 1,000.

After saving:
- New debt: toast "Debt added. It's now in your payoff plan." with "View plan" (and Undo).
- **New card:** toast "Card added. Add its current bill now, or we'll ask the day after the
  statement date." with button "Add current bill" (opens the card bill sheet). This is the
  **basic-details-first, bill-later** flow.
- Edit: "Changes saved. Your plan and reminders use the new numbers." (Undo).

#### Debt detail sheet

Title: the debt name. Then:
1. Type icon, type name, and due status ("Due 12 Dec · in 4 days", "Overdue · 3 days late", or a
   green "paid off" tag).
2. "Progress · 42%" and a progress bar (how much of the original amount is paid).
3. Key facts: Kind, Bank or lender, balance, rate; loans add "Monthly EMI" and "Months left" ("{n}
   yrs {m} mo · {month year}" or "Never: the EMI is below the monthly interest"); gold adds monthly
   interest and renewal date; cards add limit and minimum due; chitty adds instalment, "Months
   paid 8 / 20", chitty value.
4. Notes.
5. "Payment history": last 12 payments (date, amount, "· ₹x interest" when known). Empty: "No
   payments recorded yet."
6. Buttons: "Record payment" (primary; "Record money received" for money lent; hidden when
   closed), "Edit", "Mark as closed" / "Reopen", "Delete" (two-tap "Tap again to delete").

Toasts: closing → "Closed. One debt down!"; delete → "Deleted" with Undo.

#### Record payment sheet

Title "Record payment · {name}" (or "Record money received · {name}").
1. Cards only: chips "Full bill · ₹x" and "Minimum · ₹x".
2. "Amount (₹)" prefilled with what is due.
3. "Date" (today; can't be in the future). The database also refuses a date ahead (a day's grace)
   and any payment over ₹100 crore.
4. Footer as in A2.0.

Error: "Enter an amount above zero, for example {x}." Success toast: "Payment recorded. {name} now
owes {x}." (or "Closed. One debt down!" if it hits zero) with **Undo for 5 seconds**. The screen
updates at once (optimistic) and rolls back if the server refuses.

#### Payoff plan (`/debts/plan`)

1. Title "Your debt-free plan".
2. "Payoff order": two option cards — "Avalanche: Highest interest first. Saves the most money."
   and "Snowball: Smallest balance first. Quick wins keep you going."
3. "Extra you can pay each month": a slider (0–50,000) and a number box side by side. Saves half a
   second after you stop changing it.
4. Note: "When a debt is paid off, its payment rolls on to the next debt in the order."
5. Result: "Debt-free {month year}" (or "Not at these payments"), "{n} sooner", "{x} less
   interest", "than paying only the minimums"; with no extra: "Add an extra amount to see how much
   sooner you finish."
6. Payoff chart with legend.
7. "Avalanche or snowball" table: Debt-free date and Total interest for each; the better one is
   tagged "saves more".
8. "Payoff order" table: each debt and its "Paid off" month.

Empty: the "No debts yet" panel.

#### Breakdown (`/debts/breakdown`)

Title "Where your debt is"; lead "Your debt by type and by lender, and what it costs you in interest
each month." Panels: bars by type; "By lender" bars; "What your debts cost each month" ("Interest
charged this month, highest first. This money does not reduce what you owe.") as a table (Name,
Rate, Interest / month) with "Total interest this month". Read only.

#### Cards (`/debts/cards`, redrawn 26 Dec 2026)

1. Title "Cards" with an "Add a Card" button. Lead "Your credit and debit cards. See each credit card's
   bill and how much of its limit you use, and what you spent with each debit card."
2. Three tiles for credit cards only, hidden when there are none: "All cards" (usage %, coloured; "Good /
   Caution / High · ≤ 30%"), "Bill", "Available"; then the overall usage bar with a marker at 30%.
3. One list. Every card is drawn as a card: ratio 1.586, radius 22 px, white text, a white **Credit** or
   **Debit** pill top right. Credit is `--card-credit` #3a2a7d and debit `--card-debit` #0f5550, the same
   in light and dark. Long names end in "…"; the pill never moves or shrinks.
   - **Credit:** bank, name, bill, due text, "{n}% of limit used" and a meter. Tap: the card's detail,
     which has the minimum due, limit and interest.
   - **Debit:** bank, name, "Spent this month" and the amount, "Pays from savings · No bill". Tap: Edit card.
4. Under each credit card: "Pay bill", "Enter bill" or "Add current bill", and "Edit". Under a debit card: "Edit".
5. Footnote "Keep usage under 30% of your limit to protect your credit score."

Empty: "Cards / No cards added." with "Add a Card".

**Add a Card / Edit card:** "Card type" pills Credit and Debit come first. Debit then asks for name, bank
and notes, with "Spends paid with this card come from your savings. No bill or balance." Credit asks for
the fields in the table above. Choosing Debit on a card with a bill shows, under the pills, "Pay off this
card's {x} bill first, then switch it to Debit." and saves nothing.

#### Card bill sheet ("{Bank · Card}: this month's bill")

1. "Statement of {date}. Enter this month's bill. {x} logged on this card since {date}."
2. "Total bill (₹)" — **prefilled** with what the card owed plus spends you logged on it since
   the last statement; stays updated until you type.
3. "Minimum due (₹)".
4. Note: "Prefilled with what the card owed plus the spends you logged on it. Check it against your
   statement: this sets the card's balance, and card spends don't change it, so nothing is counted
   twice."
5. Button "Save bill".

Errors: "Enter the total from your statement, for example 15400. Use 0 if there's nothing to pay."
/ "The minimum due can't be more than the total bill." Success: "Bill saved. {name} now owes {x}."
with "Pay now".

**How cards work (rules):** a spend paid with a card counts in your jars at once but does **not**
change the card balance; the card balance changes only when you enter the bill. The day after the
statement date, Home shows the prompt, and a notification "{name}: your statement is out. Open the
app to enter this month's bill." is sent.

---

### A2.5 Savings

Savings has five sub-tabs; it reopens the last one you used.

#### Investments and insurance (`/savings/investments`)

1. Title "Investments and insurance", button "Add investment"; lead "SIPs, deposits, PPF, NPS and
   insurance in one place. End dates and maturity values are worked out for you."
2. Tiles: "Estimated value now" ("{x} gain"), "Invested so far" ("Premiums paid {x}"), "Going out
   each month" ("SIP, RD, premiums"), "Life cover" ("term, LIC, ULIP").
3. Two columns: the list (each row: icon, name, "Ends {date}" / "Ongoing, until you stop it" /
   "Matured" / "Starts {date}" / "Stopped", progress bar, invested or cover) and "Due in the next
   30 days" (rows with "Paid" or "Overdue" and a "Mark paid" button; empty: "Nothing due in the next
   30 days.").

Empty: "Nothing added yet / Add your SIPs, deposits, PPF, NPS and insurance policies." + "Add
investment".

**Investment type sheet** "What are you adding?", grouped:
- Investments: Mutual fund SIP, Mutual fund lump sum, Stocks, NPS, PPF, EPF / VPF, Gold / SGB.
- Savings and deposits: Recurring deposit, Fixed deposit, Post office scheme, Sukanya Samriddhi,
  Savings account.
- Insurance: Term life insurance, Health insurance, LIC / endowment plan, ULIP, Vehicle insurance.

**New / Edit investment sheet:** type name at top; "Name *"; "Fund house, bank or insurer";
"Amount each time (₹) *" (insurance: "Premium each time (₹) *"); "How often" (Monthly, Quarterly,
Half-yearly, Yearly, One-time); "Start date *"; "Tenure: years" and "and months" (0–11) with "Leave
tenure blank if it runs until you stop it."; growing kinds: "Expected return (% a year)" ("typical
rate, change it to yours") and checkbox "Counts toward my retirement"; insurance: "Cover / sum
assured (₹)" and "Maturity benefit (₹) optional"; others: "Current value (₹)" ("leave blank to
estimate"); "Notes (optional)". A live preview box: "Ends {d} · {n} payments · {total} in total"
and "Value at maturity (est.)". Footer as in A2.0. Success: "Investment added. Its dues show in
Savings and on your calendar."

**Investment detail sheet:** provider, frequency, start, ends/stopped/ongoing, "{k} of {n} paid",
next payment (or overdue), invested so far / premiums paid, estimated value, value at maturity,
expected return, total you put in, cover, maturity benefit, counts toward retirement, notes,
progress bar. Buttons "Mark next payment paid", "Edit", "Stop / close" ("Resume"), "Delete"
(two-tap).

#### Goals (`/savings/goals`)

1. Title "Goals", "Add goal"; lead "Save for the things you're planning. Each goal works out how
   many payments it needs and when it will be ready."
2. Tiles: "Going into goals each month" ("{n} goals"), "Saved so far", "All goals together".
3. Note when goals don't match the budget: "Your goals take {g} a month. Your budget's Cushion and
   goals line is {b}."
4. Timeline of goals; each card: name, category, "Achieved" tag, saved bar, "{x}/mo", payments,
   "Ready by {date}", interest; if late: "That's after you need it. Save {need} a month to be ready
   in time." If no monthly amount: "Add a monthly amount to see when it will be ready."
5. Footnote "Saved amounts assume you have kept up every monthly payment since the start."

Empty: "No goals yet / Add a trip, a festival, school fees or an emergency fund."

**Goal sheet** ("New goal" / "Edit goal"): "Goal name *", "Category" (Travel, House / down
payment, Education, Wedding, Festivals, Birthdays and gifts, Family emergency fund, Vehicle, Phone
and gadgets, Medical, Home repairs, Gold and jewellery, Pilgrimage, Child's future, Parents' care,
Yearly bills, Own business, Charity and offerings, Pets, Others), "Saving each month (₹)", "Amount
you need (₹)", "Starting month", "Already saved (₹) optional", "Need it by (optional)", checkbox
"Keep it in a savings account" ("adds 3% a year simple interest, credited every quarter"). Live
preview: payments needed, without interest, ready by, interest earned, late warning. Success: "Goal
added. Its monthly saving shows in Savings and on your calendar."

**Goal detail sheet:** the facts above plus "Mark as achieved" / "Reopen", "Edit", "Delete"
(two-tap).

#### Retirement planner (`/savings/retirement`)

Title "Retirement planner"; lead. Headline "You need {c} by age {a}" and "{now} a month today
becomes {then} a month at {a}". Chart "With the new SIP" vs "Current path". Tiles "Your
investments could grow to" ("from {x} today"), "Shortfall" ("On your current path, the money lasts
until age {a}." or "Your current investments cover it."), "Add a monthly SIP of" ("or start lower
and raise it {s}% a year: …"). Panel "Your numbers": Your age, Retirement age, Plan until age,
Monthly expenses today, Inflation, Return before retirement, Return after retirement, "Other
retirement savings now (₹)" ("EPF balance or anything not added under Investments"), "Yearly
step-up for the new SIP (%)", checkbox "Include investments marked for retirement". Saves as you
type. Footnote about steady returns.

#### Compare options (NPV) (`/savings/compare`)

Title "Compare options (NPV)"; lead explaining money sooner is worth more. "Cost of capital /
discount rate (%)" ("what you could earn elsewhere, or what your loan costs") with chips "FD 7%",
"Equity 12%", "Your loan"; checkbox "Use 3-digit PV factors (exam tables)". Buttons "Add option"
and "Load the auto vs rambutan example" (toast "Example loaded."). Each option panel: name,
"Delete", "Initial outlay, year 0 (₹)", "Cash coming in each year (₹)" with Year rows and add/remove
year buttons; bar chart; table (Year, Inflow, PV); facts "Present value of inflows", "Initial
outlay", NPV and verdict "Accept / Reject / Indifferent", "Simple profit (not discounted)",
"Payback period", "Discounted payback". A conclusion note ("{n} has the highest NPV…" / "None of
these options earns more than {r}%…" / "Each option shows the same simple profit…"). "How NPV
works" (five lines). Footnote "Estimates for comparing options, not investment advice."

#### Budget rules / salary jars (`/savings/budget`)

1. Title "Budget rules"; lead "Split your monthly income using the rules from the popular money
   reels, then check it against your real debts."
2. "Monthly take-home income (₹)" (from your profile's annual income at first).
3. "Rule set" option cards: **"Salary jars: 50% needs, 30% wants, 20% savings"** (default), "Six
   money rules: 50% needs, 5% fun, 20% invest", "Five multipliers: 55 / 5 / 10 / 15 / 15", "India,
   debt first: More to debt while EMIs are high", "Custom: Set your own split".
4. With Salary jars: the jars panel "Salary jars / Your income splits on its own as you type it."
   with a split bar and three jars: "Needs — Rent, food, transport, bills", "Wants — Eating out,
   trips, shopping", "Savings — Saving, investing and paying debt early".
5. With other rules: a split bar and lines "Essentials", "Fun money", "Debt payoff", "Cushion and
   goals", "Investing", each with % and "{x}/mo" (Custom: editable %; must total 100%: "Make the
   split add up to 100%.").
6. **Check against your debts:** "Rent or home loan EMI (₹ a month)" ("from your home loans"),
   "What you spend on essentials (₹ a month)"; meters "Housing — Rule: 30–35% of income or less",
   "All EMIs and minimum payments — Lenders usually see more than 40–50% of take-home as high",
   "Essentials — Your essentials budget: …"; "Debt payoff budget" with "That leaves {x} a month for
   extra payoff." or "Your minimums are {x} more than this budget…", and button "Use {x} as the
   extra payment in my Plan" (toast "Plan updated").
7. Panels "Emergency fund" (have, target 3–6 months, meter, "Covers {n} months…", fill suggestion)
   and "Freedom number" (withdrawal rate chips with note about 4% vs 3–3.5%, investments now,
   return after inflation, result "Investing {x} a month gets you there in about {d}." or "You
   won't get there at this rate…").
8. Footnote "These are rules of thumb from popular money reels, not financial advice."

---

### A2.6 Spending (`/spend`)

Purpose: log spends in two taps and see what is safe to spend until salary.

**Not set up (no income):** title "Spending", lead, then "Set up your salary jars to start / Add
your monthly take-home pay once. Then log what you spend here…" with "Add my income" (goes to
Budget).

**Set up, top to bottom:**

1. Title "Spending"; lead "Log what you spend in two taps. Your salary jars show what's left."
2. **Safe to spend today** card: big amount and "{x} left for {n} days, until salary on {date}".
   Under it three pills (26 Dec): "Shop tabs" and "Events" (each scrolls to its section) and a lime
   "Add expense +" (opens Add an expense).
3. **"Add an expense" panel** (tour stop 4) with the expense form:
   - "Amount (₹)" (large box).
   - "Paid from": "Savings / bank" (default), each open card ("Bank · Card · Credit" or "· Debit"), and a group
     "Shop tabs" with each open tab ("Shop · purpose"). The last choice is remembered on this
     device.
   - "Date" (today; no future dates).
   - "Note (optional)" (120 characters).
   - If a shop tab is picked and an amount typed: "Adds {x} to the tab. You'll owe {shop} {y}."
   - Hint "Type the amount, then tap what it was for. It saves straight away."
   - **Category chips in three rows** (row label coloured by jar):
     - Needs: your funds in Needs, then "Rent", "Groceries", "Petrol & travel", "Bills", "Health".
     - Wants: your funds in Wants, then "Tea & snacks", "Eating out", "Shopping", "Fun", "Others".
     - Savings: your funds in Savings, then "Saved".
   - **Tapping a chip saves the spend at once.** "Others" first asks for a
     description, unless a note is already typed. No amount: "Enter an amount first."
   - Toast: "Saved ₹x · Groceries. Counted in today's safe to spend." The same offline; the entry
     shows "Waiting to sync" until it lands.
4. **This month's jars**: Needs, Wants, Savings; each "{spent} of {budget}" with a bar (red when
   over). Note "EMIs and card minimums ({x}) come out of Needs first."
5. **Monthly expenditure** (moved from Home), once there is a spend: a "Period" dropdown with
   "Month" (default), "Quarter", "6 months", "Year". Month shows the total, daily average, biggest
   day, a bar per day and bars by category; the others show a bar per salary month. Savings-jar
   spends are left out; unpaid rent and bills count on their due date.
6. **Funds**: "Keep a little aside each month for one thing, like petrol. Spending from a fund counts
   against it." Each fund: name, "{spent} of {monthly}", bar, "{x} left"; tap to edit or delete it.
   **Add fund** form: "Fund name", "Each month (₹)", "Which jar" chips (Needs / Wants),
   "Add fund" (toast "Fund added. It's set aside from your salary each month.").
7. **Shop tabs** section (A2.7), then **Events** (A2.7a).
8. **Where the money went**: chips "This month" and earlier salary cycles (date ranges); the date
   range and "Total {x}"; bars by category; "All {n} entries" list with each spend (category,
   note, date, amount, "Paid from"), a "Waiting to sync" tag on spends still on the phone, a red
   "Couldn't sync" link (to More › Sync) on one that couldn't sync, and a delete button per entry
   ("Delete {category} {x}"; toast "Expense deleted"). Empty: "No spending logged yet. Log an
   expense above to see where your money goes." / "Nothing logged in these dates."
9. **Salary day**: "Salary comes on day" (dropdown; "Not set (1st)"), hint "Your month runs from one
   salary to the next.", link "Change income or the split in Budget".
10. Footnote (rules of thumb).

---

### A2.6a Rent & bills (`/bills`, added 26 Dec 2026)

Rent and utility bills the person pays, personal here or for one project on its Expenses tab.

1. Title "Rent & bills"; lead "Rent, electricity, water and other bills you pay again and again."; "Add rent
   or bill".
2. One row per bill: icon, name, "{date} · in {n} days" or red "Overdue · {n} days late", how often,
   details; the amount; "Mark paid". Tap a row to edit. Unpaid ones show in Home's Overdue and Coming up, and on Due.

Empty: "No rent or bills yet / Add it once. Each time you mark it paid, the next due date shows here."

**Add / Edit rent or bill:** type chips Rent, Electricity, Water, Gas, Internet, Phone, Others; name *;
details (optional; required for Others); amount *; frequency (monthly, every 2 months, quarterly, yearly);
"First due date" *. In Edit: "If you change this or the frequency, dates start again from here."

**Mark paid:** the amount, filled from last time and editable; a project also asks "Paid by". The bill moves
to its next date and the toast has Undo.

A closed or locked project shows its bills read-only, and no section when it has none. At 50 bills: "You can
keep up to 50 bills in a list. Delete one first."

---

### A2.7 Shop tabs (things bought on credit from one shop)

#### Shop tabs section (on Spending)

Heading "Shop tabs"; lead "Things you took on credit from a shop and will pay later." One card per
open tab (links to the tab page): shop name, purpose, tag "{x} due" (red) or "Shop owes you {x}",
bar of paid vs bought, "Bought {x}" · "Paid {x}". "Closed tabs ({n})" (collapsible, cards tagged
"Closed"). Button "+ Open a tab". Empty lead: "Things you took on credit…" with "Open a tab".

#### Open a shop tab sheet

Title "Open a shop tab" (or "Edit tab"). Fields: "Shop name" (required; "Enter the shop's name, e.g.
Ravi Paints."), "What is it for?", "Clear by (optional)" (date), "First purchase (₹)", "Bought on"
(date), "Count it under" chips (Needs, Wants, and each fund) with note "Purchases count in your
spending the day you buy them. Paying the shop later won't count them again." Button
"Open tab". Toast "Tab opened at {shop}". Limit: "You can keep up to 30 tabs open. Close one first."

#### Tab page (`/spend/tabs/<id>`)

1. "Back to Spending" link; shop name heading; "Edit" button; "Closed" tag when closed.
2. Three figures "Bought", "Paid", "Due" with the due tag.
3. Buttons "Pay the shop" (primary) and "+ Purchase".
4. "History": purchases and payments, newest first ("Purchase", "Payment", "Paid by UPI / Cash /
   Bank / Card"), each payment with a delete button ("Delete payment of {x}"). Empty: "Nothing on
   this tab yet."
5. Close area: "Close tab" with note "You can close it when the balance is ₹0. Closing with money
   still due asks you to confirm." If money is due: "{x} is still due. Close anyway?" with "Close
   anyway". Closed tabs show "Reopen tab". Toast "Tab closed".
6. "Delete tab" (two-tap) with note "Purchases stay in your spending; only the tab and its payments
   go." Toast "Tab deleted; purchases kept".

Not found: "This tab was not found. It may have been deleted." + "Back to Spending". Purchases on a
closed tab: "This tab is closed. Reopen it to add purchases."

**+ Purchase** opens the Add an expense sheet with this tab already picked in "Paid from".

#### Pay the shop sheet ("Pay {shop}")

"Due now: {x}"; "Amount (₹)" with buttons "Full {x}" and "Half {x}"; "Date"; "Paid by" (UPI default,
Cash, Bank, Card, or blank); "Note (optional)"; live line "After this you'll still owe {x}." /
"After this the tab is settled." / "That is more than is due; the shop will owe you {x}.";
"Save payment". Toast "Paid {x} to {shop}". A payment is **not** a new spend.

#### Home card

Home shows a notice "Shop tabs" due (A2.2 item 4), and Due lists open tabs. A month-end notification also says "Month-end: {n} to clear, {x} in all. Tap to
review." and opens Spending at the tabs.

---

### A2.7a Events and Edit spend (added 22 Dec 2026)

Design: `docs/superpowers/specs/2026-12-21-events-design.md`. Built from existing components and
classes only (the Shop tabs pattern, the Add an expense form, `Meter`, `Sheet`, `ButtonRow`).

#### Events section (on `/spend`, id `#events`, under Shop tabs)

1. Heading "Events"; lead "Group spends for a trip, wedding or hospital stay. Each spend still
   counts in your month."
2. One card per open event: name and total spent; a date line ("12 – 16 Dec · 9 spends", or "From
   2 Dec" with no end date); with a budget, a bar (good under 85%, caution from 85%, high over
   100%) and "{x} left" or "{x} over" (over in red).
3. Closed events are folded in a `details` ("1 closed event" / "{n} closed events") with a "Closed"
   tag.
4. "+ New event" button. Empty: "No events yet. Group spends for a hospital visit, trip or wedding."
5. More › Money has an "Events" row ("Trips, weddings, hospital stays") that opens `/spend#events`.

#### New event / Edit event sheet

Fields: "Name" (placeholder "Goa trip"), "Budget (optional)", "Starts" (default today), "Ends
(optional)", "Type" chips (Travel, Medical, Wedding, Festival, Home repair, Education, Others; none
picked at first: "Pick what kind of event this is."), "Notes (optional)". Buttons "Create event" or "Save changes". Edit adds the note
"Deleting an event keeps its spends as ordinary spends." and a two-tap "Delete event" (toast
"Event deleted; spends kept"). Messages: "Enter a name for the event." / "The end date can't be
before the start date." / "Enter a budget of 0 or more, or leave it empty." / "You can keep up to
50 events open. Close one first." / "This event is closed. Reopen it to add spends." Toast "Event
saved".

#### Event page (`/spend/events/<id>`)

1. "Back to Spending" link; event name; "Edit" button; "Closed" tag when closed.
2. Line "Travel · 12 – 16 Dec 2026 · 9 spends".
3. Figures "Spent", "Budget", "Left" (or "Over" in red). With no budget or a budget of 0: "Spent"
   and "Spends" only, and no bar.
4. Budget bar ("Budget used").
5. Buttons "+ Add spend" (primary; opens Add an expense with this event picked; hidden when
   closed), "PDF", "CSV" (English only).
6. "By category" bars in the jar colour; "Paid from" (Savings / bank, each card, each shop tab);
   "Spends", newest first, whatever the date, each with date, category and paid from; tapping one
   opens Edit spend. Empty: "No spends on this event yet."
7. "Close event" with the note "A closed event stays here to read and export, and stops showing on
   Add spend." Toast "Event closed". A closed event shows "Reopen event".

Not found (deleted or someone else's id): "This event was not found. It may have been deleted." +
"Back to Spending".

#### Add an expense: Event field

New field "Event (optional)" in the form grid: "None", the open events, then "+ New event…" (opens
the event sheet; the new event comes back picked). Opened from an event page, that event is
picked. After a save the pick stays for the next spend in the same sheet; it is not remembered
after the sheet closes. Toast "Saved ₹850 to Petrol & travel · Goa trip".

#### Edit spend (same form, edit mode)

- Opened by tapping a spend in "All {n} entries" (the month chosen in "Where the money went") or
  on an event page. A spend still waiting to sync opens too (24 Dec); it keeps its × delete.
- Title "Edit spend". Amount, Paid from, Date, Note and Event are filled in; the current category
  chip is pressed. Hint "Tap a category to change it, then save." Tapping a chip changes the
  category; it does not save.
- Buttons "Save changes" and a two-tap "Delete spend".
- Paid from offers the same choices as Add. A spend on a closed tab or in a closed event still
  shows that choice (it can stay or be cleared; nothing can be moved onto a closed one).
- Offline: works as online (24 Dec); the change waits with "Waiting to sync".

---

### A2.8 Split expenses (`/split`)

**Groups list:** title "Split expenses", "New group"; lead "Share bills with friends, family or
flatmates, like Splitwise or Splid…"; tiles "Others owe you" ("{n} groups") and "You owe others";
group cards (icon, name, "{n} people · {n} expenses", "Total spent", your balance in words:
"Settled up" / "You are owed {x}" / "You owe {x}"). Footnote "Everyone in a group sees the same
expenses and balances. Use Copy summary to share balances on WhatsApp." Empty: "No groups yet /
Create a group for a trip, your flat or family expenses."

**Group detail (`/split/<id>`):** "‹ All groups"; group name; buttons "Add expense" (primary),
"Settle up", member chips ("Invited" tag for invited people), "Edit"; tiles "Your balance" and
"Total spent" ("Your share {x}"); panel "Balances" (each member) and "Fewest payments to settle"
(each "A pays B ₹x" with "Record payment" and "Track in Debts" — adds it as money lent or borrowed,
toast "Added to Debts"; or "Everyone is settled up."); "Copy summary"; "Activity" list (expenses:
title, "{who} paid ₹x", "you lent / you borrowed / not involved / Your share"; payments). Empty:
"No expenses yet." Live updates when others add expenses.

**"Which group?" sheet** (from +): option cards for each group ("{n} people") and "New group".

**New / Edit group sheet:** "Group name" ("Munnar trip, Flat 4B, Family"); "Members": you first,
then rows with "Name" and "Email or mobile, to invite (optional)", "Delete" per row; "Add member";
Footer as in A2.0. Errors "Add at least
one other person's name, for example Ravi." / "Enter a valid email or Indian mobile number."
Success "Group created. Add the first expense to start splitting."

**Add / Edit expense sheet:** "What was it for?" ("Dinner, fuel, rent"), "Amount (₹)", "Paid by",
"Date", "Category" (Food, Travel, Stay, Fuel, Groceries, Rent, Bills, Shopping, Fun, Others), "Split"
chips "Equally / Exact amounts / Percent / Shares", then a row per member with a checkbox and a
number; live line "{x} each for {n} people" or "{x} still to assign" / "{x} too much". Error "Fix
the split so it adds up." Footer as in A2.0.

**Expense view sheet:** facts, "Edit", "Delete" (two-tap).

**Settle up sheet:** "Who paid", "To whom", "Amount (₹)", "Date"; footer as in A2.0. Error "Pick someone other than the person who paid."

---

### A2.9 Business tracker (`/business`, flag `business`)

Purpose: small partnerships (a Christmas cake batch, a stall). Partners see only that project, never
each other's personal money.

#### Permissions

| Action | Owner | Partner (joined) | Not joined yet |
|---|---|---|---|
| See the project, its expenses, orders, payments, invoices | yes | yes | no (sees it when they sign up / are linked) |
| Add/edit expenses, products, orders, payments, invoices, receipts, payouts | yes | yes | no |
| Change shares and profit rule, invite or remove partners, edit project details | yes | no ("Only the owner can change this.") | no |
| Close, reopen, delete the project | yes | no | no |
| Copy the project | yes | yes | no |
| Closed project | read-only for everyone; banner "This project is closed, so nothing can be changed. The owner can reopen it in Settings." | | |

Settings shows "What partners can do: Add and edit expenses, orders and payments, make invoices,
and record payouts. Only the owner can change shares, invite or remove partners, and close or
delete the project."

**Invites:** each partner can have "Email or mobile to invite (optional)". If they already use the
app with that email or mobile, they get the project at once. With an email, they also get it when
they sign up later. A mobile number only links an account that already exists. Partner tags:
"Owner", "Joined", "Invite pending", "Not invited"; and "Waiting for {who}: no account with this
yet".

#### Business home (`/business`)

1. Title "Business tracker", link "Reports"; lead "Track what you spend and earn with partners, and
   who owes whom."; button "New business project".
2. Tiles: "Active projects", "Your profit so far", "You owe partners" or "Partners owe you",
   "Pending from customers", "Bills to pay" ("across 1 bill" / "across {n} bills").
3. Project cards: name; "With {names}" or "Just you"; "{n} new" dot (unseen partner changes);
   "Sample" and "Closed" tags; "Spent {amt}", "Received {amt}", "Profit (received)"; "{x} of bills
   still to pay"; "You get back {amt}" / "You owe {amt}".
4. "Closed projects" section.

Empty: "No business projects yet / Start one for a seasonal sale or a side business. Add partners,
expenses and orders, and the app works out the profit and who owes whom."

#### New / Edit project sheet

- "Project name" ("e.g. Christmas plum cake 2026"); "Description (optional)"; "Start date"; "End date
  (optional)".
- "How is profit shared?" chips: "Equal", "By %", "Fixed fee + rest". With fixed fee: "The rest is
  shared" chips "Equal" / "By %".
- "Partners": Partner 1 is you ("{name} (you)", tag "Owner"). Each partner row: "Partner name" ("e.g.
  Riya"), "Email or mobile to invite (optional)" ("e.g. riya@gmail.com or 98765 43210"), "Share %"
  (By %), "Fixed fee" (Fixed fee), "Remove". Hint about invites. "+ Add partner".
- Live check "Shares add up to 100% ✓" or "Shares add up to {n}%. They need to make 100%."
- "GST" switch ("Turn on if this project is GST registered. Expenses then ask for their GST, and
  reports show it.").
- Button "Create project" (or "Save changes").

Errors: "Give the project a name." / "Give each partner a name." / "Enter an email or a 10-digit
Indian mobile number." / "{name} is in an expense, payment or payout, so they can't be removed."
Success: toast "Saved" and the new project opens.

#### Project page (`/business/<id>`)

Header: "‹ All projects", project name, tags "Sample" / "Closed". Tabs (text links):
**"Overview", "Expenses", "Products", "Orders", "Settle up", "Reports", "Settings"** (seven).
An open project also has a floating + button: on Overview it offers "Add expense" and "New order";
on Expenses, Products and Orders it adds that kind. Not found: "This project
isn't here / It may have been deleted, or you were removed from it." + "‹ All projects".
Opening a project marks partner changes as seen.

**Overview**
1. Warning (owner, By %) "Shares add up to {n}%, not 100%. The owner can fix this in Settings."
2. "Profit and loss" panel with chips "Received" / "Billed": "Money in (received)" or "Billed to
   customers", "Money out (expenses)", "Profit" or "Loss", "GST to pay" (or "GST to claim back") when
   not zero; "If the {amt} still pending comes in: {total}". **GST rule:** money amounts include GST,
   profit leaves it out. Output GST comes from the tax on orders' invoices, input GST from the GST
   entered on expenses. Settle up still shares the actual cash.
3. "Partners" panel: each partner "Paid {paid} · Collected {coll}" and "gets back {x}" / "owes {x}"
   / "Settled up"; button "See how to settle".
4. **Bills panel** "Bills: paid vs to pay": "Bills to pay {x}", split bar (accessible label "Bills
   paid {paid}, still to pay {left}"), "Paid {paid} · To pay {left}"; "On the Settle up tab: Only
   money actually paid counts in each partner's balance…"; "See bills to pay →".
5. "Waiting for payment" panel (orders with money due) and "Top expense: {name} {amt} ({pct}%)".

**Expenses**
1. Button "Add expense"; filter chips "Show": "All {n}", "To pay {n}", "Paid {n}".
2. List: icon, title, date and supplier, "{x} paid by {who}" / "Paid by {who}", "due {d}"; tags
   "Personal", "Paid", "{x} left · Pay", "Not paid · Pay" (tapping a Pay tag opens the pay sheet);
   "View receipt". "To pay" with none: "No bills to pay. 🎉".
3. Side panels "By category" and "By partner".
4. **"Rent & bills"** section (26 Dec): the project's own rent and utility bills (A2.6a).
Empty: "No expenses yet / Add what you spend on materials, packing and delivery."

**Add / Edit expense sheet (business)**
- "What was it for?" ("e.g. Cake boxes"), "Amount" ("e.g. 2400"), "Date", "Supplier (optional)".
- "For order (optional)" (when the project has orders) and, with GST on, "GST in this amount".
- "Category" chips: Materials, Packing, Printing, Delivery, Marketing, Commission, Platform fees,
  Others.
- Switch "Personal (not a business cost)". Personal: "Personal expenses are paid in full by the
  partner." plus "Paid by" and "Paid with".
- "Paid?" chips: **"Paid in full"** ("Paid by", "Paid with (optional)": UPI, Cash, Bank, Card),
  **"Part paid"** ("Amount paid now *", "Paid by" with hint "Paid from sales money? Pick the partner
  who was holding it.", "Paid with", "Pay by (optional)"), **"Not paid yet"** ("Pay by (optional)"
  and note "Counts in the project's expenses and profit now. It won't change anyone's settle-up
  balance until someone pays it.").
- When editing a bill with payments: "Paid {paid} of {total}", the payment lines "{who} paid · {d}",
  and a "Pay" button.
- "Attach receipt" ("Photo, or PDF up to 2 MB"; photos are shrunk on the phone); "View receipt",
  "Remove receipt".
- "Save expense" ("Save changes" in Edit) and "Delete" (A2.0).
- Errors: "Say what it was for." / "Enter an amount above 0." / "A part payment is less than the
  bill. For the whole amount pick Paid in full." / "The bill can't be less than what is already
  paid ({x})." / "Choose a photo, or a PDF up to 2 MB."

**Pay a bill sheet ("Pay: {name}")**: "Bill {x}"; earlier payments ("{who} paid · {d}", each with
"Delete payment of {x}"); "Left to pay {x}"; "Amount" with "Full {x}"; "Who paid?" chips (partners);
"Date"; "Paid with"; "Save payment". Error "That is more than is left to pay ({x})."
Success "Payment saved".

**Products**
List with name, specification, "Rate {price} · Cost {cost} · Sold {n}" (cost only partners see) and
"{n}% margin" tag; button "Add product". Empty: "No products yet / Add the things you sell, so orders
fill in quickly."
Sheet: "Product name" ("e.g. Plum cake 1 kg"), "Specification (optional)" ("Size, flavour or what's
in it."), "Rate" ("What you charge for one."), "Cost to make (optional)" ("Only partners see costs.
They never go on invoices."); footer as in A2.0.

**Orders**
1. Button "New order"; tiles "Billed", "Received".
2. If no products: "Add your products first, so orders fill in the rates." + "Go to Products".
3. Order cards: customer, item lines "{qty} × {name}", status tag (To make / Ready / Delivered /
   Cancelled), "Part paid" / "Paid" tags, "Deliver {date}", "{paid} of {total} received", "{amt}
   due", "Cancelled, but {amt} was received."; receipt buttons per payment "Receipt for {amt}" and
   "Receipt" (whole order); "Saved invoices and receipts" links (number or "No number"); buttons
   "Record payment", "Invoice", "Receipt", "Edit", **"Remind"**.
4. **Remind** opens WhatsApp with: "Hi {name}, a gentle reminder: {amt} is due for your order from
   {biz}. UPI: {id}. Thank you!" If the customer has no phone: the message is copied and a toast
   says "This customer has no phone number, so the message was copied."
Empty: "No orders yet / Add an order for each customer, and record payments as they come in."

**New / Edit order sheet**: "Customer name" ("e.g. Meera Nair") with "Earlier customers"
suggestions that fill phone, email and address; "Phone", "Email", "Address" ("House, street, town,
PIN"); "Items" table (Item: pick a product or "Other item" with a name; Qty; Rate; "Remove"); "+ Add
item"; "Discount", "Delivery charge", "Order date", "Delivery date (optional)"; "Status" chips; "Notes
(optional)" ("e.g. Less sugar, deliver after 5 pm"); "Total"; "Save order" ("Save changes"), "Delete"
(A2.0). Errors "Enter the customer's name." / "Add at least one item with a quantity." The order and
its items save together (never half-saved).

**Record payment sheet (customer)**: "Record payment"; "{paid} of {total} received"; "Amount
received" ("e.g. 3500"), "Date", "Received by" ("Who has this money now?"), "Paid with"; "Save
payment", "Delete" (two-tap) in Edit.

**Settle up**
1. "To square up today": each line "{from} pays {to} {amt}" (or "You pay {to} {amt}" / "{from} pays
   you {amt}") with "Record this payout". Or "Everyone is settled up."
2. Note "Based on money actually received. {amt} is still pending; when it's paid, this updates." and
   the bills note.
3. **Income panel** "Your profit share: {amt}": "Add to my income" / "Added {amt} on {date}" with
   "Update to {amt}" and "Remove from income"; hint "It shows in your monthly report as other
   income."; or "You have no profit share to add yet."
4. **"Capital and drawings"**: money a partner puts in ("Capital") or takes out ("Drawing");
   tap an entry to edit; "Add capital or drawing" (partner, amount, date, paid with, note). It
   never changes who owes whom.
5. "Payouts between partners" list (tap to edit).
6. "How we got this": per partner "Paid for expenses", "Profit share", "Customer money collected",
   "Payouts sent", "Payouts received", then "Should get back" / "Should pay in" / "All square".

**Record payout sheet**: "From", "To", "Amount", "Date", "Paid with"; "Save payout", with "Delete" in Edit
(A2.0). Error "Pick two different partners."

**Settings**
1. "Project details": start, end, profit rule; "Edit project" (owner, not closed).
2. "Partners" with tags; "What partners can do".
3. Actions: "Copy project" ("Starts a new project with the same partners, products and business
   details, without any money entries."; keeps the GST switch; toast "Copied. This is your new
   project." and opens its Settings), "Close project" (owner) / "Reopen project" (owner), "Delete
   project" (owner). Delete opens "Delete this project?" / "Everything in it is removed for all
   partners, including invoices and receipts. Type the project name to confirm.": the red button
   stays off until the typed name matches (capitals ignored). Toast "Project deleted". Receipt
   files are removed afterwards by the server.
4. "Recent activity": the last 20 changes, e.g. "Riya added Cake boxes ₹2,400", "Anu marked Meera's
   order Delivered", "Sam joined", "Anu saved invoice INV-003" (capital and drawing changes too). The
   database keeps the last 200 per project. Empty "Nothing yet."

**Close project sheet**: "Close this project?" / "It becomes read-only for everyone. You can reopen it
later." plus warnings "{amt} is still pending from customers." and "Partners haven't settled up
yet."; "Close project", "Cancel". (A confirmation, not a form, so it keeps Cancel.)

#### Invoice and receipt builder (`/business/<id>/invoice/<orderId>`)

Header: "Back to orders", "Save", "Share". Chips "Edit" / "Preview" (phones; side by side on wide
screens).

Sections (Edit):
1. **"Your business"** ("Shared by all partners and used on every invoice in this project."): "Logo"
   (Add logo / Change / Remove; JPG, PNG or WebP: "Choose a JPG, PNG or WebP image."), "Business
   name", "Phone", "Email", "Address".
2. **"Bank account details"** switch: "Account name", "Account number", "IFSC", "Bank and branch".
3. **"UPI QR code"** switch: "Upload QR", "UPI ID (shown under the QR)".
4. **"Invoice details"**: "Title", "Invoice date", "Due date", switch "Show invoice number",
   "Number" ("Leave empty and the next number is filled in when you save.").
5. **"Bill to"** ("Filled from the order. Changes here are for this invoice only."): name, phone,
   email, address.
6. **"Items"**: rows with name, qty, rate, remove; "+ Add item".
7. **"Show on invoice"**: switches with fields: "Tax %", "Discount", "Delivery charge", "Advance and
   balance due", "Signature" ("Name to sign with" or "Upload signature"), "Stamp" (None, Unpaid,
   Partially paid, Paid; receipts default to Paid), "Notes or terms".
8. "Total" and "{amt} due".

Preview: the document drawn as pages ("Page {n}"). PDFs are drawn on a canvas so ₹ and Malayalam
names print without font files. **Invoices are English only.**

Save: toast "Saved as {number}" (or "Saved") and the saved document opens. Errors: "That number is
already used. Try another, or leave it empty."; closed project.

Receipts: same builder; header "Receipt for {amt} received on {date}" or "Receipt for the whole
order".

**Share menu sheet** ("Share"): while building "Making the PDF…". Options: "Share… — WhatsApp,
email and more" (system share sheet), "WhatsApp" ("Opens your share menu with the PDF; pick
WhatsApp." or, where files can't be shared, "Saves the PDF and opens a WhatsApp chat. Attach the
saved file there."), "Save PDF — Download the PDF to this device." Message text: "Hi {name}, here is
your invoice from {biz}. Amount due: {amt}." / "Hi {name}, here is your receipt from {biz}. Thank
you!" Errors: "Couldn't make the PDF. Try again." / "Couldn't open sharing on this phone. Use Save
PDF, then share the file."

**Saved invoice view (`/doc/<docId>`)**: "Back to orders", number (or "No number"), "Share", "Make a
new version" (keeps the number, replaces the old one); note "Saved invoices can't be changed. Make a
new version to change it."; "Replaced by a newer version" on old ones; preview; "Delete this
invoice" (two-tap; toast "Deleted"). Missing: "This invoice isn't here".

#### Business reports (`/business/reports`)

A "Report" dropdown picks "All projects summary" (items 1–6 below) or a statement. The project's
**Reports** tab is the same without the summary and without the project picker.

1. "‹ Business tracker"; title "Business reports"; lead "Income, expenses and profit across your
   projects, for a period and the partners you pick."
2. Filters panel: "Period" (This month, Last month, This quarter, Calendar year, **Financial year
   (default, April–March)**, Custom dates… with "From" and "To"); "Partners" chips "All partners" +
   each partner name (multi-select) with hint "Pick one or more. A project shows if any picked
   partner is in it."
3. Scope line: "{range} · All partners" / "· Only projects {name} is in" / "· Only projects with
   {names}" and "(1 other project hidden)".
4. Tiles: "Projects", "Received" ("of {x} billed"), "Expenses" ("{x} still to pay"), "Profit".
   With partners picked: "{names}'s share of profit {x}".
5. "Projects in this report": each row links to the project, tag "Active"/"Settled", date range
   ("– now"), partners, "Income {x} · Expense {y}", "To pay {x} · {names}'s share {x}", profit
   (green / red). "Total" row.
6. Buttons "Share PDF" (or "Download PDF" where sharing files isn't possible) and "Download CSV";
   note "The PDF and CSV are in English, like invoices." PDF error "Couldn't make the PDF. Try
   again."

The summary also shows "GST to pay: {x}" (or "to claim back") when it is not zero.

**Statements** (one project at a time): "Project P&L", "Order-wise P&L", "Cash flow", "Money owed to
you (A/R)", "Money you owe (A/P)", "Expense categories", "Partner ledger", and "Tax / GST summary"
(only when a project has GST on). Pickers: project, period (This month, This quarter, Financial year,
Custom; none for A/R), and "Cash" / "Accrual" basis where it applies. Headline figures and tables
(20 rows, "Show more"), then "Share PDF" / "Download PDF", "Excel (.xlsx)" and "Download CSV". Excel
and CSV hold all of the project's entries for the dates, not just the report on screen.

Empty: "No business projects yet. Reports show here once you have one." No match: "No projects for
{names} in {period}" / "No projects in {period}" with "Try a longer period or All partners." and
"Show all partners".

---

### A2.10 Monthly report (`/report`)

1. Title "Monthly report"; lead "Where a month's money went: income, spending, savings and debts."
2. "Month" dropdown (recent months); buttons "Download CSV" and "Print".
3. If no income set: note "No monthly income set, so Left over can't be worked out. Add it on the
   Spending screen." + "Set income".
4. Summary panel: "Income", "Other income" (business profit shares you added), "Spent (needs +
   wants)", "Saved" ("Savings-jar spends plus investment dues marked paid."), "Debt payments", "Left
   over"; note "Income is your current monthly income, and card bills aren't counted again: their
   spends are already in Spent."
5. Sections "Other income", "Spent on" (by category), "Paid from" (Savings / bank, each card, each
   tab), "Owed on debts today".

Empty: "Nothing logged this month yet / Log your spends as you go and this report fills itself in.
You can also pick an earlier month above." + "Log an expense".

---

### A2.11 Notifications, reminders and nudges

#### Notifications (the bell inbox, `/notifications`)

1. Title "Notifications"; lead "Your reminders and updates from business partners. Kept for 60
   days."
2. Panel with "Mark all read" (only when something is unread).
3. List, newest first: unread rows are highlighted (screen readers hear "Unread:"); each row has an
   optional small project line, the message, and the date. Tap: marks it read and opens its screen.
4. Link "Reminder settings".

Empty: "No notifications yet. / Payment reminders, the evening nudge and partner updates show up
here."

Message kinds: "{name} · {x} due today / tomorrow / in {n} days", "{name} · {x} is overdue",
"{name} · renewal in {n} days / due today", "{name} · put {x} aside this month", the evening nudge
"Did you spend today? Tap to add it — it takes 10 seconds.", month-end "Month-end: {n} to clear, {x}
in all. Tap to review.", salary day, Money Date, morning "You can spend {x} today.", card statement,
business bills due, and partner activity (the same lines as Recent activity).

#### Reminders settings (`/reminders`)

1. Title "Reminders"; lead "Get a reminder on your phone before each payment is due."
2. On iPhone: "On iPhone, add the app to your Home Screen first (iOS 16.4 or later) to get
   notifications."
3. **Blocked notifications panel** (permission denied): "Notifications are blocked for this site",
   why ("Reminders need your permission…"), how ("open the site settings… set Notifications to
   Allow, then tap Check again. On iPhone: Settings → Notifications → Debt-Free Tracker."), "Or get
   the same reminders from your calendar…", buttons "Add due dates to my calendar" and "Check again"
   ("Still blocked. Change the site setting first, then check again."). Unsupported browser: "This
   browser can't show notifications." with advice.
4. Switch "Enable phone notifications" (asks the browser; failure: "Couldn't turn on notifications
   on this device…").
5. "Days before" chips: "On the day", "1 day before", "2 days before", "3 days before".
6. "Send time" (half-hour steps).
7. Switches: "Goal deposit reminders on the 1st", "Salary day reminder", "Safe to spend, every
   morning", "Money Date reminder", "Evening reminder: did you spend today?" (with "Evening
   reminder time" chips "7 PM" / "8 PM"), "Month-end: what's still to clear", "Business bills
   due".
8. Note "These come at your reminder time. Salary day is set in Spending. Reminders also show in the
   bell at the top, even without phone notifications."
9. "Money Date on day" (1–28).
10. "Send a test notification" (only when on; toast "Test notification sent" or "The test
    notification didn't send…").
11. Panel "Export to calendar (.ics)": "Adds your due dates to Google Calendar, Apple Calendar or
    Outlook, with an alert." + button.

Rent and bills (26 Dec) always remind 2 days before, on the day, then every day until marked paid, at the
send time; no switch here changes that. A debt's overdue reminder goes once, on the first day late.
Gold loan renewals remind 30, 15 and 7 days before and on the day.

Every change saves at once (toast "Reminder settings saved"). Your phone's time zone is saved once
per session so server reminders arrive at local time.

---

### A2.12 Calendar (`/calendar`)

1. Month name heading with "‹" (Previous month) and "›" (Next month).
2. Grid with narrow weekday letters; each day is a button showing the date and **coloured dots** (one
   per item; grey when paid). Today is highlighted; days with overdue debts this month are red.
   Accessible label "{date}, {n}".
3. Legend: one entry per debt type and investment group present.
4. Tapping a day lists its items below: debts (EMI, card bill, chitty…), "Gold loan renewal",
   "Investment", "Deposit", "Premium", rent and bills, business "Deliver" (order delivery dates); paid ones say
   "Paid". Tapping a debt opens its detail sheet. Nothing: "Nothing due on this day."

Empty: "Nothing on your calendar yet / Add your loans, cards and investments, and every due date
shows up here." + "Add first debt".

---

### A2.13 Habits: Money Date and Your progress

#### Money Date (`/money-date`)

Title "Money Date"; lead "15 minutes once a month to look at your numbers. Tick each step as you
go." Panel "{n} of {m} done" with 6 steps, each a checkbox and an "Open" link: "Mark this month's
EMIs and bills paid", "Update loan balances and card bills", "See where the money went", "Check your
jars against what you spent", "Update savings, emergency fund and investments", "Set next month's
extra payment". All done: "Money Date done for this month. Well done!" Panel "Earlier months" with
"n/6" each. Link "Set a Money Date reminder". Steps restart each month.

#### Your progress card (Debts)

Title "Your progress". Tiles "Payments made", "Paid so far", "Paid on salary day" ("{n} mo in a
row"), "Debt-free by". Lines "Your extra payments finish {n} months sooner.", "Pay within 3 days of
salary day to start a streak." or "Set your salary day in Spending to track a salary-day streak."
Checkbox "Show amounts on the shared image"; button "Share my progress" (makes an image "My road to
debt-free"; toast "Image saved to your downloads" or "Couldn't make the picture on this device. Try
again, or take a screenshot of this card instead.").

---

### A2.14 Tools and calculators

#### Free money tools (`/tools/*`, public)

Signed out: own header with app name, "Sign in" link and language button. Title "Free money tools";
lead "No sign-up needed. Your numbers stay on this page." Tool links: "Money rules", "Loan payoff",
"Small expenses", "Salary hike", and "Learn". Signed out, at the bottom: panel "Track your real loans
/ Create a free account to save your loans, get EMI reminders and see your debt-free date." +
"Create an account". Footnote (rules of thumb). Results update as you type; the link keeps your
numbers.

| Tool | Inputs | Results |
|---|---|---|
| Money rules (`/tools/rules`) | "Monthly take-home income (₹)" (default 30,000 or your profile), "Monthly expenses (₹, optional)" ("Leave empty to use half your income") | Salary jars (50/30/20 split bar); signed in: "Use this income in my budget" ("Saved to your budget"); "Six rules of thumb": Freedom number ("Spending × 300…", "About {d} away, investing {x} a month"), "Living expenses, at most" (×0.5), "Fun money" (×0.05), "Emergency fund, at least" (expenses ×3), "Rent, at most" (×0.35), "Invest every month" (×0.20) |
| Loan payoff (`/tools/loan`) | "Loan balance now (₹)" 48,600, "Interest rate" 11, "EMI (₹)" 1,809, "Extra every month (₹)" 3,500, "One-time prepayment (₹)" 10,000 ("Filled in with the bike loan from our reel. Change any number.") | "At this pace": EMIs left, Debt-free by, Interest still to pay; "With {x} extra a month": Debt-free by, Months sooner, Interest saved; "After a one-time {x}": EMIs cut, Debt-free by, Interest saved. Never-ends warning. Tip "The secret: on salary day, pay the EMI and the extra first…" |
| Small expenses (`/tools/small`) | "Amount each time (₹)" 15, "How many times" 2, "How often" chips a day / a week / a month | "Every year", "In 5 years"; tip about ₹15 tea |
| Salary hike (`/tools/hike`) | "Salary now, in hand (₹)" 30,000, "New salary, in hand (₹)" 35,000, "Part of the raise to save (%)" 50, "Saving now (% of salary)" 20 | "Raise", "To savings first", "For lifestyle"; "Savings go from {a} to {b} a month."; error "Enter a new salary higher than the one now." |

#### EMI calculator (`/emi`)

"EMI calculator": "Loan amount (₹)", "Interest rate (% a year)", "Tenure (months)". Tiles "Monthly
EMI", "Total interest", "Total paid". "Year by year" table (Year, Principal, Interest, Balance).
Disclaimer. Works offline.

#### Prepayment calculator (`/prepay`)

"Prepayment calculator": "Loan" (your loans with an EMI), "Prepay amount (₹)", chips "Shorter tenure"
/ "Lower EMI". Tiles "Months saved", "Interest saved", "New EMI". Empty: "No loans to work with yet /
Add a loan with an EMI to use this." + "Add a loan".

---

### A2.15 Learn (`/learn/*`, public)

Title "Learn"; lead "Short money lessons from our reels. Each one has something to try." Links
"Module 1: Money basics", "Module 2: Safety net", "60-second quiz", "Free money tools".

- **Module 1 (`/learn/basics`)** "10 rules to know where your money goes." Ten lessons (title, short
  text, "Try it" link to the tool or screen; signed out: "Try it with a free account"): Know where
  your money goes · Plan with the salary that reaches your account · Write down every rupee · Need,
  want, or a want dressed as a need? · Save first, then spend what's left · Split salary 50/30/20 ·
  Make saving automatic · Multiply small spends by a year · Salary goes up? Raise savings first · A
  15-minute Money Date each month. Then "Think you've got them? Take the 60-second quiz." + "Start
  the quiz".
- **Module 2 (`/learn/safety`)** "Be ready when something goes wrong." Six lessons: emergency fund;
  keep it reachable; own health insurance; term insurance; a credit card is not an emergency fund;
  nominees and a family note.
- **Quiz (`/learn/quiz`)**: "60-second quiz / 10 questions on the money basics. You have 60 seconds.
  How many can you get?" + "Start the quiz". During: "Question {i} of 10", "{s}s left", three
  answers each (order shuffled). End: "Your score / {s} out of 10" with "Perfect!…" / "Good work…" /
  "Read the 10 rules again…", review of misses ("not answered"), "Share my score" (image card "I
  scored n/10…"), "Try again", "Back to the 10 rules".

---

### A2.16 Help and the guided tour

#### Help (`/help`)

Title "Help"; lead "How to use each screen, answers to common questions, and a quick tour." Tabs
"Getting started", "Guides", "FAQ".

- **Getting started**: "Five steps to set up the app…" — 1 "Add your debts", 2 "Set your salary and
  jars" (flag budget), 3 "Log your spending", 4 "Add savings and goals" (flag invest), 5 "Turn on
  reminders"; each links to its screen. Panel "Take the tour / A 1-minute walk through the main
  screens, with sample numbers." + "Take the tour". Link "New to budgeting? Learn the money basics".
- **Guides**: "What each screen is for and how to use it. Tap a title to open it." 25 guides (each
  expands to a purpose line, numbered steps and "Open it"): Home, Debts, Credit cards, Payoff plan,
  Breakdown, Spending, Shop tabs, Investments and insurance, Goals, Retirement planner, Budget rules,
  Compare options (NPV), Split expenses, Business tracker, Bills to pay, Business reports, Calendar,
  Monthly report, Money Date, Reminders, Notifications (the bell), Your data, Free money tools, EMI
  and prepayment calculators, Profile and password. Guides for switched-off features are hidden.
- **FAQ**: search box "Search the questions" ("e.g. offline, statement date, reminders"); "{n} of
  {m} questions"; 26 questions that expand. The search forgives one wrong letter per word. No match:
  "No questions match "{q}". / Try fewer or simpler words, or browse the guides. People often ask:"
  (card spends, offline, statement date) + "Clear search" + "Browse the guides".

**The ? button → guide:** cards → Cards; plan → Payoff plan; breakdown → Breakdown; other
debts → Debts; goals, retirement, budget, compare → their guide; other savings → Investments; split →
Split; business reports → Business reports; a project's expenses → Bills to pay; business → Business
tracker; calendar; shop tab page → Shop tabs; spending → Spending; report; money date; reminders;
notifications; data; emi/prepay → EMI and prepayment; profile/password → Profile; tools → Tools;
Home and Due → Home; a screen with no guide opens Help itself.

#### Guided tour

**Offer** (right after sign-up, before the install prompt; or from Help): a card "Take a 1-minute
tour?" with "We'll fill the app with a sample household so every screen has something to show, then
point out the main parts. You can clear the samples at the end." (or, if you already have data,
"We'll point out the main parts using your own numbers."); buttons "Start tour" (busy while samples
load) and "Skip".

**Stops** (a spotlight around the target, a card with text, "{n} of {m}", "Back", "Next", "Skip";
Esc ends):

| # | Goes to | Points at | Text |
|---|---|---|---|
| 1 | Home | the debt-free card | "Your debt-free date. It moves closer as you pay off debts or pay a little extra each month." |
| 2 | Home | the + button | "Add anything from here: an expense, a debt and more." |
| 3 | Debts | the debts list | "All your debts. Tap one to record a payment or edit it." |
| 4 | Spending | the add form | "Log spending in two taps. Safe to spend shows what is left for each day until salary." |
| 5 | (stays) | the More tab | "More: savings, calendar, monthly report, tools and your settings." |
| 6 | (stays) | the ? button | "Stuck? Tap ? on any screen for a guide to it. The FAQ and this tour are in Help." |

If a target is missing after 2.5 s, the card shows in the centre instead. Last stop: "Clear samples
and start mine" or "Keep exploring" ("Done" if no samples were added). Done or skipped is remembered
per device.

---

### A2.17 More / settings

#### Profile (`/profile`)

Title "Profile". Panel: avatar, name, "Member since {date}", "Choose photo", "Remove". Fields "Full
name", "Email", "Mobile number" (+91), "Annual income (₹)" ("≈ {x} a month · also used in Budget"),
"Date of birth" (with age). Button "Save profile". Success "Profile saved. Your name and photo show
across the app." If the profile can't load: "Couldn't load your profile" with "Try again" / Home
(offline version says you can still log expenses from +).

#### Change password (`/password`)

"Current password", "New password" (meter), "Confirm password"; button "Change password". Errors
"Enter the password you use now." / "Your current password is wrong." / strength / match. Success
"Password changed. Use the new one next time you sign in." Passwords are never kept as drafts.

#### Language

On More: "English" / "മലയാളം". Changes everything at once (Malayalam text is downloaded the
first time), saved to your profile. Invoices, business PDFs and CSVs stay in English.

#### Currency sheet

"Currency" / "Changes how amounts are shown. It does not convert your numbers." List: INR (₹, Indian
rupee), AED, SAR, QAR, KWD, OMR, BHD, USD ($), GBP (£), EUR (€); the chosen one has a ✓. Tap = choose
and close.

#### Sync (`/sync`, 24 Dec)

- On More › Settings: a **Sync** row; the line under it says "{n} changes couldn't sync. Review",
  "{n} changes waiting to sync." or "Everything is synced."
- Page title "Couldn't sync". One `Row` per change that couldn't sync: its title and amount, the
  area (Spend, Debts, Split, Business…), and the reason line:
  - "Someone else changed this after you last saw it." → lime **Keep mine** (sends it anyway);
  - "Someone else deleted this." → **Keep mine** (makes it again) where the change can remake it;
  - "This was closed, so it can't change." / "This is view-only now." / "You're no longer in this
    group or project." → no Keep mine;
  - "Not saved: {reason}" (the server refused it) → lime **Try again**;
  - "Waits for “{t}”, which couldn't sync." on a change that needs a stuck one.
- Each row has a plain **Discard** text button: the first tap arms it to "Tap again to discard"
  (or "Tap again to discard {n} changes" when changes depend on it), the second discards them all.
  No popup. The screens then show the server's data again.
- Empty: "Everything is synced." (`EmptyState`).
- Sign out with changes waiting (More): the first tap shows "{n} changes haven't synced. They
  stay on this phone and sync next time you sign in here." (or "1 change hasn't synced. It stays
  on this phone and syncs next time you sign in here."); the second tap signs out.

#### Your data (`/data`)

Title "Your data"; lead "Your data is saved to your account. Download a backup now and then to keep
your own copy." Buttons "Download backup", "Copy backup" (toast "Copied"; blocked → "Copy it
yourself" box), "Restore from file" (bad file: "That file isn't a valid backup."; success "Backup
restored. Your debts, savings and spending are back on every screen."). "Load sample data"; "Erase
all data" (two-tap "Tap again to erase everything"; toast "Deleted"). Disclaimer "All figures are
estimates…". Offline, Restore from file, Erase all data and Load sample data are disabled with
"This needs the internet." under them; Download backup and Copy backup still work.

#### Delete my account sheet

"Delete your account?" / "Deletes your profile and all your data on this device." Buttons "Delete
my account" (two-tap "Tap again to delete") and "Cancel". Then signs out to Sign in. Errors show in
red.

#### Sign out

On More; signs out at once and goes to Sign in (with changes waiting to sync, it warns first; see Sync).

#### Install the app sheet

"Install the app"; app name; "Free · no app store needed"; bullets "Opens from your home screen like
any other app", "Full screen, and keeps working without internet", "Small: takes almost no space on
your phone". Where the browser supports it: "Install now" ("Your browser will ask you to confirm.").
Otherwise steps for the detected platform: iPhone/iPad (Safari → Share → Add to Home Screen), Android
(Chrome ⋮ → Install app), Mac Safari (File → Add to Dock), computer (install icon in the address
bar), Firefox (can't install; use Chrome, Edge or Safari), Instagram's in-app browser (open in
browser first), inside claude.ai preview (not available). "Copy link". After sign-up it appears once
as a welcome: "You're all set. Add the app to your phone" with "Maybe later". Installed: "App
installed. Find it on your home screen."

---

### A2.18 Legal pages (`/privacy`, `/terms`)

Plain text panels with "Last updated: 16 December 2026". Privacy: what is kept, where (Supabase),
access rules, no selling, no ads, no tracking cookies, download and delete, tools send nothing.
Terms: planning aid not advice, estimates, keep your password safe, no misuse, provided as is.
Placeholder text: real legal text and a contact address are still needed (HANDOFF §12).

---

### A2.19 Demo mode and sample data

**Sample data** (the "sample household"): "Load sample data" on empty Home, empty Debts, Your data,
or the tour. Loading twice never doubles it. Toast "Sample data added. Clear it any time from Home
or Your data." Home shows the sample note with "Clear samples" (toast "Sample data cleared."); only
sample rows are removed, your own entries stay. Sample business projects carry a "Sample" tag.

**Demo build** (`pnpm demo:build`, no real server): everything runs in the browser and is saved on
the device. A small orange "DEMO" pill (bottom left) opens a panel: "Demo mode: no real backend",
accounts (password `Demo@2026`; the user account is `asha@demo.in`, an empty account to try "Load
sample data"; an admin demo account opens the admin console), a demo inbox showing emailed codes
(sign-up code 123456, resend 654321, reset 222333), links to switch between the user app and the
admin console, and "Reset demo" (two-tap "Tap again to erase all demo data"). Requests have a small
delay so loading states show. These are fake accounts.

---

### A2.20 Admin app

Same look as the user app (same tokens and components). Own sign-in; access is checked on the
server.

**Sign in:** "Debt-Free Tracker Admin" / "Sign in with an admin account."; "Email or mobile number",
"Password", "Keep me signed in on this device", security check, "Sign in", "Forgot password?". No
accounts yet: "There are no accounts yet. Create the first account in the user app. It becomes the
admin." + "Open the user app". Non-admin: "This account does not have admin access." with why
("Admin pages are only for the people who run the app…") and "Open the user app".

**Forgot:** same flow as the user app.

**Dashboard (`/`):** tiles "Users" (admins count), "Active in 7 days", "New this month", "Debt
tracked" ("Average debt per user"), "Invested", "Users who may need help" (EMI burden). Charts:
"Sign-ins, last 14 days" (bars), "New users by month" (bars), "Most used features", "Debt by type,
all users", "Users by age" ("Under 25"…), "Users by monthly income" ("Not given"…). List "Users who
may need help / EMIs above 40% of income, or payments overdue." (avatar, name, "EMI burden {n}%",
"{n} overdue"; or "Nobody right now."). Staging only: "Add 12 demo users" / "Remove demo users" with
"Demo users fill the charts so you can see how the console works. They cannot sign in."

**Users (`/users`):** title "Users", "Copy as CSV" (toast "Copied" or a copy box); search "Search
name, email or mobile" (waits for typing to pause); filter chips "All", "Active 7 days", "Admins",
"Disabled", "Demo"; "{from}–{to} of {n}" and "{n} users in all"; table (User with avatar, Mobile,
Joined, Last active, Owes, Status tags Admin / Disabled / Demo / Active); 20 per page with
"Previous"/"Next". No results: "No one matches "{q}"." with a tip, "Search {fixed}" (spelling fix),
"Search all users", "Clear search"; empty filter: "No users in this group yet." + "Show all users".
Tap a row: User detail.

**User detail (`/users/<id>`):** "‹ {n} users in all"; profile panel (avatar, name, email, mobile,
age, income "/mo", tags Disabled / Demo); actions "Reset password" (sends the reset email), "Temporary
password" (sheet showing the password with "Copy" and "I've saved it"), "Make admin" / "Remove admin"
(guard: "Keep at least one admin."), "Disable" / "Enable", "Delete" (two-tap). Note "Read-only view
of this user's data." Tiles "Owes" ("{n} debts · {n} overdue"), "Monthly EMIs" ("EMI burden"),
"Invested" ("{n} items"), "Goals saved" ("{n} goals · {n} groups"). Tables: Debts (Name, Kind,
Balance, Rate, Status), Investments (Name, Frequency, Value), Goals (Name, Saved, Ready by); empty
"Nothing added yet." "Activity": sign-ins, last sign-in, last active, joined, "Features used" bars.
Admins cannot see business projects or spending details.

**Feature controls (`/features`):** "Turn features on or off for every user. A feature you turn off
disappears from their menus straight away." Groups: Sign-in ("New sign-ups", "Reset with an email or
SMS code"), Debts ("Payoff plan", "Debt breakdown", "Credit cards"), Savings ("Investments", "Goals",
"Retirement planner", "Compare (NPV)", "Budget rules"), Other tools ("Split expenses", "Business
tracker", "Calendar", "EMI calculator", "Prepayment calculator", "Currency choice"). Each a
switch; toast "Saved". Panel "Announcement / Shown at the top of every user's Home screen. Leave it
blank to hide it." with a text box and "Save announcement". Changes reach users at once (live).

---

## A3. Cross-cutting behaviour

### A3.1 Toasts and undo

- Bottom centre, above the tab bar on phones; one at a time (a new one replaces the old); 5 seconds.
- Debt changes (add, edit, pay, close, delete) carry **Undo** for 5 seconds.
- Some toasts carry an action: "View plan", "Add current bill", "Pay now".

### A3.2 Risky actions

- Two-tap buttons (no pop-ups): Delete (debt, investment, goal, group, expense, product, order,
  payment, payout, capital entry, invoice, tab, event, fund, rent or bill), "Erase all data", "Delete my account", admin
  "Delete", demo "Reset demo".
- A business project is deleted by typing its name (A2.9).
- Sheets with a question for bigger steps: "Close this project?", "Delete your account?", close a tab
  with money due ("Close anyway").

### A3.3 Loading, slow network and errors (the loader "L")

- Skeleton shaped like the content (hero, list, or plain).
- After **3 s**: elapsed time, e.g. "Still loading · 5 s so far. On a slow connection this can take
  up to 30 s." or "2 of 3 loaded · still loading Debts".
- After **12 s**: "This is taking longer than usual. Check your connection, then try again." with a
  lighter option: "Log an expense meanwhile", "Go to Home", "Reload the app".
- Requests time out at **20 s**.
- Error: "Couldn't load this screen" with the reason and "Try again" plus "Reload the app" / "Go to
  Home". A crash inside a screen: "This screen couldn't open. Reloading the app usually fixes it; your
  data is safe."
- Server refused (row security): "You don't have access to this. Sign out and sign in again with your
  own account." with "Sign out and sign in again".

### A3.4 Offline, session expiry and drafts

Offline sync (24 Dec; spec `docs/superpowers/specs/2026-12-24-offline-sync-design.md`):

- **Every save shows at once** and syncs in the background, on a fast, slow or missing
  connection. A form never waits on the network before closing. Split and Business changes
  queue too.
- Rows still on the phone show a small **"Waiting to sync"** tag; one that couldn't sync shows a
  red small **"Couldn't sync"** link to More › Sync.
- Banner at the top of every screen: offline, "You're offline. Changes save on this phone and
  sync when you're back online." plus "1 change waiting to sync." / "{n} changes waiting to
  sync."; online with stuck changes, "1 change couldn't sync. Review" / "{n} changes couldn't
  sync. Review" (a link to More › Sync). If the browser can't keep changes: "This browser can't
  keep changes offline; they're kept until the app closes."
- Changes send in order when back online, every 30 s while they wait, when the app comes to the
  front, and at sign-in. Toast "Synced {n} changes." A new problem: toast "Couldn't sync: {title}".
- **Online-only** (disabled offline with "This needs the internet." under them): sign in and sign
  up; Change password, and a changed email on Profile; Restore from file, Erase all data, Delete
  my account; turning on phone notifications in Reminders; Load or Clear sample data; View
  receipt for a receipt not on this phone (one uploaded from this phone, or opened on it once,
  opens offline).
- An invoice saved offline shows "Number given when synced" for its number; Share and PDF wait.
- The phone is full: "Not enough space on this phone to save this. Free some space and try
  again." and the form stays open.
- Screens never opened before: "You're offline and this screen hasn't been saved on this device yet.
  Connect to the internet to load it."
- Data read before is kept for 7 days on the device.
- Session expired: signed out with the calm note on Sign in; after signing in you return to the same
  screen with the form reopened (D).

### A3.5 PWA install and updates

- Install: welcome sheet once after sign-up (after the tour), "Install the app" on More, the
  install strip on Sign in / Sign up.
- Update: toast "Update available" with "Reload" when a new version is ready.

### A3.6 Language, numbers, dates

- English and Malayalam; switch on sign-in pages (header button) and on More. Malayalam strings
  load only when chosen. Fonts include Noto Sans Malayalam.
- Money: symbol + number in the currency's local grouping; INR uses Indian grouping (₹1,50,000);
  whole rupees; negative numbers use a real minus "−". Compact form for charts and big figures:
  ₹1.25Cr, ₹22.7L, ₹48K (other currencies B / M / K).
- Dates in the app language (e.g. "12 Dec", "December 2026"); "Due today", "Due tomorrow", "Due in
  {n} days", "{n} days late".
- Server-side dates use India time.

### A3.7 Accessibility (as built)

- Every icon-only button has a label (Menu, Notifications, Help for this screen, Add, Close, Previous
  month, Next month).
- Sheets: role dialog, focus moves in and stays inside, Esc closes, focus returns.
- Errors are announced (role alert) and focus moves to the first wrong field.
- Live regions announce changing numbers (strength meter, previews, quiz timer).
- Visible focus ring (`:focus-visible`). Motion is reduced when the phone asks
  (`prefers-reduced-motion`).
- Tap targets: buttons, chips and form controls at least 44 px tall; More rows 48 px.
- Lists use real buttons/links; unread notifications are announced.
- Colours meet contrast in light and dark (Part A tokens).

### A3.8 Responsive layout

| Width | Behaviour |
|---|---|
| ≤ 600 px | Tables turn into stacked label/value rows |
| ≤ 760 px | Tabs become a floating glass bottom bar (64 px pill, 12 px from the edges; 23 Dec) |
| < 700 px | Sheets slide up from the bottom; ≥ 700 px they are centred dialogs |
| < 860 px | Two-column areas become one column |
| any | Content column at most 1,180 px wide, side gutter max(4vw, 18 px); header 64 px |

---

## A4. Current design system (`packages/ui`)

### A4.1 Tokens (`tokens.css`)

Light and dark follow the phone setting (CSS `light-dark()`); there is no in-app switch.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--bg` | #f5f6fa | #0a1233 | page |
| `--surf` | #ffffff | #121b45 | cards, panels (`--panel`) |
| `--surf2` | #eceef5 | #1a2558 | soft fills, icon tiles (`--blue-soft`) |
| `--ink` | #0a1233 | #ffffff | text |
| `--muted` (`--mute`) | #5a6386 | #a9b3db | secondary text |
| `--line` | #e2e5ef | #232f66 | hairlines |
| `--field-line` (`--input-line`) | #7c86a8 | #6170b0 | field borders |
| `--acc` / `--acc-ink` | #c6f24e / #0a1233 | same | the one primary button and its text |
| `--fill` | #0a1233 | #c6f24e | progress fills, active indicator |
| `--blue` / `--on-blue` | #0a1233 / #ffffff | #c6f24e / #0a1233 | links, focus, selected states |
| `--late` (`--red`) | #c0392b | #ff8c7a | overdue, danger |
| `--late-soft` (`--red-soft`) | #fbe7e4 | #3a1e2e | danger fills |
| `--warn` (`--amber`) | #b45309 | #f2b450 | caution |
| `--ok` | #17663f | #7ee0b5 | paid, good |

Category colours (charts): loan #5468ff, gold #c98a12, card #8a63e6, chitty #1f9e92, Pay Later
#e06a35, lent #3ea96b, borrowed #7c86a8, invest #3ea96b, savings #1f9e92, insurance #8a63e6, goal
#c98a12, split #2f8fc4, business #a5583f. Card faces: credit #3a2a7d, debit #0f5550, chip #d8c38a.

Fonts: **Urbanist** for headings and text, with **Noto Sans Malayalam** for Malayalam. Radius 8 / 16 /
22 px. Content 1,180 px. Header 64 px. Easing curves for enter and navigation.

### A4.2 Components

| Component | What it is for |
|---|---|
| AppHeader | Sticky header: avatar, brand, right slot (bell), ? and + buttons, tabs on wide screens |
| Fab, FabMenu | Floating + on Spending and on open business projects |
| FormActions, DeleteLink | The footer of every Add/Edit form (A2.0) |
| TabNav | Main tabs: top on wide screens, bottom bar on phones, sliding indicator |
| Drawer, DrawerItem, DrawerRow, DrawerSeparator | DrawerItem and DrawerRow are the rows on More; the slide-in Drawer is no longer used by the app |
| Sheet | Bottom sheet / centred dialog with focus trap |
| Toast (ToastProvider) | One-at-a-time messages with optional Undo/action |
| Button (default, primary, danger; md, sm), ConfirmButton (two-tap), LinkButton, CloseButton (round ×), ButtonRow | Actions |
| Field, FieldGrid, Checkbox, Switch, PrefixInput | Form controls: label above, hint, error; grid that keeps rows aligned (subgrid); on/off switch; fixed prefix like "+91" |
| Chip, ChipGroup, OptionCard, OptionGrid | Toggles and single choice; large cards with a description |
| Stats: StatTiles, StatTile, CountUp | Number tiles with hairlines; numbers count up |
| Charts: PayoffChart, ChartLegend, VBars, HBars, SplitBar | Payoff line chart, legends, vertical and horizontal bars, one stacked bar |
| Meter | Thin progress/usage bar with good/caution/high levels and an optional marker (30% line) |
| DataTable | Table that stacks into rows on small screens |
| Skeleton | Loading shapes (hero, list, plain) |
| Layout: Page, PageTitle, Toolbar, Section, Panel, Columns, Note, EmptyState, Tag, Disclaimer, List, Row, KeyValues, AppMain | Page structure, banners (info, warn, announcement), empty states, tags, fine print, list rows with icon tiles, label/value pairs, main column |
| Avatar | Photo or initials |
| Icons (`icons.tsx`), TypeIcon | Line icons: home, debts, savings, split, business, calendar, each debt type, invest, insure, goal, install, profile, password, lang, currency, emi, prepay, data, reminders, admin, signout, del, brand, plus, close, external, check, help |

A component gallery runs at `/dev/gallery` in development builds.

---

# PART B: The approved redesign, "F · Midnight Minimal" (built on branch `redesign-f`)

**Source:** the design board files `F-Home`, `F-Cards`, `F-AddSpend`, `F-Debts`, `F-Spending`,
`F-Business`, `F-Reports`, `F-SignIn` (each with a `-Light` version) and the board notes `nF` and
`nF2`. Each frame is a 390 × 844 phone screen. Names and amounts on the board are sample data.

**Where it came from:**
- **D · Midnight** (liked): deep navy, one lime accent, credit cards drawn as real cards with the 30%
  CIBIL line. Its floating pill tab bar, a row of swipeable cards on Home and "See all" links were
  dropped.
- **E · Mint** (icons liked): line icons in soft rounded tiles, labelled tabs, a keypad for Add spend,
  Debts split into Loans / Cards / Shop tabs. Disliked: too much green, looks like a template, too
  busy, colours clash.
- **Owner's brief:** "a simple minimalist design that doesn't make the user feel it's over
  complicated."
- **UX fixes agreed for every direction** (board note `nAll`): Home answers three questions (what can
  I spend today, what is due now, when am I debt-free); each payment appears once on Home; Add spend
  always one tap away; bottom tabs Home, Spend, Debts, Business, More; calculators move to More ›
  Tools; Indian amount format in lined-up digits.

## B1. Design principles

1. **One big number per screen**, at the top, with a muted label above and one muted line under it.
   (Home: Safe to spend today. Debts: You owe. Spending: Safe to spend today. Business: Profit this
   month. Report: Left over. Cards: the bill on the card.)
2. **A short list under it.** Rows with an icon tile, a name, one short note, an amount. No progress
   bar on every row, no pills or tags inside rows.
3. **One lime button per screen** for the main action (Add spend, Pay, Save, + New order, Sign in).
   Everything else is an outline button or a plain row.
4. **Red only for late.** "10 days late", "Card bill · 2 days late", a late due date. (One extension
   on the board: a salary jar that is nearly empty turns red. See open question Q1.)
5. **Calm surfaces.** Navy (dark) or near-white (light) background; cards are a slightly lighter
   surface; no gradients; hairlines between rows.
6. **Line icons in soft tiles**, all one style (24-unit grid, 1.8 stroke, round caps and joins), on a
   `surf2` tile. No emoji. No random colours: icons use the text colour.
7. **Labelled tabs**: icon and word, never icon-only.
8. **Minimal shadows**: none, except the credit card visual.
9. **Numbers line up**: tabular figures everywhere; Indian grouping (₹1,50,000) and compact lakh/crore
   for big hero numbers (₹22.7L).
10. **Light and dark follow the phone setting.** Both are designed; there is no in-app switch.

## B2. Design tokens

### B2.1 Colours

| Token | Dark | Light | Use |
|---|---|---|---|
| `bg` | #0A1233 | #F5F6FA | page background |
| `surf` | #121B45 | #FFFFFF | cards, tab bar, round header buttons, segmented control track, fields |
| `surf2` | #1A2558 | #ECEEF5 | icon tiles, unselected keypad category tiles (dark uses `surf` #121B45 for those) |
| `ink` | #FFFFFF | #0A1233 | main text, icons |
| `muted` | #A9B3DB | #5A6386 | labels, notes, inactive tabs, secondary bars |
| `line` | #232F66 | #E2E5EF | hairlines, outline button borders, field borders, inactive dots |
| `acc` (lime) | #C6F24E | #C6F24E | primary button, active-tab dot, unread dot, progress fill, selected category, logo tile |
| `accInk` | #0A1233 | #0A1233 | text and icons on lime |
| `late` | #FF8C7A | #C0392B | late text, late bars, late dates |
| `track` | #232F66 | #E2E5EF | empty part of progress bars |
| `tileInk` | #FFFFFF | #0A1233 | icon colour in tiles |
| `cardA` | #2B3A8F | #0A1233 | credit card visual, first card colour |
| `cardB` | #1B5E6B | #1B5E6B | credit card visual, second card colour |
| `cardRing` | rgba(255,255,255,0.08) | rgba(255,255,255,0.07) | decorative circle on the card |
| `shadow` | rgba(0,0,0,0.35) | rgba(10,18,51,0.18) | the card's shadow only |
| late note on a card | #FFB4A8 | #FFB4A8 | "2 days late" written on the card face (always on a dark card) |

Selected-state colours used in the board's scripts:

| Element | Dark selected | Light selected | Unselected |
|---|---|---|---|
| Segmented control / project tabs / "Paid with" | white #FFFFFF pill, navy #0A1233 text | navy #0A1233 pill, #F5F6FA text | transparent, `muted` text |
| Card dots | white, 22 px wide | navy, 22 px wide | `line`, 6 px |
| Add spend category tile | lime tile, navy icon, bold label | same | `surf` tile (dark #121B45, light #FFFFFF), `ink` icon |
| Report month arrows | `ink` | `ink` | at the first/last month: `line` colour (looks disabled) |

**Contrast must-fix for light mode (see B5):** lime on the light track is 1.03:1, so a lime progress
fill is invisible in light mode. Use navy `ink` (#0A1233) for progress fills in light mode, or a dark
lime such as #4F6B00 (4.9:1 on the track).

### B2.2 Typography

Font: **Urbanist** (weights 400, 500, 600, 700, 800), fallback system-ui; numbers use tabular figures.
Malayalam needs a matching font (Noto Sans Malayalam) as fallback; see B5.

| Role | Size / weight | Where on the board |
|---|---|---|
| Hero number, largest | 56 / 800, letter-spacing −0.03em, line-height 1.0–1.05 | Home safe to spend, Add spend amount |
| Hero number | 48 / 800 | Debts "You owe" |
| Hero number | 44 / 800 | Report "Left over" |
| Hero number | 40 / 800 | Spending safe to spend, Business big figure |
| Sign-in heading | 34 / 800, −0.02em | "Welcome back" |
| Card bill on card | 34 / 800, −0.02em | Credit card face |
| Screen title | 24 / 700 | "Debts", "Spending", "Monthly report" |
| Greeting name / card date | 22 / 700 | "Asha", "March 2033" |
| Detail screen title | 18–19 / 700 | "Credit cards", "Add spend", project name |
| Section heading | 18 / 700 (Home), 17 / 700 (Spending, Report), 16 / 700 (Cards) | "Due now", "Where the money went", "Spent on", "Recent on this card" |
| Row name / amount | 16 / 600 and 16 / 700 (main lists); 15 (compact lists) | Debts, Home rows; Spending, Business, Cards rows |
| Buttons | 16 / 700 primary, 16 / 600 secondary, 14 / 600 small outline | |
| Label above hero | 14 / 600 muted | "Safe to spend today", "You owe" |
| Line under hero | 13–14 / 400–500 muted | "₹23,160 left · 12 days to salary" |
| Row note | 13 / 500 (12 in compact lists) | "Due 24 Dec", "10 days late" |
| Small labels | 12 / 500–600 | "Business project", "Minimum", category names under tiles |
| Tab labels | 11 / 700 active, 11 / 500 inactive | Tab bar |
| Keypad digits | 24 / 600 | Add spend |

### B2.3 Spacing and layout

- Phone frame 390 px; side padding 22 px (sign-in 26 px); top padding 16 px (sign-in 24 px).
- Vertical gap between blocks: 26 px (Home), 22 px (Debts), 18 px (Cards, Add spend, Report), 16 px
  (Spending, Business).
- Row: 12 px top and bottom (11 px Business, 9–10 px compact), 14 px gap between tile, text and amount,
  1 px `line` under each row.
- Card padding 16 × 18 px. Gap inside a card 12–14 px.
- Content must clear the floating tab bar (64 px bar plus its 12 px gap; 23 Dec).

### B2.4 Radii

| Thing | Radius |
|---|---|
| Cards / panels, segmented control track | 22 px |
| Credit card visual | 24 px |
| Primary buttons 54 px tall | 27 px (pill); 52 px tall → 26 px; 48 → 24; 46 → 23 |
| Segment pills | half their height (18–19 px) |
| Round header buttons (42 px) | 21 px (circle) |
| Icon tiles | 14 px (42 px tile), 13 px (40), 12 px (38) |
| Add spend category tiles (52 × 48) | 16 px |
| Fields (52 px tall) | 16 px |
| Shop tabs link card (Spending) | 18 px |
| Keypad keys | 14 px (no fill) |
| Progress bars | half their height (6 px bar → 3 px) |
| Checkbox | 6 px |

### B2.5 Components

**Tab bar (bottom)**
- **Phones, ≤ 760 px (23 Dec): a floating Liquid Glass pill**, replacing the full-width bar below.
  12 px from the bottom (plus the safe area) and the left and right edges; min height 64 px;
  padding 5 px; radius 32 px. Background `rgba(255,255,255,.64)` (light) or `rgba(18,27,69,.62)`
  (dark) with `backdrop-filter: blur(30px) saturate(180%)`; 1 px edge `rgba(255,255,255,.85)` /
  `.16`; a top shine gradient (white .55 / .10 fading to clear by 48%); shadow
  `0 14px 34px` navy .16 (light) / black .45 (dark). The active tab sits in a capsule (radius 27 px,
  `rgba(10,18,51,.07)` light / `rgba(255,255,255,.12)` dark, inset top highlight); its icon is
  `fill`, its label `ink`; the sliding underline and the icon pill are hidden. Without
  `backdrop-filter` the bar is solid `surf`. Page content and the toast sit above it. Six tabs fit
  at 320 px in Malayalam, each at least 44 px tall. Wider screens keep the top tabs.
- Earlier look (still the description of the item layout): height 80 px, `surf` background, 1 px
  `line` top border, padding 12 px top / 10 px sides, items start at the top.
- Up to six items, equal width: **Home, Spend, Debts, Business, Split, More** (22 Dec: Split added between Business and More, shown only when its flag is on; Business likewise; Split's icon is the one it had on More; `/split` makes it the active item). Each: 22 px line icon, label
  (11 px), and a 4 × 4 px dot under the label.
- Active: icon stroke 2.0, label `ink` 700, **lime dot**; `aria-current="page"`. Inactive: stroke 1.7,
  `muted` 500, transparent dot.
- Icons on the board: Home = house; Spend = bar chart; Debts = trending line with arrow; Business =
  briefcase; More = three dots.

**Floating + (24 Dec)**
- One shared component, `Fab` (+ `FabMenu`) in `@dft/ui`. A 54 × 54 px circle, `acc` (lime) background,
  `acc-ink` plus icon, `z-index` 35 (bar 30, dim 34, Sheet 50, Drawer 58, Toast 60). Phones (≤ 760 px):
  `right: 18px`, bottom = 12 px bar gap + 64 px bar + 16 px + the safe area, so it floats above the
  glass bar. Desktop: `right: 24px; bottom: 24px`. An in-flow spacer keeps the last row clear of it.
- **Where:** Business project Overview (opens the menu), Expenses, Orders, Products (open that Add
  form) and the Spend page (opens Add an expense). Not on Settle up, Settings, invoice, document, or
  any tab of a closed or locked project. Phones hide the old top Add buttons; desktop shows both.
- **Menu (Overview only):** a dim backdrop (a tap on it closes the menu and refocuses the +) and a small glass card 10 px
  above the + (`min-width: 210px`; the bar's glass at .72 with a top highlight, blur 30 px, saturate
  180%; solid `surf` without `backdrop-filter`), radius 22 px, rows at least 48 px tall with hairline
  dividers: a receipt icon + Add expense, a bag icon + New order (icons in `--fill`). Labels wrap at
  320 px in Malayalam. Esc, a tap on the dim or Tab away closes it; focus returns to the +. Accessible names: Add to project (the +), Add expense, New order, Add
  product, Add an expense.

**Header**
- Home: greeting (14 / 500 muted "Good evening") over the name (22 / 700) on the left; bell on the right.
- Tab screens (Debts, Spending, Report): title 24 / 700 on the left; bell on the right.
- Detail screens (Cards, Add spend, Business project): a 42 px round `surf` button on the left ("Back"
  chevron, or "Close" ×), title centred 18 / 700 (or a two-line title: 12 px muted kind over 19 / 700
  name), right side empty (42 px spacer) or a small muted pill ("2 partners").
- **Bell:** 42 px circle, `surf`, 20 px bell icon; unread = a 7 px lime dot at the top right. Label
  "Notifications, 2 unread".

**Primary button (lime)**: height 54 (52 in tight spots), full width or flex, radius = half height,
`acc` fill, `accInk` text 16 / 700, optional leading icon (stroke 2.4). One per screen.

**Secondary button (outline)**: same height and radius, transparent, 1.5 px `line` border, `ink` text
16 / 600. Small outline: 46–48 px tall, 14 / 600 (e.g. "+ Add a loan", "CSV", "PDF").

**Round icon button (FAB)**: 54 px lime circle with a plus (Spending "Add spend").

**Segmented control**: `surf` track, 4 px inner padding, radius 22; equal pills 36–38 px tall; selected
pill white (dark) or navy (light) with contrasting text 13–14 / 600; unselected transparent, `muted`
text. Uses tab semantics (`role="tablist"` / `tab` / `aria-selected`) or radio semantics for choices
("Paid with": `radiogroup` / `radio` / `aria-checked`).

**List row**: icon tile (42 px, radius 14, `surf2`, 20 px icon in `tileInk`) · name (16 / 600) over
note (13 / 500, `muted` or `late`) · amount (16 / 700) · optional chevron (18 px, `muted`) when the row
opens something. 1 px `line` under. Whole row is the tap target.

**Thin progress bar**: 6 px tall, radius 3, `track` background, fill `acc` (dark) — see the light-mode
fix in B2.1. Late/over: fill `late`. Secondary bars (category breakdowns): 4 px, fill `muted`; report
bars 8 px with the top category in lime and others `muted`. The 30% limit marker on card usage: a 2 ×
14 px `muted` tick at 30%.

**Summary card**: `surf`, radius 22, padding 16 × 18; e.g. Home "Debt-free by" card (label 13 / 600
muted, value 22 / 700, right "23% paid" 14 / 700, progress bar under); Spending jars card (three jar
blocks separated by 1 px lines); Report totals card (label/value rows separated by lines).

**Credit card visual**: 196 px tall, radius 24, padding 20, background `cardA`/`cardB` (one colour per
card), white text, a 220 px decorative circle in `cardRing` at bottom right, shadow 0 16 32 `shadow`.
Top: bank (13 / 500, 80% opacity) over card name (18 / 700); right "•••• 4021" (13 / 600, 80%). Bottom:
"Bill" (13, 80%) over the amount (34 / 800); right the due note (13 / 700; late #FFB4A8, soon lime).
Under the card: page dots (selected 22 × 6 px, others 6 × 6). Swipe or tap dots to switch cards.

**Keypad**: 3 columns × 4 rows: 1 2 3 / 4 5 6 / 7 8 9 / 00 0 ⌫. Keys 50 px tall, radius 14, no fill,
24 / 600. ⌫ has the label "Delete digit". Max 7 digits; leading zeros dropped; the amount shows with
Indian grouping as you type and is announced (`aria-live="polite"`).

**Category grid (Add spend)**: 4 columns; each a 52 × 48 tile (radius 16) with a 20–22 px line icon and
a 12 px label under it; selected = lime tile, navy icon, bold label, `aria-pressed="true"`.

**Fields (sign-in)**: label 13 / 600 muted above; box 52 px, radius 16, 1.5 px `line` border, `surf`
fill, text 15 / 500; inline "Show" (13 / 600 muted) inside the password box. Checkbox 20 px, radius 6,
filled `ink` with a `bg` check.

**Icon set** (paths on the board, all 24-grid line icons): bell, chevron left/right, close, plus,
clock (chitty), card, phone, house, car, trending loan, shop, food (fork and knife), travel (car),
groceries (cart), bills (bolt), health (heart), shopping (bag), family (two people), other (three dots),
fuel, box (order), bill (receipt), user, swap (settle), download (CSV/PDF), brand mark.

## B3. The 8 designed screens

### B3.1 Home (F-Home)

(The design as drawn; Home as built is in A2.2.)

Top to bottom:
1. Header: "Good evening" / "Asha"; bell with lime unread dot.
2. **Safe to spend today**: label, hero "₹1,930" (56), line "₹23,160 left · 12 days to salary".
3. Lime button **"+ Add spend"** (54 px, full width) → Add spend.
4. **Debt-free card**: "Debt-free by" / "March 2033", right "23% paid", progress bar. Whole card taps
   to Debts.
5. **Due now**: heading (18) with "2 late" in `late` on the right. Rows (icon tile, name, note,
   amount, chevron):
   - "KSFE chitty — 10 days late (late) — ₹5,000"
   - "HDFC Millennia — Card bill · 2 days late (late) — ₹48,200" → Debts › Cards
   - "Phone EMI — Due 24 Dec (muted) — ₹3,000"
6. Tab bar, Home active.

**What changes from today's Home:**
- Removed: the payoff chart, the four stat tiles, the money tools grid (moves to More › Tools), the
  next-payment panel, the monthly summary table and "Copy summary" (move to Debts / Report), the
  investments-due list (moves to Savings in More), the progress card (moves to Debts or More).
- **Dues shown once:** one "Due now" list replaces "Next payment" + "This month's dues" + the summary
  table (today the same payment can appear three times).
- **Cards due appear in Due now** as a row ("Card bill · 2 days late"); card details move to Debts ›
  Cards. The separate "statement is out — Enter bill" banner becomes a Due now row "Card statement ·
  enter bill" (see B4).
- Safe to spend becomes the hero; the debt-free date becomes a compact card.
- Banners (announcement, sample data, salary day, Money Date, evening nudge, shop tabs) are not drawn;
  see B4.2 for where they go.

Interactive on the board: Add spend (opens F-AddSpend), the debt-free card (F-Debts), the HDFC row
(F-Cards).

### B3.2 Add spend (F-AddSpend)

Full screen (opened from Home, Spending, or a tab):
1. Header: round **Close** (×) left, "Add spend" centred.
2. Amount: "₹450" (56 / 800, centred, announced), under it "Today · Food · UPI" (date · category ·
   paid with).
3. Category grid (4 × 2): Food, Travel, Groceries, Bills, Health, Shopping, Family, Other. One selected
   (lime).
4. "Paid with" segmented control: Cash, UPI, Card, Shop tab (radio group).
5. Keypad.
6. Lime **Save** (54 px, full width).

Interactive on the board: category tiles, paid-with segments, keypad digits and delete.

Gaps to fill when building (today's app has these): date picker (tap "Today" to change), note, which
card or which shop tab when "Card"/"Shop tab" is picked (a second small choice row), funds, the
Needs/Wants/Savings jar (today the category decides the jar; keep that mapping — see B4.3), offline
queue message, validation "Enter an amount first.", the success toast. The board's eight categories
differ from today's eleven; see open question Q4.

### B3.3 Debts (F-Debts)

1. Header: "Debts" (24) and bell.
2. Hero: "You owe" / "₹22.7L" (48) / "Debt-free by **March 2033** · 23% paid" / progress bar.
3. Segmented control (tabs): **Loans, Cards, Shop tabs**.
4. List for the selected segment, then a small outline button "+ Add a loan" / "+ Add a card" / "+
   Start a shop tab".
   - Loans: "Personal loan ₹1,40,000 — 14% · pay extra here first"; "Car loan ₹2,90,000 — ₹11,400 on
     8 Jan"; "Home loan ₹18,40,000 — ₹19,800 on 5 Jan"; "Phone EMI ₹21,000 — 5 days late" (late);
     "KSFE chitty ₹60,000 — 10 days late" (late).
   - Cards: "HDFC Millennia ₹48,200 — Bill 2 days late" (late); "SBI SimplySave ₹9,800 — Due 22 Dec".
     Rows open Cards.
   - Shop tabs: "Ravi Stores ₹2,340 — 6 items since 2 Dec"; "Lakshmi Dairy ₹1,150 — Milk · 23 days";
     "Care Pharmacy ₹860 — Half paid".
5. Tab bar, Debts active.

Notes: the row note carries the one most useful fact (next payment, lateness, or the payoff tip "pay
extra here first" on the top avalanche/snowball debt). Gold loans, Pay Later, money lent and borrowed
go under **Loans** (see B4). Interactive: the three segments, card rows.

### B3.4 Credit cards (F-Cards)

(As drawn on the board. What is built since 26 Dec is in A2.4 "Cards".)

1. Header: round **Back** left, "Credit cards" centred.
2. **Card visual** (swipe; dots under it). Card 1 "HDFC Bank / Millennia •••• 4021, Bill ₹48,200, 2 days
   late"; card 2 "SBI Card / SimplySave •••• 7730, Bill ₹9,800, Due in 2 days".
3. Usage card: "Limit used **32%** of ₹1,50,000"; bar with the 30% tick (fill `late` when over 30%,
   lime when under); tip "Over 30% of your limit. Bringing it under the line helps your CIBIL score." /
   "Under 30% of your limit. Good for your CIBIL score."; then a line and two facts "Minimum ₹2,410" and
   "Due on 18 Dec" (date in `late` when late).
4. Buttons: lime **"Pay ₹48,200"** (wider) and outline **"Pay minimum"**.
5. "Recent on this card": rows (38 px tiles) "Amazon — Shopping · 17 Dec — ₹3,499", "Swiggy — Food · 16 Dec
   — ₹640" (card 2: BPCL petrol, Reliance Smart).
6. Tab bar, Debts active.

Gaps to fill: "Enter bill" when a statement is out, "Add current bill" for a new card, Edit card, "Add a
card", interest if only the minimum is paid (today shown), the last 4 digits (not stored today; see Q6).
Interactive: card dots switch the card and all figures.

### B3.5 Spending (F-Spending)

1. Header: "Spending" and bell.
2. Hero row: left "Safe to spend today" / "₹1,930" (40) / "₹23,160 left · salary on 1 Jan"; right a 54 px
   lime round **+** ("Add spend").
3. **Jars card**: Needs "₹24,800 of ₹31,000", bar 80%, "₹6,200 left"; Wants "₹17,300 of ₹18,600", bar 93% in
   `late`, "Only ₹1,300 left for 12 days" in `late`; Savings "₹9,000 of ₹12,400", bar 73%, "₹3,400 to go".
4. **Shop tabs** link row (outline card, radius 18): tile, "Shop tabs" / "3 open · pay later", "₹4,350",
   chevron.
5. "Where the money went" (17) with the total "₹51,100" right; rows: tile, category name and amount, a
   4 px `muted` bar under (largest = full width): Food ₹12,400, Groceries ₹9,860, Travel ₹6,300.
6. Tab bar, Spend active.

Not drawn (keep, in F style, under the list): funds, all entries with delete and "Waiting to sync",
earlier salary cycles, salary day setting, link to Budget. Interactive: + opens Add spend.

### B3.6 Business project (F-Business)

1. Header: round **Back to Business**; two-line title "Business project" / "Home bakery"; muted pill "2
   partners".
2. Project tabs (segmented): **Overview, Orders, Expenses, Settle up**.
3. Big figure (40) with label and note, per tab:
   - Overview: "Profit this month ₹38,400 — ₹62,500 billed · ₹9,800 still to collect".
   - Orders: "To collect ₹9,800 — 3 orders part paid or not paid".
   - Expenses: "Spent this month ₹24,100 — ₹3,200 bill still to pay".
   - Settle up: "Meera pays you ₹6,200 — Based on money actually received".
4. List per tab:
   - Overview: Orders "14 this month · 3 part paid" ₹62,500; Expenses "Flour, gas, packing · 1 bill to
     pay" ₹24,100; "Anu (you) · 60% — Share of profit" ₹23,040; "Meera · 40%" ₹15,360.
   - Orders: "Birthday cake · Joseph — Not paid · deliver 22 Dec" ₹2,400; "Plum cakes × 20 · St. Mary's —
     Part paid · ₹4,000 of ₹9,000" ₹5,000; "Cupcakes × 24 · Riya — Part paid · ₹1,000 of ₹3,400" ₹2,400;
     "Bread order · Café 9 — Paid 18 Dec" ₹3,600.
   - Expenses: "Flour & sugar · Ravi Stores — Pay later · due 31 Dec" ₹3,200; "Gas cylinder — Paid by Anu ·
     15 Dec"; "Packing boxes — Paid by Meera · 12 Dec"; "Oven repair — Paid in 2 parts · done".
   - Settle up: "Meera → Anu (you) — Evens out what each of you paid" ₹6,200; "Anu paid — Expenses ₹9,300 ·
     received ₹30,000"; "Meera paid — …".
5. Lime action per tab: "+ New order" (Overview, Orders), "+ Add expense", "Mark as settled".
6. Tab bar, Business active.

Products and Settings (today's other two project tabs) are not in the bar: put them behind a "⋯" (More)
round button at the header's right, or as rows at the bottom of Overview (see Q7). "Mark as settled" must
record the payouts (today: "Record this payout" per line). Interactive: the four tabs.

### B3.7 Monthly report (F-Reports)

1. Header: "Monthly report" and bell.
2. Month stepper (`surf`, radius 22): "‹" (Previous month), "December 2026", "›" (Next month); the arrow at
   the end of the range is dimmed.
3. Hero: "Left over" / "₹2,300" (44) / "So far · 11 days to go" (Nov: "Better than October by ₹2,100").
4. Totals card: "Income ₹62,000", "Spent (needs + wants) ₹42,100", "Saved ₹9,000", "Debt payments ₹8,600".
5. "Spent on": rows (name 86 px · 8 px bar · amount 72 px): Food ₹12,400 (lime, 100%), Groceries ₹9,860,
   Travel ₹6,300, Gifts ₹5,200 (`muted`).
6. Two outline buttons "CSV" and "PDF" (download icon). (Today: "Download CSV" and "Print"; PDF is new —
   see Q8.)
7. Tab bar, More active (the report lives under More).

Not drawn: Other income, Paid from, Owed on debts today, the no-income note, empty state. Interactive:
month arrows.

### B3.8 Sign in (F-SignIn)

1. Brand: 44 px lime tile with the mark (radius 14) and "Debt-Free Tracker" (17 / 700).
2. "Welcome back" (34 / 800); "Track debts, savings and shared expenses in one place." (15, muted).
3. Field "Email or mobile number"; field "Password" with "Show".
4. Row: checkbox "Keep me signed in" (left) and "Forgot password?" (right, underlined).
5. Lime "Sign in" (54 px).
6. Bottom, centred: "New here? **Create an account**".

No tab bar. Not drawn but still needed: the language switch (put a small "മലയാളം" text button at the top
right), the session-ended note, error line, security check, links to the free tools and Learn, the
install strip (can move below "New here?").

## B4. Mapping every current screen to F

### B4.1 New navigation

**As built:** the tabs are Home, Spend, Debts, Business, Split, More (A1.5); the header keeps the
avatar, bell, ? and + (A1.4), and the + still opens the Add menu (A1.7). The table below is the
original design.

| Today | In F |
|---|---|
| Tabs Home, Debts, Savings, Split, Calendar | Tabs **Home, Spend, Debts, Business, More** |
| Header avatar → drawer | **More tab** holds everything the drawer had (profile at the top) |
| Header + → Add menu | Gone. Add spend is the lime button on Home and the + on Spending. Other adds live on their own screens as outline "+ Add …" buttons. (Optional: keep a "+ Add" row group in More.) |
| Header ? → guide for this screen | Not drawn. Recommendation: Help in More, and a small "?" round button next to the bell on screens that have a guide (see Q3) |
| Header bell | Kept, top right on every tab screen |
| Drawer items (calculators, tools, learn) | More › Tools / More › Learn |
| Business in the drawer | Business tab (when the flag is off, the tab is hidden and the bar has four tabs; see Q2) |
| Savings, Split, Calendar tabs | More › Savings, More › Split, More › Calendar |

**More tab** (not drawn; build as a plain list in F style). Header "More" (24) + bell. A profile card
(`surf`, radius 22): avatar, name, email, chevron → Profile. Then grouped rows (icon tile + label +
chevron; a value on the right where useful):
- **Money:** Savings (Investments, Goals, Retirement, Compare, Budget), Split, Calendar, Monthly report,
  Money Date.
- **Tools:** Tools (Money rules, Loan payoff, Small expenses, Salary hike, EMI calculator, Prepayment
  calculator), Learn.
- **Settings:** Reminders, Language (value "English"), Currency (value "INR"), Your data, Change password,
  Install the app.
- **Help:** Help (Getting started, Guides, FAQ, Take the tour).
- Admin console (admins only).
- Outline buttons at the bottom: "Sign out"; then a plain `late`-coloured row "Delete my account".

### B4.2 Home banners and nudges in F

**As built:** see A2.2 (one notice at a time with "+n more", Overdue, Coming up and `/due`).

Keep Home to its blocks (three then; four since 26 Dec, A2.2). Show at most **one** strip at the very top, above the greeting line, as a
`surf` card with an icon tile, one sentence and one text action (never lime, so the lime button stays the
only one). Priority: admin announcement → card statement out → salary day → evening nudge ("Did you spend
anything today?" with "Add" and "Nothing today") → Money Date → sample data note ("Sample data · Clear").
Card statements and shop tabs due also appear as **Due now** rows ("HDFC Millennia — Statement out · enter
bill"; "Ravi Stores — Shop tab · ₹2,340 due") so nothing is lost if the strip shows something else.

### B4.3 Screen-by-screen mapping

| Current screen (Part A) | F pattern | Notes |
|---|---|---|
| Sign in | B3.8 | add language switch, errors, notes |
| Sign up | Sign-in pattern, scrolling | Same brand block; heading "Create your account"; fields as 52 px F fields; photo picker as a 72 px round avatar with "Choose photo" text button; strength meter = thin 6 px bar (late → muted → ink/lime) + checklist with check icons; consent checkbox; lime "Create an account" |
| Verify email | Sign-in pattern | Big 6-box code field (52 px boxes, radius 16), lime "Verify", text button "Resend code in 42s" |
| Forgot / Set password | Sign-in pattern | One lime button per step |
| Home | B3.1 | see B4.2 |
| Add an expense (sheet + Spending form) | B3.2 full-screen | Category tiles map to jars (Food, Groceries, Bills, Health, Travel → Needs or Wants per Q4); funds appear as extra tiles; "Card" asks which card; "Shop tab" asks which tab |
| Add menu (+) | removed | each list's "+ Add …" outline button |
| My debts | B3.3 Loans segment | Gold loans, Pay Later, chitty, money lent ("to collect" note) and borrowed are rows in Loans. Sort and type filter move into a small "⋯" menu, or drop (keep the list in due order). Closed debts: a "Closed (3)" row at the bottom opening a list |
| New debt type picker | full-screen list | Rows with icon tiles: Loan / EMI, Gold loan, Credit card, Chitty / Kuri, Pay Later, Money lent, Money borrowed |
| Debt form | F form screen | 52 px fields, labels above, one lime "Save"; card add form keeps **details first, bill later** |
| Debt detail | F detail screen | Back + name; hero = balance (40); note line "EMI ₹x on 5 Jan · 14%"; thin progress; facts card (label/value rows); "Payment history" list; lime "Record payment"; outline "Edit"; text rows "Mark as closed", "Delete" (late, two-tap) |
| Record payment | Add spend layout | amount on keypad, date row; cards show chips as segmented "Full bill / Minimum"; lime "Save" |
| Payoff plan | Debts › hero + segmented "Avalanche / Snowball" + extra amount (slider in lime + number) + result line + "Payoff order" list | Reach it from the Debts hero ("See plan" text link) or a 4th segment "Plan" |
| Breakdown | Report-style bars | By type, by lender, interest per month list |
| Credit cards | B3.4 | add Enter bill / Add current bill / Edit |
| Card bill sheet | Add spend layout | "Enter bill" with keypad; minimum due field; lime "Save bill" |
| Shop tabs (list) | Debts › Shop tabs segment and Spending link row | both open the same list |
| Shop tab page | F detail screen | hero "Due ₹2,340"; line "Bought ₹x · Paid ₹y"; lime "Pay the shop"; outline "+ Purchase"; History list; Close / Delete as text rows |
| Open tab / Pay the shop | F form; Pay uses keypad with "Full" / "Half" segments | |
| Spending | B3.5 | funds, entries, salary day below |
| Savings › Investments | F list screen | hero "Estimated value now"; segmented "Investments / Goals / Retirement / Budget / Compare" is too many for one bar — use a horizontally scrolling chip row or a list page "Savings" with five rows (see Q5); "Due in the next 30 days" as a list with "Mark paid" text buttons |
| Savings › Goals | F list | each goal row: name, "Ready by Mar 2027" note, amount; one thin bar inside the goal detail only (not on every row) |
| Retirement, Compare | F calculator pattern | hero result number, inputs in a `surf` card, short explanation |
| Budget (salary jars) | Spending jars card pattern | income field, segmented rule set, jars card |
| Split groups | F list | hero "Others owe you ₹x" (or "You owe"); group rows with "You are owed ₹x" notes; lime "+ New group" |
| Split group detail | Business project pattern | header back + group name; segmented "Expenses / Balances"; hero "Your balance"; lime "+ Add expense"; "Settle up" outline |
| Business home | F list | hero "Your profit so far"; rows per project ("With Riya · 2 new"); lime "+ New business project"; "Reports" text link at top right |
| Business project | B3.6 | Products, Settings behind ⋯ |
| Business sheets (expense, bill pay, product, order, payment, payout, close) | F form screens | One lime button each; "Paid?" as a segmented control "Paid / Part paid / Not paid"; delete as a late text row |
| Invoice builder | F form, long scroll | Sections as `surf` cards with 17 px headings; switches; "Preview" as a full-screen view; lime "Save"; "Share" outline |
| Share menu | bottom sheet with three rows (icon tiles) | |
| Business reports | B3.7 pattern | period stepper/segmented, partner chips, hero "Profit", totals card, project list, CSV / PDF outline buttons |
| Monthly report | B3.7 | add Other income, Paid from, Owed today |
| Notifications (bell inbox) | F list | header Back + "Notifications"; "Mark all read" text button right; rows: icon tile by kind, sentence (15 / 600 when unread, 500 when read), small date; unread = lime 7 px dot left of the tile |
| Reminders | F settings list | rows with switches (track `line`, on = lime with navy knob), "Days before" segmented, time row |
| Calendar | F month view | month stepper (like Report); 7-column grid; dot under days with dues (muted; late = `late`; today = lime ring); tapping a day shows a list below |
| Money Date | F checklist | hero "3 of 6 done"; rows with round checkboxes and "Open" chevron |
| Progress card | Debts or More › Progress | hero "₹1,20,000 paid so far" + 3 facts + outline "Share my progress" |
| Tools (each) | F calculator pattern | hero result, inputs card, tip line; tools list page with rows |
| EMI / Prepay calculators | F calculator pattern | |
| Learn / quiz | F list + quiz card | lessons as rows; quiz answers as 52 px outline buttons (selected = lime) |
| Help | F list | segmented "Start / Guides / FAQ"; guides as expandable rows; search field 52 px |
| Guided tour | dark scrim + spotlight + `surf` card (radius 22) with "Back" text, lime "Next" | update stops: stop 2 becomes "Add spend", stop 5 the More tab, stop 6 Help in More (or the ? if kept) |
| Profile, Change password | F form | |
| Language, Currency | More rows; Currency opens a list with a check | |
| Your data | F settings list | Download backup, Copy backup, Restore (rows); Load sample data; "Erase all data" late row (two-tap) |
| Delete account | F confirm screen | late-coloured text, one outline button "Delete my account" (two-tap) and "Cancel"; no lime (not a positive action) |
| Install sheet | bottom sheet | brand tile, three bullets with check icons, lime "Install now" |
| Legal | plain text page, back button | |
| Empty states (all) | big muted icon tile (64 px), one sentence, one lime button | e.g. Home empty: "No debts yet" + lime "Add your first debt"; "Load sample data" as a text button |
| Loading | skeleton blocks in `surf` (radius as the real element), no shimmer colours | elapsed-time text in muted |
| Error / offline | `surf` card with icon, sentence, lime "Try again", text "Go to Home" | offline banner = thin `surf` strip under the header |
| Toast | `ink`-on-`surf2` pill above the tab bar, radius 16; action in lime text (dark) or navy bold (light) | Undo stays 5 s |
| Admin app | same tokens; desktop layout | left rail (`surf`) with labelled icons; content max 1,180 px; tiles = summary cards; tables with hairlines; switches as in Reminders; one lime button per page ("Save announcement", "Copy as CSV" is outline) |

### B4.4 Wide screens (desktop)

Not drawn. Keep the same tokens; content column max 1,180 px; on ≥ 1,024 px move the five tabs into a
left rail (icons + labels, lime dot or lime bar for active) and show detail screens beside lists where it
helps (Debts list + debt detail; Business project + order). Sheets become centred dialogs (radius 22).

## B5. Accessibility, contrast and language

Contrast measured from the token values (WCAG 2.2):

| Pair | Ratio | Verdict |
|---|---|---|
| Dark: ink on bg / surf | 18.3 / 16.6 | pass |
| Dark: muted on bg / surf / surf2 | 8.9 / 8.0 / 7.0 | pass (AA and AAA for normal text) |
| Dark: late on bg / surf | 8.1 / 7.3 | pass |
| Navy text on lime (both modes) | 14.1 | pass — **text on lime is always navy `accInk`, never white** |
| Dark: lime fill on track | 9.7 | pass |
| Light: ink on bg | 17.0 | pass |
| Light: muted on bg / surf / surf2 | 5.5 / 5.9 / 5.1 | pass AA |
| Light: late on bg / surf | 5.0 / 5.4 | pass AA |
| White on card colours | 7.3–18.3 | pass; card late note #FFB4A8 on #2B3A8F 5.9 |
| **Light: lime fill on track (#E2E5EF)** | **1.03** | **fail — bar invisible. Use navy fill (14.6) or #4F6B00 (4.9) in light mode** |
| Light: lime button on bg / surf | 1.2 / 1.3 | button edge is not visible; acceptable only because the navy label identifies it. Consider a 1 px navy-10% border in light mode |
| **Light: field and outline-button border #E2E5EF on white / bg** | **1.26 / 1.17** | **fail for field edges (need 3:1). Use #7C86A8 (3.6 on white) for field borders in light mode** |
| Dark: field border #232F66 on surf | 1.5 | **fail for field edges. Use #6170B0 (3.5 on surf) for field borders in dark mode** |

Other rules:
- **Tap targets ≥ 44 × 44 px.** Board sizes meet it (buttons 46–54, header buttons 42 → make them 44,
  keypad keys 50, segments 36–38 tall but full width — make segments at least 44 px tall or give them a
  44 px invisible hit area; card dots are 6 px tall → give each a 44 px hit area; the 20 px checkbox needs
  its whole label to be clickable).
- Every icon-only control has a name ("Back", "Close", "Notifications, 2 unread", "Add spend", "Previous
  month", "Delete digit", "Show HDFC Bank Millennia").
- Lateness is never shown by colour alone: the word "late" is always in the text.
- The keypad must also accept the phone keyboard and paste; the amount is announced.
- Segmented controls use proper tab or radio roles and arrow-key movement.
- Keep today's behaviours: focus trap in sheets, focus to the first wrong field, live regions, reduced
  motion.
- **Malayalam length:** Malayalam strings are on average about 14% longer in characters and visually
  wider (taller glyphs, conjuncts). Examples: "Save" → "സേവ് ചെയ്യുക" (12 characters), "Sign in" →
  "സൈൻ ഇൻ ചെയ്യുക", "Settle up" → "കണക്ക് തീർക്കുക", "Bills to pay" → "കൊടുക്കാനുള്ള ബില്ലുകൾ". So:
  tab labels must fit 2 lines or shrink to 10 px; segments must allow wrapping or switch to scrolling
  chips; buttons grow in height rather than cut text; never truncate amounts. Test every F screen in
  Malayalam at 390 px and at 320 px.
- Line height for Malayalam at least 1.5 for body text (Urbanist's tight 1.0 suits only the numeric hero).
- **Dark/light follows the phone setting** (`prefers-color-scheme`); no in-app switch, as today.
- Numbers: hero amounts may use compact lakh/crore (₹22.7L) but screen readers should get the full amount
  (e.g. `aria-label="₹22,70,000"`).

## B6. Open questions for the owner

| # | Question | Recommendation |
|---|---|---|
| Q1 | A salary jar that is nearly empty shows **red** on the board. Red is meant only for late. Keep red, or use **amber** as a warning? | Amber (#F2B450 dark, #B45309 light; both pass contrast) so red keeps meaning "late" |
| Q2 | Tab bar when the Business feature is switched off (or the person has no projects): 4 tabs, or show another tab in that slot? | 4 tabs when off; when on but unused, keep Business (it explains itself with its empty state) |
| Q3 | Where does the **?** (help for this screen) go? Not on the board. | Help row in More, plus a small "?" round button beside the bell on screens with a guide |
| Q4 | Add spend shows 8 categories (Food, Travel, Groceries, Bills, Health, Shopping, Family, Other); the app has 11 (Rent, Groceries, Petrol & travel, Bills, Health, Tea & snacks, Eating out, Shopping, Fun, Saved, Other) in three jars. Which set? | Keep the app's 11 mapped to jars; show the 7 most used + "More" tile; funds as extra tiles |
| Q5 | Savings has five parts (Investments, Goals, Retirement, Compare, Budget). Not drawn. One segmented bar is too crowded. | A "Savings" page in More with a hero (net worth) and five rows |
| Q6 | The card visual shows "•••• 4021". The app does not store card numbers. | Leave the last 4 out, or add an optional "Last 4 digits" field (never the full number) |
| Q7 | Business project bar has 4 tabs; the app also has Products and Settings. | Header "⋯" button with Products, Settings, Copy, Close, Delete |
| Q8 | Report shows CSV and **PDF**; the app has CSV and Print. | Add PDF (reuse the business PDF builder); keep Print on desktop |
| Q9 | Add spend selects a category with a lime tile while Save is also lime (two lime things). | Keep: the selection is a state, not a second action; or use a navy/white selected tile like the segments |
| Q10 | Lime is also used for progress fills, the unread dot and the active-tab dot. Is that within "one lime button per screen"? | Yes: one lime **button**; small lime indicators are fine. In light mode use navy for fills (contrast) |
| Q11 | Icon-only vs labelled tabs | **Resolved: labelled tabs** |
| Q12 | Shop tabs appear under Debts (segment) **and** Spending (link row). | Keep both entry points, one list |
| Q13 | Home drops the payoff chart and the four tiles. Where should "Money to collect" and "Net worth" live? | Money to collect: a row in Debts › Loans ("To collect" note) and in Split; net worth: Savings hero |
| Q14 | Greeting "Good evening / Asha" replaces the avatar. Should the photo appear? | Show the avatar (32 px) left of the greeting; tapping it opens Profile |
| Q15 | Font change Spectral/Inter → Urbanist. Malayalam fallback font? | Noto Sans Malayalam; check weights 500–800 render well |

---

## Appendix: things found while writing this

- **Delete project copy vs behaviour:** resolved; the owner now types the project name (A2.9).
- `docs/HANDOFF.md` may still describe the drawer; it was replaced by the More tab (A1.6).
- The FAQ has 26 questions (HANDOFF says 20) and Help has 25 guides (HANDOFF says 20).
