# Debt-Free Tracker — Product Requirements Document

| | |
|---|---|
| Product | Debt-Free Tracker (user app + admin app) |
| Version described | 2.0 with the F · Midnight Minimal redesign (live), plus Events, Edit spend and Split in the bottom bar (built 22 Dec, branch `claude/events`, not yet applied), plus offline sync (built 24 Dec, branch `claude/glass-undo`, not yet applied; §3.24), plus Add/Edit form parity (built 25 Dec, branch `claude/form-parity`, not yet applied; §3.25), plus Cards, Others, Home, Spending, the + menu and Rent & bills (built 26 Dec, branch `claude/cards-home-sprint`, not yet applied; §3.26), plus the new Home and Due page, Business GST, capital and statements (§3.3, §3.10) |
| Document date | 20 December 2026, updated 26 December 2026; brought up to date with the code on 23 December 2026 |
| Live site | https://gptech-ctrl.github.io/debt-free-Tracker/ (admin console at `/admin/`) |
| Status | Describes what is built today. Section 9 (the F redesign) is built and applied; the navigation, Home and tour rows in section 3 describe the app after it. See also `SRS.md` and `BFRD.md`. |
| Rule of precedence | **The code is the final word.** Where an older document disagrees with the code, this document follows the code and says so (see section 8.2). |

## How to read this document

- Each requirement has an ID, for example **FR-AUTH-01**. The letters say which part of the product it belongs to.
  - **FR** = functional requirement (what the app does).
  - **BR** = business rule or calculation.
  - **DR** = data requirement.
  - **NFR** = non-functional requirement (security, speed, accessibility and so on).
  - **SS** = screen state.
- Each requirement is written so that a tester can check it with a yes/no answer.
- Money examples use rupees (₹) in the Indian number format: ₹1,00,000 is one lakh, ₹1,00,00,000 is one crore.
- No secret or key values appear in this document. Where a secret is needed, only its **name** and **where it is kept** are given.
- The only login written here is the fake demo account **asha@demo.in / Demo@2026**. It holds sample data only and exists only on test (staging) setups where demo users are allowed.

## Contents

1. Purpose, users, goals and non-goals
2. Glossary
3. Functional requirements by module
4. Business rules and calculations
5. Data requirements
6. Non-functional requirements
7. The 10 screen states
8. Known gaps, open items and docs-versus-code disagreements
9. UI/UX revamp "F · Midnight Minimal" (built)

---

## 1. Purpose, users, goals and non-goals

### 1.1 Purpose

Debt-Free Tracker helps an ordinary household in India — especially Kerala — see every debt in one place, pay it off on a plan, control daily spending and grow savings. It also lets small groups share costs (Split) and lets partners run a small side business together (Business tracker). It is a free, installable web app (PWA) in English and Malayalam.

### 1.2 Users

| User | Who they are | What they need |
|---|---|---|
| Personal user | An adult (13+) in India, often in Kerala, with a salary, EMIs, credit cards, a gold loan, a chitty, Pay Later dues, money lent to or borrowed from friends. Uses a phone most of the time. May prefer Malayalam. | One clear view of what is owed and due, a debt-free date, a daily "safe to spend" figure, reminders before due dates, simple savings and retirement planning. |
| Split member | A friend, flatmate or family member in a shared-cost group. | Add shared expenses, see who owes whom, settle up in the fewest payments. |
| Business partner | One of two or more people running a small project together (for example a home plum-cake business). | Record bills, products, orders and payments, make invoices, see profit and who pays whom at the end. |
| Admin | The owner of the service, or someone the owner trusts. Uses the separate admin app. | See usage numbers, help users (reset password, disable, delete), turn features on and off, post an announcement. |
| Visitor (signed out) | Anyone with a link. | Use the free money tools, the Learn pages, and read the privacy and terms pages without an account. |

### 1.3 Goals

- **G1.** A user can add all their debts in a few minutes and immediately see the date they can be debt-free.
- **G2.** A user never misses a due date because of the reminders, the bell inbox and the calendar.
- **G3.** A user knows each day how much they can safely spend.
- **G4.** Logging a spend takes two taps after typing the amount, and works offline (since 24 Dec every change does; §3.24).
- **G5.** The app is fully usable in Malayalam as well as English.
- **G6.** Personal money data is private: only the owner can change it; admins can only read it, and every admin read is audited.
- **G7.** The service runs on free tiers (GitHub Pages + Supabase free plan).

### 1.4 Non-goals

- **NG1.** The app does not connect to banks, read SMS, or move money. Everything is entered by hand.
- **NG2.** It is not tax, legal or investment advice. Figures are estimates.
- **NG3.** It does not convert currencies. Choosing a currency changes only the symbol and number format.
- **NG4.** It has no paid plans today. Billing tables exist but are switched off; every feature check returns "allowed".
- **NG5.** Invoices are not GST-compliant tax invoices; they are simple bills with an optional tax percentage. Invoices are English only.
- **NG6.** No native Android or iOS app; the PWA is installed from the browser.
- **NG7.** No SMS sending. All codes go by email.

---

## 2. Glossary

| Term | Meaning in this app |
|---|---|
| Debt | Anything the user owes, or money the user has lent (tracked so it is not forgotten). |
| EMI | Equated Monthly Instalment: the fixed monthly payment on a loan, covering interest and principal. |
| Loan / EMI | Debt type for bank loans paid by EMI (home, vehicle, personal, education, phone, co-operative bank, other). |
| Gold loan | A loan against gold. Usually only the monthly interest is paid; the full amount is paid or renewed on the renewal date. |
| Credit card | A card with a limit, a monthly statement (bill) date and a due date. |
| Statement day / bill date | The day each month the card bill is made. |
| Minimum due | The smallest amount a card company accepts for the month. |
| Utilisation / card level | Card balance ÷ card limit, shown as Good (≤30%), Caution (≤70%) or High. |
| Chitty / Kuri | A Kerala savings-and-credit scheme (for example from KSFE or a private firm). Members pay a fixed instalment every month for a fixed number of months; one member takes the prize money each month. |
| Instalment | The fixed monthly chitty payment. |
| Prize taken | The user has already taken the chitty money, so the remaining instalments are a debt. |
| Pay Later | Buy-now-pay-later accounts (Amazon Pay Later, Flipkart Pay Later, Simpl, LazyPay, others), paid in one lump on a due date. |
| Money lent | Money the user gave someone and expects back. It is tracked but is not part of the user's debt total or payoff plan. |
| Money borrowed | Money the user took from a person (not a bank), optionally with interest. |
| Lump-sum debt | A debt paid in one go on a date: Pay Later, money borrowed, a gold loan at renewal, money lent. |
| Payoff plan | The order in which extra money goes to debts. |
| Avalanche | Pay the highest-interest debt first. Saves the most interest. |
| Snowball | Pay the smallest balance first. Gives quick wins. |
| Extra | Money the user can pay each month on top of all minimums. |
| Debt-free date | The month the payoff simulation shows every debt (except money lent) reaching zero. |
| Minimums-only baseline | The same simulation with no extra money, used to show how much sooner the plan finishes. |
| Prepayment | A one-off extra payment on a loan. The user chooses to keep the EMI and shorten the loan ("tenure") or keep the months and lower the EMI ("emi"). |
| Investment | A SIP, lump sum, stocks, NPS, PPF, EPF, gold, RD, FD, post office scheme, SSY, savings account, or an insurance policy (term, health, LIC, vehicle, ULIP). |
| SIP | Systematic Investment Plan: a fixed monthly investment in a mutual fund. |
| Cover | Life insurance cover: the total sum assured of term, LIC and ULIP policies. |
| Goal | A savings target with a target amount and a "need by" month. |
| Retirement corpus | The money needed on the retirement day to pay for the rest of life. |
| Step-up SIP | A SIP that grows by a fixed percentage every year. |
| NPV | Net Present Value: today's value of future money, used in "Compare" to judge an investment idea. |
| IRR | Internal Rate of Return: the yearly return that makes NPV zero. |
| Payback | How long until the money put in is earned back. |
| Budget preset | A ready split of income into jars (for example 50/30/10/10). |
| Salary jars | The five jars income is split into: Needs, Wants, Debt, Goals, Invest. |
| Fund | A named pot of money inside the Needs or Wants jar (for example "School fees"), up to 12. |
| Salary day / salary cycle | The day salary arrives; a cycle runs from one salary day to the day before the next. |
| Safe to spend | How much the user can spend today without breaking the budget for the rest of the cycle. |
| Spend / expense | A day-to-day purchase logged in Spending. (In Split and Business, "expense" means a shared or business cost.) |
| Paid from | Where a spend's money came from: savings/bank, a credit card, or a shop tab. |
| Shop tab | Credit at a local shop ("pattu" / "kadam" book): buy now, pay the shop later. |
| Sync queue | Changes saved on the phone and waiting to be sent, in order (offline sync, 24 Dec; it replaced the spends-only outbox). |
| Couldn't sync | A change the server didn't take; it waits on More › Sync with Keep mine, Try again or Discard. |
| Money Date | A monthly 6-step money check-in the user does with themselves or a partner. |
| Salary-day streak | Months in a row the user paid debts within 3 days of salary day. |
| Split group | A group of people sharing costs (a trip, a flat). |
| Event | A label on spends for one occasion (a trip, a wedding, a hospital stay). It groups spends into one report; every spend still counts once elsewhere. Table `spend_events`. |
| Placeholder member | A person added to a Split group or Business project by name, email or phone, who has not joined yet. |
| Settle up | Work out the fewest payments that clear everyone's balances, then record them. |
| Business project | One side business run by one or more partners. |
| Split rule | How business profit is shared: Equal, By %, or Fixed fee + rest. |
| Bill (business) | A business expense, which may be paid in full, part paid or unpaid. |
| Personal bill | A cost one partner pays for themselves; it is not a business expense. |
| Order | A customer order with lines, discount, delivery charge, status and payments. |
| Invoice / receipt | A document made from an order: an invoice asks for money, a receipt confirms it was paid. |
| Cash profit | Money received from customers minus bills actually paid. |
| Projected profit | Money billed minus business expenses. |
| Payout | A settle-up payment between business partners. |
| FY | Indian financial year, April to March. |
| Bell / inbox | The in-app list of notifications, kept for 60 days. |
| Push | A notification shown by the phone or computer even when the app is closed. |
| Feature flag | An on/off switch the admin uses to show or hide a feature for everyone. |
| Sample data | A ready-made Kerala household used to explore the app; every sample row is marked and can be cleared. |
| RLS | Row Level Security: database rules that decide who can read or change each row. |
| Edge Function | A small server program on Supabase used where the browser must not be trusted (admin actions, account deletion, reminders). |
| PWA | Progressive Web App: a website that can be installed and works offline. |

---

## 3. Functional requirements by module

### 3.0 App frame and navigation (NAV)

| ID | Requirement |
|---|---|
| FR-NAV-01 | Signed-in screens show a header with: the user's avatar (opens the More page), the app logo (links to Home; on phones the name is hidden and only the logo shows), a **bell** (opens the notifications inbox) with an unread count, a **?** button (opens help for the current screen) and a **+** button (opens the add menu). (Before the F redesign the avatar opened a side drawer.) |
| FR-NAV-02 | A labelled bar shows, in order: **Home · Spend · Debts · Business · Split · More** (bottom on phones, top on wide screens). The active item has a pill behind its icon and a short bar. Business and Split each show only when their flag is on. (Before 22 Dec Split was on the More page; before the F redesign the tabs were Home · Debts · Savings · Split · Calendar.) |
| FR-NAV-03 | The Business item is hidden when the `business` flag is off and the Split item when the `split` flag is off (with both off, four items remain). `/split` highlights Split. Any other screen that isn't one of the bar's items (Savings, Calendar, Report, Help, Profile and so on) highlights the More tab. On the More page, Savings is hidden when all five savings flags (invest, goals, retire, compare, budget) are off, and Calendar is hidden when its own flag is off. |
| FR-NAV-04 | The **More** page (`/more`) shows a profile card at the top (photo, name, email, role; opens Profile), then four groups. **Money:** Add a Card (flag `cards`), Rent & bills, Savings, Events (opens `/spend#events`), Calendar, Monthly report, Money Date, Business (each flagged item hidden when its flag is off; Business shows a count when partners have new activity). **Tools and learning:** Free money tools, EMI calculator (flag), Prepayment calculator (flag), Learn. **Settings:** Reminders, Language (English \| മലയാളം switch in the row), Currency (flag; shows the current code), Your data, Sync, Change password, Install the app (hidden when already installed). **Help:** Help, and Admin console (admins only, when the admin app address is set). At the bottom: **Sign out** and **Delete my account**. |
| FR-NAV-05 | The **+** menu is titled "What do you want to add?" and offers, in order: Expense, Debt or loan, Rent & bills, Investment or insurance, Savings goal, Shared expense. Items whose feature is off are hidden. |
| FR-NAV-06 | (changed 24 Dec) Offline, **+** opens the same add menu as online; everything in it saves offline (§3.24). |
| FR-NAV-07 | "Shared expense": with no Split groups, the user is asked to create a group first; with exactly one group, that group's expense form opens; with several groups, the user picks one first. |
| FR-NAV-08 | Any unknown address sends the user to Home (`/`). |
| FR-NAV-09 | Routes shown only when their flag is on: `/split/*`, `/calendar`, `/business/*`, `/emi`, `/prepay`. Visiting one while its flag is off returns the user to Home. |
| FR-NAV-10 | On GitHub Pages the app uses hash links (`#/debts`); a normal build uses plain paths. Both builds must have the same screens. |
| FR-NAV-11 | `/dev/gallery` (a component gallery) exists only in development builds and never in production. |

**User app route map**

| Area | Routes |
|---|---|
| Signed out only | `/signin`, `/signup`, `/verify`, `/forgot`, `/set-password` |
| Open to all (inside the app frame when signed in) | `/tools/*`, `/learn/*`, `/privacy`, `/terms` |
| Signed in | `/` Home; `/due`; `/more`; `/bills`; `/sync`; `/debts/*` (list, plan, breakdown, cards); `/savings/*` (investments, goals, retirement, compare, budget); `/profile`; `/password`; `/data`; `/reminders`; `/notifications`; `/spend`; `/spend/tabs/:id`; `/spend/events/:id`; `/report`; `/money-date`; `/help/*` (start, guides, guides/:id, faq) |
| Signed in + flag | `/split/*`, `/calendar`, `/business` (list), `/business/reports`, `/business/:id` (tabs Overview, Expenses, Products, Orders, Settle up, Reports, Settings), `/business/:id/invoice/:orderId`, `/business/:id/doc/:docId`, `/emi`, `/prepay` |

