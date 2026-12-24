# Function inventory: Business, Split, Savings, More, Settings, notifications, header, auth, sync (user PWA)

Paths are relative to `apps/user/src`.

## Global: header, tabs, banners, app-wide behaviour

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| GL-01 | Switch main tabs: Home, Spend, Debts, Business (flag), Split (flag), More; other pages highlight More | Bottom bar / top tabs | — | app/Shell.tsx:74-97 |
| GL-02 | Go Home by tapping the app name/logo | Header | — | app/Shell.tsx:154-157 |
| GL-03 | Open the Add menu (+) | Header | — | app/Shell.tsx:161 |
| GL-04 | Open the help guide for the current screen (?) | Header | — | app/Shell.tsx:163 |
| GL-05 | Open the More page by tapping avatar/photo | Header | — | app/Shell.tsx:158-160 |
| GL-06 | Open notifications; badge shows unread count (9+), refreshed every minute | Header bell | — | notifications/Bell.tsx:8-22; notifications/data.ts:26-41 |
| GL-07 | See offline banner with number of changes waiting | Top of every screen | — | app/Shell.tsx:172-182 |
| GL-08 | Tap banner to open changes that could not sync | Top of every screen | — | app/Shell.tsx:183-191 |
| GL-09 | See warning that changes are held in memory only | Top of every screen | — | app/Shell.tsx:192-196 |
| GL-10 | See admin announcement, updated live | Home (top) | — | home/Home.tsx:74; auth/AuthProvider.tsx:95-120 |
| GL-11 | Feature switches (split, calendar, business, emi, prepay, invest, goals, retire, compare, budget, cards, currency) hide entries live, without reload | Everywhere | — | auth/AuthProvider.tsx:96-113; Routes.tsx:146-166 |
| GL-12 | Copy text by hand when the browser blocks copying | Sheet 'Copy it yourself' | Read-only text box | lib/copy.tsx:19-45 |
| GL-13 | Reopen a half-filled sheet and typed text after the session ends and you sign back in | Any sheet | — | debts/sheets.tsx:45-67; lib/drafts.ts:24 |
| GL-14 | Return to the same page after signing in again | Sign in | — | app/Shell.tsx:103-107; Routes.tsx:102-104 |
| GL-15 | Update the app when a new version is ready (Reload) | Toast | — | app/SwUpdates.tsx:9-20 |
| GL-16 | Works offline: app shell and fonts cached | Service worker | — | sw/sw.ts:18-43 |
| GL-17 | Receive phone push notifications and tap to open the linked screen | Phone notification | — | sw/sw.ts:45-76; sw/push.ts:9-31 |
| GL-18 | Phone time zone saved automatically for reminders | Background | — | notifications/data.ts:150-181 |
| GL-19 | See progress bar, 'still loading' and Try again / Log an expense on a slow screen | Any screen loading | — | lib/Loader.tsx:57-96,178-196 |
| GL-20 | Retry, go Home/reload, or sign in again when a screen fails to load | Any screen | — | lib/Loader.tsx:98-152 |
| GL-21 | Retry or log an expense when offline and the screen was never loaded | Any screen | — | lib/Loader.tsx:154-176 |
| GL-22 | Reload or go Home when a screen crashes | Any screen | — | lib/Loader.tsx:202-238 |
| GL-23 | Retry when the profile could not load | Profile, Password | — | lib/Loader.tsx:241-274 |

## Add menu (+)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| AM-01 | Log a spend | + menu | Opens Spend sheet | debts/DebtSheets.tsx:122-128 |
| AM-02 | Add a debt | + menu | Opens debt form | debts/DebtSheets.tsx:129-135 |
| AM-03 | Add rent or a bill | + menu | Opens bill sheet | debts/DebtSheets.tsx:136-142 |
| AM-04 | Add an investment (flag invest) | + menu | Opens type picker | debts/DebtSheets.tsx:143-151 |
| AM-05 | Add a goal (flag goals) | + menu | Opens goal form | debts/DebtSheets.tsx:152-160 |
| AM-06 | Add a shared expense: pick a group or create one (flag split) | + menu | Group picker | debts/DebtSheets.tsx:161-169; split/SplitSheets.tsx:80-105 |

## Business: home `/business`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| BH-01 | Create a new project | Top button / empty state | See BF-01 | business/BusinessPage.tsx:101-105,226-228 |
| BH-02 | Open Business reports | Link | — | business/BusinessPage.tsx:168 |
| BH-03 | See totals: active projects, your profit, owed or owe, pending from customers, bills to pay | Stat tiles | — | business/BusinessPage.tsx:180-216 |
| BH-04 | Open a project from its card (spent, received, bar, profit, to pay, you get/owe, Sample/Closed tags, sync tag, unseen-changes badge) | Project cards | — | business/BusinessPage.tsx:106-161 |
| BH-05 | See closed projects | Closed section | — | business/BusinessPage.tsx:218-223 |

## Business: project frame `/business/:id/*`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PJ-01 | Switch project tabs: Overview, Expenses, Products, Orders, Settle up, Reports, Settings | Tab bar | — | business/BusinessPage.tsx:263-271 |
| PJ-02 | Go back to the project list | Back link | — | business/BusinessPage.tsx:301 |
| PJ-03 | Quick add button (Overview: menu add expense / new order; Expenses; Orders; Products) | Floating button | — | business/BusinessPage.tsx:273-298 |
| PJ-04 | See closed/locked banner (view only) | Under header | — | business/BusinessPage.tsx:318-320 |
| PJ-05 | Opening a project marks partner changes as seen | Automatic | — | business/BusinessPage.tsx:244-250 |
| PJ-06 | See 'project not found' | Empty state | — | business/BusinessPage.tsx:252-261 |

