import { applyBudgetChange, budgetFields, type OpPayloads, type SavingsSettings } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** A waiting budget, retirement, compare or last-tab change shown on the settings. Safe to apply again. */
export function applySavingsSettingsOp(s: SavingsSettings, op: Op): SavingsSettings {
  // The spend budget's salary day and funds: one fund at a time.
  if (op.kind === 'budget.save')
    return { ...s, budget: applyBudgetChange(s.budget, op.payload as OpPayloads['budget.save']) };
  if (op.kind !== 'savingsSettings.save') return s;
  const { last_savings_tab, budget, ...rest } = (op.payload as OpPayloads['savingsSettings.save'])
    .patch;
  return {
    ...s,
    ...rest,
    // Its funds are left as they are: they change one at a time (budget.save).
    ...(budget ? { budget: applyBudgetChange(s.budget, { set: budgetFields(budget) }) } : {}),
    ...(last_savings_tab ? { lastTab: last_savings_tab } : {}),
  };
}

registerOverlay('savings-settings', applySavingsSettingsOp);

type SettingsPatch = OpPayloads['savingsSettings.save']['patch'];

/**
 * A new settings save takes over user `uid`'s still-pending one (`replaces`), sending its parts
 * too, so tab visits and debounced edits stay one waiting change.
 */
export function takeOverSettingsSave(
  ops: readonly Op[],
  uid: string,
  patch: SettingsPatch,
): { patch: SettingsPatch; replaces?: string } {
  const old = ops.findLast(
    (o) => o.uid === uid && o.kind === 'savingsSettings.save' && o.status === 'pending',
  );
  if (!old) return { patch };
  const before = (old.payload as OpPayloads['savingsSettings.save']).patch;
  return { patch: { ...before, ...patch }, replaces: old.id };
}
