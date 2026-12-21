# F · Midnight Minimal Redesign: Implementation Plan

**Status (20 Dec):** Tasks 1–6 done on branch `redesign-f`. Rulings made during the build are listed
in `docs/HANDOFF.md` §17, "What was built".

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking.

**Goal:** rebuild the user app's look and navigation in the approved F · Midnight Minimal style,
without removing any feature.

**Architecture:** most of the look comes from `packages/ui`: new tokens, a new font, and restyled
component CSS modules. Screens mostly keep their React structure and pick up the new look from
there. Three parts change in structure:

- **Navigation:** five tabs (Home, Spend, Debts, Business, More). A More page replaces the side
  menu.
- **Home:** three blocks only.
- **The hero blocks** on the main screens.

The admin app shares the tokens and gets the new look for free.

**Tech Stack:** React 18, CSS Modules, `light-dark()` tokens, `@fontsource/urbanist`, Playwright
e2e (FakeSupabase), vitest.

**Spec:** `docs/UI_UX_SPEC.md` Part B. The design board sources are in `docs/design/redesign-board/`
(F-* files). Requirements are in `docs/REQUIREMENTS.md` §9. The owner approved the design on
20 Dec, including the More tab.

## Global Constraints

- **Dark tokens:**

  | Token | Value |
  |---|---|
  | bg | `#0A1233` |
  | surf | `#121B45` |
  | surf2 | `#1A2558` |
  | ink | `#FFFFFF` |
  | muted | `#A9B3DB` |
  | line | `#232F66` |
  | field border | `#6170B0` |
  | late | `#FF8C7A` |
  | amber | `#F2B450` |

- **Light tokens:**

  | Token | Value |
  |---|---|
  | bg | `#F5F6FA` |
  | surf | `#FFFFFF` |
  | surf2 | `#ECEEF5` |
  | ink | `#0A1233` |
  | muted | `#5A6386` |
  | line | `#E2E5EF` |
  | field border | `#7C86A8` |
  | late | `#C0392B` |
  | amber | `#B45309` |

- Accent: lime `#C6F24E`. Text on lime is always navy `#0A1233`. Progress fills are lime in
  dark mode and navy in light mode (UI_UX_SPEC B5).
- Font: Urbanist (400–800) with the Noto Sans Malayalam fallback. No serif anywhere.
- Radii: cards 22, buttons a full pill, fields 16, icon tiles 14.
- Tap targets are at least 44px.
- Theme follows the phone setting, as today.
- **One lime button per screen**, for its main action. Small lime indicators are allowed (active
  tab dot, unread dot, dark-mode progress fill).
- **Red only for late or for danger actions.** Warnings (a nearly empty jar) use amber (Q1).
- No feature removed. Every route keeps working. Malayalam must fit at 320px.
- No secrets in code. No model names in code or commits.

**Rulings on the open questions** (UI_UX_SPEC B6 recommendations, adopted):

| Question | Ruling |
|---|---|
| Q1 | Amber for warnings |
| Q2 | Business tab hidden when the flag is off |
| Q3 | The ? button stays in the header beside the bell |
| Q4 | Keep the app's 11 categories, shown as line-icon tiles (no emoji) |
| Q5 | Savings opens from More |
| Q6 | No card numbers shown |
| Q7 | Business Products and Settings stay as project tabs |
| Q8 | Report keeps CSV and Print. PDF is deferred |
| Q9 | The selected category tile is navy/white, not lime |
| Q10 | As above: small lime indicators are allowed |
| Q12 | Shop tabs keep their Spending entry, plus a link from Debts |
| Q13 | Money to collect and net worth move to Debts and Savings |
| Q14 | Avatar beside the greeting; it opens More |
| Q15 | Noto Sans Malayalam is the fallback |

The header's **+** (Add menu) stays as a plain icon button, not lime. It's the only way to add an
investment, goal or shared expense from anywhere, and removing it would lose that.

## Review Focus

1. Malayalam at 320px on every restyled screen. Tab labels, segments and hero numbers must not
   overflow. Pinned by `fit-sweep.spec.ts` in Task 6.
2. Light-mode contrast: field borders, progress fills, outline buttons. Pinned by
   `a11y.spec.ts`, which uses axe, in Task 1.
