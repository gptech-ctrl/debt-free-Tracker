# Function inventory: Home, Spend, Debts

Code paths are under `apps/user/src`.

## Common shell (on Home, Spend, Debts)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| SH-01 | Open More (avatar) | Header | — | `app/Shell.tsx:160` |
| SH-02 | Go to Home (brand) | Header | — | `app/Shell.tsx:154` |
| SH-03 | Open notifications; see unread count | Header bell | — | `app/Shell.tsx:165` |
| SH-04 | Open help guide for the current screen | Header "?" | — | `app/Shell.tsx:163` |
| SH-05 | Open the Add menu | Header "+" | — | `app/Shell.tsx:161` |
| SH-06 | Switch tab: Home, Spend, Debts, Business (flag business), Split (flag split), More | Tab bar | — | `app/Shell.tsx:73` |
| SH-07 | See offline state and number of changes waiting | Banner | — | `app/Shell.tsx:171` |
| SH-08 | Review changes that could not sync | Banner link → /sync | — | `app/Shell.tsx:184` |
| SH-09 | See that changes are kept only until the app closes | Banner | — | `app/Shell.tsx:191` |
| SH-10 | See a row is waiting to sync, or open a sync problem | Rows | — | `sync/SyncTag.tsx:10` |
| SH-11 | Return to the last page, open sheet and typed values after signing in again | Any sheet | — | `debts/sheets.tsx:53` |
| SH-12 | Retry a failed load, go Home or reload, sign in again | Load error | — | `lib/Loader.tsx:111` |
| SH-13 | Retry or log an expense when a screen was never saved offline | Offline screen | — | `lib/Loader.tsx:154` |
| SH-14 | Retry or log an expense while a load is slow (12 s); see progress after 3 s | Loading screen | — | `lib/Loader.tsx:178` |
| SH-15 | Reload the app or go Home when a screen crashes | Crash screen | — | `lib/Loader.tsx:219` |

## Add menu (header "+")

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| AM-01 | Add an expense | Add menu sheet | — | `debts/DebtSheets.tsx:127` |
| AM-02 | Add a debt or loan | Add menu sheet | — | `debts/DebtSheets.tsx:134` |
| AM-03 | Add rent or a bill | Add menu sheet | — | `debts/DebtSheets.tsx:141` |
| AM-04 | Add an investment or insurance (flag invest) | Add menu sheet | — | `debts/DebtSheets.tsx:149` |
| AM-05 | Add a savings goal (flag goals) | Add menu sheet | — | `debts/DebtSheets.tsx:158` |
| AM-06 | Add a shared expense: pick a group (flag split) | Add menu sheet | — | `debts/DebtSheets.tsx:167` |

