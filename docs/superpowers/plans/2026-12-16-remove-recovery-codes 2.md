# Remove Recovery Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove recovery codes from every screen, API, Edge Function and the database. The emailed 6-digit reset stays.

**Architecture:** Delete the UI, API helpers, core helpers and the Edge Function. A new migration drops the table and the feature key. Tests are updated to show the screens and options no longer exist.

**Tech Stack:** React 18, react-router 7, Supabase (SQL migrations, Deno Edge Functions), vitest, Playwright, SQL tests via `scripts/db-test.sh`.

**Spec:** `docs/superpowers/specs/2026-12-16-remove-recovery-codes-design.md`

## Global Constraints

- Do not touch the emailed reset: `verifyOtp({ type: 'recovery' })` in `packages/api/src/auth.ts` stays.
- Do not edit applied migrations (`20261207*`). Use one new migration: `supabase/migrations/20261216000300_remove_recovery_codes.sql`.
- en.json and ml.json keep identical key sets; remove keys only if no code uses them.
- Commits end with the Co-Authored-By and Claude-Session lines used in this repo.

## Review Focus

1. Sign up with the features row still holding `recovery: true` (an old DB): after verifying, the user goes to Home with no recovery screen. Test: sign-up e2e with `sb.features.recovery = true`.
2. Typing `/recovery-code` directly: signed in, it lands on Home; signed out, it lands on sign-in (catch-all). Test: e2e goto.
3. Forgot password with `otp` on: no "Use my recovery code" button; email reset still works. Test: existing email-reset e2e plus `toHaveCount(0)`.
4. Forgot password with `otp` off: the "not available" message. Test: existing test with features `{ registration: false, otp: false }`.
5. Admin Feature controls: no recovery switch, and saving still works. Test: admin e2e asserts no "Recovery" switch.

---

### Task 1: User and admin app screens

**Files:**
- Delete: `apps/user/src/auth/RecoveryCode.tsx`
- Modify: `apps/user/src/Routes.tsx` (drop route and import), `apps/user/src/auth/VerifyEmail.tsx` (always go to `/` after verify), `apps/user/src/lib/redirect.ts` (drop `/recovery-code` cases), `apps/user/src/auth/ForgotPassword.tsx` and `apps/admin/src/auth/ForgotPassword.tsx` (email code only; unavailable when `!features.otp`), `apps/user/src/more/PasswordPage.tsx` (drop the panel), `apps/admin/src/pages/FeatureControls.tsx` (drop `'recovery'`), `packages/api/src/settings.ts` (drop `'recovery'` from the feature keys)
- Test: `apps/user/src/lib/redirect.test.ts`, `apps/user/e2e/auth.spec.ts`, `apps/user/e2e/drawer.spec.ts`, `apps/user/e2e/fake-supabase.ts`, admin e2e

- [ ] Update tests first: sign-up goes straight to Home (Review Focus 1); delete the "forgot password by recovery code" test; add the `/recovery-code` goto checks (2), the no-button assertion (3) and the otp-off check (4); drawer test drops the new-code step; redirect unit tests drop the `/recovery-code` cases; the admin test asserts no recovery switch (5).
- [ ] Run `cd apps/user && npx playwright test e2e/auth.spec.ts e2e/drawer.spec.ts --trace off`. Expect FAIL on the recovery screen.
- [ ] Make the UI changes listed above, and remove the fake's `verify-recovery-code` route and `recoveryCode` field.
- [ ] Run user and admin e2e plus `pnpm -s typecheck`. Expect PASS.
- [ ] Commit.

### Task 2: API, core, Edge Function and texts

**Files:**
- Delete: `packages/core/src/recovery.ts`, `packages/core/test/recovery.test.ts`, `supabase/functions/verify-recovery-code/`, `packages/api/test/functions/verify-recovery-code.test.ts`
- Modify: `packages/core/src/index.ts` (drop export), `packages/api/src/auth.ts` (drop `resetWithRecoveryCode`, `createRecoveryCode`), `packages/api/test/auth.test.ts`, `supabase/config.toml` (drop the function block if present), `packages/i18n/src/{en,ml}.json` (drop unused recovery keys), then regenerate `supabase/functions/_shared` with `node scripts/copy-core-to-functions.mjs`

- [ ] Run `grep -rn "RecoveryCode\|recovery-code\|recovery_code" apps packages supabase/functions scripts`. Expect it to list only files this task changes.
- [ ] Delete and edit the files. Remove i18n keys only where the i18n usage test shows them unused.
- [ ] Run `pnpm -s lint && pnpm -s typecheck && pnpm -s test`. Expect PASS. Run the grep again. Expect no hits outside migrations.
- [ ] Commit.

### Task 3: Database

**Files:**
- Create: `supabase/migrations/20261216000300_remove_recovery_codes.sql`: `drop table if exists public.recovery_codes;` and `update public.app_config set value = value - 'recovery' where key = 'features';`
- Modify: `supabase/tests/20_rls_personal.test.sql` and `50_auth_support.test.sql` (drop the recovery assertions; add `select tests.ok(to_regclass('public.recovery_codes') is null, 'recovery_codes removed')` and a check that `features` has no `recovery` key); regenerate types with `DB_DUMP_TYPES=1 scripts/db-test.sh`
- [ ] Add the new assertions. Run `pnpm -s db:test`. Expect FAIL.
- [ ] Add the migration. Run `pnpm -s db:test`. Expect PASS. Regenerate the types.
- [ ] Commit.

### Task 4: Docs, full checks, delivery

- [ ] Update `README.md` (function list, Phase 4 line), `supabase/README.md`, `docs/HANDOFF.md`, `docs/BUILD_SPEC.md` note.
- [ ] Run the full check sequence: format, lint, typecheck, test, build, user/admin/pages e2e, db:test, demo:build, audit, Deno check of the functions.
- [ ] Commit, build the update package from `e4293e4`, simulate it on a copy, then send it. The package must also delete `supabase/functions/verify-recovery-code`, `apps/user/src/auth/RecoveryCode.tsx` and `packages/core/src/recovery.ts` in the user's folder.
