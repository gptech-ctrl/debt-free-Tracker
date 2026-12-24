# Accounts, Net worth, Garage, Policies, Split sync, Backup, Scan

Status: **waiting for the owner's approval.** Update: the owner is redesigning Home completely and
will plan it later, so no stage touches Home. Former stage 1 is dropped. Source: the owner's spec of 23 Dec (Home redesign and
eight modules). This file records only what that spec leaves open, what the app already has, and the
order of work. Where this file and the owner's spec differ, the difference is listed under
"Decisions" and needs a yes.

## Intent and constraints

One place to see where the money is (accounts, net worth), what is about to lapse (vehicles,
policies), and to get at daily actions faster. Same look as today, bottom bar unchanged, new modules
under More, everything new optional in quick entry, light on slow networks.

## What the app already has (checked in the code)

| Asked for | Today |
|---|---|
| Month / Quarter / 6 months / Year dropdown | Done (`home/MonthlySpend.tsx`). No work. |
| Shop tabs card with "See all tabs" | Done; moves inside "Due now". |
| Bottom bar Home, Spend, Debts, Business, Split, More | Done. No change. |
| "Paid from" | Exists for Savings/bank or a card. Accounts join the same picker. |
| Cards (credit and debit) | Stored as debts. Accounts reuse them. |
| Income | Only Business-project profit. There is no screen for salary or other money received. |
| Investments | SIPs and plans exist, with a current value. |
| Reminders | Server push and email, every 30 minutes. |
| Backup and restore | JSON backup exists. Restore leaves Split and Business alone. |
| Scan / OCR | None. The site's security policy blocks WebAssembly, which the OCR needs. |

## Decisions (recommended; each needs a yes)

1. **Cards stay Cards.** A credit card is not created twice: Accounts lists the existing cards as
   liabilities. A transfer to a card records a card payment and lowers what is owed.
2. **A "Money in" entry** (salary, other) is added, with "Received in". Without it account balances
   only ever go down. It does not change the salary that Safe to spend uses.
3. **A balance starts from its opening date.** Only entries from that date on move it. "Adjust
   balance" saves a correction line that is neither income nor expense. Old entries stay unlinked.
4. **Accounts are private to you**, also business ones; partners never see your balances.
5. **One net worth figure.** The Debts screen already shows one (investments + goals saved + money
   you lent − debts − shop tabs). The new page and that screen use the same sum: bank, cash and UPI
   balances + investments + Other assets + vehicle resale (switch) + money you lent − cards − loans −
   shop tabs. Goals' saved amounts stop being added once you have an account (they sit in it). Your
   formula lists neither lent money nor shop tabs; they stay because the app counts them today.
   Business accounts are shown apart, with a switch to include them.
6. **Business to personal transfer** offers "record as drawing" (and the reverse, "record as
   capital") in the project's partner ledger. Project profit does not change.
7. **Reminders use the existing push and email** (30 days, 7 days, the day, then daily until the date
   is updated). A web app cannot fire its own notifications while closed.
8. **Vehicle cost (TCO)** = loan EMIs paid + every expense tagged to the vehicle. **Cost per km** =
   tagged expenses without EMIs ÷ km between the first and latest odometer reading.
9. **Split:** choosing an account takes the full amount out of it and adds only your share to Spend.
   Money received back is credited to the account and is not income. No account chosen: as today.
10. **Backup** contains everything, including Garage, Policies, Accounts and assets. **Restore**
    replaces your personal data after a preview and a confirmation; shared Split groups and shared
    projects are never overwritten, because they belong to other people too. Excel export is added.
11. **Scan runs on the phone** (Tesseract.js, served by our own site, downloaded only on first use,
    several MB). The security policy is loosened to allow WebAssembly (`'wasm-unsafe-eval'`).
    Printed English reads reasonably; handwriting does not. The photo is not kept. For bank cards
    only bank, nickname and last 4 digits are taken from the text; everything else is discarded.
    A business card's name and phone go into the expense note (there is no vendor list to fill).
12. **Home waits for its redesign:** no hero buttons, pill, tiles or "Due now" change. Transfer is
    on the Accounts page and in the + menu.

## Approaches considered

- **Linked balances (chosen):** a small table notes which account an entry used; balances are
  computed from the entries themselves. Nothing is stored twice and today's saving code is
  untouched. A balance that includes entries made offline catches up after sync.
- A separate ledger that copies every entry: simpler sums, but two records of one payment can drift.
- Typed-in balances only: smallest, but transfers and "Paid from" would mean nothing.

## Stages (a zip after each, one independent review each)

| Stage | Contents | Database step |
|---|---|---|
| 2 | Accounts, Money in, Transfer, pickers in the money forms, Adjust balance | Yes |
| 3 | Other assets and Net worth | Yes |
| 4 | Garage, Policies and renewals, reminders, vehicle tags on expenses and loans | Yes, and the reminder function |
| 5 | Split to account, Backup and restore of everything | Yes |
| 6 | Scan in Add expense / Bill, Garage and Add card | No |

Detailed task plans are written per stage after approval. Out of scope: live prices, bank or SMS
import, cloud OCR, sharing accounts with partners.
