# Stage 5: Split accounts, Backup and restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split payments move accounts correctly; backup covers everything, previews, and exports Excel.
**Architecture:** Two new link sources; restore gains my solo business projects. Personal tables were added to backup by each earlier stage.
**Tech Stack:** as stage 2; `core/xlsx.ts` for Excel.
**Spec:** design doc, decisions 9 and 10.

## Global Constraints
- With an account: full amount leaves it, only my share is added to Spend; received money is not income.
- No account chosen: Split behaves as today.
- Restore never writes a Split group or a shared project.

## Review Focus
1. My share is zero (paid for others): no spend created.
2. Split expense edited or deleted: the share spend and balance follow.
3. A project with a partner who is another user is skipped on restore and listed as skipped.
4. An old backup file (no new sections) still restores.
5. Restoring twice duplicates nothing.

### Task 1: Split sync
**Files:** Create `supabase/migrations/20270101000100_split_accounts.sql`, `supabase/tests/99o_split_accounts.test.sql`; Modify `split/SplitSheets.tsx`, `split/data.ts`; Test `e2e/split.spec.ts`.
**Produces:** link sources `split_expenses` (−amount) and `split_settlements` (+ when to me, − when from me); `expenses.split_expense_id uuid → split_expenses on delete cascade`.
- [ ] Failing tests: pay ₹900 split three ways from Savings: balance −900, Spend +300 (not counted a second time against the account), receivable ₹600; settlement ₹300 received: balance +300, Spend and income unchanged.
- [ ] FAIL; implement (share spend has no account link; amount and delete follow the split expense by trigger); PASS. Commit "Split: accounts".

### Task 2: Backup and restore
**Files:** Create `apps/user/src/more/backupFiles.ts` + test; Modify `more/DataPage.tsx`, `MorePage.tsx` (row "Backup & Restore"), `packages/api/src/account.ts`, `supabase/migrations/20270101000200_restore_business.sql`, `99b_your_data.test.sql`.
**Produces:** `backupSheets(b: Backup): Sheet[]` (one per section); `previewBackup(b): { section: string; count: number; restored: boolean }[]`; `restore_my_data` accepts `business` for projects whose partners have no other user.
- [ ] Failing tests: a seeded account with every module exports, is erased, restores to the same counts; a shared project stays untouched; preview counts match; Excel has one sheet per section.
- [ ] FAIL; implement (preview sheet, then confirm: "This replaces your personal data"; Share or download JSON); PASS; full checks. Commit "Backup: everything, preview, Excel".
