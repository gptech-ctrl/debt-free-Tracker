# Card bills, "paid from" on spends, quick expense, monthly report

Approved 17 Dec 2026.

## Why
Daily spending must be one tap from anywhere; spends should show what paid for them (savings or a
credit card); cards need their statement date so the app can ask for each month's bill; and the
user wants a monthly report of income, savings and spending.

## Goals
- **+ menu → Add expense** (first option, every signed-in screen) opens the spending form as a sheet.
- **Paid from** dropdown on every spend: "Savings / bank" or one of the user's open credit cards
  ("Bank · name ··last4" when known). Remembers the last choice on this device.
- **Card statement day** (1–31) on the credit card form, next to bank (lender) and credit limit.
- **Bill prompt**: from the day after a card's statement day, until that cycle's bill is entered,
  Home shows "‹card› statement is out. Enter this month's bill." The sheet asks for total bill and
  minimum due, pre-filled with the spends logged on that card since the previous statement.
  Saving sets the card balance and min due and records the cycle as entered. A push reminder is
  sent the day after the statement day when reminders are on.
- **Monthly report** (Money tools → Monthly report, `/report`): pick a month; income, spent (by jar
  and category), saved, EMIs and card bills paid, spends by card vs savings, change in total debt.
  Download CSV; Print / save as PDF via the browser.

## Non-goals / anti-goals
- Card spends **never** change the card balance (the monthly bill does), so nothing is counted twice.
- No bank or card integrations; everything is entered by the user.

## Approach (picked)
Extend what exists: `expenses.paid_with` (nullable uuid → debts.id, set null on delete; null means
savings/bank); `debts.statement_day` smallint 1–31; `debts.last_bill_on` date (statement date of
the last bill entered). Report computed in `@dft/core` from data the app already loads.
Alternatives considered: a separate cards table (rejected: cards are already debts); storing
bills in their own table (rejected for now: one "last bill" date is enough to drive the prompt).

## Left to the builder
Exact copy, layout, migration/test details, CSV columns, reminder wording.