## Business: Overview tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PO-01 | See warning when profit shares do not total 100% | Overview | — | business/BusinessPage.tsx:365-369 |
| PO-02 | Switch profit view between Received and Billed | P&L chips | Received / Billed | business/BusinessPage.tsx:374-382 |
| PO-03 | See pending amount from customers | P&L | — | business/BusinessPage.tsx:406-410 |
| PO-04 | See each partner's position and open settlement steps ('See how to settle') | Partners panel | — | business/BusinessPage.tsx:412-455 |
| PO-05 | See rent & bills due and open unpaid expenses ('See bills to pay') | Bills panel | — | business/BusinessPage.tsx:488-527 |
| PO-06 | See orders waiting for payment | List | — | business/BusinessPage.tsx:458-473 |
| PO-07 | See the biggest expense | Overview | — | business/BusinessPage.tsx:474-482 |

## Business: Expenses tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PE-01 | Add an expense | Button / empty state | See EF-01 | business/BusinessPage.tsx:538-553 |
| PE-02 | Filter expenses: All / To pay / Paid | Chips | — | business/BusinessPage.tsx:579-588 |
| PE-03 | Pay an unpaid expense | 'Pay' pill on row | See PB-01 | business/BusinessPage.tsx:617-627 |
| PE-04 | Edit an expense; see Personal tag and receipt clip | Row tap | See EF-01 | business/BusinessPage.tsx:592-633 |
| PE-05 | See totals by category and by partner | Below list | — | business/BusinessPage.tsx:636-651 |
| PE-06 | Project rent & bills list under expenses (add, edit, mark paid) | Below | See RB rows | business/BusinessPage.tsx:327-328 |

## Business: Orders tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| OR-01 | See Billed and Received totals | Tiles | — | business/BusinessPage.tsx:813-868 |
| OR-02 | Create a new order | Button | See OF-01 | business/BusinessPage.tsx:813-868 |
| OR-03 | Sort orders | Sort control | — | business/BusinessPage.tsx:817-820 |
| OR-04 | Go to Products when none exist | 'Go to Products' | — | business/BusinessPage.tsx:851-856 |
| OR-05 | See empty state | Orders | — | business/BusinessPage.tsx:864 |
| OR-06 | See status, part-paid, deliver-by date, progress and cancelled-with-money warning | Order card | — | business/BusinessPage.tsx:690-723 |
| OR-07 | Edit a recorded customer payment | Payment row | See OP-01 | business/BusinessPage.tsx:728-739 |
| OR-08 | Make a receipt for one payment | Payment row 'Receipt' | — | business/BusinessPage.tsx:740-750 |
| OR-09 | Open saved invoices/receipts | Links on card | — | business/BusinessPage.tsx:755-764 |
| OR-10 | Record a payment received | Order card | See OP-01 | business/BusinessPage.tsx:767-775 |
| OR-11 | Make an invoice | Order card | — | business/BusinessPage.tsx:776-780 |
| OR-12 | Make a receipt when fully paid | Order card | — | business/BusinessPage.tsx:781-785 |
| OR-13 | Edit the order (also change status, delete) | Order card | See OF-01 | business/BusinessPage.tsx:786-788 |
| OR-14 | Send payment reminder on WhatsApp or copy the text | 'Remind' | — | business/BusinessPage.tsx:791-808 |

## Business: Products tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PR-01 | Add a product | Button / empty state | See PF-01 | business/BusinessPage.tsx:871-930 |
| PR-02 | See cards with price, cost, margin, spec, quantity sold | Products | — | business/BusinessPage.tsx:871-930 |
| PR-03 | Edit or delete a product | Card tap | See PF-01 | business/BusinessPage.tsx:871-930 |

## Business: Settle up tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| ST-01 | Add your profit share to personal income | Income panel | — | business/BusinessPage.tsx:933-976 |
| ST-02 | Update the income amount after profit changes | Income panel | — | business/BusinessPage.tsx:933-976 |
| ST-03 | Remove the profit share from income | Income panel | — | business/BusinessPage.tsx:933-976 |
| ST-04 | See who pays whom and record that payout | Transfers 'Record this payout' | See PY-01 | business/BusinessPage.tsx:999-1018 |
| ST-05 | See notice while an offline copy is waiting | Settle | — | business/BusinessPage.tsx:993-994 |
| ST-06 | Add capital or drawing and see entries, tap to edit | Capital section | See CP-01 | business/BusinessPage.tsx:1021,1133-1166 |
| ST-07 | See payouts made and edit one | Payout list | See PY-01 | business/BusinessPage.tsx:1022-1042 |
| ST-08 | See 'How we got this' breakdown per partner | Right panel | — | business/BusinessPage.tsx:1044-1080 |

## Business: project Settings tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PS-01 | See details (dates, profit split) and Edit project | Details panel | See BF-01 | business/BusinessPage.tsx:1183-1203 |
| PS-02 | Turn GST on/off (owner) | Switch | GST switch | business/BusinessPage.tsx:1204-1216 |
| PS-03 | See partners with Owner / Joined / Invite pending / Not invited and what partners can do | Partners panel | — | business/BusinessPage.tsx:1217-1248 |
| PS-04 | Copy project (same partners, products, business details) | Actions | — | business/BusinessPage.tsx:1251-1259 |
| PS-05 | Close project (owner) | Actions | Confirm sheet with warnings | business/BusinessPage.tsx:1260-1265; business/sheets.tsx:1873-1895 |
| PS-06 | Reopen a closed project (owner) | Actions | — | business/BusinessPage.tsx:1260-1265 |
| PS-07 | Delete project by typing its name | Actions | Project name | business/BusinessPage.tsx:1087-1130,1266-1271 |
| PS-08 | See last 20 activity entries | Activity | — | business/BusinessPage.tsx:1274-1287 |

## Business sheet: project (new / edit)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| BF-01 | Create or save a project (partners without edit rights see it read-only) | Project sheet | Name*, description, start date, end date; split rule Equal / By % / Fixed fee + rest; rest shared Equal / By % | business/sheets.tsx:128-342,490 |
| BF-02 | Add a partner and invite by email or mobile; set share % or fixed fee | Partner cards | Partner name*, email/mobile (locked once joined), share %, fixed fee; live sum check | business/sheets.tsx:344-489 |
| BF-03 | Remove a partner (blocked if used in entries) | Partner card | — | business/sheets.tsx:344-476 |

