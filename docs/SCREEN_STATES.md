# Screen states

Every screen in the user app and the admin app, against the 10 states. Each cell says what the
screen shows ("built") or why the state cannot happen there ("n/a").

## The rules each state follows

| # | State | What the person sees |
|---|-------|----------------------|
| 1 | Empty | Why it's empty, plus one button for the next step. |
| 2 | Loading | A skeleton in the shape of the content. After 3 s, how long it has been (no fake %). |
| 3 | Error | What went wrong and how to fix it: **Try again** plus another way (Home or Reload). Never a bare "Something went wrong". |
| 4 | Offline | Data already loaded stays on screen. A banner says what still works. Expenses logged offline wait in a queue and send when back online. |
| 5 | Slow network | Elapsed time while loading; after 12 s a "lighter option" (log an expense, open Home, reload). |
| 6 | No results | Suggests a fixed spelling, other searches, and a "show all" button. Never a dead end. |
| 7 | Permission denied | Why the permission is needed, and a manual way to do the same thing or a way back. |
| 8 | Session expired | Whatever was typed is kept. After signing in again, the person lands back on the same screen with the form reopened. |
| 9 | Form validation | A message under the wrong field saying how to fix it. Focus goes to the first wrong field. |
| 10 | Success | A message confirming it, and what happens next. |

## Preview switch (dev and test builds only)

Add `?state=<name>` to any address in `pnpm dev` (or the e2e build): `loading`, `slow`, `error`,
`offline`, `empty`, `noresults`, `denied`, `session`, `validation`, `success`. A small
"Preview: <state>" label shows in the corner. On the GitHub Pages build put it after the hash:
`#/debts?state=empty` (pages builds are production, so the switch is not there; use `pnpm dev`).

The production build does not contain the switch: `devEnabled` is false there and the code is removed
at build time. The e2e test `states-dev.spec.ts` and a search of `dist/` check this.

## User app

Legend: **L** = the shared loader (skeleton → elapsed time → slow panel → error/offline panel with
Try again), **D** = form keeps a draft through session expiry, **—** = see note.

