import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDayMonth, formatDaysLate, type DueBoard, type DueItem } from '@dft/core';
import type { DebtRecord, InvestmentRecord } from '@dft/api';
import { Button, List, Row, TypeIcon } from '@dft/ui';
import { PayBillSheet } from '../bills/BillSheet';
import { useAuth } from '../auth/AuthProvider';
import { useBills } from '../bills/data';
import { useDebtActions, useDebts } from '../debts/data';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { useInvestments, useMarkInvestmentPaid } from '../savings/data';
import styles from './home.module.css';

/** What is late: how many, how much, the three oldest with Mark paid. */
export function OverdueCard({ board }: { board: DueBoard }) {
  const { t, lang } = useI18n();
  const { data: debts = [] } = useDebts();
  const billsQ = useBills(null);
  const invQ = useInvestments();
  const { features } = useAuth();
  const bills = billsQ.data ?? [];
  const invs = invQ.data ?? [];
  const actions = useDebtActions();
  const payInv = useMarkInvestmentPaid();
  const [billId, setBill] = useState<string | null>(null);
  const bill = bills.find((b) => b.id === billId);
  const next = board.coming[0];

  if (!board.overdue.length) {
    // "Nothing overdue" is a claim: only make it once everything it covers has loaded.
    if (!billsQ.data || (features.invest && !invQ.data)) return null;
    return (
      <div className={styles.dueCard}>
        <b>{t('hm_od_none')}</b>
        {next && (
          <p className="small muted">
            {t('hm_next', { name: next.name, d: formatDayMonth(next.date, lang) })}
          </p>
        )}
        <Link to="/due" className="small">
          {t('see_all')}
        </Link>
      </div>
    );
  }

  function pay(x: DueItem) {
    if (x.kind === 'bill') return setBill(x.id);
    if (x.kind === 'invest') {
      const inv = invs.find((i) => i.id === x.id) as InvestmentRecord | undefined;
      return inv && void payInv(inv, x.key);
    }
    const d = debts.find((y) => y.id === x.id) as DebtRecord | undefined;
    return d && void actions.markPaid(d);
  }

  return (
    <section className={styles.dueCard} aria-labelledby="hm-od-h">
      <div className={styles.dueHead}>
        <h2 id="hm-od-h">{t('hm_od_n', { n: board.overdue.length })}</h2>
        <b className="num od">{formatMoney(board.overdueTotal)}</b>
      </div>
      <List>
        {board.overdue.slice(0, 3).map((x, i) => (
          <Row
            key={`${x.kind}-${x.id}-${x.key}`}
            index={i}
            icon={
              <TypeIcon
                kind={
                  x.kind === 'debt'
                    ? (debts.find((d) => d.id === x.id)?.type ?? 'loan')
                    : x.kind === 'bill'
                      ? 'bills'
                      : 'invest'
                }
              />
            }
            title={x.name}
            subtitle={<span className="od">{formatDaysLate(x.daysLate, lang)}</span>}
            right={
              <span className={styles.right}>
                <span className="num">{formatMoney(x.amount)}</span>
                <Button size="sm" onClick={() => pay(x)}>
                  {t('mark_paid')}
                </Button>
              </span>
            }
          />
        ))}
      </List>
      <Link to="/due" className="small">
        {t('see_all')}
      </Link>
      {board.invest.count > 0 && (
        <p className="small muted">
          {t('hm_incl_inv', { n: board.invest.count, x: formatMoney(board.invest.total) })}
        </p>
      )}
      {bill && <PayBillSheet bill={bill} onClose={() => setBill(null)} />}
    </section>
  );
}