## Business sheet: expense

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| EF-01 | Add or edit an expense | Expense sheet | What for*, amount*, date, supplier, for order, GST amount (GST on), category chips, describe (other), Personal switch, note | business/sheets.tsx:602-844,927 |
| EF-02 | Say how much is paid (Full / Part / Not), who paid, how, and pay-by date | Expense sheet | Paid chips, amount paid now, paid by, paid with (—/UPI/Cash/Bank/Card), pay-by date | business/sheets.tsx:869-926,497-561 |
| EF-03 | Pay more on an existing expense and see/edit its payments | 'Paid x of y' + Pay; payments list | — | business/sheets.tsx:845-864,928,566-599 |
| EF-04 | Attach a receipt photo or PDF (2 MB max) | Expense sheet | File | business/sheets.tsx:929-951 |
| EF-05 | View or remove the attached receipt | Expense sheet | — | business/sheets.tsx:952-966 |
| EF-06 | Delete an expense (two-tap) | Expense sheet | — | business/sheets.tsx:969-984 |

## Business sheet: pay bill

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PB-01 | Record a payment on a bill (full-amount shortcut) | Pay sheet | Amount*, 'Full x', who paid, date, paid with | business/sheets.tsx:992-1090 |
| PB-02 | Edit a bill payment | Payment row | Same | business/sheets.tsx:992-1110 |
| PB-03 | Delete a bill payment, with Undo | Pay sheet | — | business/sheets.tsx:1095-1106; business/data.ts:410-432 |

## Business sheet: product

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PF-01 | Save a product | Product sheet | Name*, spec, rate*, cost | business/sheets.tsx:1113-1218 |
| PF-02 | Delete a product | Product sheet | — | business/sheets.tsx:1113-1218 |

## Business sheet: order

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| OF-01 | Create or edit an order; past customer names autofill contact details | Order sheet | Customer name*, phone, email, address, order date, delivery date, notes | business/sheets.tsx:1310-1319,1367-1382 |
| OF-02 | Add/remove items from products or a custom 'Other item' | Item rows | Product, item name, qty, rate; + Add item | business/sheets.tsx:1415-1511 |
| OF-03 | Add discount and delivery charge, see total | Order sheet | Discount, delivery charge | business/sheets.tsx:1229-1571 |
| OF-04 | Set order status | Chips | To make / Ready / Delivered / Cancelled | business/sheets.tsx:1542-1548 |
| OF-05 | Delete an order | Order sheet | — | business/sheets.tsx:1561-1567 |

## Business sheet: customer payment

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| OP-01 | Record or edit money received from a customer | Payment sheet | Amount*, date, received by, paid with | business/sheets.tsx:1574-1681 |
| OP-02 | Delete a customer payment | Payment sheet | — | business/sheets.tsx:1574-1681 |

## Business sheet: payout

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PY-01 | Record or edit a payout between partners | Payout sheet | From, to, amount*, date, paid with | business/sheets.tsx:1684-1782 |
| PY-02 | Delete a payout | Payout sheet | — | business/sheets.tsx:1684-1782 |

## Business sheet: capital / drawing

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| CP-01 | Record or edit capital put in or drawn out | Capital sheet | Capital/Drawing, partner, amount*, date, paid with, note | business/sheets.tsx:1785-1870 |
| CP-02 | Delete a capital/drawing entry | Capital sheet | — | business/sheets.tsx:1785-1870 |

## Business: invoice / receipt builder `/business/:id/invoice/:orderId`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| IB-01 | Make an invoice or receipt from an order (or one payment, or a new version of a saved one) | From order card | — | business/InvoiceBuilder.tsx:46-101,268-303 |
| IB-02 | Go back; see 'order missing' state | Top | — | business/InvoiceBuilder.tsx:279-285,375-377 |
| IB-03 | Save the document (disabled when project closed) | Top | — | business/InvoiceBuilder.tsx:381-383 |
| IB-04 | Share: system share, WhatsApp, or Save PDF | Share menu | — | business/InvoiceBuilder.tsx:130-212,384 |
| IB-05 | Switch Edit / Preview on narrow screens; live preview | Chips | — | business/InvoiceBuilder.tsx:387-396,790-792 |
| IB-06 | Edit business details used on all invoices; upload/remove logo | Your business | Logo, business name, phone, email, address | business/InvoiceBuilder.tsx:399-449 |
| IB-07 | Show bank details | Switch | Account name, number, IFSC, branch | business/InvoiceBuilder.tsx:450-481 |
| IB-08 | Show UPI and QR | Switch | QR image upload, UPI ID | business/InvoiceBuilder.tsx:482-509 |
| IB-09 | Edit document details | Invoice details | Title (Invoice / Bill of supply / Receipt), date, due date, show number, number | business/InvoiceBuilder.tsx:510-553 |
| IB-10 | Edit customer | Bill to | Name, phone, email, address | business/InvoiceBuilder.tsx:554-600 |
| IB-11 | Edit, add, remove line items | Items | Name, qty, rate | business/InvoiceBuilder.tsx:601-651 |
| IB-12 | Choose what shows: tax, discount, delivery, advance & balance, signature, stamp, notes | Show on invoice | Tax %, discount, delivery, switches, signature text + image, stamp (none/unpaid/partial/paid), notes | business/InvoiceBuilder.tsx:652-788 |

## Business: saved invoice `/business/:id/doc/:docId`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| IV-01 | View a saved document; go back; see replaced/read-only/missing notes | Saved doc link | — | business/InvoiceBuilder.tsx:800-870 |
| IV-02 | Share it (after sync) | Share | — | business/InvoiceBuilder.tsx:843-845 |
| IV-03 | Make a new version | Button | — | business/InvoiceBuilder.tsx:846-848 |
| IV-04 | Delete it (owner, two-tap) | Button | — | business/InvoiceBuilder.tsx:855-866 |

