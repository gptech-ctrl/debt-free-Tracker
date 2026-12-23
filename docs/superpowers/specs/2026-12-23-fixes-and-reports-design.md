# Fixes and Business reports: design

23 Dec 2026. From the owner's request of the same day; the owner accepted all recommendations.

## Why
Four things get in the way today (photo upload, unpaid bills missing from the money views, the
graph's default and buttons, bills not tied to an event or tab), and partners can't get filing-ready
business statements.

## Constraints (from the request)
- Existing UI, colours, fonts, radius and spacing. No deviations.
- Light on slow connections. No double counting.

## Approaches
**Delivery.** (a) One large release. (b) Three stages, each its own plan and zip. **Chosen: b**, the
owner gets the fixes early, and each database change is small.

**Unpaid bills in totals.** (a) Write a spend row when a bill falls due. (b) Compute them in the app
from the bills, never stored. **Chosen: b**, nothing to undo, no double count: once paid, the
occurrence leaves the computed list and its spend row takes over.

**Exports (stage 2).** (a) Add a spreadsheet library. (b) Write the small XLSX file ourselves and
keep the existing PDF drawing. **Chosen: b**, no new download for the user.

## Stage 1: the four fixes
1. **Photo.** Accept `image/jpeg|png|webp`; also accept an empty or `application/octet-stream` type
   when the name ends `.jpg`, `.jpeg` or `.png` (any case). Both inputs (profile, sign-up) use
   `accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png"`. Same error banner.
2. **Unpaid bills** (personal only; project bills stay in Business).
   - Home graph: each unpaid due date counts as Needs spending on that date (rent under Rent, others
     under Bills). Once marked paid, only the spend counts, on the day paid.
   - Safe to spend: unpaid bills due from the start of **last** salary month to the end of this one
     are set aside. (Older ones are left out, so a wrong first date can't zero the figure.)
   - The evening reminder's figure uses the same rule.
   - A bill also typed by hand as a Rent spend counts twice until it is marked paid; use Mark paid.
3. **Graph.** One dropdown right of the heading: Month (default), Quarter, 6 months, Year.
4. **Link to Event / Tab (Optional)** on personal bills. Applied to the spend when the bill is marked
   paid: it adds to the event's total, or to what you owe that shop. A tab or event closed by then is
   left unlinked. Unpaid bills don't show inside the event or tab.

## Stage 2: reports from what the app already records
The existing Business → Reports page gets a **report type** dropdown; each project gets a
**Reports** entry showing the same reports with that project chosen. The current combined report
stays, as the first type, with its partner filter. The other types take one project, a date range
(This Month, Quarter, Financial Year Apr–Mar, Custom) and Cash/Accrual.

**Definitions** (personal expenses are never counted)
- **Accrual:** orders (not cancelled) by order date; expenses in full by expense date.
- **Cash:** customer money by the day received; expense payments by the day paid.
- **Gross revenue** = order lines + delivery charge. **Net** = gross − order discount. In Cash it is
  money received, with no separate discount line.
- **Direct costs** = materials, packing (greeting cards are Printing), printing, delivery.
  **Overheads** = marketing, other. **Partner split** = the project's split rule on net profit.
- **Order P&L:** order total − item costs (quantity × unit cost; an item with no cost is marked).
  Drill-down shows the items and the money received. 20 orders a page. Cash uses money received.
- **Cash flow:** customer receipts and expense payments by UPI/cash/bank/card; transfers between
  partners are left out. Always cash.
- **A/R aging:** as of today, unpaid orders by days past delivery date (order date if none):
  Current, 1–30, 31–60, 60+. **A/P:** unpaid expenses by supplier with due date; the vendor
  ledger lists each supplier's bills and payments in the period. Both ignore Cash/Accrual.
- **Exports:** A4 PDF and, on one Excel (.xlsx) file, Summary P&L, Order Breakdown and Raw
  Transaction Ledger (Date, Voucher/Invoice #, Category, Party Name, Mode, Credit/Debit, Amount,
  Tax/GST, Notes); CSV of the ledger. Files are made on the phone and handed to the share sheet.

## Stage 3: reports that need new information
- **For order** (optional) on an expense: added to that order's direct costs.
- **GST:** a per-project switch, off by default. When on, an expense takes a GST amount (inside the
  total), P&L counts that expense without its GST, cash flow still counts the full payment, and the
  GST summary shows output tax (from invoices), input tax and net payable. Order P&L gains Taxes.
- **Capital and drawings:** new entries per partner. The Partner ledger shows capital, expenses
  paid, drawings and profit share. They do **not** change Settle Up.
- **Categories:** Commission and Platform fees (overheads).
- Returns are a discount or a cancelled order; no credit notes.

The request asks for Raw Materials, Packaging, Courier, Marketing and Others in the category report:
these are the app's existing Materials, Packing, Delivery, Marketing and Other; Printing stays.


Order P&L on the Cash basis (decided at review): revenue is the money received in the period, and
direct cost is the same share of the order's cost, so an order paid over two periods is costed once.
