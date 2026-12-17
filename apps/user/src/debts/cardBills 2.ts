import { cardBillDue, startOfDay } from '@dft/core';
import type { DebtRecord } from '@dft/api';
import { useDebts } from './data';

/** Open cards whose statement is out and whose bill hasn't been entered yet. */
export function useCardBillsDue(): { card: DebtRecord; statementOn: string; from: string }[] {
  const { data = [] } = useDebts();
  const today = startOfDay();
  return data.flatMap((card) => {
    const due = cardBillDue(card, today);
    return due ? [{ card, ...due }] : [];
  });
}