## Business: reports (`/business/reports` and project Reports tab)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| RP-01 | Choose report type (cross-project: summary only) | Report select | Summary, P&L, orders, cash, receivables, payables, partners, GST (GST on), category | business/Reports.tsx:89-103; business/statementDoc.ts:19-29 |
| RP-02 | Choose period | Period select | This month, last month, quarter, year, FY, custom From/To | business/Reports.tsx:174-206 |
| RP-03 | Filter summary by partners; reset with 'Show all partners' | Partner chips | All + each person | business/Reports.tsx:208-234,332-345 |
| RP-04 | See totals and picked partners' share of profit | Tiles | — | business/Reports.tsx:241-276 |
| RP-05 | Open a project from the report list | Project list | — | business/Reports.tsx:277-321 |
| RP-06 | Share or download summary PDF | Button | — | business/Reports.tsx:324-326 |
| RP-07 | Download summary CSV | Button | — | business/Reports.tsx:327 |
| RP-08 | Pick project for a statement (global screen) | Select | Project | business/Statements.tsx:72-82 |
| RP-09 | Pick statement period | Select | This month, quarter, FY, custom | business/Statements.tsx:83-108 |
| RP-10 | Switch Accrual / Cash basis | Chips | — | business/Statements.tsx:110-120 |
| RP-11 | Read statement tables: show more rows, expand a row's details | Tables | — | business/Statements.tsx:156-225 |
| RP-12 | Share/download statement PDF | Button | — | business/Statements.tsx:303-305 |
| RP-13 | Download statement Excel (.xlsx) | Button | — | business/Statements.tsx:306 |
| RP-14 | Download statement CSV | Button | — | business/Statements.tsx:307 |

## Rent & bills: personal `/bills` and project

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| RB-01 | Open my rent & bills list (soonest due first); empty state | More → Rent & bills | — | bills/BillList.tsx:75-113; bills/data.ts:28-42 |
| RB-02 | Add rent or a bill | Button / + menu | Type (rent, electricity, water, gas, internet, phone, other), name*, amount*, frequency (monthly, 2 months, quarterly, yearly), first due date*, description | bills/BillSheet.tsx:26-143 |
| RB-03 | Link a personal bill to an event or shop tab, so payments are recorded there | Bill sheet | Link select | bills/BillSheet.tsx:144-168; bills/data.ts:98-118 |
| RB-04 | Edit a bill | Row tap | Same fields | bills/BillList.tsx:66; bills/BillSheet.tsx:170-176 |
| RB-05 | Delete a bill | Bill sheet | — | bills/BillSheet.tsx:170-176; bills/data.ts:78-91 |
| RB-06 | Mark a bill paid (amount; project: who paid), moving to next due date, with Undo | Row 'Mark paid' | Amount*, paid by (project) | bills/BillList.tsx:59-63; bills/BillSheet.tsx:183-249; bills/data.ts:92-134 |

## Split: groups list `/split`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SG-01 | Create a new group | Button / empty state | See GF-01 | split/SplitPage.tsx:84-86,145-154 |
| SG-02 | See overall balance tiles | Tiles | — | split/SplitPage.tsx:93-112 |
| SG-03 | Open a group (people, expense count, total, your balance, sync tag) | Group cards | — | split/SplitPage.tsx:113-142 |

## Split: group `/split/:id`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| GD-01 | Go back; see 'group not found' | Top | — | split/SplitPage.tsx:172-179,234-236 |
| GD-02 | Add an expense | Button | See SE-01 | split/SplitPage.tsx:241-243 |
| GD-03 | Settle up (record a payment) | Button | See SS-01 | split/SplitPage.tsx:244 |
| GD-04 | Edit the group | Edit chip | See GF-01 | split/SplitPage.tsx:258-262 |
| GD-05 | See members and pending invites; locked banner | Pills | — | split/SplitPage.tsx:248-257 |
| GD-06 | See your balance, total spent, your share | Tiles | — | split/SplitPage.tsx:264-275 |
| GD-07 | See each member's balance bar | Balances | — | split/SplitPage.tsx:277-305 |
| GD-08 | See fewest payments and record one (prefilled) | 'Record payment' | — | split/SplitPage.tsx:318-320 |
| GD-09 | Track what you owe or are owed in Debts | 'Track in Debts' | — | split/SplitPage.tsx:216-230,321-325 |
| GD-10 | Copy a balance summary to share | 'Copy summary' | — | split/SplitPage.tsx:201-215,333-337 |
| GD-11 | Open an expense to view | Activity row | — | split/SplitPage.tsx:339-421 |
| GD-12 | Edit a settlement | Activity row | See SS-01 | split/SplitPage.tsx:358-362 |

## Split sheets: pick group / group form

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| GF-01 | Choose a group for a new expense, or '+ New group' | + menu | — | split/SplitSheets.tsx:80-105 |
| GF-02 | Create or edit a group and invite members | Group sheet | Group name*, 'You' fixed, member name, email/mobile; + Add member | split/SplitSheets.tsx:107-289 |
| GF-03 | Remove a member (blocked if used; non-owner cannot remove saved ones) | × on row | — | split/SplitSheets.tsx:213-280 |
| GF-04 | Delete the group (owner, two-tap) | Group sheet | — | split/SplitSheets.tsx:290-306 |

## Split sheet: expense

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SE-01 | View expense details and each share | Expense view | — | split/SplitSheets.tsx:545-580 |
| SE-02 | Add or edit a shared expense | Expense sheet | Title*, amount*, paid by, date, category, describe (other) | split/SplitSheets.tsx:312-482 |
| SE-03 | Choose how to split and who is included | Chips + member rows | Equally / Exact / Percent / Shares; checkbox + value per member; live total check | split/SplitSheets.tsx:483-530 |
| SE-04 | Delete an expense, with Undo | Expense sheet | — | split/SplitSheets.tsx:532-539; split/data.ts:162-182 |

