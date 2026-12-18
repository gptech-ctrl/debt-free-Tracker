# Business tracker — design

Date: 18 Dec 2026. Status: designs approved by the owner on 18 Dec (mockups 1–9, 3b, 8b),
with the 7 extra features approved and the PDF decided as "Share → system / WhatsApp / Save PDF".
Source documents: the uploaded *Business Partnership Tracker* PRD and delivery plan (v1.0).

## 1. Intent

People run small seasonal businesses with a friend or relative (the reference case: Christmas
plum cakes, two partners, 50/50). Today they reconcile in WhatsApp and Excel. The Business
tracker keeps one shared record of **what was spent, what was sold, what came in, the profit,
and who owes whom**, and makes the **invoice** for each customer.

Success: two partners can run the plum cake season in the app end to end — add expenses,
take orders, record part payments, send invoices on WhatsApp, and settle up with one
payment — and both see the same numbers on their own phones.

### Goals
- Projects with invited partners (like Split with friends) and a profit-share rule.
- Expenses, a product list, orders with line items, payments received (part payments).
- Profit and loss on money received, with a "billed" view; partner balances; fewest payouts.
- Invoice and receipt builder with saved business details, bank details, UPI QR, signature;
  a real PDF file shared through the phone's share sheet, WhatsApp, or saved.
- The 7 approved extras: saved customers, order status + delivery date in Calendar,
  WhatsApp payment reminder, payment receipt, copy project, partner notifications (in app),
  close project.
- "Add my profit to my income" so the monthly report counts it.

### Non-goals (this release)
- GST-registered tax invoices (CGST/SGST split, HSN codes, e-invoicing). A simple tax %
  row is offered; it is not a GST compliance tool.
- Stock/inventory counts, quotations, spreadsheet export, partner statement PDF,
  money-put-in (capital) entries, break-even count — listed as "later" ideas.
- Push notifications for partner activity (in-app only for now; see §6.7).
- Linking invites by mobile number (see §4.2).

### Anti-goals
- Internal costs or margins must **never** appear on an invoice or receipt.
- An old invoice must never change when prices, business details or the order change later.
- Balances must always add up to zero across partners; no "common pool" that breaks this.
- One partner must not be able to see another person's personal app data (debts, spends…);
  sharing is limited to the project.

## 2. Approaches considered

**Sharing model.** (a) Owner-only, partners as names — simplest, but the owner asked for
invites. (b) **Invites like Split (chosen)** — same proven pattern: placeholder partner rows,
linked to an account by email on insert or at sign-up, RLS by project membership.

**PDF.** (a) A PDF library with embedded fonts (jsPDF / pdf-lib / react-pdf) — selectable text,
but no Malayalam shaping and 200–600 KB of code. (b) Browser print — any language, but no file
to share. (c) **Draw the invoice on a canvas and wrap the image in a PDF (chosen)** — the
owner confirmed invoices are English-only, but the built-in PDF fonts can't draw "₹", so
embedding a font file would still be needed; drawing on a canvas avoids that, the output is a real `.pdf` file
for the share sheet, and a ~80-line PDF writer replaces a library. Cost: text in the PDF is
not selectable. JPEG at 2× A4 keeps files ~150–300 KB per page.

**Invoice images (logo, QR, signature).** (a) Private storage bucket — every partner and
every old invoice would need read access to the files. (b) **Small data URLs (chosen)**:
images are resized in the browser (logo/signature ≤ 400 px, QR ≤ 600 px, PNG or WebP,
≤ 150 KB each) and kept in the project's shared business details and copied into each
invoice snapshot. Snapshots then render identically for every partner forever.
**Receipts for expenses** (photos/PDFs up to 2 MB) go in a new **private** storage bucket
`bpt-receipts`, readable by project members only, opened through short-lived signed URLs.

**Profit to income.** (a) Change the budget salary — wrong, it's recurring. (b) **A new
`incomes` table (one-off income)** shown in the monthly report as "Other income" (chosen).

## 3. What people see

Route `/business` (lazy chunk), drawer item **Business tracker** directly above
**EMI calculator**, behind a new feature flag `business` (default on, Admin → Feature
controls). Screens match the approved mockups:

1. **Home** `/business`: KPIs (active projects, my profit so far, others owe me / I owe,
   pending from customers); project cards (name, partners and split, spent vs received bar,
   profit, my balance line, "N new" dot for unseen partner activity); closed projects below;
   **New business project**. Empty state with a one-line explainer.
