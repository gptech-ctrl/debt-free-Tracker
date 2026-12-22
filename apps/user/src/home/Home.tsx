import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  comparePlan,
  debtFreeMonth,
  debtProgress,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  formatDuration,
  formatMonthLong,
  investmentDueRows,
  investmentGroup,
  monthSummary,
  startOfDay,
  toLocalISODate,
  daysBetween,
  type MonthRow,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import { OpenTabsCard } from '../spend/Tabs';
import type { DebtRecord, InvestmentRecord } from '@dft/api';
import { Button, EmptyState, List, Meter, Note, Row, TypeIcon } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSample } from '../lib/sample';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { useDebtActions, useDebts, usePlanSettings } from '../debts/data';
import { useSheets } from '../debts/sheets';
import { BillRow } from '../bills/BillList';
import { useBills } from '../bills/data';
import { useGoals, useInvestments, useMarkInvestmentPaid } from '../savings/data';
import { SafeCard } from '../spend/SpendPage';
import { EveningBanner, HabitBanners } from '../habits/Banners';
import { CardBills } from './CardBills';
import { MonthlySpend } from './MonthlySpend';
import { QuickTools } from './QuickTools';
import styles from './home.module.css';

/** Home in four blocks: Safe to spend, Monthly expenditure, Due now, the debt-free card. */
export function Home() {
  const { t, lang } = useI18n();
  const { announcement, features, profile } = useAuth();
  const listQ = useDebts();
  const debts = listQ.data;
  const { data: invs = [] } = useInvestments();
  const { data: goals = [] } = useGoals();
  const { data: bills = [] } = useBills(null);
  const { settings } = usePlanSettings();
  const { open } = useSheets();
  const actions = useDebtActions();
  const payInv = useMarkInvestmentPaid();
  const sample = useSample();
  const online = useOnline();
  const today = startOfDay();
  const all = useMemo(() => debts ?? [], [debts]);
  const calc = useMemo(() => {
    const cmp = comparePlan(all, settings.extra, settings.strategy, today);
    const sum = monthSummary(all, today);
    const rows = [...sum.rows].sort(
      (a, b) =>
        ({ overdue: 0, upcoming: 1, paid: 2 })[a.info.status] -
          { overdue: 0, upcoming: 1, paid: 2 }[b.info.status] ||
        a.info.due.getTime() - b.info.due.getTime(),
    );
    return { cmp, rows };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, settings.extra, settings.strategy]);

  if (!listQ.data) return <Loader queries={[listQ]} variant="hero" />;

  const banner = announcement ? <Note tone="announcement">{announcement}</Note> : null;
  const dueBills = bills
    .filter((b) => b.due.slice(0, 7) <= toLocalISODate(today).slice(0, 7))
    .map((b, i) => <BillRow key={b.id} bill={b} index={i} />);
  if (!all.length)
    return (
      <>
        {banner}
        <HabitBanners />
        <EveningBanner />
        <CardBills />
        <OpenTabsCard />
        {dueBills.length > 0 && (
          <section className={styles.due} aria-labelledby="home-due">
            <h2 id="home-due">{t('hm_due')}</h2>
            <List>{dueBills}</List>
          </section>
        )}
        <SafeCard link />
        <MonthlySpend />
        <EmptyState
          level={1}
          title={t('empty_t')}
          actions={
            <>
              <Button variant="primary" onClick={() => open({ kind: 'add' })}>
                {t('add_first')}
              </Button>
              <Button disabled={!online} onClick={() => void sample.load()}>
                {t('load_sample')}
              </Button>
              <NeedsNet />
            </>
          }
        >
          {t('empty_p')}
        </EmptyState>
        <QuickTools />
      </>
    );

  const { cmp, rows } = calc;
  const fm = debtFreeMonth(cmp.plan, today);
  const sooner = cmp.baseline.months === Infinity ? null : cmp.monthsSooner;
  const hasSample =
    all.some((d) => d.isSample) || invs.some((x) => x.isSample) || goals.some((g) => g.isSample);
  const invRows = features.invest ? investmentDueRows(invs, today, 15) : [];
  const rowAmount = (r: MonthRow) => (r.info.status === 'paid' ? r.info.paidAmount : r.info.amount);
  const prog = debtProgress(all);
  const pct =
    prog.paid + prog.owed > 0 ? Math.round((prog.paid / (prog.paid + prog.owed)) * 100) : 0;
  const hour = new Date().getHours();
  const first = (profile?.fullName ?? '').trim().split(/\s+/)[0] ?? '';

  return (
    <>
      {first && (
        <p className={styles.greet}>
          {t(hour < 12 ? 'hm_morning' : hour < 17 ? 'hm_afternoon' : 'hm_evening', { name: first })}
        </p>
      )}
      {banner}
      {hasSample && (
        <Note
          action={
            <Button size="sm" disabled={!online} onClick={() => void sample.clear()}>
              {t('clear_sample')}
            </Button>
          }
        >
          {t('sample_note')}
        </Note>
      )}
      <HabitBanners />
      <EveningBanner />
      {/* 1. Safe to spend, with the one lime button: Add an expense. */}
      <SafeCard link />
      {/* 2. What each of the last six months cost. */}
      <MonthlySpend />
      {/* 3. Due now: overdue and this month's debts, my rent and bills, card bills, shop tabs and investments. */}
      <section className={styles.due} aria-labelledby="home-due">
        <h2 id="home-due">{t('hm_due')}</h2>
        <CardBills />
        <OpenTabsCard />
        <List>
          {dueBills}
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
          {invRows.map((o, i) => {
            const x = o.investment as InvestmentRecord;
            return (
              <Row
                key={`${x.id}-${o.key}`}
                index={rows.length + i}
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
      </section>
      {/* 4. The debt-free card: the date, the share paid, and a thin bar. It opens Debts. */}
      <Link to="/debts" className={styles.hero} data-tour="debtfree">
        <span className={styles.lbl}>{fm ? t('free_by') : ''}</span>
        <h1 className={styles.big} style={fm ? undefined : { color: 'var(--red)' }}>
          {fm ? formatMonthLong(fm, lang) : t('free_never')}
        </h1>
        {fm && (
          <span className={styles.heroSub}>
            {formatDuration(cmp.plan.months, lang)} · {t('hero_sub')}:{' '}
            {t(settings.strategy === 'snowball' ? 'sn' : 'av')} + {formatMoney(settings.extra)}
            {t('per_mo_s')}
            {sooner !== null && sooner > 0 && (
              <>
                {' · '}
                <b>
                  {formatDuration(sooner, lang)} {t('sooner')}
                </b>
              </>
            )}
          </span>
        )}
        <span className={styles.pct}>{t('hm_pct', { n: pct })}</span>
        <Meter value={pct / 100} label={t('hm_pct', { n: pct })} />
      </Link>
    </>
  );

  function dayLeft(n: number): string {
    const r = formatDaysLeft(n, lang);
    return 'key' in r ? t(r.key) : r.text;
  }
}