3. Every item from the old menu is reachable from More, including the admin console (admins
   only), Install (hidden when installed), Currency (flag), Business (flag) and Delete account.
   Pinned by `more.spec.ts` in Task 2.
4. Deep links and tour stops still work after the navigation change: `/spend?add=today`,
   `/savings`, `/split`, `/calendar`, and the tour's targets. Pinned by `nav.spec.ts` and
   `tour.spec.ts` in Task 2.
5. Home still shows every due item once: overdue debts, card statements, shop tabs due, and
   investments due. Pinned by `home.spec.ts` in Task 3.

---

### Task 1: Foundation (tokens, font, base components)

**Files:**
- Modify: `packages/ui/src/tokens.css`, `packages/ui/src/styles.css`, `packages/ui/package.json`
  (add `@fontsource/urbanist`; remove `@fontsource/inter` and `@fontsource/spectral` once they're
  unused)
- Modify: every `packages/ui/src/components/*.module.css`, and `colors.ts` if it holds hex values
- Test: `apps/user/e2e/design-system.spec.ts`, `a11y.spec.ts`

**Interfaces:**
- Produces new CSS variables: `--surf`, `--surf2`, `--acc`, `--acc-ink`, `--late`, `--warn`,
  `--field-line`, `--fill`.
- Old names stay as aliases, so screen CSS keeps working:
  - `--panel` → `--surf`;
  - `--mute` → `--muted`;
  - `--red` → `--late`;
  - `--blue` → the "interactive" colour (ink for links, `--acc` for primary button fills).

- [ ] Step 1: Make `design-system.spec.ts` check that the primary button background computes to
  `rgb(198, 242, 78)` and the body font family starts with `Urbanist`. Run it. Expected: FAIL.
- [ ] Step 2: Write the tokens and base styles. Restyle:
  - Button: primary lime pill with navy text; secondary is an outline; danger uses the late
    colour.
  - Form: 52px fields, radius 16, `--field-line` border.
  - Sheet: `surf`, radius 22 at the top.
  - Panel/Section/Row/List: `surf` cards, radius 22, hairline rows.
  - Stats: big Urbanist numbers.
  - Meter: a 6px bar using `--fill`.
  - Chips: segmented pill (selected = ink background, bg text).
  - Toast, Skeleton, DataTable, Charts: token colours only.
- [ ] Step 3: Run `design-system.spec.ts` and `a11y.spec.ts`. Expected: PASS.
- [ ] Step 4: Commit "Redesign F: tokens, Urbanist, base components".

### Task 2: Navigation (five tabs, More page, header)

**Files:**
- Modify: `apps/user/src/app/Shell.tsx` (tabs, drawer removed, avatar → `/more`),
  `apps/user/src/Routes.tsx` (`/more`),
  `packages/ui/src/components/AppHeader.*`, `TabNav.*`
- Create: `apps/user/src/more/MorePage.tsx` and `more.module.css` (profile card + grouped rows,
  built from `DrawerItem` / `DrawerRow` so roles and names stay the same)
- Modify: `apps/user/src/tour/*` (stop targets), `apps/user/src/help/search.ts` if the routes it
  maps change
- Test: `apps/user/e2e/more.spec.ts` (new); update `nav.spec.ts`, `drawer.spec.ts` (fold into
  `more.spec.ts`), `tour.spec.ts`, and the specs that open "Menu"

**Interfaces:**
- The avatar button keeps the accessible name "Menu" and navigates to `/more`. More page items
  keep their old labels and roles, so specs that click "Menu" and then an item keep working.
- Tab keys: `home`, `spend`, `debts`, `business`, `more`.
- `/savings*`, `/split*`, `/calendar*`, `/report`, `/money-date`, `/learn`, `/tools*`, `/data`,
  `/reminders`, `/help*`, `/profile` and `/password` all mark **More** as active.

- [ ] Step 1: Write `more.spec.ts`:
  - the tab bar shows Home, Spend, Debts, Business, More;
  - "Menu" opens More with the profile card (name, email);
  - every menu item is listed and goes where it did;
  - Admin console shows only for admins;
  - Delete my account opens its sheet;
  - Language switches in place.

  Run it. Expected: FAIL.
