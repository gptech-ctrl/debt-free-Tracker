import { useMemo } from 'react';
import { comparePlan, debtFreeMonth, startOfDay } from '@dft/core';
import type { DebtRecord } from '@dft/api';
import { usePlanSettings } from './data';

/** For the Debts page: the plan's month and the share of debt paid so far. */
export function usePlanSummary(debts: readonly DebtRecord[]) {
  const { settings } = usePlanSettings();
  return useMemo(() => {
    const today = startOfDay();
    const cmp = comparePlan(debts, settings.extra, settings.strategy, today);
    return {
      cmp,
      freeBy: debtFreeMonth(cmp.plan, today),
      sooner: cmp.baseline.months === Infinity ? null : cmp.monthsSooner,
      strategy: settings.strategy,
      extra: settings.extra,
    };
  }, [debts, settings.extra, settings.strategy]);
}