**Admin app route map:** `/signin`, `/forgot`, `/` (dashboard), `/users`, `/users/:id`, `/features`.

### 3.1 Accounts and sign-in (AUTH)

#### Sign up

| ID | Requirement |
|---|---|
| FR-AUTH-01 | Sign-up is possible only while the `registration` flag is on; when off, the sign-up page says registration is closed. |
| FR-AUTH-02 | The sign-up form asks for: photo (optional), Full name\*, Email\*, Mobile\*, Annual income (₹, optional), Date of birth\*, Password\*, Confirm password\*, and a tick box agreeing to the Terms and Privacy policy\*. |
| FR-AUTH-03 | A chosen photo is resized in the browser to a 192 × 192 px square JPEG before upload. |
| FR-AUTH-04 | Under Annual income the form shows the monthly figure live, for example "≈ ₹50,000 a month" for ₹6,00,000. |
| FR-AUTH-05 | Under Date of birth the form shows the age live. The age must be between 13 and 110. |
| FR-AUTH-06 | The mobile field shows a +91 prefix. Spaces, a typed "+91" or a leading 0 are accepted and removed; the stored number is 10 digits starting with 6, 7, 8 or 9. |
| FR-AUTH-07 | If the mobile number already belongs to an account, the form shows "An account with this mobile number already exists." and does not submit. |
| FR-AUTH-08 | If the email already belongs to an account, the form says so (detected when sign-up returns no new identity) and offers sign-in. |
| FR-AUTH-09 | A password strength meter shows Too weak / Weak / Fair / Good / Strong as the user types; the form accepts only Good or Strong (rules in BR-AUTH-01). |
| FR-AUTH-10 | Password and Confirm password must match. |
| FR-AUTH-11 | When a Turnstile site key is configured, a Cloudflare Turnstile check must pass before sign-up, sign-in and password reset are sent. Without the key, no check is shown. |
| FR-AUTH-12 | After sign-up the user goes to `/verify` and enters the 6-digit code emailed to them. "Resend code" becomes active 60 seconds after the last email. |
| FR-AUTH-13 | Codes are 6 digits and expire after 10 minutes (600 seconds). At most one email per 60 seconds per address. |
| FR-AUTH-14 | When the account is created, the server sets defaults (see BR-AUTH-03), links any waiting Split or Business invites for that email, and promotes the user to admin only if their email is on the admin allowlist **and** has been confirmed. |

#### Sign in

| ID | Requirement |
|---|---|
| FR-AUTH-15 | The sign-in field accepts either an email or an Indian mobile number. |
| FR-AUTH-16 | For a mobile number the server checks the password first and only then returns the account's email for sign-in, so a wrong password reveals nothing. Limits: 30 tries per 10 minutes per IP address and 10 per 10 minutes per number. |
| FR-AUTH-17 | A "Keep me signed in on this device" tick box keeps the session in local storage when ticked and in session storage (cleared when the browser closes) when not. The choice is remembered under `dft.remember`. |
| FR-AUTH-18 | Too many attempts shows a "too many attempts, try again later" message. |
| FR-AUTH-19 | A disabled account cannot sign in and sees "This account has been disabled. Contact your admin." |
| FR-AUTH-20 | An account flagged "must change password" (after an admin set a temporary password) goes straight to "Set a new password". The flag clears only when the password has actually changed. |
| FR-AUTH-21 | Every successful sign-in is recorded in the login log (time, user). |
| FR-AUTH-22 | An unverified email sent to sign-in is taken to `/verify`. |

#### Forgot password

| ID | Requirement |
|---|---|
| FR-AUTH-23 | Forgot password asks for an email or mobile number. On Continue, a 6-digit code is emailed straight away, a toast says "Code sent to your registered email.", and a form opens for the code and the new password. |
| FR-AUTH-24 | For a mobile number, the server finds the email with limits of 10 per hour per IP, 5 per hour per number and 300 per hour in total. |
| FR-AUTH-25 | When the `otp` flag is off, Forgot password shows "Password reset is turned off. Contact your admin." |
| FR-AUTH-26 | A successful reset signs the account out on every device. |
| FR-AUTH-27 | The new password must meet the same strength rule as sign-up. |

#### Profile, password, delete account, session expiry

| ID | Requirement |
|---|---|
| FR-AUTH-28 | Profile lets the user change photo, name, mobile (with the same uniqueness check), annual income, date of birth, language and currency. Email is shown but not editable here. |
| FR-AUTH-29 | Change password asks for the new password twice and applies the strength rule. |
| FR-AUTH-30 | Delete my account asks for confirmation, then calls the `delete-account` Edge Function. |
| FR-AUTH-31 | If the user is the last admin and other users exist, deletion is refused with "last admin" (HTTP 409) and the user is told to make someone else admin first. |
| FR-AUTH-32 | On deletion: the user's Split memberships become placeholders (others keep their history), the avatar file is removed, Business projects nobody else has joined are deleted; in shared ones the user's partner row becomes a placeholder and ownership passes to the earliest-joined remaining partner; then the account and all its personal rows are deleted, and the receipt files of deleted projects are removed. |
| FR-AUTH-33 | When a session expires mid-task, whatever the user typed in an open sheet is saved as a draft (in session storage, tagged with the user id). The sign-in page shows a "your session expired" note; after signing back in the user returns to the same screen with the sheet reopened and filled. |
| FR-AUTH-34 | Signing out on purpose, or signing in as a different user, discards saved drafts. |

### 3.2 Onboarding, sample data and guided tour (ONB)

| ID | Requirement |
|---|---|
| FR-ONB-01 | Right after first sign-up, a sheet asks "Take a 1-minute tour?" with Start tour and Skip. It appears before the install welcome sheet. |
| FR-ONB-02 | Start tour loads sample data only if the account has no data of its own. |
| FR-ONB-03 | The tour has six stops in order: the debt-free card on Home, the + button, the debts list, the spending form, the **More** tab, the ? button. (Before the F redesign stop 5 was the Savings tab and was skipped when Savings was off.) |
| FR-ONB-04 | Each stop shows "n of 6" with Back, Next and Skip. Pressing Escape ends the tour. |
| FR-ONB-05 | If a stop's target is not on screen within 2.5 seconds, the tour card is shown in the middle of the screen instead. |
| FR-ONB-06 | At the end: if the tour loaded samples, it offers "Clear samples and start mine" and "Keep exploring"; otherwise it shows "Done". |
| FR-ONB-07 | Finished or skipped is remembered per device and per user (`dft.tour.<user id>`), so the tour does not show again. It can be replayed from Help → Getting started. |
| FR-ONB-08 | Tour targets are marked in the page with `data-tour` = `debtfree`, `add`, `help`, `debts`, `spend`. |
| FR-ONB-09 | An install welcome sheet appears once per user (remembered as `install_prompt_seen`). |
| FR-ONB-10 | Install guidance matches the platform: one-tap install on Chrome/Edge/Android Chromium; step-by-step "Share → Add to Home Screen" on iPhone/iPad; the browser menu on other Android browsers; "File → Add to Dock" on Mac Safari; a "Firefox can't install apps" note on desktop Firefox; and in in-app browsers (Instagram, WhatsApp, etc.) an "Open in your browser" note with a Copy link button. |

#### Sample data

| ID | Requirement |
|---|---|
| FR-ONB-11 | "Load sample data" (from the empty Home, the tour, or Your data) adds a Kerala household: an SBI home loan, an Activa scooter loan that is overdue, HDFC and SBI credit cards, a gold loan, a KSFE chitty, a phone EMI, a Simpl Pay Later, money lent to Anil, money borrowed from Suresh; 9 investments; 5 goals; two Split groups ("Munnar trip" and "Flat 4B"); and a Business project for plum cakes. |
| FR-ONB-12 | The plum-cake sample has products "1 kg" (rate ₹900, cost ₹520) and "250 g" (rate ₹350, cost ₹140); bills of ₹18,000, ₹2,400, ₹1,200 and ₹1,900, all paid in full; three orders; and partners "you" and Riya sharing 50/50 by percent. |
| FR-ONB-13 | Every sample row is marked as sample. Loading samples a second time first clears the old samples, so samples never double. |
| FR-ONB-14 | "Clear samples" removes only sample rows (debts, investments, goals, Split sample groups, Business sample project). The user's own rows are untouched. |
| FR-ONB-15 | While sample data is present, Home has a notice (FR-HOME-03) saying the figures are samples, with a Clear samples action. |

### 3.3 Home (HOME)

| ID | Requirement |
|---|---|
| FR-HOME-01 | Home shows, top to bottom: (1) a greeting by time of day with the first name ("Good morning, Asha"; only once there is a debt), (2) **safe to spend today**, (3) the **Money** grid (FR-HOME-14), (4) one notice (FR-HOME-03), (5) **Overdue** (FR-HOME-15), (6) **Coming up** (FR-HOME-16), (7) this month's spending at a glance (FR-HOME-20), (8) the **debt-free card** (FR-HOME-09). The payoff chart, stat tiles, progress card and monthly summary are on Debts (FR-HOME-10, -11, -13, -18). |
| FR-HOME-02 | **Announcement:** when the admin has set one, it is the first notice for all users. |
| FR-HOME-03 | **One notice at a time**, with "+{n} more" to show the rest and fold them again, in this order: announcement, card bills, evening banner, salary day, Money Date, shop tabs due, sample data. |
| FR-HOME-04 | **Evening banner:** after the evening reminder time (7 PM or 8 PM, set in Reminders), if no spend was logged today, Home asks "Did you spend anything today?" with "Add today's spend" and "Nothing today". |
| FR-HOME-05 | "Nothing today" records today as a no-spend day, hides the banner and shows the toast "Okay. No spends today." It also stops the evening reminder for today. |
| FR-HOME-06 | **Card bill prompts:** a notice on Home and on Due, for each card whose statement is out and not yet entered, "{card name} statement is out." with an Enter bill button (rule in BR-CARD-05). |
| FR-HOME-07 | **Shop tabs:** when any tab has money due, a Home notice shows the total with "See all tabs"; Due (FR-HOME-21) lists the open tabs. |
| FR-HOME-08 | **Safe to spend:** today's safe-to-spend amount (BR-SPEND-03), a bar of what is left, the amount left and the days until salary, any unpaid bills set aside, and a lime **+ Expense** link that opens Spending. With no monthly income set, the card says so and links to "Set income". |
| FR-HOME-09 | **Debt-free card:** the month the user can be debt-free by under their plan, "{x} left to pay", the share paid off ("{n}% paid") with a bar, and "See plan". The whole card opens Debts. If the debts can never be paid at current payments, it says "Not at these payments" in red. |
| FR-HOME-10 | **Payoff chart** (on Debts, above the list): two lines over time — "Your plan" and "Minimum payments only", with a legend. |
| FR-HOME-11 | **Stat tiles** (on Debts): Total owed; Still due this month (with "paid so far"); Money to collect (money lent); Saved and invested with "Net worth (est.)". Total owed is the Debts screen's big number. |
| FR-HOME-12 | Net worth (est.) = savings and investment value + money to collect − total owed − open shop tab dues. |
| FR-HOME-13 | **Progress card** (on Debts, below the list): payments made, amount paid, debts closed, debt-free date, salary-day streak, and a Share button that makes an image; amounts are hidden in the image by default and the user can choose to show them. |
| FR-HOME-14 | **Money grid:** Cards (flag), Loans, Bills, Savings, Events, Report, Calendar (flag), EMI (flag). The empty Home (no debts yet) also has quick tool links. |
| FR-HOME-15 | **Overdue:** covers debts, rent and bills, and investment dues. Shows how many and the total, the three oldest with **Mark paid**, and "See all" (`/due`). With nothing overdue, a card says so and names the next payment. |
| FR-HOME-16 | **Coming up:** the next three payments due within 15 days, with "See all". Hidden when there are none. |
| FR-HOME-17 | Each payment shows once: it is in Overdue or in Coming up. |
| FR-HOME-18 | **Monthly summary** (on Debts, at the bottom): a table of this month's figures with a "Copy summary" button that copies plain text. |
| FR-HOME-19 | **Empty state:** with no debts, Home shows "No debts yet" with "Add first debt" and "Load sample data". |
| FR-HOME-20 | **Monthly expenditure** at a glance on Home: this salary month's total and a bar per day; tap opens Spending, where the full graph is (FR-SPEND-14). Hidden until there is a spend. |
| FR-HOME-21 | **Due** (`/due`): card bill prompts, open shop tabs, then one list of rent and bills (overdue, due this month or within 15 days), this month's debts (overdue, upcoming, paid; "Mark paid" or "Received"; tap for details), and investment dues in the next 15 days. |

### 3.4 Debts (DEBT)

