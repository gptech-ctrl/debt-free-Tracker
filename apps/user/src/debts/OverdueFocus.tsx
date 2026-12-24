import { useState } from 'react';
import { formatDayMonth, formatDaysLate, type MonthRow } from '@dft/core';
import type { DebtRecord } from '@dft/api';
import { Button, List, Row, TypeIcon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { SyncTag } from '../sync/SyncTag';
import styles from './debts.module.css';

/** One late payment at a time, with the next ones under it. */
export function OverdueFocus({
  items,
  onMarkPaid,
  onDetails,
}: {
  items: MonthRow[];
  onMarkPaid: (d: DebtRecord) => void;
  onDetails: (id: string) => void;
}) {
  const { t, lang } = useI18n();
  const [at, setAt] = useState(0);
  if (!items.length) return null;
  const order = items.map((_, i) => items[(at + i) % items.length]!);
  const first = order[0]!;
  const d = first.debt as DebtRecord;
  const late = (r: MonthRow) =>
    r.info.status === 'overdue' ? formatDaysLate(r.info.daysLate, lang) : '';
  return (
    <>
      <div className={styles.focus} data-testid="overdue-focus" data-tour="debts">
        <b>{d.name}</b>
        <SyncTag id={d.id} />
        <span className={`num ${styles.focusAmt}`}>
          {formatMoney(first.info.status === 'overdue' ? first.info.amount : 0)}
        </span>
        <span className="od">
          {late(first)} · {formatDayMonth(first.info.due, lang)}
        </span>
        <Button variant="primary" onClick={() => onMarkPaid(d)}>
          {t('mark_paid')}
        </Button>
        <span className={styles.focusMore}>
          {items.length > 1 && (
            <Button size="sm" onClick={() => setAt((at + 1) % items.length)}>
              {t('rd_not_now')}
            </Button>
          )}
          <Button size="sm" onClick={() => onDetails(d.id)}>
            {t('rd_details')}
          </Button>
        </span>
      </div>
      {order.length > 1 && (
        <>
          <h2 className={styles.upNext}>{t('rd_up_next')}</h2>
          <List>
            {order.slice(1, 4).map((r, i) => (
              <Row
                key={r.debt.id}
                index={i}
                icon={<TypeIcon kind={r.debt.type} />}
                title={(r.debt as DebtRecord).name}
                subtitle={
                  <>
                    <span className="od">{late(r)}</span>
                    <SyncTag id={r.debt.id} />
                  </>
                }
                right={
                  <span className="num">
                    {formatMoney(r.info.status === 'overdue' ? r.info.amount : 0)}
                  </span>
                }
                onClick={() => onDetails(r.debt.id)}
              />
            ))}
          </List>
          {order.length > 4 && (
            <p className="small muted">{t('rd_more_overdue', { n: order.length - 4 })}</p>
          )}
        </>
      )}
    </>
  );
}
