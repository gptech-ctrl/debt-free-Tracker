import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  comparePlan,
  debtFreeMonth,
  formatMonthLong,
  formatMonthShort,
  lentDebts,
  monthSummary,
  netWorth,
  openTabsDue,
  owedDebts,
  startOfDay,
  type MonthRow,
} from '@dft/core';
import type { DebtRecord } from '@dft/api';
import {
  Button,
  ChartLegend,
  Columns,
  DataTable,
  KeyValues,
  Panel,
  PayoffChart,
  Section,
  StatTile,
  StatTiles,
  useToast,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { copyOrShow } from '../lib/copy';
import { formatCompact, formatMoney } from '../lib/money';
import { useTabs } from '../spend/tabsData';
import { useNetWorthInputs } from '../accounts/data';
import { useGoals, useInvestments } from '../savings/data';
import { usePlanSettings } from './data';
import styles from './debts.module.css';

/** Shared numbers for the Debts overview: the plan, this month, and what others owe. */
function usePlanNumbers(all: readonly DebtRecord[]) {
  const { data: invs = [] } = useInvestments();
  const { data: goals = [] } = useGoals();
  const { settings } = usePlanSettings();
  const { accounts, assets } = useNetWorthInputs();
  const { data: tabs } = useTabs();
  const tabsDue = openTabsDue(
    (tabs ?? []).map((x) => ({ closed: x.closed, due: x.summary.due })),
  ).total;
  const calc = useMemo(() => {
    const today = startOfDay();
    return {
      today,
      cmp: comparePlan(all, settings.extra, settings.strategy, today),
      sum: monthSummary(all, today),
      owed: owedDebts(all),
      lent: lentDebts(all),
      nw: netWorth({ debts: all, investments: invs, goals, assets, accounts, tabsDue }, today),
    };
  }, [all, invs, goals, assets, accounts, tabsDue, settings.extra, settings.strategy]);
  return { ...calc, invs, goals, assets, accounts };
}

/**
 * Top of Debts (moved from Home in the F redesign): totals for this month, money to collect,
 * savings and net worth, then the payoff chart against paying only the minimum.
 */
export function PlanOverview({ debts }: { debts: readonly DebtRecord[] }) {
  const { t, lang, locale } = useI18n();
  const { features } = useAuth();
  const { today, cmp, sum, owed, lent, nw, invs, goals, assets, accounts } = usePlanNumbers(debts);
  const fm = debtFreeMonth(cmp.plan, today);
  const fb = debtFreeMonth(cmp.baseline, today);
  const overdue = sum.rows.some((r) => r.info.status === 'overdue');
  const showSavings =
    assets.length > 0 ||
    accounts.length > 0 ||
    ((features.invest || features.goals) && (invs.length > 0 || goals.length > 0));
  return (
    <>
      <StatTiles>
        <StatTile label={t('total')} value={sum.totalOwed} format={(n) => formatMoney(n)} index={0}>
          <span>
            {owed.length} {t('debts_n')}
          </span>
        </StatTile>
        <StatTile
          label={t('due_month')}
          value={sum.stillDue}
          format={(n) => formatMoney(n)}
          tone={overdue ? 'red' : undefined}
          index={1}
        >
          <span>
            {formatMoney(sum.paidThisMonth)} {t('paid_so_far')}
          </span>
        </StatTile>
        <StatTile
          label={t('collect')}
          value={nw.toCollect}
          format={(n) => formatMoney(n)}
          tone="ok"
          index={2}
        >
          <span>
            {lent.length} {t(lent.length === 1 ? 'person_1' : 'people_n')}
          </span>
        </StatTile>
        {showSavings && (
          <Link to="/savings" className={styles.tileLink}>
            <StatTile
              label={t('s_saved_inv')}
              value={nw.savedInvested}
              format={(n) => formatMoney(n)}
              tone="ok"
              index={3}
            >
              <span>
                {t('s_net')}:{' '}
                <b className="num" style={{ color: nw.netWorth < 0 ? 'var(--red)' : 'var(--ok)' }}>
                  {formatMoney(nw.netWorth)}
                </b>
              </span>
            </StatTile>
          </Link>
        )}
      </StatTiles>
      <PayoffChart
        plan={cmp.plan.series}
        base={cmp.baseline.series.slice(0, 601)}
        start={today}
        locale={locale}
        formatAxis={(v) => formatCompact(v)}
        endLabel={fm ? formatMonthShort(fm, lang) : undefined}
        label={t('your_plan')}
      />
      <ChartLegend
        items={[
          { label: t('your_plan') },
          {
            label: `${t('min_only')}${fb ? ` · ${formatMonthShort(fb, lang)}` : ''}`,
            dashed: true,
          },
        ]}
      />
    </>
  );
}

/** This month's summary table with Copy summary (moved from Home). */
export function MonthSummary({ debts }: { debts: readonly DebtRecord[] }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const today = startOfDay();
  const sum = useMemo(() => monthSummary(debts, startOfDay()), [debts]);
  if (!sum.rows.length) return null;
  const rowAmount = (r: MonthRow) => (r.info.status === 'paid' ? r.info.paidAmount : r.info.amount);
  const statusKey = (r: MonthRow) =>
    r.info.status === 'paid' ? 'paid' : r.info.status === 'overdue' ? 'overdue' : 'upcoming';

  async function copySummary() {
    const text = [
      `${t('summary')} · ${formatMonthLong(today, lang)}`,
      ...sum.rows.map((r) => `${r.debt.name}: ${formatMoney(rowAmount(r))} (${t(statusKey(r))})`),
      '',
      `${t('paid_month')}: ${formatMoney(sum.paidThisMonth)}`,
      `${t('still_due')}: ${formatMoney(sum.stillDue)}`,
      `${t('total')}: ${formatMoney(sum.totalOwed)}`,
    ].join('\n');
    if (await copyOrShow(text)) toast.show(t('copied'));
  }

  return (
    <Section title={`${t('summary')} · ${formatMonthLong(today, lang)}`}>
      <Columns ratio="7-4">
        <DataTable
          rows={sum.rows}
          rowKey={(r) => r.debt.id}
          stack={false}
          columns={[
            { key: 'n', header: t('f_name'), cell: (r) => r.debt.name },
            {
              key: 's',
              header: t('status'),
              cell: (r) => (
                <span
                  className={
                    r.info.status === 'overdue' ? 'od' : r.info.status === 'paid' ? 'pd' : undefined
                  }
                >
                  {t(statusKey(r))}
                </span>
              ),
            },
            {
              key: 'a',
              header: t('amount'),
              align: 'right',
              cell: (r) => <span className="num">{formatMoney(rowAmount(r))}</span>,
            },
          ]}
        />
        <Panel>
          <KeyValues
            items={[
              [t('paid_month'), <span className="num pd">{formatMoney(sum.paidThisMonth)}</span>],
              [t('still_due'), <span className="num">{formatMoney(sum.stillDue)}</span>],
              [t('total'), <span className="num">{formatMoney(sum.totalOwed)}</span>],
            ]}
          />
          <Button onClick={() => void copySummary()}>{t('copy_sum')}</Button>
        </Panel>
      </Columns>
    </Section>
  );
}
