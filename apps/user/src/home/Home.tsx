import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  comparePlan,
  debtFreeMonth,
  formatDate,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  formatDuration,
  formatMonthLong,
  formatMonthShort,
  investmentDueRows,
  investmentGroup,
  lentDebts,
  monthSummary,
  netWorth,
  openTabsDue,
  owedDebts,
  startOfDay,
  daysBetween,
  type MonthRow,
} from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import { useTabs } from '../spend/tabsData';
import { OpenTabsCard } from '../spend/Tabs';
import type { DebtRecord, InvestmentRecord } from '@dft/api';
import {
  Button,
  ButtonRow,
  ChartLegend,
  Columns,
  DataTable,
  EmptyState,
  KeyValues,
  List,
  Note,
  Panel,
  PayoffChart,
  Row,
  Section,
  StatTile,
  StatTiles,
  TypeIcon,
  useToast,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSample } from '../lib/sample';
import { copyOrShow } from '../lib/copy';
import { useDebtActions, useDebts, usePlanSettings } from '../debts/data';
import { useSheets } from '../debts/sheets';
import { typeKey } from '../debts/text';
import { useGoals, useInvestments, useMarkInvestmentPaid } from '../savings/data';
import { SafeCard } from '../spend/SpendPage';
import { useSpendBudget } from '../spend/data';
import { EveningBanner, HabitBanners } from '../habits/Banners';
import { CardBills } from './CardBills';
import { ProgressCard } from '../habits/Progress';
import { QuickTools } from './QuickTools';
import styles from './home.module.css';