## Home: /

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| HM-01 | See greeting by time of day with first name (with debts) | Home | — | `home/Home.tsx:130` |
| HM-02 | Read the admin announcement | Home | — | `home/Home.tsx:74` |
| HM-03 | Clear sample data (online only) | Home sample note | — | `home/Home.tsx:139` |
| HM-04 | Salary-day banner: go to Debts to mark paid | Home banner | — | `habits/Banners.tsx:29` |
| HM-05 | Money Date banner: start Money Date | Home banner | — | `habits/Banners.tsx:37` |
| HM-06 | Evening banner: add today's spend | Home banner | — | `habits/Banners.tsx:77` |
| HM-07 | Evening banner: say "Nothing today" | Home banner | — | `habits/Banners.tsx:78` |
| HM-08 | See safe to spend today, amount left, days to salary, amount held for bills (income > 0) | Home card | — | `spend/SpendPage.tsx:48` |
| HM-09 | Go to Spend from "Add an expense" | Home card | — | `spend/SpendPage.tsx:67` |
| HM-10 | Switch spending period: Month, Quarter, 6 months, Year | Home Monthly expenditure | Period (select) | `home/MonthlySpend.tsx:48` |
| HM-11 | See month total, average a day, biggest day, per-day bars, category bars | Home Monthly expenditure (Month) | — | `home/MonthlySpend.tsx:90` |
| HM-12 | See spending by salary month (3, 6 or 12 bars) | Home Monthly expenditure (other periods) | — | `home/MonthlySpend.tsx:70` |
| HM-13 | Enter a card bill when a statement is out | Home Due now / card prompt | see Card bill sheet | `home/CardBills.tsx:26` |
| HM-14 | See open shop tabs with money due (top 3, count) | Home Open shop tabs | — | `spend/Tabs.tsx:83` |
| HM-15 | Open a shop tab from Home | Home Open shop tabs | — | `spend/Tabs.tsx:102` |
| HM-16 | See all tabs | Home Open shop tabs | — | `spend/Tabs.tsx:112` |
| HM-17 | See personal rent and bills overdue or due this month | Home Due now | — | `home/Home.tsx:75` |
| HM-18 | Mark a rent/bill paid from Home | Home Due now row | see Pay bill sheet | `bills/BillList.tsx:60` |
| HM-19 | Edit a rent/bill from Home (row tap) | Home Due now row | see Rent/bill form | `bills/BillList.tsx:66` |
| HM-20 | See this month's debts: overdue, upcoming, paid; "Nothing else is due" | Home Due now | — | `home/Home.tsx:161` |
| HM-21 | Mark a debt paid in one tap (records full due amount), with Undo | Home Due now row | — | `home/Home.tsx:191` |
| HM-22 | Open debt detail (row tap) | Home Due now row | — | `home/Home.tsx:199` |
| HM-23 | See investment/premium dues for the next 15 days (flag invest) | Home Due now | — | `home/Home.tsx:120` |
| HM-24 | Mark an investment due paid, with Undo | Home Due now row | — | `home/Home.tsx:231` |
| HM-25 | See debt-free month, time left, plan and time saved, % paid off; open Debts | Home debt-free card | — | `home/Home.tsx:243` |
| HM-26 | Empty state: add first debt | Home (no debts) | — | `home/Home.tsx:99` |
| HM-27 | Empty state: load sample data (online only) | Home (no debts) | — | `home/Home.tsx:102` |
| HM-28 | Money tools tile: Spending | Home (no debts) Money tools | — | `home/QuickTools.tsx:13` |
| HM-29 | Money tools tile: Monthly report | Home (no debts) Money tools | — | `home/QuickTools.tsx:14` |
| HM-30 | Money tools tile: Money rules | Home (no debts) Money tools | — | `home/QuickTools.tsx:15` |
| HM-31 | Money tools tile: Loan payoff | Home (no debts) Money tools | — | `home/QuickTools.tsx:16` |
| HM-32 | Money tools tile: Small expenses | Home (no debts) Money tools | — | `home/QuickTools.tsx:17` |
| HM-33 | Money tools tile: Salary hike | Home (no debts) Money tools | — | `home/QuickTools.tsx:18` |
| HM-34 | Money tools tile: EMI calculator (flag emi) | Home (no debts) Money tools | — | `home/QuickTools.tsx:19` |
| HM-35 | Money tools tile: Prepayment calculator (flag prepay) | Home (no debts) Money tools | — | `home/QuickTools.tsx:20` |
| HM-36 | Money tools tile: Money Date | Home (no debts) Money tools | — | `home/QuickTools.tsx:21` |
| HM-37 | Money tools tile: Learn | Home (no debts) Money tools | — | `home/QuickTools.tsx:22` |