## Split sheet: settlement

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SS-01 | Record or edit a payment between members | Settle sheet | Who paid, to whom, amount*, date | split/SplitSheets.tsx:582-687 |
| SS-02 | Delete a settlement, with Undo | Settle sheet | — | split/SplitSheets.tsx:582-687; split/data.ts:200-212 |

## Savings: frame `/savings`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SV-01 | Switch tabs Investments / Goals / Retirement / Compare / Budget (each flagged; bar hidden if only one) | Sub-navigation | — | savings/SavingsPage.tsx:15-26,65-79 |
| SV-02 | Reopen the last used tab automatically | Entering Savings | — | savings/SavingsPage.tsx:35-56 |

## Savings: Investments tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| IN-01 | Add an investment, saving or insurance | Button / empty state | See IF-01 | savings/InvestmentsView.tsx:52-68,134-136 |
| IN-02 | See four summary tiles | Tiles | — | savings/InvestmentsView.tsx:141-170 |
| IN-03 | See dues in the next 30 days; empty note | Panel | — | savings/InvestmentsView.tsx:172-225 |
| IN-04 | Mark a due as paid, with Undo | 'Mark paid' | — | savings/InvestmentsView.tsx:207-213; savings/data.ts:88-108 |
| IN-05 | Open an item from grouped lists (Invest / Savings / Insurance) | Rows | — | savings/InvestmentsView.tsx:76-127,226-236 |

## Savings sheets: investment type / form / detail / payment

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| IF-01 | Pick the kind of investment, saving or insurance | Type sheet | Kind | savings/SavingsSheets.tsx:136-163 |
| IF-02 | Add or edit an item with live preview | Form sheet | Name*, provider, amount/premium*, frequency (monthly, quarterly, half-yearly, yearly, once), start date*, tenure years + months, expected return, cover, maturity benefit, current value, counts toward retirement, notes | savings/SavingsSheets.tsx:165-358 |
| IF-03 | Delete the item, with Undo | Form sheet | — | savings/SavingsSheets.tsx:359-365; savings/data.ts:150-156 |
| IF-04 | See progress and details | Detail sheet | — | savings/SavingsSheets.tsx:371-445 |
| IF-05 | Mark next payment paid, with Undo | Detail sheet | — | savings/SavingsSheets.tsx:446-450 |
| IF-06 | See payment history and open a payment | Detail sheet | — | savings/SavingsSheets.tsx:453-474 |
| IF-07 | Edit the item | Detail 'Edit' | — | savings/SavingsSheets.tsx:476 |
| IF-08 | Stop or resume it | Detail sheet | — | savings/SavingsSheets.tsx:477-479 |
| IF-09 | Change a payment's amount or paid date, with Undo | Payment sheet | Amount*, date (not future) | savings/SavingsSheets.tsx:489-581; savings/data.ts:162-175 |
| IF-10 | Unmark (delete) a payment, with Undo | Payment sheet | — | savings/SavingsSheets.tsx:489-581; savings/data.ts:177-190 |

## Savings: Goals tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| GO-01 | Add a goal | Button / empty state | See GS-01 | savings/GoalsView.tsx:41-57,92-94 |
| GO-02 | See totals and comparison with budget | Tiles + note | — | savings/GoalsView.tsx:99-120 |
| GO-03 | See goals timeline | Timeline | — | savings/GoalsView.tsx:121-156 |
| GO-04 | Open a goal | Goal cards | — | savings/GoalsView.tsx:157-199 |

## Savings sheets: goal form / detail

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| GS-01 | Add or edit a goal with live ready-date panel | Goal sheet | Name*, category (20), describe (other), monthly*, target*, starting month*, already saved, need by, savings-account 3% checkbox | savings/SavingsSheets.tsx:583-764 |
| GS-02 | Delete a goal, with Undo | Goal sheet | — | savings/SavingsSheets.tsx:765-771; savings/data.ts:209-213 |
| GS-03 | See goal details and late warning | Detail sheet | — | savings/SavingsSheets.tsx:777-824 |
| GS-04 | Edit the goal | Detail 'Edit' | — | savings/SavingsSheets.tsx:825 |
| GS-05 | Mark achieved or reopen, with Undo | Detail sheet | — | savings/SavingsSheets.tsx:826-828; savings/data.ts:215-218 |

## Savings: Retirement tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| RT-01 | Enter assumptions (saved automatically) | Form | Age, retire age, plan until, expenses, inflation, return before, return after, yearly step-up, other savings | savings/RetirementView.tsx:22-53,158-166 |
| RT-02 | Include tracked investments | Checkbox | Include investments | savings/RetirementView.tsx:168-180 |
| RT-03 | See result headline, chart, tiles and how long money lasts | Results | — | savings/RetirementView.tsx:82-142 |

## Savings: Compare tab (NPV)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| CM-01 | Set the discount rate by typing or quick chips (FD 7, 10, Equity 12, your loan) | Top | Rate | savings/CompareView.tsx:74-96 |
| CM-02 | Show 3-digit present-value factors | Checkbox | — | savings/CompareView.tsx:99-106 |
| CM-03 | Add an option (max 4) or load the example | Buttons | — | savings/CompareView.tsx:108-134 |
| CM-04 | Edit an option: name and upfront cost; remove it | Option panel | Name, outlay | savings/CompareView.tsx:147-177 |
| CM-05 | Enter yearly inflows; add/remove years | Option panel | Inflow per year; +Year / −Year | savings/CompareView.tsx:181-215 |
| CM-06 | See chart, PV table, NPV accept/reject, profit, IRR, payback; best option | Results | — | savings/CompareView.tsx:216-296 |
| CM-07 | Open 'How NPV works' | Collapsible | — | savings/CompareView.tsx:297-304 |