/** Home (§7.1). */
export function Home() {
  const { t, lang, locale } = useI18n();
  const { announcement, features } = useAuth();
  const listQ = useDebts();
  const debts = listQ.data;
  const { data: invs = [] } = useInvestments();
  const { data: goals = [] } = useGoals();
  const { settings } = usePlanSettings();
  const { open } = useSheets();
  const actions = useDebtActions();
  const payInv = useMarkInvestmentPaid();
  const sample = useSample();
  const toast = useToast();
  const spendBudget = useSpendBudget();
  const today = startOfDay();
  const all = useMemo(() => debts ?? [], [debts]);
  const { data: tabs } = useTabs();
  const tabsDue = openTabsDue(
    (tabs ?? []).map((x) => ({ closed: x.closed, due: x.summary.due })),
  ).total;

  const calc = useMemo(() => {
    const cmp = comparePlan(all, settings.extra, settings.strategy, today);
    const sum = monthSummary(all, today);
    const owed = owedDebts(all) as DebtRecord[];
    const lent = lentDebts(all);
    const nw = netWorth(all, invs, goals, today, tabsDue);
    const next = owed
      .map((d) => ({ d, i: sum.rows.find((r) => r.debt.id === d.id)?.info }))
      .filter(
        (r): r is { d: DebtRecord; i: Exclude<MonthRow['info'], { status: 'paid' }> } =>
          !!r.i && r.i.status !== 'paid',
      )
      .sort((a, b) => a.i.due.getTime() - b.i.due.getTime())[0];
    const rows = [...sum.rows].sort(
      (a, b) =>
        ({ overdue: 0, upcoming: 1, paid: 2 })[a.info.status] -
          { overdue: 0, upcoming: 1, paid: 2 }[b.info.status] ||
        a.info.due.getTime() - b.info.due.getTime(),
    );
    return { cmp, sum, rows, owed, lent, nw, next };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, invs, goals, tabsDue, settings.extra, settings.strategy]);

  if (!listQ.data) return <Loader queries={[listQ]} variant="hero" />;

  const banner = announcement ? <Note tone="announcement">{announcement}</Note> : null;
  if (!all.length)
    return (
      <>
        {banner}
        <HabitBanners />
        <EveningBanner />
        <CardBills />
        <OpenTabsCard />
        <SafeCard link />
        <EmptyState
          level={1}
          title={t('empty_t')}
          actions={
            <>
              <Button variant="primary" onClick={() => open({ kind: 'add' })}>
                {t('add_first')}
              </Button>
              <Button onClick={() => void sample.load()}>{t('load_sample')}</Button>
            </>
          }
        >
          {t('empty_p')}
        </EmptyState>
        <QuickTools />
      </>
    );

  const { cmp, sum, rows, owed, lent, nw, next } = calc;
  const fm = debtFreeMonth(cmp.plan, today);
  const fb = debtFreeMonth(cmp.baseline, today);
  const sooner = cmp.baseline.months === Infinity ? null : cmp.monthsSooner;
  const hasSample =
    all.some((d) => d.isSample) || invs.some((x) => x.isSample) || goals.some((g) => g.isSample);
  const overdue = rows.some((r) => r.info.status === 'overdue');
  const showSavings = (features.invest || features.goals) && (invs.length > 0 || goals.length > 0);
  const invRows = features.invest ? investmentDueRows(invs, today, 15) : [];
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
    <>
      {banner}
      {hasSample && (
        <Note
          action={
            <Button size="sm" onClick={() => void sample.clear()}>
              {t('clear_sample')}
            </Button>
          }
        >
          {t('sample_note')}
        </Note>
      )}
      <HabitBanners />
      <EveningBanner />
      <CardBills />
      <OpenTabsCard />
      <section className={styles.hero} data-tour="debtfree">
        <span className={styles.lbl}>{fm ? t('free_by') : ''}</span>
        <h1 className={styles.big} style={fm ? undefined : { color: 'var(--red)' }}>
          {fm ? formatMonthLong(fm, lang) : t('free_never')}
        </h1>
        {fm && (
          <span className="muted">
            {formatDuration(cmp.plan.months, lang)} · {t('hero_sub')}:{' '}
            {t(settings.strategy === 'snowball' ? 'sn' : 'av')} + {formatMoney(settings.extra)}
            {t('per_mo_s')}
            {sooner !== null && sooner > 0 && (
              <>
                {' · '}
                <b style={{ color: 'var(--ok)' }}>
                  {formatDuration(sooner, lang)} {t('sooner')}
                </b>
              </>
            )}
          </span>
        )}
      </section>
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
      <div className={styles.habits}>
        <SafeCard link />
        <ProgressCard
          debts={all}
          freeBy={fm}
          sooner={sooner}
          salaryDay={spendBudget?.salaryDay ?? null}
        />
      </div>
      <QuickTools />
      <Columns>
        {next ? (
          <Panel className={next.i.status === 'overdue' ? styles.over : undefined}>
            <h2>{t('next_due')}</h2>
            <div className={styles.nextHead}>
              <TypeIcon kind={next.d.type} />
              <div>
                <div style={{ fontWeight: 500 }}>{next.d.name}</div>
                <div className="small muted">{t(typeKey(next.d.type))}</div>
              </div>
            </div>
            <div className={`num ${styles.amt}`}>{formatMoney(next.i.amount)}</div>
            <div className={styles.when}>
              {next.i.status === 'overdue' ? (
                <span className="od">
                  {t('overdue')} · {formatDaysLate(next.i.daysLate, lang)}
                </span>
              ) : (
                `${formatDate(next.i.due, lang)} · ${dayLeft(next.i.daysLeft)}`
              )}
            </div>
            <ButtonRow>
              <Button variant="primary" onClick={() => void actions.markPaid(next.d)}>
                {t('mark_paid')}
              </Button>
              <Button onClick={() => open({ kind: 'pay', id: next.d.id })}>{t('record')}</Button>
            </ButtonRow>
          </Panel>
        ) : (
          <div />
        )}
        <div>
          <h2 style={{ fontSize: 22, marginBottom: 4 }}>{t('this_month')}</h2>
          <List>
            {rows.length ? (
              rows.map((r, i) => {
                const d = r.debt as DebtRecord;
                return (
                  <Row
                    key={d.id}
                    index={i}
                    icon={<TypeIcon kind={d.type} />}
                    title={d.name}
                    subtitle={
                      r.info.status === 'overdue' ? (
                        <span className="od">
                          {t('overdue')} · {formatDaysLate(r.info.daysLate, lang)}
                        </span>
                      ) : r.info.status === 'paid' ? (
                        <>
                          <span className="pd">{t('paid')}</span> ·{' '}
                          {formatDayMonth(r.info.paidCycle, lang)}
                        </>
                      ) : (
                        `${formatDayMonth(r.info.due, lang)} · ${dayLeft(r.info.daysLeft)}`
                      )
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
              })
            ) : (
              <p className="muted">{t('all_clear')}</p>
            )}
          </List>
          {invRows.length > 0 && (
            <>
              <h2 style={{ fontSize: 22, margin: '26px 0 4px' }}>{t('inv_due_h')}</h2>
              <List>
                {invRows.map((o, i) => {
                  const x = o.investment as InvestmentRecord;
                  return (
                    <Row
                      key={`${x.id}-${o.key}`}
                      index={i}
                      icon={<TypeIcon kind={investmentGroup(x)} />}
                      title={x.name}
                      subtitle={
                        o.paid ? (
                          <>
                            <span className="pd">{t('paid')}</span> · {formatDayMonth(o.date, lang)}
                          </>
                        ) : o.overdue ? (
                          <span className="od">
                            {t('overdue')} · {formatDaysLate(daysBetween(o.date, today), lang)}
                          </span>
                        ) : (
                          `${formatDayMonth(o.date, lang)} · ${dayLeft(daysBetween(today, o.date))}`
                        )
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
            </>
          )}
        </div>
      </Columns>
      {sum.rows.length > 0 && (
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
                        r.info.status === 'overdue'
                          ? 'od'
                          : r.info.status === 'paid'
                            ? 'pd'
                            : undefined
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
                  [
                    t('paid_month'),
                    <span className="num pd">{formatMoney(sum.paidThisMonth)}</span>,
                  ],
                  [t('still_due'), <span className="num">{formatMoney(sum.stillDue)}</span>],
                  [t('total'), <span className="num">{formatMoney(sum.totalOwed)}</span>],
                ]}
              />
              <Button onClick={() => void copySummary()}>{t('copy_sum')}</Button>
            </Panel>
          </Columns>
        </Section>
      )}
    </>
  );

  function dayLeft(n: number): string {
    const r = formatDaysLeft(n, lang);
    return 'key' in r ? t(r.key) : r.text;
  }
}