2. **New / edit project** sheet: name, start date (end date optional), split rule
   (Equal / By % / Fixed fee + rest), partners (name, share, invite email). The creator is the
   owner row. Shares must total 100% (2 decimals) for "By %"; for "Fixed fee + rest" each
   partner has an optional fixed fee and the rest is split equally or by % (a second choice).
3. **Project** `/business/:id` with sub-tabs (the `.subnav` pill style):
   **Overview · Expenses · Orders · Settle up · Settings (⚙)**.
   - Overview: P&L card with **Received / Billed** switch; partner rows (paid, collected,
     balance); waiting-for-payment list; top expense line.
   - Expenses: list (title, category, paid by, date, receipt clip, "Personal" tag);
     category and partner totals; add/edit sheet (title, amount, date, category chips, paid
     by, payment mode, personal switch, receipt upload).
   - Orders: Billed / Received KPIs; products (price, cost, sold, margin %); order cards
     (customer, lines, status chip, delivery date, paid bar, due amount, **Record payment**,
     **Invoice**, **Receipt** once fully paid, **Remind** on WhatsApp when something is due);
     order sheet (customer name with suggestions from earlier orders → fills phone, email,
     address; lines from products or free text; discount ₹; delivery charge; status;
     delivery date; notes); payment sheet (amount, date, received by, mode).
   - Settle up: "X pays Y ₹N" lines (fewest payments), **Record this payout**; per-partner
     working (paid for expenses + profit share − customer money collected ± payouts =
     balance); pending note; payouts history; **Add my profit to my income** (§6.6).
   - Settings: details, split rule, partners with status (Owner / Joined / Invite pending),
     what partners can do, recent activity, **Copy project**, **Close project** /
     **Reopen**, **Delete project** (owner).
