import { useState } from 'react';
import type { ProjectRecord } from '@dft/api';
import { BillSheet, PayBillSheet } from './BillSheet';
import type { Bill } from './data';

/**
 * The Edit and Mark paid sheets for a list of bills. Held by the list, not the row: a refetch
 * can move a bill to another group, and its open sheet must stay.
 */
export function useBillSheet(bills: readonly Bill[], project?: ProjectRecord) {
  const [sheet, open] = useState<{ id: string; kind: 'edit' | 'pay' } | null>(null);
  const bill = bills.find((b) => b.id === sheet?.id);
  const Sheet = sheet?.kind === 'pay' ? PayBillSheet : BillSheet;
  return {
    open: (id: string, kind: 'edit' | 'pay') => open({ id, kind }),
    element: bill && <Sheet bill={bill} project={project} onClose={() => open(null)} />,
  };
}