- [ ] Step 2: Build MorePage. Change the tabs and the header:
  - Header: avatar with the brand on desktop; ?, bell and + as 44px round icon buttons with no
    lime.
  - TabNav: an 80px labelled bottom bar on phones with a lime dot under the active tab, and a
    top bar on desktop.
  - Remove the Drawer from Shell.
  - Update the tour stops: the menu stop becomes the More tab.
- [ ] Step 3: Run `more`, `nav`, `tour` and `help`, then the whole user e2e suite. Fix the
  selectors that moved. Expected: PASS.
- [ ] Step 4: Commit "Redesign F: five tabs and the More page".

### Task 3: Home (three blocks)

**Files:**
- Modify: `apps/user/src/home/Home.tsx`, `home.module.css`; `apps/user/src/spend/SpendPage.tsx`
  (`SafeCard`); `apps/user/src/habits/Banners.tsx` (at most one strip)
- Modify: `apps/user/src/debts/DebtsPage` (or its equivalent): it receives the payoff chart, the
  plan stat tiles, Money to collect and the monthly summary table (with Copy summary)
- Test: update `home.spec.ts`, `debts.spec.ts`, `empty.spec.ts`

**Interfaces:**
- Home order:
  1. greeting (avatar, "Good evening", name);
  2. at most one strip (sample note / card statement / salary / evening / Money Date);
  3. Safe to spend + a full-width lime Add spend button (when a budget is set; otherwise the
     existing "set up jars" prompt);
  4. the debt-free card (date, % paid, thin bar) linking to `/debts`;
  5. Due now: one list of overdue and this-month debts, card bills, shop tabs due and
     investments due, each with Mark paid / Record kept.
- The empty state is unchanged.

- [ ] Step 1: Update `home.spec.ts`:
  - Home shows Safe to spend, Add spend, Debt-free by, and Due now;
  - no payoff chart on Home;
  - the chart and "Copy summary" are on Debts.

  Run it. Expected: FAIL.
- [ ] Step 2: Restructure Home and move the sections to Debts.
- [ ] Step 3: Run `home`, `debts`, `empty`, `cards`, `tabs`, `habits` and `tour`. Expected: PASS.
- [ ] Step 4: Commit "Redesign F: Home in three blocks; plan and summary move to Debts".

### Task 4: Main screens in F patterns

**Files (CSS and small markup changes):**
- Debts: hero "You owe" + debt-free line; a segmented Loans / Cards view; a Shop tabs link.
- Spending: hero Safe to spend; jars use amber when nearly empty; categories as line-icon tiles
  (`apps/user/src/spend/categories.ts` gets icon names).
- Business (home and project): hero per tab, list rows.
- Monthly report: hero "Left over", totals card, bars.
- Savings, Split, Calendar, Notifications, Help, Profile/Password, Tools, Learn, Money Date: F
  list rows and heroes, through the shared components.
- Auth screens: F sign-in layout (brand block, 52px fields, lime Sign in).

**Test:** `debts`, `spend`/`tabs`, `business*`, `report`, `savings`, `split`, `auth`, `tools`,
`help`. Selector fixes only.

- [ ] Step 1: Restyle each screen. After each one, take a 390px screenshot in dark and light
  mode and compare it with the board.
- [ ] Step 2: Run the affected specs. Expected: PASS.
- [ ] Step 3: Commit, one commit per area.

### Task 5: Admin app check

- [ ] Run the admin e2e suite (22 tests) and take screenshots. Fix anything the new tokens broke.
  Commit.

### Task 6: Full checks, sweep, review, docs

- [ ] Run the full sequence in HANDOFF §7:
  - format, lint, typecheck, unit;
  - user e2e and admin e2e;
  - `e2e:pages` and `e2e:crawl`;
  - `db:test` and `db:types`;
  - `demo:build` and `pnpm audit`;
  - Deno check;
  - `fit-sweep.spec.ts` at 320, 360 and 1280, in English and Malayalam.
- [ ] Final review by a fresh reviewer. Fix Critical and Important findings with tests.
- [ ] Update HANDOFF (§3 navigation, §16.9 design system, §17 status → built), SCREEN_STATES
  where screens changed, and the Help copy that mentions the side menu.
- [ ] Take before/after screenshots for the owner. The branch `redesign-f` is ready for the
  owner to merge, with zip packages as usual.