4. **Invoice builder** `/business/:id/invoice/:orderId[?kind=receipt]`: phone = Edit/Preview
   tabs; desktop ≥ 900 px = form left, live A4 preview right. Sections (accordions):
   Your business (logo, name, address, phone, email — the **project's shared business
   details**, used by every partner's invoices), Bank account
   details (switch; account name, number, IFSC, bank & branch), UPI QR (switch; upload, UPI
   ID), Invoice details (title INVOICE / BILL OF SUPPLY / RECEIPT, **show invoice number**
   switch, number, date, due date), Bill to (name, address, phone, email — from the order),
   Items (from the order, editable for this invoice only), Show on invoice (tax %, discount,
   delivery, advance & balance, signature, stamp UNPAID / PARTIALLY PAID / PAID / none,
   notes). Buttons: **Save** (saves the snapshot) and **Share** → menu:
   *Share…* (system sheet, only where the browser can share files), *WhatsApp*, *Save PDF*.
   Saved invoices are listed on the order and open read-only with **Share** and
   **Make a new version**.

## 4. Data (migration `20261218000100_business_tracker.sql`)

All tables: `uuid` ids, `created_at/updated_at` with `set_updated_at`, text length checks,
amounts `numeric(14,2)` with `> 0` (or `>= 0`) and `< 1e10`, RLS on, added to the
`supabase_realtime` publication, `is_sample` where sample data creates rows.

### 4.1 Tables
- `bpt_projects(id, name 1–80, description ≤ 500, start_date, end_date, status
  'active'|'closed', split_mode 'equal'|'percent'|'fixed', rest_mode 'equal'|'percent'
  (used when fixed), currency text default 'INR', next_invoice int default 1, created_by,
  is_sample)`.
- `bpt_partners(id, project_id, user_id null=placeholder, display_name 1–80, invite_email,
  role 'owner'|'partner', share_pct numeric(5,2) 0–100, fixed_fee numeric(14,2) ≥ 0,
  joined_at, last_seen_at)`, unique(project_id, user_id).
- `bpt_products(id, project_id, name 1–80, price ≥ 0, unit_cost ≥ 0 null, sort)`.
- `bpt_expenses(id, project_id, title 1–120, amount, spent_on, category
  'materials'|'packing'|'printing'|'delivery'|'marketing'|'other', paid_by → bpt_partners
  (restrict), mode 'upi'|'cash'|'bank'|'card' null, is_personal bool, receipt_path null,
  created_by)`.
- `bpt_orders(id, project_id, customer_name 1–80, customer_phone, customer_email,
  customer_address ≤ 300, order_date, delivery_date null, status
  'to_make'|'ready'|'delivered'|'cancelled', discount ≥ 0, delivery_charge ≥ 0, notes ≤ 500,
  created_by)`.
- `bpt_order_lines(id, order_id, product_id null (set null), name 1–80, qty > 0 (numeric 10,2),
  unit_price ≥ 0, unit_cost ≥ 0 null, sort)` — price and cost copied from the product when
  added, so editing a product later does not change old orders.
- `bpt_payments(id, project_id, order_id (cascade), amount > 0, paid_on, received_by →
  bpt_partners (restrict), mode null, created_by)`.
- `bpt_payouts(id, project_id, from_partner, to_partner (restrict, from ≠ to), amount > 0,
  paid_on, mode null, created_by)`.
- `bpt_invoices(id, project_id, order_id (set null), payment_id (set null) — for a receipt
  of one payment, kind 'invoice'|'receipt', number text null ≤ 40, replaced_by uuid null,
  data jsonb ≤ 1.5 MB (the full snapshot), created_by, created_at)`;
  unique(project_id, number) where number is not null and replaced_by is null.
  Clients can insert; **no client updates** (snapshots are immutable; `replaced_by` is set
  only by the RPC below); delete = owner only.
- `bpt_activity(id, project_id (cascade), actor uuid null, kind text, detail jsonb ≤ 2 KB,
  created_at)` — written only by triggers (no client insert/update/delete).
- `bpt_business(project_id pk → bpt_projects cascade, data jsonb ≤ 1 MB, updated_by)` — the
  project's shared business details: name, address, phone, email, logo, bank fields, UPI ID,
  QR image, signature image or typed name, default notes. Any member can read and save it.
- `incomes(id, user_id, amount > 0, received_on, source 1–80, bpt_project_id null (set null),
  created_at…)`, unique(user_id, bpt_project_id) — owned by the user like `expenses`.

### 4.2 Rules (RLS, triggers, functions)
- Helpers `is_bpt_member(project)`, `is_bpt_owner(project)` (security definer, like split).
- Projects: select = member; insert = `created_by = auth.uid()` (forced by trigger); update
  and delete = owner. The creator becomes the owner partner (trigger, as in split) with share
  taken from the insert payload default 0 and then set by the client.
- Partners: select = member; insert/update/delete = **owner only** (shares and invites are
  the owner's), except that the owner row can't be deleted. Client guard (as in split):
  clients can't set `user_id`, `role`, `joined_at`, `project_id` changes. `last_seen_at`
  changes only through the RPC `bpt_mark_seen(p_project uuid)` for the caller's own row.
- Invites link **by email only** (mobile numbers aren't verified — same rule as split since
  the 14 Dec audit), rate limited per inviter (`bpt_invite:user`, 30/hour), on insert/update
  of `invite_email`, and in `handle_new_user` for new sign-ups (the function is re-created
  with the bpt step added; everything else unchanged).
- Owner hand-off when the owner's account is deleted (as in split).
- Products, expenses, orders, lines, payments, payouts, invoices: select/insert/update/delete
  = member. Lines check membership through their order.
- References must stay inside the project (trigger): `paid_by`, `received_by`, payout
  partners belong to the same project; a payment's order is in the same project.
- **Closed projects are read-only**: a trigger on every child table refuses writes when the
  project's status is `closed` (error hint `project_closed`). Only the owner can close or
  reopen (status update on `bpt_projects`).
- Activity triggers (security definer) on expenses, orders, payments, payouts, partners,
  invoices and project status record `{kind, title/amount/name}` with `actor = auth.uid()`.
  Activity is kept at most 200 rows per project (oldest trimmed by the trigger).
- Numbers: `bpt_projects.next_invoice` and `next_receipt` counters. RPC
  `bpt_save_invoice(p_project, p_order, p_payment, p_kind, p_number, p_auto, p_data,
  p_replaces)` (security invoker for RLS + definer helper for the counter): when `p_auto`,
  takes the next `INV-YYYY-NNN` / `RCPT-YYYY-NNN` (YYYY = project start year) and bumps the
  counter; a typed number is used as given and a clash raises hint `number_taken`; when
  `p_replaces` is given (a "new version"), the new row keeps that invoice's number and the
  old row gets `replaced_by`. Returns the new id and number.
- `export_my_data` gains `business` (projects the user belongs to with all rows) and
  `incomes`. Delete account: partner rows become placeholders (`on delete set null`),
  incomes cascade.
- Storage bucket `bpt-receipts` (private, 2 MB, jpeg/png/webp/pdf): object path
  `{project_id}/{uuid}.{ext}`; select/insert/delete when `is_bpt_member(folder[1]::uuid)`.
- Feature flag `business` added to the seeded `features` config (default true).

## 5. Maths (`packages/core/src/business.ts`, pure, unit-tested)

- `orderTotal(o) = Σ qty×unit_price − discount + delivery_charge` (never below 0).
- Cancelled orders don't count as billed; payments on them still count as received
  (money really came in) — the order card warns "cancelled but ₹X received".
- `billed = Σ orderTotal(non-cancelled)`, `received = Σ payments`,
  `pending = Σ max(0, orderTotal − paidOnOrder)` over non-cancelled orders.
- `expenses = Σ non-personal expense amounts`. Personal expenses show in lists and partner
  totals as "personal" but are not business costs and are not paid back.
- `profit = received − expenses` (realized); `projected = billed − expenses`.
- **Profit shares** (`profitShares(profit, partners, rule)`), all in paise, largest-remainder
  rounding so the shares add up exactly to the profit:
  - equal: profit ÷ N;
  - percent: profit × pct ÷ Σpct (Σpct is 100 when saved; dividing by the real sum keeps
    balances zero-sum if data is ever off);
  - fixed: each partner's fixed fee first, then `profit − Σfees` (may be negative) split by
    the rest rule. A loss is shared by the same rule.
- **Balance** per partner = paid (business expenses they paid) + profit share − customer
  money they collected + payouts they sent − payouts they received. Σ balances = 0.
  (Check: Σpaid + profit − received = expenses + received − expenses − received = 0.)
- **Settle up** = `simplifyDebts(balances)` (existing core helper, fewest payments).
- **Margins**: per product `(price − cost) ÷ price`; sold qty from non-cancelled order lines.
- Reference test (Christmas plum cake): expenses Anu 19,900 / Riya 3,600; orders 21,500
  (paid: Riya 18,000, Anu 3,500), 8,000 (advance 3,500 by Anu), 5,500 (paid, Anu);
  received 30,500, pending 4,500, profit 7,000, projected 11,500; Anu +10,900,
  Riya −10,900 → "Riya pays Anu ₹10,900". Plus 60/40, three partners with a 0% helper,
  fixed fee, loss, solo project, and after a payout all zero.
- **Invoice totals** (`invoiceTotals(snapshot)`): subtotal, discount, delivery, tax % on
  (subtotal − discount), total, advance (payments up to the invoice date for invoices; all
  payments for receipts), balance due; stamp suggestion UNPAID / PARTIALLY PAID / PAID.
- **Invoice layout** (`layoutInvoice(snapshot, measure)`): pure page layout in A4 points
  (595×842) given a text-measure function; returns pages of draw ops (text, rect, line,
  image). Long item lists flow onto more pages with the table header repeated; totals,
  payment block, notes and signature go after the last item (new page if they don't fit).
- **PDF writer** (`pdfFromJpegs(pages)`): builds a PDF 1.4 file with one full-page JPEG per
  page (DCTDecode XObject), correct xref offsets. Unit-tested by parsing the output
  structure.

## 6. Behaviour details

### 6.1 Partners and roles
Owner: everything. Partners: add/edit/delete expenses, products, orders, payments, payouts,
invoices; see everything in the project. Only the owner edits project details, split rule,
shares, partners and invites, closes/reopens, copies (anyone can copy into their **own** new
project, where they become the owner) and deletes. A partner used in an expense, payment or
payout can't be removed (as in split). Invited people see the project when they sign in
with that email; an existing account is linked at once. If a project has unsaved share
totals ≠ 100% the Overview shows a warning to the owner.

### 6.2 Orders and customers
Customer suggestions = distinct customers from orders in every project the user can see
(name → latest phone, email, address). Status chips: To make, Ready, Delivered, Cancelled.
Delivery dates of open orders (not delivered/cancelled) appear in **Calendar** as
"Deliver: {customer} ({project})", and on the Orders tab sorted soonest first.

### 6.3 WhatsApp
- **Remind** (order with money due and a customer phone): opens
  `https://wa.me/91{phone}?text=…` with "Hi {name}, a gentle reminder: ₹{due} is due for
  your order from {business}. UPI: {upi}. Thank you!" (UPI line only if saved). Without a
  phone: the message is shared through the share sheet or copied.
- **Share → WhatsApp** for an invoice: where the browser can share files (most phones), the
  system share sheet opens with the PDF and the message text, and the person picks
  WhatsApp. Elsewhere (desktop), the PDF is saved and a WhatsApp chat with the customer's
  number opens with the message, so they attach the saved file. The menu says which will
  happen.
- **Share…** shows only where file sharing is supported. **Save PDF** always downloads
  `{number or customer}-{date}.pdf`.

### 6.4 Invoices and receipts
Opening the builder for an order fills it from the project's business details and the order.
**Save** takes a number (if shown) through the RPC and stores the snapshot (business details,
images, bill-to, items with name/qty/price only, options, totals, kind, title, dates). The
snapshot never contains costs. Changes to the business section in the builder are saved to the project's business details
on Save (so every partner's next invoice uses them). Receipts default to title RECEIPT and stamp PAID. A
receipt is for **one payment** (Receipt on each payment row: "Received ₹3,500 with thanks",
balance still due shown) or for the **whole order** once fully paid (all payments listed). A saved invoice is read-only; "Make a
new version" opens the builder pre-filled from it.

### 6.5 Close, reopen, copy, delete
Close (owner): confirm sheet shows any pending money and unsettled balances ("You can still
close; it will be read-only"). Closed projects show a "Closed" tag, are read-only for
everyone (including late payments and payouts — reopen, record, close again), and keep the
final numbers. Reopen (owner). Copy: new project "{name} (copy)"
with the same split rule, partners (names, shares, fees, invite emails — the copier is the
owner), products and business details; no money entries. Delete (owner, confirm with the project name) removes
everything including receipts.

### 6.6 My profit as income
On Settle up: "Your profit share: ₹3,500 — **Add to my income**". Creates/updates the user's
`incomes` row for this project (amount = current realized share, date = today, source =
project name). If it exists: "Added ₹3,500 on 18 Dec · **Update to ₹X**" when it differs,
and **Remove**. Shares ≤ 0 can't be added. The monthly report adds "Other income" (sum of
incomes in that month) to Income and lists the sources.

### 6.7 Partner notifications (in app)
Every change writes an activity row. Each partner's `last_seen_at` is updated when they open
the project. Home cards and the drawer item show a dot with the count of others' activity
since then; Settings shows the latest 20 lines ("Riya added Cake boxes ₹2,400"). Realtime
refreshes the data while open (as in split). Push notifications are a later step.

### 6.8 Offline, states, help
Reading works offline from the query cache like other areas; forms are blocked offline with
the standard message. Every screen gets the 10 screen states (loading skeleton, empty, error
with retry, slow network, offline, etc.) per `docs/SCREEN_STATES.md`. A Help guide
"Business tracker" is added (feature-gated), plus 3 FAQ entries; the header ? on `/business`
opens it. Sample data ("Load sample") adds the plum cake project as a sample.

## 7. Constraints
- All rules in HANDOFF §4: maths only in `packages/core`; money via `lib/money.ts`; en+ml keys;
  new migration + SQL test + `pnpm db:types` + new RPCs in `API_FUNCTIONS`; FakeSupabase
  handlers for every API call; lint 0 warnings; CSP unchanged (no new external hosts —
  `wa.me` is a navigation, not a fetch).
- No new runtime dependency.
- Mobile first (390 px), desktop 1280 px; touch targets ≥ 40 px.
- PDF built in < 3 s for 3 pages on a mid phone; P&L updates instantly (pure functions,
  memoised).

## 8. Delivery
One branch `business-tracker`, built in this order, full checks and an independent review
before merge, then update packages:
1. Core maths + PDF writer + invoice layout (unit tests).
2. Database migration + SQL tests + types.
3. API layer + FakeSupabase.
4. Screens: home, project, tabs, sheets; drawer, flag, admin flag label.
5. Invoice builder + share; receipts; WhatsApp reminder.
6. Calendar, report income, copy/close, activity, help, samples, export.
7. e2e (phone + desktop, two partners), screen states, docs.

## 9. Calls made by the builder (owner can override)
- Invites by **email only** (phone invites don't link, for security — same as split today).
- Status is Active / Closed (the PRD's Draft/Settled/Archived collapse into these two).
- Partner notifications are **in-app** (dot + activity list); push later.
- "Add my profit to my income" is a **button** (add / update / remove), not a switch, so the
  amount is explicit when it changes.
- PDF text is an image (not selectable) so Malayalam and any script render correctly.
- Expense categories: Materials, Packing, Printing, Delivery, Marketing, Other (PRD list,
  renamed in plain words); no custom categories in this release.
- Saved customers come from past orders (no separate customer list to manage).
- Invoice numbering: a new version keeps the number and replaces the old one; receipts have
  their own RCPT- series; typed numbers are allowed and must be unique.
- Closed projects lock everything; the owner reopens to record late money.
- Saved invoices can't be edited; only the owner deletes one.
- Business details on invoices are **per project, shared by all partners** (owner's choice,
  18 Dec). Invoices are English-only (owner, 18 Dec).

Approved mockups: `docs/superpowers/specs/business-tracker-mockups/` (bpt-1…11.png and the
HTML source).
