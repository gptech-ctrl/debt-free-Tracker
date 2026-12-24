import { useContext } from 'react';
import type { Key } from '@dft/i18n';
import { Button, ButtonRow, ConfirmButton, EmptyState, List, PageTitle, Row } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { OpsContext } from './overlay';
import { withDependents } from './queue';
import { useSync } from './SyncProvider';
import type { Op, OpLabel } from './store';

/** Each area named as its screen is. */
const AREA: Record<OpLabel['area'], Key> = {
  accounts: 'ac_h',
  garage: 'gr_h',
  spend: 'nav_spend',
  tab: 'tab_h',
  event: 'evn_h',
  debt: 'nav_debts',
  savings: 'nav_wealth',
  split: 'nav_split',
  biz: 'nav_biz',
  settings: 'mo_g_set',
};

/** Updates that can't make their row again once someone deleted it: only Discard is offered. */
const NO_KEEP = new Set([
  'biz.order.status',
  'biz.billPayment.update',
  'biz.project.status',
  'biz.business.save',
  'bill.edit',
]);

/** The "Couldn't sync" list (More › Sync): each stuck change, why, and what can be done. */
export function SyncPage() {
  const { t } = useI18n();
  const sync = useSync();
  const ops = useContext(OpsContext);

  const why = (op: Op): string => {
    if (op.status === 'blocked') {
      const stuck = ops.find(
        (o) =>
          o.status !== 'pending' &&
          o.status !== 'sending' &&
          o.creates.some((c) => op.needs.includes(c)),
      );
      if (stuck) return t('sync_blocked', { t: stuck.label.title });
    }
    if (!op.reason || op.reason === 'refused')
      return t('sync_why_refused', { r: t((op.errorKey ?? 'err_server') as Key) });
    return t(`sync_why_${op.reason}`);
  };

  // Keep mine for a clash, Try again for a refusal. Closed, view-only or removed: Discard only.
  const action = (op: Op) => {
    // A bill paid from another phone can't be paid or undone again.
    if (op.status === 'blocked' || (op.kind.endsWith('pay') && op.status === 'conflict'))
      return null;
    if (op.reason === 'changed' || op.reason === 'deleted')
      return op.reason === 'deleted' && NO_KEEP.has(op.kind) ? null : (
        <Button size="sm" variant="primary" onClick={() => sync.keepMine(op.id)}>
          {t('sync_keep')}
        </Button>
      );
    if (op.reason && op.reason !== 'refused') return null;
    return (
      <Button size="sm" variant="primary" onClick={() => sync.retry(op.id)}>
        {t('try_again')}
      </Button>
    );
  };

  return (
    <>
      <PageTitle>{t(sync.problems.length ? 'sync_h' : 'sync_h_ok')}</PageTitle>
      {sync.problems.length ? (
        <List>
          {sync.problems.map((op, i) => {
            const n = withDependents(ops, op).length;
            return (
              <Row
                key={op.id}
                index={i}
                title={op.label.title}
                right={
                  op.label.amount != null && (
                    <span className="num">{formatMoney(op.label.amount)}</span>
                  )
                }
                subtitle={
                  <>
                    {t(AREA[op.label.area])} · {why(op)}
                    <ButtonRow>
                      {action(op)}
                      <ConfirmButton
                        size="sm"
                        variant="default"
                        confirmLabel={
                          n === 1 ? t('sync_discard_arm_1') : t('sync_discard_arm', { n })
                        }
                        onConfirm={() => sync.discard(op.id)}
                      >
                        {t('sync_discard')}
                      </ConfirmButton>
                    </ButtonRow>
                  </>
                }
              />
            );
          })}
        </List>
      ) : (
        <EmptyState title={t('sync_empty')} />
      )}
    </>
  );
}
