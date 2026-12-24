import {
  daysBetween,
  dueBoard,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  investmentDueRows,
  investmentGroup,
  monthSummary,
  startOfDay,
  toLocalISODate,
  type MonthRow,
} from '@dft/core';
import type { DebtRecord, InvestmentRecord } from '@dft/api';
import { Button, List, PageTitle, Row, TypeIcon } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { RouterLink } from '../lib/RouterLink';
import { BillRow } from '../bills/BillList';
import { useBillSheet } from '../bills/useBillSheet';
import { useBills } from '../bills/data';
import { useDebtActions, useDebts } from '../debts/data';
import { useSheets } from '../debts/sheets';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useInvestments, useMarkInvestmentPaid } from '../savings/data';
import { OpenTabsCard } from '../spend/Tabs';
import { CardBills } from './CardBills';
import styles from './home.module.css';

const ORDER = { overdue: 0, upcoming: 1, paid: 2 };

/** Everything due: overdue and this month's debts, rent and bills, cards, tabs, investments. */
export function DuePage() {
  const { t, lang } = useI18n();
  const { features } = useAuth();
  const listQ = useDebts();
  const { data: invs = [] } = useInvestments();
  const { data: bills = [] } = useBills(null);
  const billSheet = useBillSheet(bills);
  const { open } = useSheets();
  const actions = useDebtActions();
  const payInv = useMarkInvestmentPaid();
  const today = startOfDay();
  const debts = listQ.data;
  if (!debts) return <Loader queries={[listQ]} variant="form" />;
  const sum = monthSummary(debts, today);
  const rows = [...sum.rows, ...sum.lent].sort(
    (a, b) =>
      ORDER[a.info.status] - ORDER[b.info.status] || a.info.due.getTime() - b.info.due.getTime(),
  );
  const month = toLocalISODate(today).slice(0, 7);
  // Also what Home calls "coming up" when it falls in the next month.
  const soon = toLocalISODate(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + 15),
  );
  const dueBills = bills.filter((b) => b.due.slice(0, 7) <= month || b.due <= soon);
  const nextDebts = dueBoard({
    debts,
    bills: [],
    investments: [],
    today,
  }).coming.filter((x) => toLocalISODate(x.date).slice(0, 7) > month);
  const invRows = features.invest ? investmentDueRows(invs, today, 15) : [];
  const rowAmount = (r: MonthRow) => (r.info.status === 'paid' ? r.info.paidAmount : r.info.amount);
  const dayLeft = (n: number) => {
    const r = formatDaysLeft(n, lang);
    return 'key' in r ? t(r.key) : r.text;
  };
  const late = (date: Date, days: number) => (
    <span className="od" title={formatDayMonth(date, lang)}>
      {t('overdue')} · {formatDaysLate(days, lang)}
    </span>
  );
  const paidOn = (date: Date) => (
    <>
      <span className="pd">{t('paid')}</span> · {formatDayMonth(date, lang)}
    </>
  );

  return (
    <div className={styles.due} role="region" aria-label={t('hm_due')}>
      <PageTitle back={{ href: '/', label: t('nav_home') }} linkComponent={RouterLink}>
        {t('hm_due')}
      </PageTitle>
      {billSheet.element}
      <CardBills />
      <OpenTabsCard />
      <List>
        {dueBills.map((b, i) => (
          <BillRow key={b.id} bill={b} index={i} onOpen={billSheet.open} />
        ))}
        {rows.map((r, i) => {
          const d = r.debt as DebtRecord;
          return (
            <Row
              key={d.id}
              index={i}
              icon={<TypeIcon kind={d.type} />}
              title={d.name}
              subtitle={
                r.info.status === 'overdue'
                  ? late(r.info.due, r.info.daysLate)
                  : r.info.status === 'paid'
                    ? paidOn(r.info.paidCycle)
                    : `${formatDayMonth(r.info.due, lang)} · ${dayLeft(r.info.daysLeft)}`
              }
              right={
                <span className={styles.right}>
                  <span className="num">{formatMoney(rowAmount(r))}</span>
                  {r.info.status !== 'paid' && (
                    <Button
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        void actions.markPaid(d);
                      }}
                    >
                      {t(d.type === 'lent' ? 'received' : 'mark_paid')}
                    </Button>
                  )}
                </span>
              }
              onClick={() => open({ kind: 'detail', id: d.id })}
            />
          );
        })}
        {nextDebts.map((x, i) => (
          <Row
            key={`next-${x.id}`}
            index={rows.length + i}
            icon={<TypeIcon kind={debts.find((d) => d.id === x.id)!.type} />}
            title={x.name}
            subtitle={`${formatDayMonth(x.date, lang)} · ${dayLeft(daysBetween(today, x.date))}`}
            right={<span className="num">{formatMoney(x.amount)}</span>}
            onClick={() => open({ kind: 'detail', id: x.id })}
          />
        ))}
        {invRows.map((o, i) => {
          const x = o.investment as InvestmentRecord;
          return (
            <Row
              key={`${x.id}-${o.key}`}
              index={rows.length + nextDebts.length + i}
              icon={<TypeIcon kind={investmentGroup(x)} />}
              title={x.name}
              subtitle={
                o.paid
                  ? paidOn(o.date)
                  : o.overdue
                    ? late(o.date, daysBetween(o.date, today))
                    : `${formatDayMonth(o.date, lang)} · ${dayLeft(daysBetween(today, o.date))}`
              }
              right={
                <span className={styles.right}>
                  <span className="num">{formatMoney(x.amount)}</span>
                  {!o.paid && (
                    <Button size="sm" onClick={() => void payInv(x, o.key)}>
                      {t('mark_paid')}
                    </Button>
                  )}
                </span>
              }
            />
          );
        })}
      </List>
      {!rows.length && !dueBills.length && !nextDebts.length && !invRows.length && (
        <p className="muted">{t('all_clear')}</p>
      )}
    </div>
  );
}
