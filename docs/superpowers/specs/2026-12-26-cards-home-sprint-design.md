# Cards, Home, Spending and + menu: design

Approved by the owner on 22 Dec 2026, from their PRD and Development Planning Document. Mockups:
the "Debt-Free Tracker sprint mockups" canvas (Cards, Add a Card, Spending, Home, + menu).

## Why

Common actions should be quicker to reach and each screen easier to scan, without the app looking
like a different app. Debit cards become something a spend can be paid from.

## Goals

1. **Home order:** Safe to spend → Monthly expenditure → Due now → You can be debt-free by (last).
   The owner corrected the third block: it is **dues, not cards**. It is today's Due now section,
   unchanged. Home gets no Cards section.
2. **Spending pills:** Shop tabs, Events, Add expense + between Safe to spend and Add an expense.
   Labels only: no amounts, no boxes.
3. **Others needs a description**, anywhere a person picks Others.
4. **Names:** "Credit cards" → "Cards"; "Add a credit card" → "Add a Card" (English and Malayalam).
5. **Cards list:** one list, every card drawn as a card with a Credit or Debit pill.
6. **Add a Card / Edit card:** Credit or Debit is chosen first, for new and existing cards.
7. **More:** an "Add a Card" row.
8. **+ menu:** an icon beside each option, with the PRD's descriptions, on phone and web.

## Anti-goals

- A screen outside this list changes in any way. (Owner: "make sure the existing UI is not
  affected, follow the branding".)
- A debit card counts as a debt anywhere: debt-free date, totals, usage, dues, reminders, reports'
  debts, admin totals.
- A new library, a new font, an extra request on Home, or anything that needs the network to save.

## Approaches considered

- **A. A separate table for debit cards.** Debts stay untouched, but switching a card between Credit
  and Debit would mean moving it, with its history and spends, between tables.
- **B. One list with a Credit/Debit setting (picked).** Switching changes one value. The risk is a
  debit card leaking into debt totals; it is met by filtering in one place (`useDebts`).
- **C. Names in settings.** Spends could not be linked reliably.

The owner picked "same list with all cards and only mention whether it's credit or debit".

## Rules

**Card kind**
- `debts.card_kind`: `'credit'`, `'debit'` or null. Null means credit, so existing cards need no
  change. Only `type = 'card'` rows may have one. The database refuses a debit card with a balance.
- Debit asks for the name, the bank and notes. Credit asks for what it asks today.
- Credit → Debit only at ₹0. Otherwise, under the pills: "Pay off this card's {x} bill first, then
  switch it to Debit." Nothing is saved.
- Debit → Credit any time: balance ₹0; limit, statement day and due day are required.
- Spends keep their link to the card in both directions.

**Paid from:** Savings / bank, then each open card as "Bank · Name · Credit" or "· Debit", then shop
tabs as today. A debit spend changes no balance anywhere.

**Card face:** ratio 1.586, radius 22px. Credit `#3a2a7d` and debit `#0f5550` (deep shades of the
existing card purple and savings teal), white text, white pill. Same colours in light and dark.
- Credit: bank, name, bill, due text, "% of limit used" and a meter. Tapping opens today's detail.
- Debit: bank, name, "Spent this month", "Pays from savings · No bill". Tapping opens Edit card.
- Today's buttons (Pay bill, Enter this month's bill, Add current bill, Edit) stay under the face,
  so nothing takes more taps than now. Minimum due, limit and interest move to the detail sheet.
- The three usage tiles count credit cards only and are hidden when there are none.

**Others**
- Lists it applies to: spend category, debt type (loan and Pay Later), goal, event, Split expense
  and Business expense. The option reads "Others".
- A field "Describe it *" appears. Saving it blank shows "Add a short description for Others."
- It uses the notes field where the record has one (spend, debt, event) and a new `note` (at most
  120 characters) where it doesn't (goal, Split expense, Business expense).
- Spending keeps one-tap saving for every other category. Tapping Others with a note already typed
  saves at once.
- A new event no longer starts on Other: no kind is picked and one must be. Otherwise every new
  event would ask for a description of a choice nobody made.
- Purchases that shop tabs file under Other by themselves do not ask: nobody picked it.
- Old records are left alone; the description is asked for the next time one is edited.

**Monthly expenditure**
- Six bars, this month in the accent fill, the rest in the muted line colour, amount above each.
- A "month" is the salary month the Spending page already uses (calendar months when no salary day
  is set), labelled by the month it starts in, or the next month when the salary day is after the 15th.
- Counts Needs and Wants. Money put in the Savings jar is not expenditure (as in the report).
- Uses the spends already loaded for Safe to spend: no new request. Hidden until there is a spend.

**+ menu and More:** existing icons in the existing tile. The More row hides with the Cards feature
switch, as the Cards page does.

## Constraints

- Tokens, `Sheet`, `FormActions`, `Field`, `ChipGroup`, `Button`, `TypeIcon`, `VBars`, `DrawerItem`.
- Works offline through the existing queue. Fits at 320px in Malayalam. Light and dark.
- One new migration; earlier ones may already be on production and are not edited.

## Left to the builder

File layout inside each area, test names, and wording of code comments.

## Rent and utility bills (added 22 Dec; owner: "complete everything at once")

Rent and utility bills the person **pays**, personal or for one business project.

**Approaches.** One `recurring_bills` table with an optional project (picked: one set of code serves
both). A debt type would raise total debt and move the debt-free date. A business expense does not
repeat and has no personal side.

**Rules**
- Type: Rent, Electricity, Water, Gas, Internet, Phone, Others. Others needs details.
- Fields: name, details (optional), amount, frequency (monthly, every 2 months, quarterly, yearly),
  date (first due). Every 2 months is our addition: many electricity and water bills use it.
- Utility amounts change, so Mark as paid shows the amount, filled from last time and editable. The
  paid amount becomes the next one shown.
- Next due = first date + paid periods x frequency. A day past the end of a month uses its last day.
  Changing the date or frequency starts counting again.
- Reminders: 2 days before, on the day, then every day until marked paid. At the person's reminder
  time, in the bell, and by phone notification when that is on. A project's bill reminds every
  linked partner; a closed project reminds nobody.
- Mark as paid records the money once (two phones cannot record it twice) and moves to the next
  date, with Undo. Personal: a Needs spend from savings / bank (editable like any spend), category
  Rent for rent and Bills for the rest. Project: a fully paid expense, category Others described by
  the bill's name, with a "Paid by" partner.
- Personal: a "Rent & bills" page from More and the + menu, and overdue ones and those due this month inside Home's
  Due now. Project: a "Rent & bills" section on the Expenses tab; closed or locked projects are
  read-only.
- At most 50 bills per person and 50 per project.
- Works offline; included in the data export and restore.