## Spend: /spend

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| SP-01 | No income set: go to add income (→ Budget) | Spend empty state | — | `spend/SpendPage.tsx:132` |
| SP-02 | Open Add expense directly from a ?add=today link | Spend | — | `spend/SpendPage.tsx:107` |
| SP-03 | Jump to Shop tabs / Events from a link (?show=tabs, #tabs, #events) | Spend | — | `spend/SpendPage.tsx:116` |
| SP-04 | See safe to spend today | Spend | — | `spend/SpendPage.tsx:169` |
| SP-05 | Jump to Shop tabs (pill) | Spend pills | — | `spend/SpendPage.tsx:171` |
| SP-06 | Jump to Events (pill) | Spend pills | — | `spend/SpendPage.tsx:172` |
| SP-07 | Add an expense in a sheet (pill) | Spend pills | Expense form | `spend/SpendPage.tsx:173` |
| SP-08 | Add an expense inline on the page (typed values are kept) | Spend "Add an expense" panel | Expense form | `spend/SpendPage.tsx:180` |
| SP-09 | Add an expense (floating +) | Spend | Expense form | `spend/SpendPage.tsx:359` |
| SP-10 | See this month's jars: Needs, Wants, Savings spent of budget; EMI/card minimums note | Spend jars | — | `spend/SpendPage.tsx:186` |
| SP-11 | See each fund: spent of monthly, amount left | Spend Funds | — | `spend/SpendPage.tsx:219` |
| SP-12 | Add a fund (hidden at 12; typed values kept) | Spend Funds inline form | Fund name*, Each month (₹)*, Jar (Needs/Wants) | `spend/SpendPage.tsx:366` |
| SP-13 | Edit a fund (tap row) | Spend Edit fund sheet | Fund name*, Each month (₹)*, Jar | `spend/FundSheet.tsx:72` |
| SP-14 | Delete a fund (two taps) | Spend Edit fund sheet | — | `spend/FundSheet.tsx:109` |
| SP-15 | Shop tabs: see open tabs (due / shop owes you, purpose, dates, bought vs paid) | Spend Shop tabs | — | `spend/Tabs.tsx:19` |
| SP-16 | Open a tab page | Spend Shop tabs card | — | `spend/Tabs.tsx:24` |
| SP-17 | Show closed tabs | Spend Shop tabs | — | `spend/Tabs.tsx:66` |
| SP-18 | Open a new shop tab (max 30) | Spend Shop tabs "+ Open a tab" | see Shop tab form | `spend/Tabs.tsx:74` |
| SP-19 | Events: see open events with spent, dates, count, budget bar, left/over | Spend Events | — | `spend/Events.tsx:13` |
| SP-20 | Open an event page | Spend Events card | — | `spend/Events.tsx:20` |
| SP-21 | Show closed events | Spend Events | — | `spend/Events.tsx:64` |
| SP-22 | Create a new event (max 50 open) | Spend Events "+ New event" | see Event form | `spend/Events.tsx:74` |
| SP-23 | Pick which salary month to view (this + 5 earlier) | Spend Where the money went | Month chips | `spend/SpendPage.tsx:258` |
| SP-24 | See range total and category bars | Spend Where the money went | — | `spend/SpendPage.tsx:154` |
| SP-25 | Expand all entries (category, note, card, date, amount) | Spend Where the money went | — | `spend/SpendPage.tsx:291` |
| SP-26 | Edit a spend (tap entry) | Spend entries | Expense form | `spend/SpendPage.tsx:295` |
| SP-27 | Delete a spend (×, one tap) with Undo | Spend entries | — | `spend/SpendPage.tsx:326` |
| SP-28 | Undo a deleted spend | Spend toast | — | `spend/data.ts:170` |
| SP-29 | Set the salary day (Not set, 1–31) | Spend Salary day | Salary comes on day (select) | `spend/SpendPage.tsx:343` |
| SP-30 | Go to Budget to change income or split | Spend Salary day | — | `spend/SpendPage.tsx:355` |

## Expense form (inline, Add expense sheet, Edit spend sheet)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| EX-01 | Enter the amount | Expense form | Amount (₹)* | `spend/SpendForm.tsx:215` |
| EX-02 | Pick what paid: savings/bank, a credit or debit card, or a shop tab (last choice remembered) | Expense form | Paid from | `spend/SpendForm.tsx:226` |
| EX-03 | Set the date (today or earlier) | Expense form | Date | `spend/SpendForm.tsx:253` |
| EX-04 | Add a note (required description for Others) | Expense form | Note / Describe it* | `spend/SpendForm.tsx:262` |
| EX-05 | Link to an open event | Expense form | Event | `spend/SpendForm.tsx:276` |
| EX-06 | Create a new event from the form and select it | Expense form | Event → "+ New event…" | `spend/SpendForm.tsx:362` |
| EX-07 | See what a tab purchase adds and the new amount owed | Expense form | — | `spend/SpendForm.tsx:304` |
| EX-08 | Save by tapping a category: Rent, Groceries, Petrol & travel, Bills, Health, Tea & snacks, Eating out, Shopping, Fun, Others, Saved | Expense form chips | Category chip | `spend/SpendForm.tsx:163` |
| EX-09 | Spend against a fund (fund chip) | Expense form chips | Fund chip | `spend/SpendForm.tsx:322` |
| EX-10 | Save an Others expense with its description ("Save expense" or Enter) | Expense form | Describe it* | `spend/SpendForm.tsx:296` |
| EX-11 | Edit a saved spend: change any field or category, save | Expense form Edit spend | Amount, Paid from, Date, Note, Event, Category | `spend/SpendForm.tsx:136` |
| EX-12 | Delete a spend from Edit (two taps), with Undo | Expense form Edit spend | — | `spend/SpendForm.tsx:354` |

## Shop tab page: /spend/tabs/:id, and tab forms

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| TB-01 | Go back to Spending | Tab page | — | `spend/TabPage.tsx:62` |
| TB-02 | See Bought, Paid, Due, shop owes you, closed tag | Tab page | — | `spend/TabPage.tsx:75` |
| TB-03 | Edit the tab | Tab page "Edit" | Shop name*, Purpose, Clear by, First purchase (₹), Bought on, Count under | `spend/TabPage.tsx:66` |
| TB-04 | Open a tab with optional first purchase | Spend → Open a shop tab sheet | Shop name*, What is it for?, Clear by, First purchase (₹), Bought on, Count it under (Needs/Wants/fund chips) | `spend/TabSheets.tsx:26` |
| TB-05 | Delete a tab (two taps); purchases stay in spending | Edit tab sheet | — | `spend/TabSheets.tsx:184` |
| TB-06 | Pay the shop, part or full, with balance preview | Pay sheet | Amount (₹)*, Date, Paid by (—/UPI/Cash/Bank/Card), Note | `spend/TabSheets.tsx:202` |
| TB-07 | Fill amount with Full or Half | Pay sheet | Full / Half buttons | `spend/TabSheets.tsx:273` |
| TB-08 | Add a purchase on this tab | Tab page "+ Purchase" | Expense form (tab preselected) | `spend/TabPage.tsx:100` |
| TB-09 | See history of purchases and payments | Tab page History | — | `spend/TabPage.tsx:109` |
| TB-10 | Edit a purchase (tap history row, open tab) | Tab page History | Expense form | `spend/TabPage.tsx:205` |
| TB-11 | Edit a payment (tap history row, open tab) | Tab page History | Amount, Date, Paid by, Note | `spend/TabPage.tsx:197` |
| TB-12 | Delete a payment (two taps) | Edit payment sheet | — | `spend/TabSheets.tsx:318` |
| TB-13 | Close the tab | Tab page | — | `spend/TabPage.tsx:178` |
| TB-14 | Confirm "Close anyway" when balance is not zero | Tab page warning | — | `spend/TabPage.tsx:169` |
| TB-15 | Reopen a closed tab | Tab page | — | `spend/TabPage.tsx:162` |
| TB-16 | Tab not found: back to Spending | Tab page | — | `spend/TabPage.tsx:38` |

## Event page: /spend/events/:id, and event form

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| EV-01 | Go back to Spending | Event page | — | `spend/EventPage.tsx:163` |
| EV-02 | See type, dates, spend count, spent, budget, left/over, budget bar | Event page | — | `spend/EventPage.tsx:116` |
| EV-03 | Edit the event | Event page "Edit" | Event form | `spend/EventPage.tsx:167` |
| EV-04 | Create or edit an event | Event sheet | Name*, Budget, Starts*, Ends, Type* (Travel/Medical/Wedding/Festival/Home repair/Education/Others), Notes / Describe it* | `spend/EventSheet.tsx:23` |
| EV-05 | Delete an event (two taps); spends kept | Edit event sheet | — | `spend/EventSheet.tsx:159` |
| EV-06 | Add a spend to the event (open events) | Event page "+ Add spend" | Expense form (event preselected) | `spend/EventPage.tsx:206` |
| EV-07 | Export PDF (share or download) | Event page | — | `spend/EventPage.tsx:143` |
| EV-08 | Export CSV (share or download) | Event page | — | `spend/EventPage.tsx:137` |
| EV-09 | See totals by category and by paid-from | Event page | — | `spend/EventPage.tsx:216` |
| EV-10 | See the spend list; tap a spend to edit or delete | Event page Spends | Expense form | `spend/EventPage.tsx:244` |
| EV-11 | Close the event (one tap) | Event page | — | `spend/EventPage.tsx:277` |
| EV-12 | Reopen a closed event | Event page | — | `spend/EventPage.tsx:273` |
| EV-13 | Event not found: back to Spending | Event page | — | `spend/EventPage.tsx:86` |

## Rent & bills (recurring items): /bills, Add menu, Home

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| RB-01 | See rent and bills with next due, frequency, details, amount; empty state | /bills | — | `bills/BillList.tsx:75` |
| RB-02 | Add rent or a bill | /bills button / Add menu | Type chips (Rent/Electricity/Water/Gas/Internet/Phone/Others), Name*, Amount*, Frequency (Monthly/2 months/Quarterly/Yearly), First due date*, Details or Describe it*, Link to Event/Tab | `bills/BillSheet.tsx:26` |
| RB-03 | Edit a bill (tap row) | Edit sheet | same fields | `bills/BillList.tsx:66` |
| RB-04 | Delete a bill (two taps) | Edit sheet | — | `bills/BillSheet.tsx:173` |
| RB-05 | Mark paid: records the spend and moves to next date | Pay sheet | Amount*, Paid by (project bills only) | `bills/BillSheet.tsx:183` |
| RB-06 | Undo a bill payment | Toast | — | `bills/data.ts:123` |

## Debts → My debts: /debts

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| DB-01 | Switch sub-view: My debts, Payoff plan (flag payoff), Breakdown (flag breakdown), Cards (flag cards) | Sub-navigation | — | `debts/DebtsPage.tsx:24` |
| DB-02 | Empty state: add first debt | My debts (also plan, breakdown) | — | `debts/MyDebts.tsx:36` |
| DB-03 | Empty state: load sample data (online only) | My debts (also plan, breakdown) | — | `debts/MyDebts.tsx:39` |
| DB-04 | Sort by due date, balance or interest rate | My debts | Sort by (select) | `debts/MyDebts.tsx:95` |
| DB-05 | See total owed, still due this month, paid so far, money to collect | My debts tiles | — | `debts/PlanOverview.tsx:76` |
| DB-06 | Open Savings from "Saved and invested" tile with net worth (flag invest or goals) | My debts tile | — | `debts/PlanOverview.tsx:105` |
| DB-07 | See payoff chart: your plan against minimum payments only | My debts | — | `debts/PlanOverview.tsx:123` |
| DB-08 | Filter by type: All, Loan, Gold, Card, Chitty, Pay Later, Money lent, Money borrowed | My debts chips | Filter chips | `debts/MyDebts.tsx:107` |
| DB-09 | Reset an empty filter ("Show all debts") | My debts | — | `debts/MyDebts.tsx:116` |
| DB-10 | See debt rows (type line, card usage bar, balance, due/overdue); tap for detail | My debts | — | `debts/MyDebts.tsx:121` |
| DB-11 | See closed debts; tap for detail | My debts Closed | — | `debts/MyDebts.tsx:161` |
| DB-12 | See progress: payments made, paid so far, salary-day streak, debt-free by, months sooner | My debts Your progress | — | `habits/Progress.tsx:46` |
| DB-13 | Include amounts on the share image | My debts Your progress | Checkbox | `habits/Progress.tsx:62` |
| DB-14 | Share my progress as an image (share or download) | My debts Your progress | — | `habits/Progress.tsx:29` |
| DB-15 | See monthly summary table (name, status, amount) and paid/still due/total | My debts Monthly summary | — | `debts/PlanOverview.tsx:146` |
| DB-16 | Copy the monthly summary (copy-by-hand box if blocked) | My debts Monthly summary | — | `debts/PlanOverview.tsx:156` |

## Debt sheets (detail, add/edit, payment)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| DS-01 | See type, due status, progress, key figures, notes | Debt detail sheet | — | `debts/DebtSheets.tsx:448` |
| DS-02 | See last 12 payments with interest part | Debt detail sheet history | — | `debts/DebtSheets.tsx:509` |
| DS-03 | Record a payment / money received (hidden if closed) | Debt detail sheet | Amount (₹)*, Date* | `debts/DebtSheets.tsx:536` |
| DS-04 | Use Full bill or Minimum chips (cards) | Payment sheet | chips | `debts/DebtSheets.tsx:619` |
| DS-05 | Edit a payment (tap history), with Undo | Edit payment sheet | Amount (₹)*, Date* | `debts/DebtSheets.tsx:514` |
| DS-06 | Delete a payment (two taps), with Undo | Edit payment sheet | — | `debts/DebtSheets.tsx:651` |
| DS-07 | Edit the debt | Debt detail sheet | Debt form | `debts/DebtSheets.tsx:540` |
| DS-08 | Mark as closed / Reopen (one tap, Undo) | Debt detail sheet | — | `debts/DebtSheets.tsx:541` |
| DS-09 | Choose the kind of debt (7 types) | Add debt step 1 | type buttons | `debts/DebtSheets.tsx:268` |
| DS-10 | Add or edit: Loan | Debt form | Kind, Name*, Bank or lender, Outstanding balance*, Interest rate*, Monthly EMI, Months left, Due day*, Notes | `debts/DebtSheets.tsx:238` |
| DS-11 | Add or edit: Gold loan | Debt form | Name*, Bank or lender, Loan amount*, Rate*, Monthly interest, Due day, Renewal/closing date*, Notes | `debts/DebtSheets.tsx:238` |
| DS-12 | Add or edit: Credit card | Debt form | Card type (Credit/Debit), Name*, Issuing bank, Credit limit*, Statement date*, Due day*, Rate, Notes, Current bill, Minimum due | `debts/DebtSheets.tsx:238` |
| DS-13 | Add or edit: Debit card | Debt form | Card type, Name*, Issuing bank, Notes | `debts/DebtSheets.tsx:238` |
| DS-14 | Add or edit: Chitty / Kuri | Debt form | Kind, Name*, Monthly instalment*, Total months*, Months paid, Chitty value, Due day*, Prize already taken, Notes | `debts/DebtSheets.tsx:238` |
| DS-15 | Add or edit: Pay Later | Debt form | Kind, Name*, Amount*, Due date*, Notes | `debts/DebtSheets.tsx:238` |
| DS-16 | Add or edit: Money lent | Debt form | Person*, Amount*, Expected back by, Notes | `debts/DebtSheets.tsx:238` |
| DS-17 | Add or edit: Money borrowed | Debt form | Person*, Amount*, Rate, Return by, Notes | `debts/DebtSheets.tsx:238` |
| DS-18 | Switch card between Credit and Debit (blocked while a bill is owed) | Debt form | Card type chips | `debts/DebtSheets.tsx:397` |
| DS-19 | Describe a debt of kind Others (required) | Debt form | Describe it* | `debts/DebtSheets.tsx:344` |
| DS-20 | Delete a debt (two taps), with Undo | Debt form (edit) | — | `debts/DebtSheets.tsx:438` |
| DS-21 | After adding: "View plan", "Add current bill" or Undo from the toast | Toast | — | `debts/data.ts:116` |
| DS-22 | Undo an edit of a debt | Toast | — | `debts/data.ts:140` |

## Debts → Payoff plan: /debts/plan

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| PL-01 | Choose Avalanche or Snowball | Payoff plan | option cards | `debts/PlanView.tsx:74` |
| PL-02 | Set extra monthly payment (slider or number, auto-saved) | Payoff plan | Extra (₹): slider 0–50,000, number ≥0 | `debts/PlanView.tsx:95` |
| PL-03 | See debt-free month, time and interest saved over minimums | Payoff plan | — | `debts/PlanView.tsx:118` |
| PL-04 | See payoff chart and legend | Payoff plan | — | `debts/PlanView.tsx:137` |
| PL-05 | Compare Avalanche, Snowball, minimum only (date, total interest, "saves more") | Payoff plan | — | `debts/PlanView.tsx:157` |
| PL-06 | See payoff order with balance, rate, paid-off month | Payoff plan | — | `debts/PlanView.tsx:203` |

## Debts → Breakdown: /debts/breakdown

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| BR-01 | See debt by type (amount, %) | Breakdown | — | `debts/BreakdownView.tsx:45` |
| BR-02 | See debt by lender (top 8) | Breakdown | — | `debts/BreakdownView.tsx:61` |
| BR-03 | See monthly interest per debt, rate and total (red at ≥24%) | Breakdown | — | `debts/BreakdownView.tsx:74` |

## Debts → Cards: /debts/cards, card bill sheet

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| CD-01 | Empty state: add a card | Cards | Debt form (card) | `debts/CardsView.tsx:74` |
| CD-02 | Add a card | Cards "+ Add a Card" | Debt form (card) | `debts/CardsView.tsx:89` |
| CD-03 | See overall usage, total bill, available limit, 30% bar | Cards tiles | — | `debts/CardsView.tsx:96` |
| CD-04 | See card faces: credit bill, due, % used; debit spent this month | Cards | — | `debts/CardsView.tsx:127` |
| CD-05 | Flip a card to its actions and back | Cards | — | `debts/CardsView.tsx:142` |
| CD-06 | Pay bill (balance > 0) | Cards card back | Payment sheet | `debts/CardsView.tsx:188` |
| CD-07 | Enter bill when statement is out | Cards card back | Card bill sheet | `debts/CardsView.tsx:193` |
| CD-08 | Add current bill (never billed, zero balance) | Cards card back | Card bill sheet | `debts/CardsView.tsx:203` |
| CD-09 | Edit card (delete from the form) | Cards card back | Debt form | `debts/CardsView.tsx:207` |
| CD-10 | Card details and payment history (credit) | Cards card back | — | `debts/CardsView.tsx:211` |
| CD-11 | Save this month's card bill (prefilled from balance + logged spends) | Card bill sheet | Total bill (₹)*, Minimum due (₹) | `debts/CardBillSheet.tsx:19` |
| CD-12 | Pay now from the "Bill saved" toast | Toast | — | `debts/CardBillSheet.tsx:71` |

## Monthly report: /report (Home tools, More)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| RP-01 | Pick a month (last 12) | /report | Month (select) | `report/ReportPage.tsx:124` |
| RP-02 | Download CSV | /report | — | `report/ReportPage.tsx:134` |
| RP-03 | Print | /report | — | `report/ReportPage.tsx:135` |
| RP-04 | Empty month: log an expense | /report | — | `report/ReportPage.tsx:144` |
| RP-05 | No income: "Set income" (→ Spend) | /report | — | `report/ReportPage.tsx:156` |
| RP-06 | See income, other income, spent, saved, debt payments, left over | /report | — | `report/ReportPage.tsx:165` |
| RP-07 | See other income by source | /report | — | `report/ReportPage.tsx:179` |
| RP-08 | See spent by category | /report | — | `report/ReportPage.tsx:188` |
| RP-09 | See totals by paid-from | /report | — | `report/ReportPage.tsx:197` |
| RP-10 | See total owed today | /report | — | `report/ReportPage.tsx:204` |

## Calendar: /calendar (flag calendar; More)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| CA-01 | Move to previous / next month | /calendar | — | `calendar/CalendarPage.tsx:101` |
| CA-02 | See due dots per day, overdue days tinted, legend | /calendar | — | `calendar/CalendarPage.tsx:108` |
| CA-03 | Select a day and list what is due | /calendar | — | `calendar/CalendarPage.tsx:139` |
| CA-04 | Open a delivery order (flag business) | /calendar day list | — | `calendar/CalendarPage.tsx:194` |
| CA-05 | Open a debt detail or go to Savings for an investment | /calendar day list | — | `calendar/CalendarPage.tsx:228` |
| CA-06 | Empty state: add first debt | /calendar | — | `calendar/CalendarPage.tsx:174` |

## EMI and prepayment calculators: /emi, /prepay (Home tools, More)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| CL-01 | Work out EMI, total interest, total paid (flag emi) | /emi | Loan amount, Interest rate, Tenure (months) | `more/Calculators.tsx:26` |
| CL-02 | See year-by-year schedule | /emi | — | `more/Calculators.tsx:90` |
| CL-03 | Choose loan and prepay amount; see months and interest saved, new EMI (flag prepay) | /prepay | Loan (select), Prepay amount | `more/Calculators.tsx:131` |
| CL-04 | Choose Shorter tenure or Lower EMI | /prepay | chips | `more/Calculators.tsx:197` |
| CL-05 | No eligible loan: add a loan | /prepay | Debt form (loan) | `more/Calculators.tsx:159` |

## Money Date: /money-date (Home banner and tools, More)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| MD-01 | Tick each of 6 monthly steps; see count done | /money-date | 6 checkboxes | `habits/MoneyDatePage.tsx:44` |
| MD-02 | Open the screen for a step (Debts, Spend, Budget, Investments, Plan) | /money-date | — | `habits/MoneyDatePage.tsx:53` |
| MD-03 | See earlier months' progress | /money-date | — | `habits/MoneyDatePage.tsx:64` |
| MD-04 | Set a Money Date reminder (→ Reminders) | /money-date | — | `habits/MoneyDatePage.tsx:76` |

## Budget / salary plan and income: /savings/budget (from Spend, Money Date)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| BG-01 | Switch Savings sub-view: Investments, Goals, Retirement, Compare, Budget (each flagged) | Sub-navigation | — | `savings/SavingsPage.tsx:65` |
| BG-02 | Set monthly take-home income (default annual income ÷ 12) | Budget | Monthly take-home income (₹) | `savings/BudgetView.tsx:94` |
| BG-03 | Choose a split rule: Salary jars, 6, 5, India, Custom | Budget | option cards | `savings/BudgetView.tsx:105` |
| BG-04 | Enter custom percentages (must total 100) | Budget | 5 percentage inputs | `savings/BudgetView.tsx:140` |
| BG-05 | See salary jars and five-bucket amounts | Budget | — | `savings/BudgetView.tsx:117` |
| BG-06 | Check housing, EMIs and essentials against rules | Budget | Housing (₹), Essential spend (₹) | `savings/BudgetView.tsx:168` |
| BG-07 | Use the debt budget surplus as the extra payment in the plan | Budget | — | `savings/BudgetView.tsx:238` |
| BG-08 | Track emergency fund against 3–6 months | Budget Emergency fund | Emergency savings (₹) | `savings/BudgetView.tsx:257` |
| BG-09 | Work out freedom number and time to reach it | Budget Freedom number | Withdrawal rate chips, Investments now, Return % | `savings/BudgetView.tsx:286` |
| BG-10 | Use an income from Money rules in the budget | /tools/rules (signed in) | Income | `tools/ToolsPage.tsx:217` |
| BG-11 | Add, update or remove business profit share as other income (flag business) | Business project → Income panel | — | `business/BusinessPage.tsx:939` |

## Savings goals and investments (reached from Debts tile, Add menu, Home, Calendar)

| ID | Function | Where today | Form fields | code |
|---|---|---|---|---|
| SV-01 | See investment totals, upcoming 30 days, grouped list; empty state | /savings/investments | — | `savings/InvestmentsView.tsx:43` |
| SV-02 | Add an investment or policy: choose type | Type sheet | type buttons | `savings/SavingsSheets.tsx:136` |
| SV-03 | Add or edit an investment, with live preview | Investment sheet | Name*, Provider, Amount/Premium*, Frequency, Start date*, Years, Months, Return %, Current value or Cover + Maturity, For retirement, Notes | `savings/SavingsSheets.tsx:165` |
| SV-04 | Delete an investment (two taps) | Edit investment sheet | — | `savings/SavingsSheets.tsx:362` |
| SV-05 | Open investment detail and payment history | Row tap | — | `savings/SavingsSheets.tsx:371` |
| SV-06 | Mark the next payment paid | Investment detail / upcoming list | — | `savings/SavingsSheets.tsx:448` |
| SV-07 | Stop or resume an investment | Investment detail | — | `savings/SavingsSheets.tsx:477` |
| SV-08 | Edit or delete (unmark) a recorded payment | Edit payment sheet | Amount*, Date | `savings/SavingsSheets.tsx:489` |
| SV-09 | See goals, totals, budget comparison, timeline, cards; empty state | /savings/goals | — | `savings/GoalsView.tsx:32` |
| SV-10 | Add or edit a savings goal | Goal sheet | Name*, Category (Others: Describe it*), Monthly*, Target*, Start month*, Already saved, Need it by, Savings account checkbox | `savings/SavingsSheets.tsx:583` |
| SV-11 | Delete a goal (two taps) | Edit goal sheet | — | `savings/SavingsSheets.tsx:768` |
| SV-12 | Open goal detail; mark achieved or reopen | Goal detail sheet | — | `savings/SavingsSheets.tsx:826` |