## Savings: Budget tab

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| BU-01 | Set monthly income | Income box | Income | savings/BudgetView.tsx:86-96 |
| BU-02 | Pick a budget rule (jars, six, five, India, custom) | Rule cards | — | savings/BudgetView.tsx:101-115 |
| BU-03 | See salary jars and split bar | Panels | — | savings/BudgetView.tsx:117-131 |
| BU-04 | See five buckets; set custom percentages (must total 100) | Bucket rows | % per bucket | savings/BudgetView.tsx:132-167 |
| BU-05 | Check debt load: housing EMI and essentials spend, with meters and debt budget | Debt check | Housing EMI, essentials spend | savings/BudgetView.tsx:170-233 |
| BU-06 | Use spare amount as extra payment in the debt Plan | Button | — | savings/BudgetView.tsx:234-247 |
| BU-07 | Track emergency fund against targets | Panel | Emergency savings | savings/BudgetView.tsx:250-285 |
| BU-08 | Calculate freedom number and time to reach it | Panel | Withdrawal rate chips, investments now, return | savings/BudgetView.tsx:286-352 |

## More `/more`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| MO-01 | Open profile from profile card (photo, name, email, role) | Top | — | more/MorePage.tsx:40-48 |
| MO-02 | Add a card (flag cards) | Money group | Opens debt form (card) | more/MorePage.tsx:52-59 |
| MO-03 | Open Rent & bills | Money group | — | more/MorePage.tsx:60-66 |
| MO-04 | Open Savings | Money group | — | more/MorePage.tsx:67-75 |
| MO-05 | Open Events (Spend page, events section) | Money group | — | more/MorePage.tsx:76-82 |
| MO-06 | Open Calendar (flag) | Money group | — | more/MorePage.tsx:83-91 |
| MO-07 | Open Monthly report | Money group | — | more/MorePage.tsx:92-98 |
| MO-08 | Open Money Date | Money group | — | more/MorePage.tsx:99-105 |
| MO-09 | Open Business (flag) | Money group | — | more/MorePage.tsx:106 |
| MO-10 | Open Free money tools | Tools group | — | more/MorePage.tsx:111-117 |
| MO-11 | Open EMI calculator (flag) | Tools group | — | more/MorePage.tsx:118-120 |
| MO-12 | Open Prepayment calculator (flag) | Tools group | — | more/MorePage.tsx:121-123 |
| MO-13 | Open Learn | Tools group | — | more/MorePage.tsx:124-130 |
| MO-14 | Open Reminders | Settings group | — | more/MorePage.tsx:135-141 |
| MO-15 | Switch language English / Malayalam (saved to profile) | Settings group | Toggle | more/MorePage.tsx:142-144; more/DrawerSheets.tsx:74-91 |
| MO-16 | Choose display currency (flag) | Settings group → sheet | Currency list | more/MorePage.tsx:145-152; more/DrawerSheets.tsx:36-71 |
| MO-17 | Open Your data | Settings group | — | more/MorePage.tsx:153-159 |
| MO-18 | Open Sync; row shows waiting / problem counts | Settings group | — | more/MorePage.tsx:160-176 |
| MO-19 | Open Change password | Settings group | — | more/MorePage.tsx:177 |
| MO-20 | Install the app (hidden when installed) | Settings group | — | more/MorePage.tsx:178-186 |
| MO-21 | Open Help | Help group | — | more/MorePage.tsx:191-197 |
| MO-22 | Open Admin app (admins only) | Help group | — | more/MorePage.tsx:198-200 |
| MO-23 | Sign out (warns first if changes not synced) | Bottom | — | more/MorePage.tsx:35,204-212; sync/useSignOutWarning.ts:9-19 |
| MO-24 | Delete my account (sheet then two-tap; needs internet) | Bottom | — | more/MorePage.tsx:213-215; more/DrawerSheets.tsx:94-124 |

## Profile `/profile`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PF-03 | Choose or replace profile photo | Profile | Image file | more/ProfilePage.tsx:70-83,151-167 |
| PF-04 | Remove profile photo | Profile | — | more/ProfilePage.tsx:85-89,154-158 |
| PF-05 | See role and member-since date | Profile | — | more/ProfilePage.tsx:141-149 |
| PF-06 | Edit and save profile (works offline except email) | Profile form | Name*, mobile* (+91), annual income, date of birth*, age shown | more/ProfilePage.tsx:91-245 |
| PF-07 | Change email (needs internet and confirmation) | Profile form | Email* | more/ProfilePage.tsx:123-129,180-195 |

## Change password `/password`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| CP2-01 | Change password, with show/hide and strength meter | Form (needs internet) | Current password, new password, confirm | more/PasswordPage.tsx:30-85; auth/PasswordField.tsx:11-92 |

## Your data `/data`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| DA-01 | Download a backup file | Button | — | more/DataPage.tsx:46-53,82 |
| DA-02 | Copy backup as text | Button | — | more/DataPage.tsx:54-56,83 |
| DA-03 | Restore from a backup file (online) | Button | JSON file | more/DataPage.tsx:57-67,84-94 |
| DA-04 | Load sample data (online) | Button | — | more/DataPage.tsx:96-106; lib/sample.ts:39-43 |
| DA-05 | Erase all my data (two-tap, online) | Button | — | more/DataPage.tsx:68-73,107-113 |

