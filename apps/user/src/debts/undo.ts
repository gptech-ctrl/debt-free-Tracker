import { unpaidPreview, type DebtRecord } from '@dft/api';
import type { Op } from '../sync/store';

/**
 * A deleted debt as Undo puts it back: without the payments whose change couldn't sync, and
 * with their effect on the balance taken off again.
 */
export function restorable(d: DebtRecord, ops: readonly Op[]): DebtRecord {
  const stuck = new Set(
    ops.filter((o) => ['refused', 'conflict', 'blocked'].includes(o.status)).flatMap((o) => o.rows),
  );
  return d.paymentRows.filter((p) => stuck.has(p.id)).reduce((x, p) => unpaidPreview(x, p.id), d);
}