| ID | Requirement |
|---|---|
| FR-DEBT-01 | A debt has one of seven types: Loan / EMI, Gold loan, Credit card, Chitty / Kuri, Pay Later, Money lent, Money borrowed. |
| FR-DEBT-02 | Sub-types: Loan — home, vehicle, personal, education, phone, co-operative, other. Chitty — KSFE, private. Pay Later — Amazon, Flipkart, Simpl, LazyPay, other. |
| FR-DEBT-03 | Fields per type (\* = required): **Loan:** sub-type, name\*, lender, balance\*, rate, EMI or tenure (EMI is worked out from tenure if left blank), due day\*, notes. **Gold:** name\*, lender, balance\*, rate, monthly interest (worked out as balance × rate ÷ 1200 if blank), renewal date, due day, notes. **Card:** name\*, bank, limit\*, balance\*, minimum due, rate, due day\*, statement day, notes. **Chitty:** sub-type, name\*, instalment\*, total months\*, months paid, chitty value, prize taken, due day\*, notes. **Pay Later:** sub-type, name\*, balance\*, due date\*, notes. **Lent:** name\*, amount\*, expected-back date, notes. **Borrowed:** name\*, amount\*, rate, due date, notes. |
| FR-DEBT-04 | (Credit or Debit is asked first: FR-CARD-05.) Adding a **new credit card** asks only: name\*, bank, limit\*, rate, statement day\*, due day\*, notes. After saving, a toast "Card added…" offers "Add current bill". Editing a card shows all card fields. |
| FR-DEBT-05 | Validation: required fields must be filled; no negative numbers; due day and statement day 1–31; rate 0–60%. Errors show next to the field. |
| FR-DEBT-06 | For a chitty, months paid is capped at total months and the balance is (total months − months paid) × instalment. |
| FR-DEBT-07 | **Card bill:** from the day after the statement day, a prompt asks the user to enter the bill. The bill sheet is prefilled with what the card owed plus spends logged on that card since. Saving sets the balance, minimum due and the "last bill entered" date. |
| FR-DEBT-08 | **Paying:** Mark paid pays the amount due (BR-DEBT-04); Record payment lets the user enter any amount above zero and any date up to today. Both update the screen instantly and offer **Undo for 5 seconds**. The database refuses a payment over ₹100 crore or dated ahead (one day's grace). |
| FR-DEBT-09 | A payment that brings the balance to ₹0.50 or less closes the debt and shows "Closed. One debt down!". |
| FR-DEBT-10 | **My debts list:** filter chips by type, sort by due date / balance / rate, a "no matching debts" state with "Show all debts", and a separate Closed section. |
| FR-DEBT-11 | Each debt can be edited, closed, reopened and deleted (delete asks to confirm). Its payment history is shown. |
| FR-DEBT-12 | **Payoff plan** (`payoff` flag): choose Avalanche or Snowball; set extra from ₹0 to ₹50,000 in steps of ₹500; see the debt-free date, total interest, the order debts close, and a comparison table of both strategies and minimums only. |
| FR-DEBT-13 | **Breakdown** (`breakdown` flag): totals by type, by lender (top 8), and a monthly interest cost table; rates of 24% or more are shown in red. |
| FR-DEBT-14 | **Cards view** (`cards` flag; layout since 26 Dec in FR-CARD-04): for credit cards, total card usage with a 30% marker; for each card its level (Good / Caution / High), the minimum to pay, and the interest charged if only the minimum is paid. |
| FR-DEBT-15 | Money lent is shown under "Money to collect" and is not counted in total owed or the payoff plan. |
| FR-DEBT-16 | Money lent and borrowed can also be created from Split's "Track in Debts" (FR-SPLIT-08). |

### 3.5 Savings (SAV)

| ID | Requirement |
|---|---|
| FR-SAV-01 | Savings has sub-pages, each with its own flag: Investments (`invest`), Goals (`goals`), Retirement (`retire`), Compare (`compare`), Budget (`budget`). |
| FR-SAV-02 | **Investments:** 17 kinds, each with a default yearly return the user can change: SIP 12%, Lump sum 12%, Stocks 12%, NPS 10%, PPF 7.1%, EPF 8.25%, Gold 8%, RD 6.5%, FD 7%, Post office 7.5%, SSY 8.2%, Savings account 3%, Term insurance 0%, Health insurance 0%, LIC 0%, Vehicle insurance 0%, ULIP 8%. |
| FR-SAV-03 | NPS, PPF and EPF count toward retirement by default; the user can change this per investment. |
| FR-SAV-04 | An investment records: kind, name, provider, amount, how often (monthly, quarterly, half-yearly, yearly, one-time), start date, tenure, current value (optional), return %, sum assured (insurance), "count for retirement", and "track dues from" date. |
| FR-SAV-05 | Investment dues appear on Home, in Reminders and on the Calendar, and can be marked paid. |
| FR-SAV-06 | The Investments page shows total invested, estimated value, monthly outflow and life cover (BR-INV-*). |
| FR-SAV-07 | **Goals:** 20 categories (for example emergency fund, education, wedding, house, vehicle, travel, gadget). A goal has name, category, target, saved so far, monthly amount, need-by month, and an option to keep it in a savings account at 3%. |
| FR-SAV-08 | Each goal shows how many payments are left and the monthly amount needed to reach it by the need-by month (BR-GOAL-*). |
| FR-SAV-09 | **Retirement:** inputs — current age, retirement age, life expectancy, monthly expenses today, inflation, return before retirement, return after retirement, yearly step-up, other savings, "use my investments". Outputs — corpus needed, what the current path gives, gap, flat monthly SIP and step-up SIP to close it, and the age the money runs out on the current path. |
| FR-SAV-10 | **Compare (NPV):** up to 4 options, each with money in and yearly money out; a discount rate; a "round PV factors to 3 decimals" toggle; outputs NPV, verdict (worth it / not worth it), IRR and payback for each. |
| FR-SAV-11 | **Budget:** monthly income; preset (Jars 50/30/0/10/10, Six jars 50/5/0/25/20, Five jars 55/5/10/15/15, India 50/5/20/10/15, Custom); jar amounts; checks for housing, EMIs and essentials; emergency fund target; freedom number (BR-BUD-*). |
| FR-SAV-12 | A custom budget split must total exactly 100%, or it cannot be saved. |
| FR-SAV-13 | Settings for Retirement, Compare and Budget are saved per user. |

### 3.6 Budget, salary jars and funds (BUD)

| ID | Requirement |
|---|---|
| FR-BUD-01 | Income is split into five jars: Needs, Wants, Debt, Goals, Invest, using the chosen preset. Preset percentages are in the order Needs / Wants / Debt / Goals / Invest. |
| FR-BUD-02 | The Debt jar is compared with the actual monthly minimums (excluding the home loan); the difference is shown as spare or short. |
| FR-BUD-03 | The user can create **funds** — named pots — up to 12, each with a name of up to 40 characters, an amount, and a jar (Needs or Wants). |
| FR-BUD-04 | Each fund appears as a spending category (`fund:<id>`) so spends can be taken from it. Unspent fund money is held back from safe-to-spend. |
| FR-BUD-05 | Deleting a fund keeps past spends but they no longer count against a fund. |
| FR-BUD-06 | The budget income starts as annual income ÷ 12 from sign-up, and the public tools can push an income into it ("Use this income in my budget"). |

### 3.7 Spending (SPEND)

| ID | Requirement |
|---|---|
| FR-SPEND-01 | Logging a spend takes two taps after typing the amount: type the amount, tap a category, done. Date defaults to today; note is optional. |
| FR-SPEND-02 | Categories: **Needs** — Rent, Groceries, Petrol, Bills, Health; **Wants** — Tea/snacks, Eating out, Shopping, Fun, Others; **Savings** — Saved; plus each fund. |
| FR-SPEND-03 | "Paid from" is one dropdown with "Savings / bank", each open card ("Bank · Name · Credit" or "· Debit"), and a group "Shop tabs" listing open tabs. The last choice is remembered on the device (`dft.paidFrom`). |
| FR-SPEND-04 | A spend paid by credit card is recorded against that card for the next bill prefill, but **does not change the card balance** immediately. |
| FR-SPEND-05 | A spend can be on a card or on a shop tab, never both. |
| FR-SPEND-06 | **Offline:** the spend is saved in the sync queue on the device (per user) with its own id and shown with a "Waiting to sync" tag. The queue retries every 30 seconds while changes wait, when back online and whenever the app comes back to the front. If the server says the spend already exists, it counts as sent (no duplicates). See §3.24. |
| FR-SPEND-07 | The Spending page shows safe to spend, spent so far by jar, the salary cycle dates, and "Where the money went" for the current cycle by category. |
| FR-SPEND-08 | The user sets the salary day (1–31; clamped to the month's last day). |
| FR-SPEND-09 | Spends can be edited and deleted. **Undo** after a delete (5 s) brings the spend back with everything you can see (amount, date, category, note, event, tab, card), even if its event or shop tab was closed since (one deleted since comes back unlinked); it may move to the top of its day; pressing it twice gives one spend. **Edit spend** opens by tapping a spend in the Spend page's entries list (the month chosen in "Where the money went") or on an event page (any date). It is the Add form in edit mode: Amount, Paid from, Date, Note, Category and Event are filled in; Save changes; two-tap Delete spend. Editing works offline too (24 Dec), and a spend still waiting to sync can be edited (it keeps its × delete). A spend on a shop tab or card keeps that link unless Paid from is changed. |
| FR-SPEND-10 | A spend amount must be more than ₹0 and at most ₹1,00,00,00,000 (1e9); the note at most 120 characters; the date between 1 Jan 2000 and tomorrow. |
| FR-SPEND-12 | **Floating + (24 Dec).** The Spend page has the same lime + button; it opens Add an expense. The two-tap save is unchanged. |

### 3.8 Shop tabs (TAB)

| ID | Requirement |
|---|---|
| FR-TAB-01 | "Open a tab" asks: shop name\* (≤60), purpose (≤80), clear-by date, first purchase amount and date, category. |
| FR-TAB-02 | The tab page shows Bought, Paid and Due, and the history of purchases and payments. |
| FR-TAB-03 | "Pay the shop" asks the amount (with Full and Half quick chips), mode (cash, UPI, etc.) and a note (≤120). |
| FR-TAB-04 | "+ Purchase" adds a spend on this tab. Purchases are ordinary spends marked with the tab, so they count in spending. |
| FR-TAB-05 | Edit changes the tab details. Close asks to confirm if money is still due. A closed tab can be reopened. |
| FR-TAB-06 | Delete removes the tab and its payments; its purchases stay as ordinary spends. |
| FR-TAB-07 | At most **30 open tabs** per user; opening a 31st shows the tab-limit message. |
| FR-TAB-08 | A closed tab cannot take new purchases (message `tab_closed`). |
| FR-TAB-09 | Home shows a shop-tabs notice whenever any open tab has money due. Open tab dues are subtracted in net worth and included in the month-end reminder. |

### 3.9 Split (SPLIT) — flag `split`

| ID | Requirement |
|---|---|
| FR-SPLIT-01 | A user can create a group with a name (≤80) and members. |
| FR-SPLIT-02 | Members are added by name with an optional email or Indian mobile. Until they sign up and are linked, they are placeholders. Email invites link at sign-up; matching ignores letter case. |
| FR-SPLIT-03 | An inviter can send at most 30 invites per hour. |
| FR-SPLIT-04 | An expense has title (≤120), amount, date, who paid, and a split mode: equal, exact amounts, percent, or shares (BR-SPLIT-*). |
| FR-SPLIT-05 | Group members see changes from others live (realtime). |
| FR-SPLIT-06 | The group shows each member's balance and a "Settle up" list with the fewest payments. |
| FR-SPLIT-07 | Recording a settlement adds a payment between two members and updates balances. |
| FR-SPLIT-08 | "Track in Debts" turns a settle-up line into a Money lent or Money borrowed debt due in 30 days. |
| FR-SPLIT-09 | Only the group owner can delete the group. A member who appears in any expense cannot be removed. |
| FR-SPLIT-10 | Split groups owned by the user can be erased with "Erase all data"; groups others own are untouched. |

### 3.10 Business tracker (BIZ) — flag `business`

#### Projects and partners

| ID | Requirement |
|---|---|
| FR-BIZ-01 | The Business list shows the user's projects (open first, then closed) with billed, received and profit, plus a link to Reports. |
| FR-BIZ-02 | A project has name\* (≤80), description (≤500), start date, end date, a split rule, partners, and a **GST** switch (off by default; "Copy project" keeps it). |
| FR-BIZ-03 | Split rules: **Equal**; **By %** (each partner has a share); **Fixed fee + rest** (some partners get a fixed fee first, then the rest is shared equally or by %). Shares must total 100% where percentages are used. |
| FR-BIZ-04 | A partner has a name, share %, fixed fee, and optional email or mobile for an invite. |
| FR-BIZ-05 | Email invites link at sign-up or immediately if the account exists; email matching ignores case. **Phone invites link only to an account that already has that mobile number.** Invites are limited to 30 per hour per inviter. |
| FR-BIZ-06 | Only the project owner can: edit the project, partners and shares; close, reopen or delete the project; delete invoices. |
| FR-BIZ-07 | Any partner can "Copy project": it starts a new project of their own with the same partners, products and business details, but no money records (bills, orders, payments). Toast: "Copied. This is your new project." |
| FR-BIZ-08 | A closed project refuses every change (error `project_closed`) until reopened. |
| FR-BIZ-09 | The project has seven tabs: Overview, Expenses, Products, Orders, Settle up, Reports, Settings. |
| FR-BIZ-10 | **Overview** shows money in (received or billed), expenses, profit or loss, GST to pay or to claim back, each partner's balance, bills paid and to pay, and orders waiting for payment. The activity log ("Recent activity", last 20) is on Settings. |

#### Expenses (bills)

| ID | Requirement |
|---|---|
| FR-BIZ-11 | A bill has: title\*, amount\*, date, category (materials, packing, printing, delivery, marketing, commission, platform fees, other), supplier, an optional order it was for, GST inside the amount (GST projects only), "Paid?" (Paid in full / Part paid / Not paid yet), pay-by date, who paid, mode, a "personal" tick box, and an optional receipt. |
| FR-BIZ-12 | A personal bill is not a business expense. The form tells the user a personal bill should be paid in full. |
| FR-BIZ-13 | A receipt is a photo or PDF up to 2 MB (JPEG, PNG, WebP, PDF). Phone photos are shrunk before upload. Receipts are stored privately; opening one uses a link valid for 5 minutes. |
| FR-BIZ-14 | A "Pay" sheet records a payment against a part-paid or unpaid bill. |
| FR-BIZ-15 | The Expenses list has chips All / To pay / Paid and shows tags (part paid, overdue, personal). |
| FR-BIZ-16 | Unpaid bills with a pay-by date trigger business bill reminders (FR-REM). |

#### Products and orders

| ID | Requirement |
|---|---|
| FR-BIZ-17 | A product has name\*, specification (≤300), rate and cost; the list shows the margin % (BR-BIZ-08). |
| FR-BIZ-18 | An order has customer name, phone, address and email (with suggestions from earlier customers in the project), lines (product or free text, quantity, rate; at most 100 lines), discount, delivery charge, status (To make / Ready / Delivered / Cancelled), delivery date, and notes. |
| FR-BIZ-19 | An order and its lines are saved together in one step on the server, so a half-saved order never exists. |
| FR-BIZ-20 | Orders with a delivery date appear on the Calendar. |
| FR-BIZ-21 | "Record payment" adds a customer payment (amount, date, mode, who collected). |
| FR-BIZ-22 | "Remind on WhatsApp" opens WhatsApp to the customer's number with: "Hi {name}, a gentle reminder: {amount} is due for your order from {business}. UPI: {UPI id}. Thank you!" |

#### Invoices and receipts

| ID | Requirement |
|---|---|
| FR-BIZ-23 | From an order the user can make an Invoice or a Receipt. |
| FR-BIZ-24 | The builder includes: logo; business name, address, phone, email (shared across the project's documents); bank details; UPI QR; show/hide number; title; dates; bill-to; items; tax %; discount; delivery; advance; signature; stamp; notes. |
| FR-BIZ-25 | Logo, signature, stamp and QR images are stored inside the document, each at most 150 KB and at most 600 px. |
| FR-BIZ-26 | The PDF is drawn in the browser as JPEG pages. The share menu offers Share…, WhatsApp and Save PDF. Documents are English only. |
| FR-BIZ-27 | Numbers are INV-YYYY-NNN for invoices and RCPT-YYYY-NNN for receipts, where YYYY is the project's start year. Auto-numbering skips numbers typed by hand. Reusing a number shows `number_taken`. |
| FR-BIZ-28 | "Make a new version" creates a new document with the same number and marks the old one as replaced. Saved documents never change, and never include product costs. |

#### Settle up, activity, reports

| ID | Requirement |
|---|---|
| FR-BIZ-29 | Settle up shows lines like "Riya pays Anu ₹10,900" (BR-BIZ-*), each with "Record this payout". |
| FR-BIZ-30 | "Add my profit to my income" adds, updates or removes the user's profit share as an "Other income" entry that shows in the Monthly report. |
| FR-BIZ-31 | Every change is written to the activity log (at most 200 entries kept per project). A dot shows on the More › Business row and in the project list when there is unseen activity (the Business tab has none); opening the project marks it seen. |
| FR-BIZ-32 | When a partner records a bill payment or a customer payment, the other linked partners get a bell notification (and push if on). |
| FR-BIZ-33 | **Reports** (`/business/reports`, "All projects summary"): period choice — This month, Last month, This quarter, Calendar year, FY Apr–Mar (default), Custom. |
| FR-BIZ-34 | Reports has a partner picker (one or more people). Projects without the chosen people are hidden and counted ("(n other projects hidden)"). |
| FR-BIZ-35 | Reports shows totals (projects, received, billed, expenses, to pay, profit, the picked people's share, GST to pay when any) and a row per project. |
| FR-BIZ-36 | Reports can be saved as a PDF statement or a CSV file (with a byte-order mark so Excel opens it correctly) named `business-report-<period>-<who>.csv`. |
| FR-BIZ-37 | With no matching projects, Reports says "No projects for {names} in {period}" with "Show all partners". |
| FR-BIZ-38 | **Floating + (24 Dec).** One lime + button (54 px) sits bottom-right on every open project tab that adds something: on Overview it opens a small glass menu (Add expense, New order); on Expenses, Orders and Products it opens that Add form. It is not shown on Settle up, Reports, Settings, invoice or document screens, or on any tab of a closed or locked project (it returns on reopening, without a reload). On phones the top Add buttons are hidden (the + replaces them); on wider screens both show. Esc or a tap outside closes the menu; focus returns to the +. |
| FR-BIZ-40 | **GST rule:** money amounts include GST; profit leaves it out. Output GST is the tax on an order's invoice; input GST is what is entered on bills. "GST to pay" is shown when not zero. Settle up shares the actual cash, GST included. |
| FR-BIZ-41 | **Capital and drawings** (Settle up tab): partner, kind (capital or drawing), amount, date, mode, note (≤120). Any partner can add, edit or delete. They never change who owes whom. |
| FR-BIZ-42 | **Statements**, per project (Reports, and the project's Reports tab): Project P&L, Order-wise P&L, Cash flow, Money owed to you, Money you owe, Expense categories, Partner ledger, and Tax / GST summary (GST projects only); cash or accrual basis where it applies; export to PDF, Excel and CSV. |
| FR-BIZ-43 | **Delete project** (owner, on Settings) needs the project name typed (capitals ignored). It removes everything for all partners; receipt files are removed by the server afterwards. |

### 3.11 Monthly report (REP)

| ID | Requirement |
|---|---|
| FR-REP-01 | The report lets the user pick any of the last 12 months. |
| FR-REP-02 | It shows Income (budget income + other income), Spent (Needs + Wants), Saved (Savings jar spends + investment dues paid), Debt payments (excluding card payments and money lent), and Left over (BR-REP-01). |
| FR-REP-03 | It shows spending by category, by "Paid from", and what is owed today. |
| FR-REP-04 | It can be downloaded as CSV and printed. |

### 3.12 Reminders, push and the bell inbox (REM)

| ID | Requirement |
|---|---|
| FR-REM-01 | The Reminders page has: push on/off; days before a due date (0–3); send time; goal deposit reminder on the 1st; payday reminder; morning safe-to-spend; Money Date reminder and its day (1–28, default 28); evening spend check (7 PM or 8 PM; on by default at 8 PM); month-end summary; business bill reminders; a "Send test notification" button; ".ics calendar export"; an iPhone hint (install the app first); and a panel explaining how to unblock notifications if the browser blocked them. |
| FR-REM-01a | Defaults for a new user: push off, 1 day before, send time 08:00, time zone Asia/Kolkata, goal reminder off, payday on, morning off, Money Date on (day 28), evening on (20:00), month-end on, business bills on. |
| FR-REM-02 | Turning push on asks the browser for permission and saves the subscription. Only push services from Google (FCM), Mozilla, Apple and Microsoft are accepted. |
| FR-REM-03 | The `send-reminders` function runs every **30 minutes**, started by a database schedule with a shared secret checked in constant time. |
| FR-REM-04 | It sends to users whose chosen send time falls in the current 30-minute window in their own time zone (default Asia/Kolkata), 10 users at a time. |
| FR-REM-05 | Every reminder creates a bell inbox entry. A push is also sent only if the user has push on. |
| FR-REM-06 | The same reminder is never sent twice (a send log prevents repeats). |
| FR-REM-07 | Inbox entries older than 60 days are deleted. Push subscriptions the push service reports as gone (404/410) are deleted. |
| FR-REM-08 | Reminder kinds and when they fire — see table below. |
| FR-REM-09 | Example text: "Activa scooter loan · ₹3,450 due tomorrow". |
| FR-REM-10 | The bell shows the unread count, refreshed every 60 seconds. |
| FR-REM-11 | `/notifications` shows up to 50 entries. Tapping one opens its screen and marks it read. "Mark all read" marks all. The page notes "Kept for 60 days". |
| FR-REM-12 | The test notification sends one push to the user's devices straight away. |
| FR-REM-13 | ".ics export" downloads a calendar file of debt and investment dues (BR-FMT-05). |

| Kind | When it fires |
|---|---|
| due | On the "days before" day and on the due day |
| overdue | Debts: only the first day after the due date if unpaid |
| rent & bills | 2 days before, on the day, then every day until marked paid (FR-BILL-04) |
| renewal (gold loan) | 30, 15, 7 and 0 days before |
| statement (card) | The day after the statement date |
| invest | On the investment due date |
| goal | On the 1st of the month (if on) |
| payday | On salary day (if on) |
| money_date | On the chosen Money Date day (if on) |
| morning | Each morning, with safe to spend (if on) |
| evening | At 7 or 8 PM, skipped if a spend was logged today or "Nothing today" was tapped |
| month_end | Two days before month end and on the last day: open tab dues + unpaid business bills + unpaid debt dues; not sent if all are zero |
| biz_bill | On the "days before" day and on the pay-by day of an unpaid business bill; logged separately from debt dues |

### 3.13 Calendar (CAL) — flag `calendar`

| ID | Requirement |
|---|---|
| FR-CAL-01 | The Calendar shows a month grid starting on Monday, with previous / next month. |
| FR-CAL-02 | It marks debt due days, lump-sum due dates, gold renewal dates, investment due dates, rent and bills, and business order delivery dates. |
| FR-CAL-03 | Tapping a day lists what is due that day with links. |

### 3.14 Tools and calculators (TOOL)

| ID | Requirement |
|---|---|
| FR-TOOL-01 | The public tools at `/tools` work without an account. Nothing typed is saved or sent anywhere. |
| FR-TOOL-02 | **Money rules** — `/tools/rules?income=&exp=`: shows how income could be split by the budget rules and how many months of expenses an emergency fund should hold. |
| FR-TOOL-03 | **Loan payoff** — `/tools/loan?bal=&rate=&emi=&extra=&lump=`: shows how an extra monthly amount and a one-off lump sum shorten a loan and save interest. Defaults: balance ₹48,600, rate 11%, EMI ₹1,809, extra ₹3,500, lump ₹10,000. |
| FR-TOOL-04 | **Small expenses** — `/tools/small?amt=&times=&every=day\|week\|month`: shows what a small habit costs in a month, a year and over years. |
| FR-TOOL-05 | **Salary hike** — `/tools/hike?old=&new=&share=&save=`: shows how much of a raise to save and what it grows to. |
| FR-TOOL-06 | Values in the link prefill the tool; anything that is not a number is ignored and the default used. |
| FR-TOOL-07 | Signed-in users see "Use this income in my budget" on tools that take an income. |
| FR-TOOL-08 | **EMI calculator** (`/emi`, flag `emi`, on More › Tools and learning): amount, rate, tenure → EMI, total interest, total paid, schedule. |
| FR-TOOL-09 | **Prepayment calculator** (`/prepay`, flag `prepay`, on More › Tools and learning): loan details plus a prepayment and the choice "reduce tenure" or "reduce EMI" → new EMI or months, and interest saved. |
| FR-TOOL-10 | Other calculators inside the app: Payoff plan (Debts), Retirement, Compare/NPV, Budget, Goals (Savings), Cards view. |

### 3.15 Learn and quiz (LEARN)

| ID | Requirement |
|---|---|
| FR-LEARN-01 | `/learn/basics` shows 10 money rules. |
| FR-LEARN-02 | `/learn/safety` shows 6 money-safety items (scams, OTP sharing, loan apps, etc.). |
| FR-LEARN-03 | `/learn/quiz` has 10 questions with a 60-second timer, shows the score and lets the user share it. |
| FR-LEARN-04 | Learn pages work signed out and signed in. |

### 3.16 Help (HELP)

| ID | Requirement |
|---|---|
| FR-HELP-01 | Help has Getting started (5 steps plus "Replay the tour"), Guides, and FAQ. |
| FR-HELP-02 | There are **25 guides**: home, debts, cards, plan, breakdown, spend, tabs, investments, goals, retirement, budget, compare, split, business, bills, bizreports, calendar, report, moneydate, reminders, notifications, data, tools, emi, profile. Guides for features that are off are hidden. |
| FR-HELP-03 | There are **26 FAQ** entries with a search box that forgives one typo and, when nothing matches, still offers links (never a dead end). |
| FR-HELP-04 | The header **?** opens the guide for the current screen. |

### 3.17 Settings, Your data, export and erase (DATA)

| ID | Requirement |
|---|---|
| FR-DATA-01 | Language and currency can be changed from the More page and Profile; the change applies at once and is saved to the profile. |
| FR-DATA-02 | Currency choices: INR, AED, SAR, QAR, KWD, OMR, BHD, USD, GBP, EUR. Only the symbol and number format change. |
| FR-DATA-03 | **Your data** offers: Download backup, Copy backup, Restore from file, Load sample data, Erase all data. (Clear samples is offered from the sample note on Home, the debts list and the end of the tour, not on this page.) |
| FR-DATA-04 | The backup is the full JSON export (version 2): debts, debt payments, investments, investment payments, goals, spends, events, shop tabs, tab payments, incomes, notifications and settings, plus the user's Split groups and Business projects as a record. |
| FR-DATA-05 | Restore reads a backup file (version 1 or 2) and replaces the personal data it has (not Split or Business), all or nothing. |
| FR-DATA-06 | Erase all data needs two taps (tap, then confirm). It deletes all personal data, including spends and events. Shared Split groups and Business projects stay viewable to others but locked (no edits or additions). |
| FR-DATA-07 | Clear samples (Home sample note, debts list, tour end) deletes only sample rows (FR-ONB-14). |
| FR-DATA-08 | Delete my account (at the bottom of More) removes everything (FR-AUTH-30–32). |

### 3.18 Money Date (MD)

| ID | Requirement |
|---|---|
| FR-MD-01 | `/money-date` is "15 minutes once a month" with 6 steps the user ticks off, each with an Open link: (1) mark this month's EMIs and bills paid, (2) update loan balances and card bills, (3) see where the money went, (4) check jars against what was spent, (5) update savings, emergency fund and investments, (6) set next month's extra payment. A progress line shows "{n} of 6 done"; earlier months are listed. |
| FR-MD-02 | Ticking all 6 shows "Money Date done for this month. Well done!" and records the month. "Set a Money Date reminder" links to Reminders (day 1–28). |

### 3.19 Admin app (ADM)

| ID | Requirement |
|---|---|
| FR-ADM-01 | The admin app is a separate site at `/admin/`. Only users with the admin role can use it; others are signed out with a message. |
| FR-ADM-02 | Every admin action is done through the `admin` Edge Function, which checks the caller is an admin. The browser never holds a service key. |
| FR-ADM-03 | **Dashboard:** counts (total users, new users, active users, sign-ins) and charts over time, and screen usage. |
| FR-ADM-04 | **Users:** a list paged 20 at a time, with search (waits briefly while typing), filters (role, status, verified), and CSV download. |
| FR-ADM-05 | **User detail:** read-only view of the profile and money data. Each view is written to the audit log. |
| FR-ADM-06 | Actions on a user: send password reset; set a temporary password (shown once; signs the user out everywhere; forces a change at next sign-in); set role (user / admin); disable; enable; delete. Each action is audited. |
| FR-ADM-07 | Removing or demoting the last admin is refused (409). |
| FR-ADM-08 | Creating demo users is possible only where `ALLOW_DEMO` is set (staging). |
| FR-ADM-09 | **Features:** on/off switches grouped as Sign-in (registration, otp), Debts (payoff, breakdown, cards), Savings (invest, goals, retire, compare, budget), Other (split, business, calendar, emi, prepay, currency). |
| FR-ADM-10 | **Announcement:** text up to 240 characters shown on every user's Home; empty hides it. |
| FR-ADM-11 | Flag and announcement changes reach open user apps live (realtime), without a reload. |
| FR-ADM-12 | Admin forgot-password works like the user app's. |

### 3.20 Malayalam and English (I18N)

| ID | Requirement |
|---|---|
| FR-I18N-01 | Every piece of text the user sees has an English and a Malayalam version (about 2,000 text keys). |
| FR-I18N-02 | The language switch on the More page changes the whole app at once and is saved to the profile. |
| FR-I18N-03 | Malayalam text uses Noto Sans Malayalam (with Urbanist for Latin text), downloaded only when Malayalam is first used and then cached. |
| FR-I18N-04 | Every screen must fit without clipping in Malayalam at 320 px, 360 px and 1280 px wide. |
| FR-I18N-05 | A test fails the build if any key is missing in either language. |
| FR-I18N-06 | Reminders and notifications are sent in the user's language. |
| FR-I18N-07 | Invoices and receipts are English only. |

### 3.21 Feature flags (FLAG)

| ID | Requirement |
|---|---|
| FR-FLAG-01 | There are exactly **16** flags (code list `FEATURE_KEYS`): registration, otp, payoff, breakdown, cards, invest, goals, retire, compare, budget, split, business, calendar, emi, prepay, currency. |
| FR-FLAG-02 | When a flag is off, its menu items, tabs, routes, guides, + menu items and Home shortcuts are hidden for everyone. |
| FR-FLAG-03 | Turning a flag off never deletes data; turning it back on shows the data again. |
| FR-FLAG-04 | Flags are stored in `app_config`, readable by everyone, changeable only by admins. |

### 3.22 Static pages (PAGE)

| ID | Requirement |
|---|---|
| FR-PAGE-01 | `/privacy` and `/terms` are readable signed out and signed in. |
| FR-PAGE-02 | Sign-up links to both. |

### 3.23 Events (EV)

Added 22 Dec 2026 from the v2.1 addendum §1 (addendum ids FR-CAUSE-01…07, BR-CAUSE-01…03; the owner renamed Cause to **Event**, Malayalam ഇവന്റ്). Design: `docs/superpowers/specs/2026-12-21-events-design.md`.

| ID | Requirement |
|---|---|
| FR-EV-01 | (FR-CAUSE-01) An event has a name\* (1–60), a type (Travel, Medical, Wedding, Festival, Home repair, Education, Others; none is picked at first and one must be), a start date\* (default today), an optional end date (not before the start), an optional budget (0 to 1,000,000,000) and optional notes (≤ 300). It is open or closed. Events are personal: never shared with Split or Business. At most **50 open events** per user (message `event_limit`); reopening a closed event counts. |
| FR-EV-02 | (FR-CAUSE-02) Add an expense has an **Event (optional)** field: None, the open events, then "+ New event…" (opens the event sheet; the new event comes back picked). Opened from an event page, that event is picked. After a save the pick stays for the next spend in the same sheet; it is not remembered after the sheet closes. The toast names the event ("Saved ₹850 to Petrol & travel · Goa trip"). Edit spend can add, change or clear the event. |
| FR-EV-03 | (FR-CAUSE-03) A spend in an event still counts once, everywhere it counts today: the month, the salary jars, Safe to spend today, card bills, shop tabs and the monthly report. |
| FR-EV-04 | (FR-CAUSE-04) The Spend page has an **Events** section (`#events`, under Shop tabs) with one card per open event (name, total spent, dates such as "12 – 16 Dec · 9 spends" or "From 2 Dec", and with a budget a bar: good under 85%, caution from 85%, high over 100%, with "₹x left" or "₹x over"). Closed events are folded under "1 closed event". "+ New event" is at the bottom. Empty: "No events yet. Group spends for a hospital visit, trip or wedding." More › Money has an **Events** item that opens it. |
| FR-EV-05 | (FR-CAUSE-05) The event page (`/spend/events/:id`) shows the type, dates and spend count; KPIs Spent, Budget, Left (or Over in red); with no budget or a budget of 0, only Spent and Spends and no bar; **By category**; **Paid from** (Savings / bank, each card, each shop tab); and **Spends** newest first, whatever their date. A deleted or someone else's event shows the same not-found state as a shop tab. |
| FR-EV-06 | (FR-CAUSE-06) The event page has **+ Add spend** (hidden when closed), **Edit**, **Close / Reopen**, **PDF** and **CSV** (English only; CSV columns Date, Note, Category, Jar, Paid from, Amount, file `event-<slug>-<yyyy-mm-dd>.csv`). |
| FR-EV-07 | (FR-CAUSE-07) A closed event is hidden from Add and takes no new links (message `event_closed`). Deleting an event is two taps and **keeps its spends** as ordinary spends. |
| FR-EV-08 | Event dates are information only: a spend dated outside them can still be linked. Events are included in backup, restore and erase. There is no sample event in the demo data. |

### 3.24 Offline sync (PWA)

Added 24 Dec 2026. Design: `docs/superpowers/specs/2026-12-24-offline-sync-design.md` (owner
decisions: instant save everywhere; Split and Business queue too; own data: latest to reach the
server wins; shared clashes go to a list with Keep mine or Discard).

| ID | Requirement |
|---|---|
| FR-PWA-02 | (changed 24 Dec) **Every save is instant and syncs in the background**, on a fast, slow or missing connection. It is kept on the phone in a per-user queue (IndexedDB) with any file it needs (receipt, photo), shown at once with a **Waiting to sync** tag, and sent in order: on save, when back online, when the app returns to the front, every 30 s while changes wait, and at sign-in. Only one open tab sends. A failed network try waits 2, 4, 8 … 60 s. A repeated send never makes a duplicate. If the browser can't keep the queue, changes are kept until the app closes and the banner says so. |
| FR-PWA-04 | **Clashes.** Your own data: the change that reaches the server last wins. Shared Split and Business items: if someone else changed or deleted the item, closed the project, made it view-only, or removed you before your change synced, it goes to the "Couldn't sync" list with the reason ("Someone else changed this after you last saw it.", "Someone else deleted this.", "This was closed, so it can't change.", "This is view-only now.", "You're no longer in this group or project."). A refusal shows "Not saved: {reason}". Your own second edit of a row never clashes with your first. A toast says "Couldn't sync: {title}". |
| FR-PWA-05 | **The Sync page** (`/sync`; More › Settings › **Sync**, with the number waiting or stuck under it): one row per stuck change (title, amount, area, reason); **Keep mine** for changed or deleted items, **Try again** for refusals; **Discard** takes two taps ("Tap again to discard {n} changes") and also drops the changes that depend on it (for example a group's expenses). Closed, view-only and removed items offer Discard only. Changes waiting on a stuck one say "Waits for “{t}”, which couldn't sync." Empty: "Everything is synced." |
| FR-PWA-06 | **Online-only** (the control is disabled offline with "This needs the internet." under it): sign in and sign up; change password or email; restore from a file, erase all data, delete account; turning on phone notifications; loading or clearing sample data; opening a receipt that isn't on this phone. A receipt uploaded from this phone, or opened on it once, stays on it for that user and opens offline; signing out removes them. An invoice made offline shows "Number given when synced" and can't be shared until it lands. |
| FR-PWA-07 | **Sign out with changes waiting:** the first tap warns "{n} changes haven't synced. They stay on this phone and sync next time you sign in here."; a second tap signs out. Another person signing in on the same phone never sends them. |
| FR-PWA-08 | **Banner:** offline, "You're offline. Changes save on this phone and sync when you're back online." with "{n} changes waiting to sync."; online with stuck changes, "{n} changes couldn't sync. Review" (a link to the Sync page). Toast "Synced {n} changes." after a pass that sent something. |

### 3.25 Add and Edit forms (FORM)

Added 25 Dec 2026 from the v2.1 addendum §3 and the owner's decisions of 23 Dec. The addendum
names FR-FORM-01…05; their wording here follows the design
`docs/superpowers/specs/2026-12-24-form-parity-design.md`. **Status: all five done** (branch
`claude/form-parity`).

| ID | Requirement |
|---|---|
| FR-FORM-01 | One form per entity: Add and Edit show the same fields, in the same order, with the same words; Edit is the Add form prefilled. They differ only in the title, the prefilled values and the footer. Changing a debt's type or an investment's kind after creation is not offered. Credit card: Name\*, Bank, Limit\*, Statement day\*, Due day\*, Rate, Notes, then "Bill details (optional)" (Current bill, Minimum due). Business bill Edit has the Paid? chips (Paid in full / Part paid / Not paid yet), Paid by and Mode as Add; a status that doesn't fit the recorded payments shows an inline error next to the chips. Shop tab Edit shows the first purchase (amount, date, Count it under). |
| FR-FORM-02 | Every form ends the same way: Add has one lime primary ("Create …" / "Save …"); Edit has **Save changes** and under it a red text **Delete** that needs two taps (**Tap again to delete**, 3.5 s; never a popup). No form has a Cancel button; the sheet's × closes it. Spend Add keeps its two-tap save (tap a category) and has no primary. |
| FR-FORM-03 | Delete is inside the Edit form for debts, investments, goals, split expenses, shop tabs and spend funds (funds gain an Edit form), not on detail screens or one-tap × buttons. Business project delete stays on its Settings tab and needs the project name typed (trimmed, any case). |
| FR-FORM-04 | Every payment can be edited and deleted from its own Edit form (tap its row): debt, investment, shop tab, business bill and order payments. Amount limits count the payment being edited as unpaid. Debt balances are worked out again on the server (`update_debt_payment`). Edits save at once and sync later through the offline queue; an edit of a payment deleted elsewhere shows in "Couldn't sync". Deleting a debt payment or a business bill payment offers Undo for 5 s; the delete waits on the phone meanwhile. |
| FR-FORM-05 | Owner-only controls (split group name and member removal; business project fields) show disabled to others with "Only the owner can change this.", and the server refuses them. Removing a split member or business partner who has entries keeps the button and shows an inline error on that row. Every form footer fits a 320 px phone in Malayalam. |

### 3.26 Cards, Others, Spending pills, + menu, Rent & bills

Added 26 Dec 2026. Design: `docs/superpowers/specs/2026-12-26-cards-home-sprint-design.md`.
**Status: all done** (branch `claude/cards-home-sprint`).

| ID | Requirement |
|---|---|
| FR-CARD-04 | One list, **Cards**, with every card drawn as a card and a **Credit** or **Debit** pill. Credit shows bank, name, bill, due text, "% of limit used" and a meter; tapping opens the detail (with minimum due, limit and interest). Debit shows bank, name, "Spent this month" and "Pays from savings · No bill"; tapping opens Edit card. Pay bill, Enter this month's bill, Add current bill and Edit are under the card. The three usage tiles count credit cards only and hide when there are none. |
| FR-CARD-05 | **Add a Card** and **Edit card** ask Credit or Debit first. Debit asks for name, bank and notes. Credit asks for what it asked before. Credit → Debit only at ₹0; otherwise "Pay off this card's {x} bill first, then switch it to Debit." and nothing is saved. Debit → Credit any time, at balance ₹0, with limit, statement day and due day required. Spends keep their link to the card. |
| FR-CARD-06 | A **debit card is never a debt**: not in the debt-free date, totals, usage, dues, calendar, reminders, the report's debts or the admin totals. A spend paid with one changes no balance. |
| FR-OTH-01 | Picking **Others** as a spend category, loan or Pay Later type, goal, event, Split expense or Business expense shows "Describe it \*". Saving it blank shows "Add a short description for Others." Spaces only is blank. Other spend categories still save in one tap; Others with a note already typed saves at once. Old records are asked when next edited. Shop tab purchases filed under Others by the app do not ask. |
| FR-SPEND-13 | Under Safe to spend, Spending has three pills: **Shop tabs**, **Events** (each scrolls to its section) and **Add expense +**. |
| FR-SPEND-14 | The Spend page has the **Monthly expenditure** graph with a period choice: Month (default; total, daily average, biggest day, each day and each category), Quarter, 6 months, Year (a bar per salary month). Rule BR-SPEND-06. |
| FR-NAV-15 | The **+** menu shows an icon and a one-line description beside each option, and has **Rent & bills**. More › Money starts with **Add a Card** (hidden with the `cards` flag) and **Rent & bills**. |
| FR-BILL-01 | **Rent & bills** the person pays: type (Rent, Electricity, Water, Gas, Internet, Phone, Others), name\*, details (required for Others), amount\*, frequency (monthly, every 2 months, quarterly, yearly) and first due date\*. Personal ones are on `/bills`; a Business project has its own on its Expenses tab. At most 50 per person and 50 per project. |
| FR-BILL-02 | **Mark paid** shows the amount, filled from last time and editable; the amount paid becomes the next one shown. It moves the bill to its next date, with Undo. Two phones can't record the same payment twice. |
| FR-BILL-03 | A personal payment is saved as a Needs spend from savings / bank (category Rent, or Bills for the rest). A project payment is saved as a fully paid expense (category Others, described by the bill's name) with a "Paid by" partner. |
| FR-BILL-04 | **Reminders** 2 days before, on the day, then every day until marked paid, at the person's reminder time: in the bell, and on the phone when notifications are on. A project's bill reminds every linked partner. A closed project reminds nobody. |
| FR-BILL-05 | Overdue bills and those due soon show in Home's Overdue and Coming up and on Due (personal only). In a closed or locked project, bills are read-only. |
| FR-BILL-06 | Bills work offline and are in the backup, restore and erase. |

---

## 4. Business rules and calculations

These rules live in `packages/core` (a copy is used by the Edge Functions in `supabase/functions/_shared/core`). Every rule below is covered by unit tests; the examples are the ones the tests use where possible.

### 4.1 Sign-in rules (AUTH)

| ID | Rule |
|---|---|
| BR-AUTH-01 | **Password strength.** Four checks: (a) 8 or more characters, (b) both upper and lower case, (c) a number, (d) a symbol. Score = number of checks met, plus 1 if 12 or more characters, capped at 4. If the password is shorter than 8 characters or is on the common list, the score is at most 1. Labels by score: 0 Too weak, 1 Weak, 2 Fair, 3 Good, 4 Strong. Minimum accepted: 3. |
| BR-AUTH-02 | **Common password list** (always rejected): password, 12345678, 123456789, qwerty123, iloveyou, admin123, welcome1, password1, 11111111, abc12345, india123, kerala123. Matching ignores case. Example: "Kerala@2026" scores 4 checks → Good (3+); "kerala123" → at most Weak. |
| BR-AUTH-03 | **Defaults at account creation.** Budget income = annual income ÷ 12, rounded (₹6,00,000 → ₹50,000). Budget preset Jars. Custom split 50/5/20/10/15. Real return 5%, withdrawal rate 4%. Retirement: age from date of birth; retirement age = the larger of 60 and current age; life expectancy = the larger of 85 and age + 1; monthly expenses ₹45,000; inflation 6%; return before retirement 10%; after 7%; step-up 10%; other savings 0; use investments on. Compare: discount rate 10%, rounding on. |
| BR-AUTH-04 | **Mobile number.** Remove spaces, a leading +91 or 91 (when 12 digits) and a leading 0, then the result must be 10 digits matching `^[6-9]\d{9}$`. "+91 98470 12345" → 9847012345. |
| BR-AUTH-05 | **Age** = full years between date of birth and today; must be 13–110. |

### 4.2 Dates and debts (DEBT)

| ID | Rule |
|---|---|
| BR-DATE-01 | All dates are the user's local calendar dates (no time-zone shifts). |
| BR-DATE-02 | **Due date in a month** = the due day, clamped to the month's last day. Due day 31 in February 2027 → 28 February 2027. |
| BR-DEBT-01 | A debt is **active** when it is not closed and its balance is more than ₹0.50. |
| BR-DEBT-02 | **Monthly interest rate** = yearly rate ÷ 1200. It is 0 for chitty, Pay Later and money lent (they do not grow). 12% → 0.01 a month. |
| BR-DEBT-03 | **Amount due this month:** Loan = the smaller of EMI and balance; Gold = monthly interest; Chitty = instalment; Card, Pay Later, Borrowed, Lent = full balance (card minimums are shown separately). |
| BR-DEBT-04 | **Due status:** if a payment was recorded in the due date's month → Paid; else if today is past the due date → Overdue; else → Upcoming. Lump-sum types (Pay Later, Borrowed, Lent, Gold at renewal) use their due date instead of a due day. |
| BR-DEBT-05 | **Applying a payment.** Loan: interest = balance × monthly rate; balance goes down by (payment − interest). Example: balance ₹1,00,000 at 12%, payment ₹8,885 → interest ₹1,000, new balance ₹92,115. Gold: same, using monthly interest. Chitty: months paid goes up by the larger of 1 and round(payment ÷ instalment), never past total; balance = (total − paid) × instalment. Others: balance − payment. |
| BR-DEBT-06 | If the balance after a payment is ₹0.50 or less, it is set to ₹0 and the debt is closed. |
| BR-DEBT-07 | Undoing a payment within 5 seconds deletes the payment and restores the balance, months paid and open/closed state as before. |

### 4.3 Loans, EMI and prepayment (LOAN)

| ID | Rule |
|---|---|
| BR-LOAN-01 | **EMI** = P × r × (1 + r)^n ÷ ((1 + r)^n − 1), where P = amount, r = monthly rate, n = months. If r = 0, EMI = P ÷ n. Example: ₹1,00,000 at 12% for 12 months → ₹8,885 (rounded). |
| BR-LOAN-02 | **Schedule (amortisation):** each month interest = balance × r, principal = EMI − interest. It runs at most 1,200 months. If EMI is not more than the first month's interest, the loan is "never" paid off. |
| BR-LOAN-03 | **Prepayment, keep EMI ("tenure"):** balance drops by the prepayment, EMI stays, months fall. **Keep months ("emi"):** balance drops, months stay, EMI is recalculated lower. Interest saved = old total interest − new total interest. |
| BR-LOAN-04 | **Public loan tool defaults:** ₹48,600 at 11% with EMI ₹1,809, extra ₹3,500 a month, one-off ₹10,000. |

### 4.4 Payoff simulation (PAY)

| ID | Rule |
|---|---|
| BR-PAY-01 | Money lent is left out. The simulation runs at most 600 months. |
| BR-PAY-02 | **Lump month** (month number when a lump debt must be paid in full): gold = months to renewal date (12 if none); Pay Later and Borrowed = months to due date (0 and 12 if none). |
| BR-PAY-03 | **Each month, in order:** (1) add interest to every balance; (2) pay each debt's minimum — loan EMI, gold monthly interest, card the larger of ₹200 and 5% of balance, chitty instalment; (3) pay lump debts in full in their lump month; (4) put the pool (extra + minimums freed by debts already closed) on debts in strategy order. |
| BR-PAY-04 | **Avalanche** order: highest rate first; if rates are equal, smaller balance first. **Snowball** order: smallest balance first. |
| BR-PAY-05 | **Base minimum** used to size the pool: card = the largest of stated minimum due, ₹200 and 5% of balance; gold = balance × rate ÷ 1200; others as BR-PAY-03. |
| BR-PAY-06 | **Debt-free month** = this month + (months taken − 1). Example: run started December 2026 and took 30 months → May 2029. |
| BR-PAY-07 | The same simulation with extra = 0 is the minimums-only baseline; "sooner" = baseline months − plan months. If either never finishes within 600 months, it is "Not at these payments". |

### 4.5 Credit cards (CARD)

| ID | Rule |
|---|---|
| BR-CARD-01 | **Usage** = balance ÷ limit. Level: up to 30% Good, up to 70% Caution, above 70% High. Example: ₹48,200 on a ₹1,50,000 limit = 32% → Caution. |
| BR-CARD-02 | **Minimum to pay** = the smaller of the bill and (the largest of the stated minimum, ₹200 and 5% of the bill). Example: bill ₹48,200, stated ₹2,000 → 5% is ₹2,410 → minimum ₹2,410. |
| BR-CARD-03 | **Interest if only the minimum is paid** (one month) = (bill − minimum) × APR ÷ 1200. Example: (₹48,200 − ₹2,410) × 42 ÷ 1200 = ₹1,603. |
| BR-CARD-04 | **Total usage** across cards = sum of balances ÷ sum of limits, with a marker at 30%. |
| BR-CARD-05 | **Bill due prompt:** take the latest statement date that is on or before yesterday. Show the prompt unless the last bill entered is on or after that date, or the card was added after that date. |
| BR-CARD-06 | **Bill prefill** = card balance before the statement + spends logged on that card since the last bill. |

### 4.6 Investments (INV)

| ID | Rule |
|---|---|
| BR-INV-01 | **Months between payments:** monthly 1, quarterly 3, half-yearly 6, yearly 12, one-time 0. |
| BR-INV-02 | **Number of payments:** one-time = 1; no tenure (ongoing) = no end; otherwise the larger of 1 and floor(tenure months ÷ months between). |
| BR-INV-03 | **Estimated value** = for each payment made, payment × (1 + yearly return)^(years since that payment). If a current value is entered, value = current value grown from today plus future payments grown. |
| BR-INV-04 | Insurance kinds (term, health, LIC, vehicle) have no growth value; ULIP grows. |
| BR-INV-05 | **Monthly outflow** = amount × payments per year ÷ 12. Example: ₹12,000 yearly premium → ₹1,000 a month. |
| BR-INV-06 | **Life cover** = sum assured of term, LIC and ULIP policies. |
| BR-INV-07 | Dues are counted only from the "track dues from" date, so past payments before using the app are not shown as overdue. |

### 4.7 Goals (GOAL)

| ID | Rule |
|---|---|
| BR-GOAL-01 | **Payments left (plain)** = ceil((target − saved) ÷ monthly amount). Example: ₹25,000 at ₹3,000 a month → 9 payments. |
| BR-GOAL-02 | **Savings account option:** every third month (month index where m mod 3 = 2) interest of balance × 3% ÷ 4 is added. |
| BR-GOAL-03 | **Monthly amount needed** by the need-by month is found by a 40-step halving search and rounded **up** to the next ₹10. Example: ₹3,00,000, starting December 2025, needed by June 2030 → ₹5,460 a month. |
| BR-GOAL-04 | Goal months always start on the 1st of the month. |

### 4.8 Retirement (RET)

| ID | Rule |
|---|---|
| BR-RET-01 | **Monthly rate from a yearly rate** = (1 + yearly)^(1/12) − 1. |
| BR-RET-02 | **Expense at retirement** = today's monthly expense × (1 + inflation)^(years to retirement). Example: ₹45,000 at 6% for 28 years ≈ ₹2,30,026 a month. |
| BR-RET-03 | **Corpus needed** = sum over each retirement month m of (expense at retirement × (1 + monthly inflation)^m) ÷ (1 + monthly post-retirement return)^m. |
| BR-RET-04 | **Current path** = other savings + (if "use my investments" is on) the value at retirement of investments marked for retirement. **Gap** = corpus − current path, not below 0. |
| BR-RET-05 | **Flat SIP** = gap × p ÷ (((1 + p)^n − 1) × (1 + p)), where p = monthly pre-retirement rate, n = months to retirement. |
| BR-RET-06 | **Step-up SIP** = the first-year monthly SIP which, growing by the step-up % every year, reaches the gap. |
| BR-RET-07 | **Run-out age** = the age at which the current path's money reaches zero when spending inflating expenses after retirement; "never" if it lasts beyond life expectancy. |

### 4.9 Compare / NPV (NPV)

| ID | Rule |
|---|---|
| BR-NPV-01 | **PV factor** for year t = 1 ÷ (1 + rate)^t, rounded to 3 decimals when the rounding toggle is on. |
| BR-NPV-02 | **NPV** = − money in + sum of (money out in year t × PV factor t). The verdict uses the NPV as shown (rounded): positive = worth it. |
| BR-NPV-03 | **IRR** is found by halving between −99% and 1000% for 80 steps; "none" if no sign change. |
| BR-NPV-04 | **Payback** = the year money in is earned back, with the part-year worked out in proportion. |
| BR-NPV-05 | Examples at 10% with rounding: "Auto" +₹4,640, "Rambutan" −₹8,000. With exact factors: +₹4,733 and −₹7,889. |

### 4.10 Budget (BUD)

| ID | Rule |
|---|---|
| BR-BUD-01 | **Presets** (Needs / Wants / Debt / Goals / Invest): Jars 50/30/0/10/10; Six jars 50/5/0/25/20; Five jars 55/5/10/15/15; India 50/5/20/10/15; Custom (must total 100). |
| BR-BUD-02 | **Housing check:** rent or home EMI up to 30% of income is fine, up to 35% caution, above that high. |
| BR-BUD-03 | **EMI check:** all EMIs up to 30% fine, up to 40% caution, above that high. |
| BR-BUD-04 | **Essentials check:** essentials up to 100% of the Needs jar fine, up to 110% caution, above that high. |
| BR-BUD-05 | **Debt jar difference** = Debt jar amount − monthly minimums excluding the home loan. |
| BR-BUD-06 | **Emergency fund target** = 3 to 6 × monthly essentials. **Months to reach 3×** = ceil(gap ÷ Goals jar amount). Example: essentials ₹25,000, saved ₹30,000 → gap to ₹75,000 is ₹45,000; Goals jar ₹5,000 → 9 months. |
| BR-BUD-07 | **Freedom number** = (income − investing) × 12 × 100 ÷ withdrawal rate. Example: (₹50,000 − ₹7,500) × 1200 ÷ 4 = ₹1,27,50,000. |

### 4.11 Spending and safe to spend (SPEND)

| ID | Rule |
|---|---|
| BR-SPEND-01 | **Salary cycle** runs from salary day (clamped to the month's last day) to the day before the next salary day. With no salary day set, the cycle is the calendar month. |
| BR-SPEND-02 | **Jar budget:** Needs and Wants from the preset; the savings side = Debt + Goals + Invest jars. |
| BR-SPEND-03 | **Safe to spend today** = floor((Needs + Wants − the larger of 0 and (monthly minimums − Debt jar) − spent on Needs and Wants this cycle − unspent fund money) ÷ days left in cycle, including today). Never below ₹0. Example: Needs + Wants ₹40,000, minimums exceed the Debt jar by ₹2,000, spent ₹18,000, unspent funds ₹4,000, 12 days left → floor(16,000 ÷ 12) = ₹1,333. |
| BR-SPEND-04 | Spends in the "Saved" category count as saving, not spending. |
| BR-SPEND-05 | A spend on a card does not change the card balance; it is added to the next bill prefill. |
| BR-SPEND-06 | **Monthly expenditure** = what was spent in a salary cycle (BR-SPEND-01) apart from the Savings jar, with unpaid rent and bills counted on their due date. Quarter, 6 months and Year show 3, 6 and 12 cycles. A cycle is named after the month it starts in, or the next month when the salary day is after the 15th. Example: salary day 25, the cycle from 25 Nov is "Dec". |
| BR-BILL-01 | **Next due date** = first due date + times paid × months between payments; a day past the month's end uses its last day. Example: first due 31 Jan, monthly, paid once → 28 Feb. Changing the date or the frequency sets times paid to 0. |
| BR-HAB-01 | **Salary-day streak** counts consecutive months with a debt payment within 3 days of salary day. |
| BR-HAB-02 | Money Date has 6 steps. |

### 4.12 Monthly report (REP)

| ID | Rule |
|---|---|
| BR-REP-01 | Income = budget income + other income that month. Spent = Needs + Wants spends. Saved = "Saved" spends + investment dues paid. Debt paid = debt payments except card payments and money lent. **Left over = Income − Spent − Saved − Debt paid** (may be negative). |

### 4.13 Split (SPLIT)

| ID | Rule |
|---|---|
| BR-SPLIT-01 | **Equal and shares:** each share is rounded to the paisa; the last member takes any remainder so shares add up exactly. ₹1,000 ÷ 3 → ₹333.33, ₹333.33, ₹333.34. |
| BR-SPLIT-02 | **Percent** must total 100. **Exact** amounts must total the expense within ₹0.50. |
| BR-SPLIT-03 | **Member balance** = paid − share + settlements sent − settlements received. All balances add to 0. |
| BR-SPLIT-04 | **Settle up:** repeatedly match the person owed the most with the person who owes the most, rounding to whole rupees. Munnar example: You −₹2,000, Rahul −₹1,800, Anu +₹5,800, Joseph −₹2,000 → three payments to Anu. |

### 4.14 Business (BIZ)

| ID | Rule |
|---|---|
| BR-BIZ-01 | All business maths is done in paise (whole numbers) to avoid rounding errors. |
| BR-BIZ-02 | **Order total** = sum of lines (qty × rate) − discount + delivery, never below ₹0. |
| BR-BIZ-03 | **Billed** = total of orders not cancelled. **Received** = all customer payments. **Pending** = billed − received, not below 0. |
| BR-BIZ-04 | **Expenses** = bills not marked personal. **Profit** = (received − GST inside it) − (expenses − GST inside them). **Projected profit** = (billed − its GST) − (expenses − GST). Without GST both are simply money in − expenses. |
| BR-BIZ-05 | **Bills paid** = amount actually paid on non-personal bills. **To pay** = expenses − bills paid. **Cash profit** = received − bills paid. |
| BR-BIZ-06 | **Shares** (the profit share shown leaves GST out; settle-up uses cash profit): Equal = cash profit ÷ partners; By % = by each share ÷ the real total of shares; Fixed fee + rest = fees first, then the rest equally or by %. Rounding uses largest-remainder so shares add exactly. |
| BR-BIZ-07 | **Partner balance** = paid for the business + share of cash profit − money collected from customers + payouts sent − payouts received. All balances add to 0; settle-up uses BR-SPLIT-04. |
| BR-BIZ-08 | **Margin** = (rate − cost) ÷ rate. 1 kg cake ₹900, cost ₹520 → 42%. 250 g ₹350, cost ₹140 → 60%. |
| BR-BIZ-09 | **Example (v1):** billed ₹35,000, received ₹30,500, pending ₹4,500, expenses ₹23,500, profit ₹7,000, projected ₹11,500 → "Riya pays Anu ₹10,900". **Example (v2, part-paid bills):** to pay ₹9,400, cash profit ₹16,400. |
| BR-BIZ-10 | **Report period:** only money dated inside the period counts. |
| BR-BIZ-11 | **Matching a person across projects** (report partner picker) uses the first available of: account id; phone (digits only, with 91 added to 10-digit numbers); email (lower case); name. |
| BR-BIZ-12 | **Invoice totals:** subtotal = sum of items; discount capped at subtotal; tax = (subtotal − discount) × tax %; total = subtotal − discount + tax + delivery; due = the larger of 0 and total − advance. |
| BR-BIZ-13 | **Document numbers:** next = highest auto number for that type and year + 1, written as 3 digits (INV-2026-001); numbers typed by hand are skipped over; a duplicate number in the same project is refused. |

### 4.15 Formatting and files (FMT)

| ID | Rule |
|---|---|
| BR-FMT-01 | **Money** is rounded to whole units and grouped by the locale: ₹12,34,567 for INR; negatives show as "−₹500". |
| BR-FMT-02 | **Short money:** INR uses Cr from ₹1,00,00,000 (2 decimals, ₹1.25 Cr), L from ₹1,00,000 (1 decimal, ₹4.5 L), K from ₹1,000. Other currencies use B / M / K. |
| BR-FMT-03 | **Durations** read like "5 yrs 4 mo". |
| BR-FMT-04 | **CSV** follows RFC 4180 with CRLF line ends. Any cell starting with =, +, −, @, a tab or a carriage return gets a leading apostrophe so spreadsheets do not run it as a formula. |
| BR-FMT-05 | **.ics calendar:** loans repeat for their remaining schedule months, chitties for months left, other debts for 24 months; investments repeat with a COUNT of payments left; each event has an alarm at 09:00 the chosen days before; event ids are stable so re-importing updates instead of duplicating. |
| BR-FMT-06 | **Billing:** while billing is switched off, every "can the user do this?" check returns yes. |

### 4.16 Events (EV)

| ID | Rule |
|---|---|
| BR-EV-01 | (BR-CAUSE-01) **Event total** = the sum of the amounts of the spends linked to it. Left = budget − total (shown as Over when negative). With no budget, or a budget of 0, there is no Left and no bar. |
| BR-EV-02 | (BR-CAUSE-02) **Counted once.** Linking a spend to an event adds nothing to any other total and removes nothing from it. Deleting an event sets its spends' event to none; no spend is deleted. |
| BR-EV-03 | (BR-CAUSE-03) **Offline keeps the event.** A spend saved offline keeps its event in the sync queue. If the event was closed or deleted before it syncs, the spend is saved **without the event** (never marked failed, so it stays in the month). Only a *new or changed* link to a closed event is refused when editing; editing other fields of a spend already in a closed event works. |
| BR-EV-04 | **Budget bar level:** good under 85% of the budget, caution from 85%, high over 100%. |

---

## 5. Data requirements

All data lives in Supabase Postgres. **Row Level Security (RLS) is on for every table.** Database changes are made only by migration files in `supabase/migrations` (35 files).

### 5.1 Access rules used below

| Rule | Meaning |
|---|---|
| Owner | Only the signed-in user whose id is on the row can read and change it. |
| Owner + admin read | As Owner, and admins may read (never write) through RLS. |
| Members | Members of the group/project can read; writes as stated. |
| Everyone read, admin write | Any signed-in user can read; only admins can change. |
| Service only | No browser access at all; only Edge Functions with the service role. |

### 5.2 Tables

| Table | What it stores | Access | Limits and notes |
|---|---|---|---|
| profiles | Name, email, phone, date of birth, annual income, language, currency, avatar path, role, disabled, must-change flag, install-prompt-seen | Owner + admin read; role/disabled changed only by admin function | Name 1–120; phone `^[6-9]\d{9}$` and unique; language en/ml; currency one of 10; avatar path must be `{user id}/avatar.jpg` |
| user_settings | Budget, retirement, NPV, reminder and habit settings (JSON) | Owner + admin read | Each JSON ≤ 32 KB; habits ≤ 8 KB |
| debts | Every debt (FR-DEBT-03 fields), closed, is_sample, last bill date | Owner + admin read | Name 1–120; lender ≤ 120; notes ≤ 1,000; rate 0–60; days 1–31 |
| debt_payments | Payments on debts (amount, date) | Owner + admin read | Deleted with the debt |
| investments | Investments and policies | Owner + admin read | Return −50…100%; provider ≤ 120 |
| investment_payments | Dues paid on investments | Owner + admin read | |
| goals | Savings goals | Owner + admin read | Months start on the 1st |
| expenses | Day-to-day spends (amount, category, date, note, card id or tab id, client id) | Owner + admin read | 0 < amount ≤ 1e9; note ≤ 120; date 2000-01-01 to tomorrow; category from the list or `fund:<id>`; card **or** tab, not both; optional event (`on delete set null`; only your own event); client id unique per user (stops offline duplicates) |
| incomes | Other income (e.g. business profit) per month | Owner | |
| spend_events | Events (22 Dec) | Owner; admin read | Name 1–60; notes ≤ 300; kind from the list; budget 0 to 1e9 or none; end date not before start; at most 50 open per user (`event_limit`); a closed event takes no new links (`event_closed`) |
| credit_tabs | Shop tabs | Owner | Shop 1–60; purpose ≤ 80; at most 30 open per user; no sample flag |
| tab_payments | Payments to shops | Owner | Note ≤ 120 |
| split_groups, split_members, split_expenses, split_expense_shares, split_settlements | Split groups and money | Members; only owner deletes group | Names 1–80; titles 1–120; invites 30/hour per inviter; realtime |
| bpt_projects | Business projects and split rule | Partners read; owner writes settings | Name ≤ 80; description ≤ 500; GST switch; closed projects refuse writes |
| bpt_partners | Partners, shares, fees, invite email/phone, linked user, last seen | Partners | Shares total 100 where used |
| bpt_products | Products | Partners | Spec ≤ 300 |
| bpt_expenses, bpt_expense_payments | Business bills (expenses) and their payments, receipt path, order, GST | Partners | Amounts < 1e10; receipt path pattern |
| bpt_orders, bpt_order_lines, bpt_payments | Orders, lines (≤ 100 per order), customer payments | Partners | Qty < 1e8; address ≤ 300; phone ≤ 20; email ≤ 120 |
| bpt_invoices | Saved invoices/receipts (frozen snapshot, number, replaced-by) | Partners read; owner deletes | Data ≤ 1.5 MB; number ≤ 40; unique per project and type |
| bpt_payouts | Settle-up payouts between partners | Partners | |
| bpt_capital | Partner capital and drawings | Partners | 0 < amount < 1e10; note ≤ 120; realtime |
| bpt_business | Business details used on documents | Partners | Data ≤ 1 MB |
| recurring_bills | Rent and utility bills: a person's or a project's | Owner or project partners | At most 50 per person and per project |
| file_trash | Receipt files waiting to be removed from storage | Service only | Emptied by `delete-account` and `send-reminders` |
| bpt_activity | Activity log | Partners | Detail ≤ 2 KB; 200 newest kept per project |
| app_notifications | Bell inbox entries (kind, text vars, link, read) | Owner | Vars ≤ 2 KB; link must start with `/` and be ≤ 200 chars; deleted after 60 days |
| push_subscriptions | Browser push endpoints and keys | Owner | Endpoint host must be FCM, Mozilla, Apple or Windows push; removed when gone |
| notifications_log | Which reminder was sent to whom for which date (stops repeats) | Service only | |
| app_config | Feature flags and the announcement | Everyone read, admin write | Announcement ≤ 240; realtime |
| admin_allowlist | Emails allowed to become admin | Service only | First admin added by SQL; never in the repo |
| admin_audit | Every admin action and every admin view of a user | Admin read; written by function | |
| login_events | Sign-in times | Admin read | |
| usage_daily | Daily screen usage counts | Admin read | Allowed screen names list includes `business` |
| rate_limits | Counters for rate limits | Service only | Rows older than 1 day purged |
| must_change_snapshots | Password-hash snapshot so the must-change flag clears only on a real change | Service only | |
| plans, subscriptions | Billing (not used) | — | Billing is off |

**Storage buckets**

| Bucket | Contents | Rules |
|---|---|---|
| avatars | Profile photos | Path `{user id}/avatar.jpg`; ≤ 300 KB; JPEG, PNG, WebP; owner writes |
| bpt-receipts | Business bill receipts | Private; ≤ 2 MB; JPEG, PNG, WebP, PDF; partners read through 5-minute signed links |

### 5.3 Data rules

| ID | Requirement |
|---|---|
| DR-01 | Admins can read personal rows for support but RLS never lets them write them; admin changes go through the audited `admin` Edge Function. |
| DR-02 | Deleting an account deletes all personal rows by cascade, after detaching shared Split and Business rows (FR-AUTH-32). |
| DR-03 | The `export_my_data` database function returns every table's rows for the user (it exists but the app does not use it — see 8.1). |
| DR-04 | Sample rows carry `is_sample = true` (not on `credit_tabs`). |
| DR-05 | Realtime is enabled for `app_config`, the split tables and the bpt tables only. |
| DR-06 | Retention: inbox 60 days; rate-limit rows 1 day; activity 200 per project; everything else until the user deletes it or their account. |
| DR-07 | The browser app keeps a cache of query results in IndexedDB for up to 7 days; changing `CACHE_VERSION` discards it. Signing out clears it. |
| DR-08 | Device-only keys (localStorage/sessionStorage): `dft.remember`, `dft.paidFrom`, `dft.tour.<uid>`, and session drafts. IndexedDB `dft-sync`: the per-user sync queue, the files of waiting changes, and receipts kept on this phone (`seen.<uid>.<path>`, removed at sign-out). |

---

## 6. Non-functional requirements

### 6.1 Security (SEC)

| ID | Requirement |
|---|---|
| NFR-SEC-01 | RLS is on for every table; tests in `supabase/tests` prove each access rule. |
| NFR-SEC-02 | The browser holds only the public anon key. The service-role key exists only inside Edge Functions (provided by Supabase automatically). |
| NFR-SEC-03 | Every admin action goes through the `admin` Edge Function, which checks the caller's admin role on every call and writes the audit log. |
| NFR-SEC-04 | Input limits in section 5 are enforced by database checks, not only in the browser. |
| NFR-SEC-05 | Rate limits: phone sign-in 30 / 10 min per IP and 10 / 10 min per number; reset lookup 10 / hour per IP, 5 / hour per number, 300 / hour total; phone-available check 30 / 10 min; Split and Business invites 30 / hour per inviter; auth emails 1 per 60 s per address. |
| NFR-SEC-06 | A Content Security Policy is set (in meta tags on GitHub Pages) limiting scripts, styles, connections and images to the app, Supabase and Turnstile. |
| NFR-SEC-07 | The app refuses to run inside a frame (stops click-jacking). |
| NFR-SEC-08 | Production builds have no source maps. |
| NFR-SEC-09 | The reminder function accepts calls only with the correct `x-cron-secret`, compared in constant time. |
| NFR-SEC-10 | Push endpoints are limited to known push services. |
| NFR-SEC-11 | CSV exports neutralise formula cells (BR-FMT-04). |
| NFR-SEC-12 | Admin promotion requires an allowlisted **and confirmed** email. |
| NFR-SEC-13 | Temporary passwords are shown once, sign the user out everywhere and force a change. |

**Where settings and secrets live (names only — never values):**

| Name | Kind | Where it is kept |
|---|---|---|
| VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_TURNSTILE_SITE_KEY, VITE_VAPID_PUBLIC_KEY, VITE_USER_APP_URL, VITE_ADMIN_APP_URL, VITE_ALLOW_DEMO | Public build settings | GitHub repository → Settings → Actions **Variables**; `.env.local` for local work (not committed) |
| USER_APP_URL, CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, ALLOW_DEMO (staging only) | Server secrets | Supabase → Edge Functions → Secrets |
| SUPABASE_SERVICE_ROLE_KEY | Server secret | Provided to Edge Functions by Supabase automatically |
| project_url, cron_secret | Database secrets for the schedule | Supabase Vault |
| SMTP login | Email sending | Supabase → Auth → SMTP settings (a dedicated Gmail account) |
| First admin email | Allowlist entry | Added by SQL into `admin_allowlist`; never in the repo |

### 6.2 Privacy (PRIV)

| ID | Requirement |
|---|---|
| NFR-PRIV-01 | Money data is visible only to its owner (and read-only to admins, audited). |
| NFR-PRIV-02 | Public tools save and send nothing. |
| NFR-PRIV-03 | The progress share image hides amounts by default. |
| NFR-PRIV-04 | Users can delete their account and all data themselves. |
| NFR-PRIV-05 | No analytics or advertising trackers. Usage counts are per screen per day, not per action. |
| NFR-PRIV-06 | Business invoices never include product costs. |

### 6.3 Performance (PERF)

| ID | Requirement |
|---|---|
| NFR-PERF-01 | The loading screen in index.html appears within about 0.5 s (was 6.9 s). |
| NFR-PERF-02 | Mark paid updates the screen within about 0.2 s by updating before the server answers (was 2.8 s). |
| NFR-PERF-03 | Network requests time out after 20 s; a "this is taking longer than usual" message shows after 12 s; elapsed time shows after 3 s. |
| NFR-PERF-04 | Fonts are self-hosted; Malayalam fonts load only when needed. |

### 6.4 Offline and PWA (PWA)

| ID | Requirement |
|---|---|
| NFR-PWA-01 | The app installs as a PWA with its own icon and opens full screen. |
| NFR-PWA-02 | The app shell and last-seen data open offline (cached data up to 7 days). |
| NFR-PWA-03 | (changed 24 Dec) Every change can be made offline and is sent later (§3.24). Only the online-only list (FR-PWA-06) needs a connection and says so. A save never waits on the network. |
| NFR-PWA-04 | A custom service worker shows push notifications and opens the right screen when one is tapped. |
| NFR-PWA-05 | A new version is picked up automatically on the next open. |

### 6.5 Accessibility (A11Y)

| ID | Requirement |
|---|---|
| NFR-A11Y-01 | Screens pass automated axe checks for WCAG 2.1 AA. |
| NFR-A11Y-02 | Touch targets are at least 44 × 44 px. |
| NFR-A11Y-03 | Form inputs use at least 16 px text (stops iPhone zoom). |
| NFR-A11Y-04 | Everything works by keyboard; sheets trap focus and close with Escape; the tour ends with Escape. |
| NFR-A11Y-05 | Colour is never the only signal (statuses also have text). |

### 6.6 Browsers and devices (DEV)

| ID | Requirement |
|---|---|
| NFR-DEV-01 | Works on current Chrome, Edge, Safari (iOS and Mac), Firefox and Samsung Internet. |
| NFR-DEV-02 | Layouts fit at 320 px, 360 px and 1280 px wide in both languages. |
| NFR-DEV-03 | End-to-end tests run on a phone size (390 × 844) and desktop (1280 × 900). |
| NFR-DEV-04 | Push on iPhone works only after the app is installed to the Home Screen (iOS 16.4+); the app says so. |

### 6.7 Language, currency and dates (LOC)

| ID | Requirement |
|---|---|
| NFR-LOC-01 | English and Malayalam, complete. |
| NFR-LOC-02 | Indian grouping (12,34,567) for INR; locale grouping for others. |
| NFR-LOC-03 | Dates are shown in the user's language; reminder times use the user's time zone (default Asia/Kolkata). |

### 6.8 Hosting and operations (OPS)

| ID | Requirement |
|---|---|
| NFR-OPS-01 | The user app and admin app are static sites on GitHub Pages, deployed by `.github/workflows/pages.yml` on every push to `main`, only after the CI checks pass. |
| NFR-OPS-02 | Backend is Supabase (free tier): Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron + pg_net, Vault. |
| NFR-OPS-03 | Auth email goes through custom SMTP (a dedicated Gmail account). |
| NFR-OPS-04 | `vercel.json` is kept so the apps can move to Vercel without code changes. |
| NFR-OPS-05 | Code is a pnpm 10 + turbo monorepo: React 18, Vite 6, TypeScript strict, react-router 7, TanStack Query 5, vite-plugin-pwa. |

### 6.9 Quality gates (CI)

| ID | Requirement |
|---|---|
| NFR-CI-01 | `ci.yml` runs on every pull request, and `pages.yml` calls it on every push to `main`: format check, lint (zero warnings allowed), type check, unit tests, build, end-to-end tests, the Pages build test, SQL (RLS) tests, and a check that generated database types match the schema. A failure blocks release: the Pages build waits for it. |
| NFR-CI-02 | Last full run (18 December 2026), all green: core 180, api 108, user 44, ui 16, i18n 7, admin 5 unit tests; user e2e 236, admin e2e 22, pages 5, link crawl 76; accessibility audit clean. |

---

## 7. The 10 screen states

Every screen must handle each of these states. Where a state cannot happen on a screen, the screen must still not break if it does.

| ID | State | What the user must see |
|---|---|---|
| SS-01 | Loading (first time) | A skeleton or spinner in the shape of the content; no blank page; after 3 s elapsed time, after 12 s a "taking longer" note. |
| SS-02 | Loaded with data | The normal screen. |
| SS-03 | Empty | A friendly line saying there is nothing yet, one clear action to add the first item, and (where useful) "Load sample data". |
| SS-04 | No results after filter/search | "Nothing matches" with a button to clear the filter (for example "Show all debts"). |
| SS-05 | Error | A plain message of what went wrong and a Retry button; typed input is kept. |
| SS-06 | Offline | A banner saying the app is offline and how many changes wait; cached data still shows; every save shows at once with "Waiting to sync"; the online-only actions are disabled with "This needs the internet." |
| SS-07 | Saving / pending | The button shows progress and cannot be pressed twice; changes show at once with "Waiting to sync" until they land; a change that can't sync shows "Couldn't sync" and waits on More › Sync. |
| SS-08 | Success / undo | A toast confirming the action, with Undo where the action can be undone (payments: 5 s). |
| SS-09 | Validation | Field-level messages next to each wrong field, the first wrong field focused, and the form not sent. |
| SS-10 | Not allowed / turned off / session expired | Feature off → back to Home; not the owner → read-only with a note; closed project → read-only; session expired → sign in again with the draft kept (FR-AUTH-33). |

---

## 8. Known gaps, open items and docs-versus-code disagreements

### 8.1 Known gaps and open items

| ID | Item | Why it matters / suggested fix |
|---|---|---|
| GAP-01 | **Backup is incomplete.** Download/Copy backup includes only debts, debt payments, investments, investment payments, goals and settings. It leaves out spends, shop tabs, tab payments, incomes, Split and Business data, and notifications. | **Fixed 21 Dec** (`20261221000100_your_data`): the backup is now the full `export_my_data` export (version 2 file). |
| GAP-02 | **Restore message over-promises.** The restore toast says spending comes back too, but spends are not in the backup. | **Fixed 21 Dec** (`20261221000100_your_data`): the message now says exactly what comes back. |
| GAP-03 | **Erase all data is incomplete.** It deletes debts, investments, goals and Split groups the user owns, but not spends, shop tabs, incomes, Business projects or notifications. | **Fixed 21 Dec** (`20261221000100_your_data`): `erase_my_data()` removes everything of the user's in one step; shared groups and projects the user owns stay view-only for the others; ones they joined, they leave. |
| GAP-04 | **`export_my_data` is unused.** The full-export database function exists but no screen calls it. | **Fixed 21 Dec** (`20261221000100_your_data`): Download / Copy backup use it. |
| GAP-05 | **Forgot password reveals whether a mobile number is registered.** | Accepted for now (rate-limited); could always show the same message. |
| GAP-06 | **Personal bills "paid in full" is not enforced.** Only form text says so. | Add a database check if it must be a rule. |
| GAP-07 | **No dedicated business bill reminder text.** Business bill reminders reuse the generic "due" text. | Add a `rem_biz_bill` text in both languages. |
| GAP-08 | **Old prototype text left in the English file:** `privacy` ("Everything stays in this browser…"), `split_disc` ("saved only on this device"), `au_first_admin`, `f_otp` ("email or SMS code"), `fp_email_d` ("Free with Supabase Auth"). Some may be unused. | Review and update or remove; they describe the old browser-only prototype. |
| GAP-09 | **No sample shop tab and no part-paid sample bill.** `credit_tabs` has no sample flag. | Add if the samples should show these features. |
| GAP-10 | **Invoices are English only.** | Malayalam invoices would need a Malayalam PDF font. |
| GAP-11 | **Supabase free tier** pauses inactive projects and has small quotas. | Watch usage; upgrade before growth. |
| GAP-12 | **Billing tables unused.** | Leave off until paid plans are decided. |
| GAP-13 | **Invite emails are not sent.** Invites link automatically on sign-up; the inviter must tell the person. | Consider sending an invite email. |
| GAP-14 | **UI/UX revamp** (section 9): built and applied on 21 Dec. Small items left for later are listed in `HANDOFF.md` §17. | Later. |

### 8.2 Disagreements between older documents and the code (code wins)

| # | Topic | Older document says | Code does (this document follows) |
|---|---|---|---|
| D-01 | Reminder schedule | HANDOFF §6: every 15 minutes | Every **30 minutes** (migration and function; supabase/README and v2 spec agree) |
| D-02 | Open shop tab limit | HANDOFF §6: 50 | **30** (database check, `MAX_OPEN_TABS`, `tab_limit` text) |
| D-03 | Help content | HANDOFF §3: 20 guides, 20 FAQ | **25 guides, 26 FAQ** |
| D-04 | Number of migrations | HANDOFF §5 and §16.13: 16 | **22** then; 35 now |
| D-05 | Paying for a spend | v2 spec: "Paid how?" segment (Cash/UPI · Card · On a shop tab) | **One "Paid from" dropdown**: Savings / bank, each card, a "Shop tabs" group |
| D-06 | Sample data | v2 spec: includes one shop tab and one part-paid bill | **No sample tab**; all sample bills paid in full |
| D-07 | Partner activity notifications | v2 spec: bill paid, payment received, expense added | Only **bill payment added** and **customer payment added** (HANDOFF matches code) |
| D-08 | Personal bills | v2 spec: must be paid in full (enforced) | **Not enforced**; form text only |
| D-09 | Business bill reminder text | Plan: `rem_biz_bill` text | **Does not exist**; generic "due" text is used |
| D-10 | Export and erase | HANDOFF: "export and erase include the new tables" | True. Fixed 21 Dec: the in-app backup is `export_my_data` and Erase all data removes everything personal (GAP-01–04) |
| D-11 | Gold loan minimum in payoff | Original spec: the stored monthly interest | Base minimum = **balance × rate ÷ 1200** |
| D-12 | Essentials check | Original spec: different levels | **100% / 110%** of the Needs jar |
| D-13 | Hosting and email | Original spec: Vercel, Resend, Mumbai region | **GitHub Pages + Gmail SMTP**; `vercel.json` kept for a later move |
| D-14 | Drawer contents | Original spec: no Business, Spending, Report, Money Date, Learn, Tools entries | Drawer as in FR-NAV-04 |
| D-15 | Business invites | Business spec: email only | **Email or mobile** (mobile links only existing accounts) |
| D-16 | Business project tabs | Business spec: 5 tabs | **7 tabs** (Products and Reports added) |
| D-17 | Offline writes | Original spec: all writes disabled offline | **Every change queues offline** (offline sync, 24 Dec; before that only spends, in an outbox); a short list stays online-only |
| D-18 | Legacy copy | Prototype said data stays in the browser | Data is in Supabase (GAP-08) |

### 8.3 Rows found on 21 Dec to differ from the code (code wins)

Writing `SRS.md` and `BFRD.md` on 21 Dec, two reviewers checked every row here against the code.
The navigation, Home, tour and "drawer" rows above are already corrected. These rows still say
something the code doesn't do; read them as the right-hand column. `SRS.md` §8.3 and `BFRD.md`
§7.0 list the same items.

| Row | This document says | The code does |
|---|---|---|
| FR-ONB-08 | The tour points at five marked elements | Stop 5 points at the More tab link |
| FR-UX-03 | Red only for late | Warnings use amber; the armed (confirm) delete button is also red |
| FR-UX-06 | Home shows only three things | Rebuilt since: safe to spend, the Money grid, one notice, Overdue, Coming up, monthly expenditure and the debt-free card (FR-HOME-01) |
| FR-REM-08 | Renewal reminders for gold loans and insurance | Gold loans only |
| BR-DEBT-04 | Gold is a lump-sum type | The lump-sum types are Pay Later, Money lent and Money borrowed |
| BR-BIZ-03 | Pending = billed − received | Worked out per order |
| BR-BIZ-13 | Invoice numbers count up | From a stored counter that skips numbers already used |
| FR-BIZ-35 | Report totals show "pending" | They show "to pay" (unpaid bills) |
| FR-CAL-02, FR-BIZ-20 | Orders show on the calendar | Only orders not yet delivered or cancelled |
| BR-RET-04 | Other savings are added as they are | They are grown at the pre-retirement return first |
| BR-AUTH-02 | "Kerala@2026" scores Good | It scores Strong (4) |
| FR-ADM-02, NFR-SEC-03 | An Edge Function named `admin` | It is `admin-user-action`; admin reads go through `admin_*` RPCs and flags are written to `app_config` |
| FR-ADM-04 | Users list filters and CSV download | Filters All / Admins / Active 7 days / Disabled / Demo; the CSV is copied to the clipboard |
| FR-DATA-05 | Restore brings everything back | **Fixed 21 Dec** (`20261221000100_your_data`): restore replaces only personal data, in one step, and never touches Split or Business. |
| FR-I18N-01 | About 2,000 text keys | 2,032 in each language (21 Dec) |
| BR-FMT-04 | The report CSV uses CRLF line ends | LF |
| DR-05 | Realtime on all shared tables | `bpt_expense_payments`, `credit_tabs` and `app_notifications` are not in realtime |
| §5.2 | (Table names were wrong; now fixed above.) | Business details are in `bpt_business`; `expenses` has no client-id column (the client picks the row id); admins can also read `credit_tabs` and `tab_payments` |
| NFR-CI-02 | Old test counts | See `HANDOFF.md` §7 "Last full run (21 Dec)" |

New gap found the same day: shop-tab purchases are counted under "Savings / bank" in the monthly
report's "by what paid" (`BFRD.md` GAP-15).

---

## 9. UI/UX revamp "F · Midnight Minimal" (built)

**Status: built on branch `redesign-f` (20–21 Dec 2026) and applied by the owner on 21 Dec.** Full detail is in `UI_UX_SPEC.md` Part B; what was built and every ruling is in `HANDOFF.md` §17. Summary:

| ID | Requirement |
|---|---|
| FR-UX-01 | Dark mode background navy **#0A1233**; light mode background **#F5F6FA**. Light or dark follows the phone's setting. |
| FR-UX-02 | One accent colour, lime **#C6F24E**, used only for the main action on a screen. |
| FR-UX-03 | Red is used only for late (overdue) payments. |
| FR-UX-04 | Font: **Urbanist** (Malayalam keeps Noto Sans Malayalam). Line icons sit in soft rounded tiles. |
| FR-UX-05 | A labelled bottom tab bar: **Home / Spend / Debts / Business / More**. Everything not on a tab is under More. (22 Dec: **Split** joined the bar between Business and More; see FR-NAV-02.) |
| FR-UX-06 | Home answers first: what can I spend today, what is due, when am I debt-free (order in FR-HOME-01). Everything else is one level down. |
| FR-UX-07 | "Add spend" is one tap away from anywhere (the + button, the Spend tab, Home's lime button). The drawn number keypad was **not** built: the existing amount field and category chips (now with icons) are used, to keep the offline queue and every test path. |
| FR-UX-08 | Money is shown with ₹ in Indian format using tabular (equal-width) digits. |
| FR-UX-09 | **Revamp rules:** no feature is removed (every FR above stays reachable); all existing tests stay green; both languages fit at 320/360/1280 px; accessibility (section 6.5) is kept. |

---

*End of document.*