## Reminders `/reminders`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| RM-01 | Turn phone notifications on or off | Switch | Enable switch | more/RemindersPage.tsx:79-96,135-144 |
| RM-02 | See why notifications are blocked/unsupported; 'Check again'; add dates to calendar instead | Blocked box | — | more/RemindersPage.tsx:73-77,115-134 |
| RM-03 | See iPhone install note | Note | — | more/RemindersPage.tsx:114 |
| RM-04 | Choose days before due | Chips | Same day / 1 / 2 / 3 | more/RemindersPage.tsx:146-154 |
| RM-05 | Set reminder time | Time box | Time (30-minute steps) | more/RemindersPage.tsx:155-164 |
| RM-06 | Toggle goal deposit reminders | Switch | — | more/RemindersPage.tsx:165-172 |
| RM-07 | Toggle payday, safe-to-spend morning, and Money Date reminders | Switches | — | more/RemindersPage.tsx:173-184 |
| RM-08 | Toggle evening 'did you spend today?' and pick 7 or 8 pm | Switch + chips | — | more/RemindersPage.tsx:185-203 |
| RM-09 | Toggle month-end and business bill reminders | Switches | — | more/RemindersPage.tsx:204-214 |
| RM-10 | Choose Money Date day of month | Select | 1–28 | more/RemindersPage.tsx:218-229 |
| RM-11 | Send a test notification | Button | — | more/RemindersPage.tsx:231-242 |
| RM-12 | Export due dates to a calendar (.ics) | Second panel | — | more/RemindersPage.tsx:98-106,244-248 |

## Notifications `/notifications`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| NT-01 | Read reminders and partner activity, newest first, unread marked, with date | Bell | — | notifications/NotificationsPage.tsx:28-64; notifications/data.ts:117-140 |
| NT-02 | Tap a notification to mark it read and open its screen | List row | — | notifications/NotificationsPage.tsx:46-49 |
| NT-03 | Mark all as read | Button | — | notifications/NotificationsPage.tsx:30-36 |
| NT-04 | See empty state | Page | — | notifications/NotificationsPage.tsx:66 |
| NT-05 | Open reminder settings | Link | — | notifications/NotificationsPage.tsx:68-70 |

## Calendar `/calendar`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| CL-01 | Move to previous / next month | Header arrows | — | calendar/CalendarPage.tsx:91,99-107 |
| CL-02 | See coloured dots per day, overdue and today marks, legend | Month grid | — | calendar/CalendarPage.tsx:108-168 |
| CL-03 | Tap a day to list its debt dues, card renewals, investment dues and order deliveries with amounts / paid | Grid → day panel | — | calendar/CalendarPage.tsx:131-147,182-237 |
| CL-04 | Open the debt detail from a due | Day list | — | calendar/CalendarPage.tsx:226-230 |
| CL-05 | Open Savings from an investment due | Day list | — | calendar/CalendarPage.tsx:227-228 |
| CL-06 | Open the project's orders from a delivery | Day list | — | calendar/CalendarPage.tsx:186-195 |
| CL-07 | Add the first debt from the empty state | Empty state | — | calendar/CalendarPage.tsx:170-180 |

## Monthly report `/report`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| MR-01 | Pick one of the last 12 months | Select | Month | report/ReportPage.tsx:122-131 |
| MR-02 | See income, other income, spent, saved, debt paid, left over | Summary panel | — | report/ReportPage.tsx:164-176 |
| MR-03 | See other income sources, spend by category, by payment source, total owed now | Sections | — | report/ReportPage.tsx:177-204 |
| MR-04 | Download CSV | Button | — | report/ReportPage.tsx:96-106,134 |
| MR-05 | Print the report | Button | — | report/ReportPage.tsx:135 |
| MR-06 | Go to Spend to set income | Note button | — | report/ReportPage.tsx:153-163 |
| MR-07 | Log an expense from the empty month | Empty state | — | report/ReportPage.tsx:140-150 |

## Money Date `/money-date`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| MD-01 | Tick this month's checklist steps and see progress / done message | Checklist | 6 checkboxes | habits/MoneyDatePage.tsx:39-59 |
| MD-02 | Open the screen for each step (debts, spending, budget, investments, plan) | 'Open' links | — | habits/MoneyDatePage.tsx:16-23,53-55 |
| MD-03 | See past months' scores | Panel | — | habits/MoneyDatePage.tsx:61-74 |
| MD-04 | Go to reminder settings | Link | — | habits/MoneyDatePage.tsx:75-77 |

## EMI calculator `/emi`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| EM-01 | Calculate monthly EMI, total interest and total paid | Panel | Principal, rate, tenure in months | more/Calculators.tsx:26-87 |
| EM-02 | See year-by-year table with bars | Below | — | more/Calculators.tsx:89-124 |

## Prepayment calculator `/prepay`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| PP-01 | Choose a loan and lump sum | Panel | Loan select, amount | more/Calculators.tsx:177-196 |
| PP-02 | Choose shorter tenure or lower EMI and see months saved, interest saved, new EMI | Chips + tiles | — | more/Calculators.tsx:197-216 |
| PP-03 | Add a loan when none are usable | Empty state | — | more/Calculators.tsx:152-167 |

## Sync `/sync`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SY-01 | See every change that could not sync, with area, amount and reason; empty state | More → Sync / banner / row tag | — | sync/SyncPage.tsx:38-116 |
| SY-02 | 'Keep mine' when someone else changed or deleted it | Row button | — | sync/SyncPage.tsx:58-63 |
| SY-03 | 'Try again' on a refused change | Row button | — | sync/SyncPage.tsx:64-69 |
| SY-04 | Discard a change and what depends on it (two-tap) | Row button | — | sync/SyncPage.tsx:94-103 |
| SY-05 | See 'Waiting to sync' / 'Couldn't sync' tag on rows, linking to Sync | Lists | — | sync/SyncTag.tsx:10-27 |
| SY-06 | Changes save offline and send automatically on reconnect, on return to app, every 30s; toasts 'Synced n' / 'Couldn't sync' | Automatic | — | sync/SyncProvider.tsx:154,185,199-231 |

## Sign in `/signin`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SI-01 | Sign in with email or mobile and password | Form | Email/mobile, password (show/hide), Keep me signed in, security check | auth/SignIn.tsx:46-102 |
| SI-02 | Go to email verification automatically when the account is unverified | Sign in | — | auth/SignIn.tsx:58-62 |
| SI-03 | See notices: password changed, session ended, account disabled | Above form | — | auth/SignIn.tsx:30-44,73-74 |
| SI-04 | Go to Forgot password, free tools, Learn | Links | — | auth/SignIn.tsx:103-116 |
| SI-05 | Go to Create account (when sign-ups on) | Link | — | auth/SignIn.tsx:118-125 |
| SI-06 | Get the app (install strip) | Below links | — | auth/SignIn.tsx:117; app/Install.tsx:106-120 |
| SI-07 | Switch language on signed-out screens | Header | — | auth/AuthLayout.tsx:14-21 |

