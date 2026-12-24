import {
  billSpends,
  breakdown,
  cycleBack,
  monthlySpend,
  startOfDay,
  toLocalISODate,
  type Spend,
} from '@dft/core';
import { HBars, Panel, VBars } from '@dft/ui';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useBills } from '../bills/data';
import { useI18n } from '../lib/i18n';
import { formatCompact, formatMoney } from '../lib/money';
import { JAR_COLORS, useCategoryName } from '../spend/categories';
import { useSpendBudget, useSpends } from '../spend/data';
import styles from './home.module.css';

const BARS = { quarter: 3, half: 6, year: 12 } as const;
type Range = 'month' | keyof typeof BARS;

/** Home's short form: this month's total and days; the whole card opens Spending. */
export function MonthGlance() {
  return <MonthlySpend glance />;
}

/** Spending by salary month, or this month day by day. Hidden until there is a spend. */
export function MonthlySpend({ glance }: { glance?: boolean }) {
  const { t, locale } = useI18n();
  const b = useSpendBudget();
  const [range, setRange] = useState<Range>('month');
  const { data: spends } = useSpends(b?.salaryDay ?? null);
  // Older months are fetched only when Year is picked.
  const long = useSpends(b?.salaryDay ?? null, BARS.year, range === 'year').data;
  const { data: bills = [] } = useBills(null);
  if (!b || !spends) return null;
  const today = startOfDay();
  // Unpaid rent and bills count on their due date, up to the end of this salary month.
  const due = billSpends(
    bills,
    cycleBack(today, b.salaryDay, BARS.year - 1).start,
    cycleBack(today, b.salaryDay, 0).end,
    long ?? spends,
  );
  const all = [...spends, ...due];
  if (!monthlySpend(all, today, b.salaryDay, BARS.half).some((m) => m.total)) return null;
  const list = range === 'year' ? long && [...long, ...due] : all;
  if (glance)
    return (
      <Link to="/spend" className={styles.glance}>
        <h2>{t('hm_spent_h')}</h2>
        <ThisMonth spends={all} salaryDay={b.salaryDay} glance />
      </Link>
    );
  return (
    <Panel>
      <div className={styles.spentHead}>
        <h2>{t('hm_spent_h')}</h2>
        <select
          aria-label={t('hm_range')}
          value={range}
          onChange={(e) => setRange(e.target.value as Range)}
        >
          {(['month', 'quarter', 'half', 'year'] as const).map((value) => (
            <option key={value} value={value}>
              {t(`hm_r_${value}`)}
            </option>
          ))}
        </select>
      </div>
      {range === 'month' ? (
        <ThisMonth spends={all} salaryDay={b.salaryDay} />
      ) : list ? (
        <Months months={monthlySpend(list, today, b.salaryDay, BARS[range])} locale={locale} />
      ) : (
        <p className="muted">…</p>
      )}
    </Panel>
  );
}

function Months({ months, locale }: { months: { month: Date; total: number }[]; locale: string }) {
  const { t } = useI18n();
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short' });
  const bars = months.map((m) => ({ name: fmt.format(m.month), total: m.total }));
  return (
    <VBars
      label={`${t('hm_spent_h')}: ${bars.map((m) => `${m.name} ${formatMoney(m.total)}`).join(', ')}`}
      bars={bars.map((m, i) => ({
        label: m.name,
        value: m.total,
        // Twelve amounts don't fit side by side on a phone.
        display: bars.length > 6 && !m.total ? '' : formatCompact(m.total),
        title: `${m.name}: ${formatMoney(m.total)}`,
        color: i === bars.length - 1 ? 'var(--fill)' : 'var(--field-line)',
      }))}
    />
  );
}

/** This salary month: total, daily average, the biggest day, every day and every category. */
function ThisMonth({
  spends,
  salaryDay,
  glance,
}: {
  spends: Spend[];
  salaryDay: number | null;
  glance?: boolean;
}) {
  const { t, locale } = useI18n();
  const catName = useCategoryName(useSpendBudget()?.funds ?? []);
  const today = startOfDay();
  const cycle = cycleBack(today, salaryDay, 0);
  // Savings aren't expenditure, as in the monthly bars.
  const spent = spends.filter((e) => e.jar !== 'savings');
  const { total, byCategory } = breakdown(spent, cycle);
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const days = Array.from({ length: cycle.length }, (_, i) => {
    const date = new Date(
      cycle.start.getFullYear(),
      cycle.start.getMonth(),
      cycle.start.getDate() + i,
    );
    const iso = toLocalISODate(date);
    const sum = spent.reduce((s, e) => s + (e.spentOn === iso ? e.amount : 0), 0);
    return { date, sum };
  });
  const passed = days.filter((d) => d.date <= today).length;
  // The average is of money already spent: bills still to pay are left out.
  const paid = breakdown(
    spent.filter((e) => !e.id.startsWith('bill:') && e.spentOn <= toLocalISODate(today)),
    cycle,
  ).total;
  const top = days.reduce((a, d) => (d.sum > a.sum ? d : a));
  return (
    <>
      <dl className={styles.facts}>
        <div>
          <dt>{t('hm_total')}</dt>
          <dd className="num">{formatMoney(total)}</dd>
        </div>
        <div hidden={glance}>
          <dt>{t('hm_avg_day')}</dt>
          <dd className="num">{formatMoney(Math.round(paid / Math.max(1, passed)))}</dd>
        </div>
        {!glance && top.sum > 0 && (
          <div>
            <dt>{t('hm_top_day')}</dt>
            <dd className="num">
              {formatMoney(top.sum)} · {fmt.format(top.date)}
            </dd>
          </div>
        )}
      </dl>
      <VBars
        dense
        label={`${t('hm_spent_h')}, ${t('hm_r_month')}: ${days
          .filter((d) => d.sum)
          .map((d) => `${fmt.format(d.date)} ${formatMoney(d.sum)}`)
          .join(', ')}`}
        bars={days.map((d, i) => ({
          // Every fifth day is named; all of them would run into each other.
          label: i % 5 === 0 ? String(d.date.getDate()) : '\u00a0',
          value: d.sum,
          title: `${fmt.format(d.date)}: ${formatMoney(d.sum)}`,
          color: d.date.getTime() === today.getTime() ? 'var(--fill)' : 'var(--field-line)',
        }))}
      />
      <div className={styles.cats} hidden={glance}>
        <HBars
          rows={byCategory.map((c) => ({
            label: catName(c.category),
            value: c.amount,
            display: formatCompact(c.amount),
            color: JAR_COLORS[c.jar],
          }))}
        />
      </div>
    </>
  );
}
