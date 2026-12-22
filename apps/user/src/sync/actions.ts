import type { OpKind, OpPayloads } from '@dft/api';
import { useToast } from '@dft/ui';
import { errorKey } from '../lib/errors';
import { useI18n } from '../lib/i18n';
import type { Base, Op } from './store';
import { useSync } from './SyncProvider';

/** Where a change of row `id` starts, given the queued ops: see `startOf`. */
export function startFrom(ops: readonly Op[], id: string, updatedAt: string | null): Base {
  // A delete "creates" its row only so an Undo waits on it; it lands no version to start from.
  const made = ops.find((o) => o.creates.includes(id) && !o.kind.endsWith('.delete'));
  return made ? { after: made.id } : updatedAt;
}

/**
 * What the screens of shared data use to queue a change: `keep` it, and work out the version an
 * edit starts from (`startOf`, when its form opens) and the base it sends (`baseAt`, at Save).
 */
export function useQueueActions() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  /** Kept on this phone and sent in the background; null only if the phone couldn't keep it. */
  const keep = <K extends OpKind>(
    kind: K,
    payload: OpPayloads[K],
    o: Parameters<typeof sync.enqueue>[2],
  ) =>
    sync.enqueue(kind, payload, o).catch((e: unknown) => {
      toast.show(t(errorKey(e)));
      return null;
    });
  /**
   * Where a change of row `id` starts: while a queued op still makes the row, that op's version
   * (the queue fills it in once it lands); else the row's `updated_at`.
   */
  const startOf = (id: string, updatedAt: string | null): Base =>
    startFrom(sync.list(), id, updatedAt);
  /**
   * The base to send for an edit that started at `start`. If the op that made the row has since
   * left the queue, it is the version that op landed with (else the row as now fetched, `now`):
   * never the made-up version a row shows while its create waits.
   */
  const baseAt = (id: string, start: Base, now: string | null): Base =>
    start && typeof start !== 'string' && !sync.list().some((o) => o.id === start.after)
      ? (sync.landedAt(start.after, id) ?? now)
      : start;
  return { sync, keep, startOf, baseAt };
}