## Create account `/signup`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SU-01 | Add or remove an optional photo | Form | Image file | auth/SignUp.tsx:116-145 |
| SU-02 | Register | Form | Name*, email*, mobile* (+91), annual income, date of birth* (age shown), password* with meter, confirm*, consent*, security check | auth/SignUp.tsx:68-106,146-263 |
| SU-03 | Read Privacy Policy / Terms (new tab) | Consent links | — | auth/SignUp.tsx:239-253 |
| SU-04 | Go to Sign in; install strip | Bottom | — | auth/SignUp.tsx:265-271 |

## Verify email `/verify`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| VE-01 | Enter the 6-digit code | Form | Code | auth/VerifyEmail.tsx:46-100 |
| VE-02 | Resend code after 60 seconds | Button | — | auth/VerifyEmail.tsx:70-77,101-103 |
| VE-03 | Back to sign in | Link | — | auth/VerifyEmail.tsx:105-109 |

## Forgot password `/forgot`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| FP-01 | Ask for a reset code (shows notice when resets are off) | Step 1 | Email/mobile, security check | auth/ForgotPassword.tsx:46-70,111-133 |
| FP-02 | Set a new password with the code | Step 2 | Code, new password, confirm | auth/ForgotPassword.tsx:94-173 |
| FP-03 | Resend the code | Button | Security check | auth/ForgotPassword.tsx:86-92,174-177 |

## Set new password `/set-password` (forced)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| SP-01 | Replace a temporary password before using the app | Form | New password, confirm | auth/SetPassword.tsx:27-70 |
| SP-02 | Sign out instead (with unsynced warning) | Link | — | auth/SetPassword.tsx:71-80 |

## Onboarding: install and tour

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| ON-01 | Get offered the tour once after sign-up (start or skip) | Card | — | app/Shell.tsx:110-124; tour/TourProvider.tsx:126-141 |
| ON-02 | Walk the 6 spotlight steps (Next, Back, Skip, Esc); sample data loaded if you have none | Tour | — | tour/TourProvider.tsx:21-30,81-109,232-264 |
| ON-03 | At the end keep or clear the sample data | Last step | — | tour/TourProvider.tsx:237-255 |
| ON-04 | See the install welcome once after the tour | Sheet | — | app/Shell.tsx:119-143 |
| ON-05 | Install now, or follow platform steps (iOS, Android, Mac Safari, desktop, Firefox, in-app browser); cancel / later | Install sheet | — | app/Install.tsx:27-100 |
| ON-06 | Copy the link from an in-app browser | Install sheet | — | app/Install.tsx:84-93 |

## Free money tools `/tools/*` (also signed out)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| TL-01 | Switch tools and go to Learn | Chips | — | tools/ToolsPage.tsx:97-104 |
| TL-02 | Money rules: see salary jars, freedom number and six rules | /tools/rules | Monthly income, monthly expenses | tools/ToolsPage.tsx:153-213 |
| TL-03 | Copy the income into my budget (signed in) | Button | — | tools/ToolsPage.tsx:217-241 |
| TL-04 | Loan payoff with extra monthly and one-time prepayment | /tools/loan | Balance, rate, EMI, extra, lump sum | tools/ToolsPage.tsx:247-332 |
| TL-05 | Small expense yearly and 5-year cost | /tools/small | Amount, times, per day/week/month | tools/ToolsPage.tsx:337-369 |
| TL-06 | Salary hike split | /tools/hike | Old salary, new salary, share saved %, current saving % | tools/ToolsPage.tsx:372-411 |
| TL-07 | Prefill a tool from link parameters | URL | — | tools/ToolsPage.tsx:39-43 |
| TL-08 | Signed out: sign in, switch language, create account | Header / panel | — | tools/ToolsPage.tsx:113-147 |

## Learn `/learn/*` (also signed out)

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| LN-01 | Read Money basics (10) and Safety net (6) cards; 'Try it' opens the matching screen | Module tabs | — | learn/LearnPage.tsx:13-32,46-71,104-151 |
| LN-02 | Take the 60-second quiz | /learn/quiz | 3 options per question | learn/LearnPage.tsx:165-249 |
| LN-03 | See score and answers; try again | Result | — | learn/LearnPage.tsx:251-283 |
| LN-04 | Share score image | Button | — | learn/LearnPage.tsx:204-215 |
| LN-05 | Signed out: sign in, switch language | Header | — | learn/LearnPage.tsx:79-101 |

## Help `/help/*`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| HP-01 | Switch Getting started / Guides / FAQ | Chips | — | help/HelpPage.tsx:22-34 |
| HP-02 | Follow the getting-started step links | Start | — | help/HelpPage.tsx:47-61 |
| HP-03 | Restart the tour | 'Take the tour' | — | help/HelpPage.tsx:62-70 |
| HP-04 | Open Learn | Link | — | help/HelpPage.tsx:71-73 |
| HP-05 | Open/close a screen guide and jump to that screen | Guides | — | help/HelpPage.tsx:108-159 |
| HP-06 | Search FAQ and open answers | FAQ | Search text | help/HelpPage.tsx:162-207 |
| HP-07 | No-match: common questions, clear search, browse guides | FAQ | — | help/HelpPage.tsx:208-224 |

## Legal `/privacy`, `/terms`

| ID | Function | Where today | Form fields | code file:line |
|---|---|---|---|---|
| LG-01 | Read Privacy Policy or Terms and switch between them | Page | — | legal/LegalPage.tsx:18-39 |
| LG-02 | Signed out: go to sign in, switch language | Header | — | legal/LegalPage.tsx:41-65 |