| Screen | Empty | Loading | Error | Offline | Slow | No results | Denied | Session | Validation | Success |
|---|---|---|---|---|---|---|---|---|---|---|
| Home | built: "No debts yet", Add a debt / Load sample data | L | L | L, cached data stays | L | n/a: no search | L (sign in again) | built: back to Home | n/a: no form on the page (the + sheet has its own) | n/a |
| Debts: My debts | built: Add a debt; filter with no match shows "Show all debts" | L | L | L | L | built: filter no-match | L | D (debt sheet) | built: under each field | built: "Debt added…" |
| Debts: Payoff plan | built: the "No debts yet" panel, Add a debt | L | L | L | L | n/a | L | n/a: choices save as you change them | n/a: choices, not typing | n/a: saves quietly |
| Debts: Breakdown | built: the "No debts yet" panel, Add a debt | L | L | L | L | n/a | L | n/a: read only | n/a | n/a |
| Debts: Credit cards | built: Add a credit card | L | L | L | L | n/a | L | D (bill sheet) | built | built: bill saved |
| Savings: Investments | built: Add investment | L | L | L | L | n/a | L | D | built | built: "Investment added…" |
| Savings: Goals | built: Add goal | L | L | L | L | n/a | L | D | built | built: "Goal added…" |
| Savings: Retirement | n/a: starts from your profile and sensible defaults | L | L | L | L | n/a | L | n/a: saves half a second after you type | n/a: number boxes | n/a: saves quietly |
| Savings: Compare | n/a: calculator with defaults | L | L | L | L | n/a | L | n/a: saves as you type | n/a: number boxes | n/a |
| Savings: Budget | n/a: income comes from your profile | L | L | L | L | n/a | L | n/a: saves as you type | n/a: number boxes | n/a: saves quietly |
| Split | built: New group | L | L | L | L | n/a | L | D (group, expense, settle) | built | built: "Group added…" |
| Business: projects | built: "No business projects yet", New business project | L | L | L, cached projects stay | L | n/a: no search | L | — business forms are not kept through session expiry (ruling, Task 5) | built: name, partners, shares must make 100% | built: "Saved" toast, opens the new project |
| Spending: Shop tabs (section + tab page) | built: "Things you took on credit…", Open a tab; tab not found: "Back to Spending" | L | L (tab_limit / tab_closed messages) | L, cached tabs stay | L | n/a | L | D (open-tab, pay sheets) | built: shop name, amounts | built: toast, still-owe line |
| Spending: Events (section + event page, 22 Dec) | built: "No events yet. Group spends for a hospital visit, trip or wedding.", + New event; event with no spends: "No spends on this event yet."; event not found (deleted or not yours): "Back to Spending" | L | L (event_limit / event_closed messages) | L, cached events stay; PDF and CSV need no network | L | n/a | L | — (the event sheet keeps no draft; the Add spend form behind it does) | built: name, end date, budget | built: toast "Event saved", "Event closed", "Event deleted; spends kept" |
| Spending: Edit spend (sheet from the entries list or an event page, 22 Dec) | n/a: opens from an existing spend | L (the spend's event and card or tab come from cached lists) | built: toast says why it failed (closed event, closed tab) | built: note "Changing a spend needs the internet. You can still add new ones.", Save disabled; a spend still waiting to send opens nothing | L | n/a | L | n/a: editing keeps no draft, it starts from the saved spend | built: amount, date, note under each field | built: toast, the list updates; "Expense deleted" |
| Business: bills to pay (Expenses → To pay, pay sheet) | built: "To pay 0" filter shows none | L | built: overpaid / below_paid messages | L | L | n/a | L | — (business ruling) | built: amount more than left | built: "Payment saved" |
| Business: reports | built: "No business projects yet"; no match: "No projects for Sam in Nov 2026" + Show all partners | L | L | L, cached projects stay | L | built: Show all partners | L | n/a: filters only | n/a: dates and chips | n/a: files download / share sheet |
| Notifications (bell) | built: "No notifications yet." | L | L | L | L | n/a | L | n/a | n/a | built: Mark all read clears the count |
| Home: evening banner | n/a: hidden when a spend is in or "Nothing today" | n/a | toast on save failure | L | n/a | n/a | n/a | n/a | n/a | built: "Okay. No spends today." |
| Business: project tabs | built: "No expenses yet" / "No orders yet" with Add | L | L | L | L | n/a | L (and "This project isn't here" when removed) | — as above | built: under each field | built: toast; closed project shows a read-only banner |
| Business: invoice builder | n/a: filled from the order | built: skeleton while a saved invoice loads | built: toast says how to fix (number taken, closed project) | L; PDF needs no network | L | n/a | built: "This invoice isn't here" | — | n/a: every field optional | built: "Saved as INV-…" and the saved invoice opens |
| Calendar | built: "No payments this month", Add a debt | L | L | L | L | n/a | L | D (debt sheet) | built | built |
| Spending | built: "Log your spending to see it here", Log an expense | L | L | built: logs go to the queue, "Waiting to send" tag | L | n/a | L | D (page form) | built | built: "Saved. …left today" |
| Monthly report | built: log spending / add income | L | L | L | L | n/a | L | n/a: read only | n/a | n/a |
| Money Date | n/a: checklist always has steps | L | L | L | L | n/a | L | n/a: ticks save one by one | n/a | built |
| Profile | n/a: always has your details | built: shown at sign-in | built: "Couldn't load your profile", Try again / Home | built: cached profile, or the offline message | L | n/a | n/a: your own row | D | built: under the field | built: "Profile saved" |
| Change password | n/a | as Profile | as Profile | as Profile | — | n/a | n/a | D (not the passwords: never stored) | built | built |
| Your data | n/a: actions only | n/a | built: per action (download, restore) | built: actions say they need the internet | n/a | n/a | built: copy falls back to a "Copy it yourself" box | n/a | built: restore file checked | built |
| Reminders | n/a: a settings screen | L | built: subscribe and test failures say why | L | L | n/a | built: blocked notifications → why, how to unblock, "Add due dates to my calendar", Check again | n/a | n/a | built: "Saved", and "test reminder sent" |
| EMI calculator | n/a: defaults filled | n/a: no network | n/a | works offline | n/a | n/a | n/a | n/a | built: number fields | n/a |
| Prepay calculator | built: Add a debt first | L | L | L | L | n/a | L | n/a | built | n/a |
| Tools (public) | n/a: defaults filled | n/a | n/a | works offline once opened | n/a | n/a | n/a: no sign-in | n/a | built | n/a |
| Learn | n/a: fixed lessons | n/a | built: share failed → copy link | works offline once opened | n/a | n/a | built: share blocked → copy box | n/a | n/a | built: quiz result |
| Help | n/a: fixed guides and questions | n/a: text ships with the app | n/a | works offline once opened | n/a | built: FAQ search forgives one typo; no match shows common questions, Clear search and Browse the guides | n/a | n/a | n/a | n/a |
| Guided tour | n/a | Start button busy while samples load | built: a missing target centres the card instead of failing | L | Start button busy | n/a | n/a | n/a | n/a | built: last stop offers "Clear samples and start mine" or "Keep exploring" (Done if no samples were added) |
| Privacy / Terms | n/a: fixed text | n/a | n/a | works offline once opened | n/a | n/a | n/a | n/a | n/a | n/a |
| Sign in | n/a | button shows busy | built: wrong details is a form message; network error says check internet | built: says sign-in needs internet | button busy | n/a | n/a | built: "Your session ended…" note | built | goes to the screen you were on |
| Sign up | n/a | button busy | built | built | button busy | n/a | n/a | n/a | built | built: check your email |
| Verify email | n/a | button busy | built: wrong or old code says why; resend failed says why | built | button busy | n/a | n/a | n/a | built: "Enter the 6-digit code" | built: verified and signed in |
| Forgot password | n/a | button busy | built | built | button busy | n/a | n/a | n/a | built | built: check your email |
| Set password | n/a | button busy | built: expired link → ask for a new one | built | button busy | n/a | n/a | n/a: link-based | built | built: signed in |

Notes:

- "n/a: no search": only Help (its FAQ) and the admin Users screen have a search box. The user app's lists use filters,
  and a filter with no matches shows the "Show all" button (No-results state).
- "Denied" for user screens means the server refused the data (row security). The loader then
  offers "Sign in again", because that is the only fix a person can make.
- The + button in the header opens "Add expense" even offline; the expense is queued.

## Admin app

| Screen | Empty | Loading | Error | Offline | Slow | No results | Denied | Session | Validation | Success |
|---|---|---|---|---|---|---|---|---|---|---|
| Sign in | n/a | button busy | built | built | button busy | n/a | built: "This account has no admin access", why, link to the user app | built: "Your session ended…" note | built | goes back to the screen you were on |
| Forgot | n/a | button busy | built | built | button busy | n/a | n/a | n/a | built | built |
| Dashboard | n/a: there is always at least you | L | L | L | L | n/a | built: signs out with the reason | built | n/a | n/a |
| Users | n/a: there is always at least you | L | L | L | L | built: "Search {fixed}", tips, Search all users, Clear search | built | built: search text kept | n/a | built: CSV copied (or the "Copy it yourself" box) |
| User detail | n/a: a user always has a profile | L | L | L | L | n/a | built | built | built | built |
| Feature controls | n/a: fixed list | L | L | L | L | n/a | built | built | n/a: switches | built: "Saved" |

## How to make each state happen for real

| State | How to trigger it |
|---|---|
| Empty | Sign up a new account (no sample data), or Clear samples on Home. |
| Loading | Chrome DevTools → Network → throttling "Slow 4G"; reload. |
| Error | DevTools → Network → right-click a `rest/v1` request → Block request URL, then reload. Or pause the Supabase project. |
| Offline | DevTools → Network → Offline (or phone airplane mode) after opening the app once. Log an expense: it shows "Waiting to send". Go back online: it sends and a toast says so. |
| Slow network | DevTools → Network → custom throttling with 5000 ms latency. The elapsed time shows after 3 s and the lighter option after 12 s. |
| No results | Admin → Users → search `asha@gmial.com` or `+91 98470 00000`. Or on My debts pick a type filter with no debts. |
| Permission denied | Site settings → Notifications → Block, then open Reminders. Admin: sign in to the admin app with a non-admin account. Clipboard: block clipboard in site settings, then Copy on Split or Data. |
| Session expired | Supabase dashboard → Authentication → Users → the user → "Sign out user" (or delete the session row), with a form half filled. Next save fails, you're taken to Sign in with the note; after signing in the form reopens with your text. |
| Form validation | Open any Add sheet and press Save with fields empty, or type `abc` in a mobile number. |
| Success | Save any form. |
