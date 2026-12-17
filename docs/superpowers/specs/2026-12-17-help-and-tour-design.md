# Help section and guided tour

**Why:** new users don't know where to start or what each screen does. Approved by the owner on 2026-12-17.

## What the user gets
1. **Help** (menu → Help, route `/help`), three tabs, English and Malayalam:
   - **Getting started:** 5 steps (add debts, set salary and jars, log spending, add savings and goals, turn on reminders), each with an Open button; plus "Take the tour".
   - **Guides:** one collapsible card per feature (what it's for + 3–4 how-to steps + Open it). Features switched off by the admin are hidden. `/help/guides/<id>` opens and scrolls to that guide.
   - **FAQ:** ~20 questions with a search box. Search ignores case and forgives one-letter typos; no matches → says so, Clear search, Browse the guides, and a few common questions (never a dead end).
2. **"?" in the app header** on every signed-in screen → that screen's guide (Home's guide on unmapped screens).
3. **Guided tour:** after sign-up, "Take a 1-minute tour?" (Start / Skip), before the install prompt. Start loads the sample household only if the account has no debts of its own, then highlights 6 spots (debt-free date, + button, debts list, spending form, savings tabs, the ? button) with Back / Next / Skip and "n of 6". The end offers "Clear samples and start mine" (only if the tour loaded them) or "Keep exploring". Replay from Help. Done/skipped is remembered per user on the device.

## Rules
- Help content is static: works offline once opened; no network calls.
- Tour: Escape or Skip ends it; focus moves to the tour card; a missing target shows the card centred; the highlight follows scrolling and resizing.
- Not a dead end: every FAQ no-result state offers a next step.

## Approaches considered
- Spotlight tour over real screens with sample data (chosen) vs. swipeable picture intro (goes stale, shows nothing real) vs. tour over empty screens (nothing to see).
- Help content in i18n keys (chosen: Malayalam parity is a project rule) vs. markdown files.
