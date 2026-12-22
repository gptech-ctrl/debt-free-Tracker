# Floating + button: short design

Date: 24 Dec 2026. Status: choices approved by the owner (requirement v2.1 §2, small glass menu
2a, Products and Spend also get the +); this document waits for approval. It builds on the glass
bar (bar floats 12 px from the bottom, 64 px tall).

## Why

Inside a Business project the owner has to go to the Expenses or Orders tab before adding
anything. A floating + on every tab gives one-tap adding. The Spend page gets the same + for
"Add an expense".

## Goals, non-goals, anti-goals

- **Goals:**
  - One shared + (lime circle) on the open Business project and on Spend.
  - On the project Overview the + opens a small glass menu with "Add expense" and "New order".
  - On phones the old top buttons give way to the +.
- **Non-goals:**
  - No + on Settle up, Settings, invoice or document pages, or on any other screen.
  - No change to the add forms themselves.
- **Anti-goals:**
  - The + hiding the last row of a list, a toast, or the bar.
  - Two lime primary buttons competing on one phone screen.
  - A broken `.first()` lookup in the existing e2e, or lost focus when a form closes.

## Approaches

- **Chosen:** two shared components in `@dft/ui`: `Fab` (the button) and `FabMenu` (a `Fab` plus
  the glass menu). Both pages use them; the look and the Esc/focus rules live in one place.
- Rejected: per-page markup. Two pages already, and the owner wants the same + everywhere; the
  menu's focus rules are easy to get wrong twice.
- Rejected: a Business-only component with Spend copying the CSS.

## The design

### Look (`packages/ui/src/components/Fab.module.css`, no new colour)

- **Button:** 54×54 circle, `--acc` background, `--acc-ink` plus icon (24 px, stroke 2.5),
  `position: fixed`, `z-index: 35`, shadow `0 10px 24px rgba(0,0,0,.28)`. Hover and press reuse
  the Button primary states. Focus ring is the shared `:focus-visible` outline.
- **Position, phones (≤ 760 px):** `right: 18px;
  bottom: calc(12px + 64px + 16px + env(safe-area-inset-bottom, 0px))`.
- **Position, desktop (> 760 px, no bottom bar):** `right: 24px; bottom: 24px`.
- **Menu card:** right edge aligned to the button, 10 px above it, `min-width: 210px`,
  `max-width: calc(100vw - 36px)`, radius 22 px, padding 6 px. The glass is the bar's: background
  `light-dark(rgba(255,255,255,.72), rgba(18,27,69,.72))`, `backdrop-filter: blur(30px)
  saturate(180%)` (and `-webkit-`), edge `1px solid light-dark(rgba(255,255,255,.85),
  rgba(255,255,255,.16))`, shadow `inset 0 1px 0 light-dark(rgba(255,255,255,.95), rgba(255,255,255,.22)), 0 14px 34px light-dark(rgba(10,18,51,.2), rgba(0,0,0,.5))`.
  Same `@supports not` fallback to solid `--surf`.
- **Menu items:** full-width flex rows (icon + label, gap 12, padding 13/14, 16 px), receipt and bag icons in `--fill`, 1px hairline dividers `light-dark(rgba(10,18,51,.08), rgba(255,255,255,.08))`, `min-height: 48px`, text `--ink`, radius 16 px, a faint
  capsule (`light-dark(rgba(10,18,51,.07), rgba(255,255,255,.12))`) on hover and focus. A long
  Malayalam label wraps; it is never clipped.
- **Open state:** the plus turns 45° into ×, 180 ms; no animation with reduced motion.
- **Dim:** an `aria-hidden` full-screen layer (z 34, `light-dark(rgba(10,18,51,.18), rgba(0,0,0,.35))`) behind the menu; a tap on it closes the menu and refocuses the +.
- **Layers:** bar 30 < dim 34 < FAB 35 < Sheet 50 < Drawer 58 < Toast 60. A toast may cover the + for its
  few seconds; that is fine. A sheet covers it, as it covers the bar.

### Per-screen behaviour

| Screen | + shown | Tap does | aria-label |
|---|---|---|---|
| Project Overview | yes | opens the menu: Add expense, New order | Add to project |
| Project Expenses | yes | `open({k:'expense', p})` | Add expense |
| Project Orders | yes | `open({k:'order', p})` | New order |
| Project Products | yes | `open({k:'product', p})` | Add product |
| Project Settle up, Settings, invoice, doc | no | none | none |
| Closed or locked project (all tabs, every partner) | no | none | none |
| Spend page | yes | opens `SpendSheet` (Add an expense) | Add an expense |

- The tab comes from the route in `Project()`. The + is rendered after `<Routes>`, so in the
  page it comes after the top buttons.
- The menu items are labelled with the same words as the tabs' own buttons.

### Phones: top buttons

- "Add expense" (Expenses), "New order" (Orders) and "Add product" (Products, when the list is
  not empty) get a `topAdd` class: `@media (max-width: 760px) { .topAdd { display: none } }`.
  On desktop they stay.
- Buttons inside empty states stay everywhere. They are different elements and do not get the
  class. On an empty tab a phone shows both the empty-state button and the +. That is accepted.

### Focus, keys, outside tap (menu only)

- The + has `aria-haspopup="menu"` and `aria-expanded`. Opening focuses the first item.
- `useEscape(open, close)` closes the menu, then focus goes back to the +. A tap on the dim
  closes it the same way.
- Choosing an item: focus moves to the + first, then the sheet opens, so the sheet's own
  `useDialogFocus` remembers the + as the opener and gives focus back there when the sheet closes.
- Tab and Shift+Tab move through the items; the menu closes if focus leaves it.
- The menu closes on a route change (the + unmounts with the project).

### List space

- `Fab` renders an empty `aria-hidden` spacer in the page flow, right after the content: 70 px
  tall on phones (54 + 16), 78 px on desktop (54 + 24). With the page's own bottom padding the last
  row scrolls fully above the +. No change to `Layout.module.css`.

### i18n

- New key `bz_fab_menu` = "Add to project". Malayalam: "പ്രോജക്ടിൽ ചേർക്കുക". Add it to
  `en.json`, `ml.json` and `added-keys.json`.
- Reused keys: `bz_add_exp`, `bz_add_order`, `bz_add_product`, `sp_add`.

## Left to the builder

- The icon: reuse an existing plus icon from `icons.tsx` if there is one, else add `IconPlus`.
- Arrow-key movement between menu items (nice to have, not required).
- The spacer's class name.
