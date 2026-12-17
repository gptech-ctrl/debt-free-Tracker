import { useEffect, useMemo, useState } from 'react';
import {
  debtFreeMonth,
  formatDuration,
  formatMonthLong,
  formatMonthShort,
  isActive,
  simulatePayoff,
  startOfDay,
  addMonthsStart,
  type Strategy,
} from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import { ChartLegend, Columns, DataTable, OptionCard, OptionGrid, PayoffChart, Tag } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts, usePlanSettings } from './data';
import { DebtsSubnav } from './DebtsPage';
import { DebtsEmpty } from './MyDebts';
import styles from './debts.module.css';

/** Payoff plan: strategy, extra amount, debt-free date, comparison and order (§7.2, §11.1). */
export function PlanView() {
  const { t, lang, locale } = useI18n();
  const listQ = useDebts();
  const debts = listQ.data ?? [];
  const { settings, save } = usePlanSettings();
  const [extra, setExtra] = useState(settings.extra);
  useEffect(() => setExtra(settings.extra), [settings.extra]);
  // Save the extra amount once the user stops changing it.
  useEffect(() => {
    if (extra === settings.extra) return;
    const h = setTimeout(() => save({ ...settings, extra }), 500);
    return () => clearTimeout(h);
  }, [extra, settings, save]);

  const today = startOfDay();
  const owed = debts.filter((d) => isActive(d) && d.type !== 'lent');
  const r = useMemo(() => {
    const plan = simulatePayoff(debts, extra, settings.strategy, today);
    const base = simulatePayoff(debts, 0, null, today);
    const av = simulatePayoff(debts, extra, 'avalanche', today);
    const sn = simulatePayoff(debts, extra, 'snowball', today);
    return { plan, base, av, sn };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debts, extra, settings.strategy]);

  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  if (!owed.length) return <DebtsEmpty />;

  const { plan, base, av, sn } = r;
  const fm = debtFreeMonth(plan, today);
  const fb = debtFreeMonth(base, today);
  const saveM = base.months === Infinity ? null : base.months - plan.months;
  const saveI = base.interest - plan.interest;
  const win: 'av' | 'sn' = av.interest <= sn.interest ? 'av' : 'sn';
  const order = [...plan.items].sort((a, b) => (a.doneMonth ?? 1e9) - (b.doneMonth ?? 1e9));
  const setStrategy = (s: Strategy) => save({ strategy: s, extra });
  const rows = [
    { k: 'av' as const, r: av },
    { k: 'sn' as const, r: sn },
    { k: 'min_only' as const, r: base },
  ];

  return (
    <>
      <DebtsSubnav />
      <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', marginBottom: 16 }}>{t('plan_h')}</h1>
      <Columns ratio="1-1">
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>
            {t('strategy')}
          </div>
          <OptionGrid>
            <OptionCard
              pressed={settings.strategy === 'avalanche'}
              title={t('av')}
              description={t('av_d')}
              onClick={() => setStrategy('avalanche')}
            />
            <OptionCard
              pressed={settings.strategy === 'snowball'}
              title={t('sn')}
              description={t('sn_d')}
              onClick={() => setStrategy('snowball')}
            />
          </OptionGrid>
        </div>
        <div>
          <label className="small" htmlFor="extraN" style={{ fontWeight: 500 }}>
            {t('extra')}
          </label>
          <div className={styles.extraRow}>
            <input
              type="range"
              min={0}
              max={50000}
              step={500}
              value={Math.min(50000, extra)}
              aria-label={t('extra')}
              onChange={(e) => setExtra(Number(e.target.value))}
            />
            <input
              id="extraN"
              type="number"
              min={0}
              step={500}
              inputMode="numeric"
              value={extra}
              onChange={(e) => setExtra(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <p className="small muted" style={{ margin: '4px 0 0' }}>
            {t('rollover')}
          </p>
        </div>
      </Columns>
      <section style={{ marginTop: 22 }} aria-live="polite">
        <span className="small muted">{fm ? t('debt_free') : ''}</span>
        <div className={styles.hero} style={fm ? undefined : { color: 'var(--red)' }}>
          {fm ? formatMonthLong(fm, lang) : t('free_never')}
        </div>
        <p className={styles.saves}>
          {fm && ((saveM ?? 0) > 0 || saveI > 1) ? (
            <>
              <b>
                {saveM === null ? '' : `${formatDuration(saveM, lang)} ${t('sooner')}, `}
                {formatMoney(saveI)} {t('less_int')}
              </b>{' '}
              {t('than_min')}
            </>
          ) : (
            t('same_as_min')
          )}
        </p>
      </section>
      <PayoffChart
        plan={plan.series}
        base={base.series.slice(0, 601)}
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
      <Columns ratio="1-1">
        <div>
          <h2 style={{ fontSize: 22, marginBottom: 8 }}>{t('compare')}</h2>
          <DataTable
            rows={rows}
            rowKey={(x) => x.k}
            stack={false}
            highlight={(x) => x.k === win}
            columns={[
              {
                key: 'n',
                header: '',
                cell: (x) => (
                  <>
                    {t(x.k)}
                    {x.k === win && Math.abs(av.interest - sn.interest) > 1 && (
                      <Tag tone="ok">{t('better')}</Tag>
                    )}
                  </>
                ),
              },
              {
                key: 'f',
                header: t('debt_free'),
                cell: (x) => (
                  <span className="num">
                    {debtFreeMonth(x.r, today)
                      ? formatMonthShort(debtFreeMonth(x.r, today)!, lang)
                      : '—'}
                  </span>
                ),
              },
              {
                key: 'i',
                header: t('total_int'),
                align: 'right',
                cell: (x) => (
                  <span className="num">
                    {x.r.months === Infinity ? '—' : formatMoney(x.r.interest)}
                  </span>
                ),
              },
            ]}
          />
        </div>
        <div>
          <h2 style={{ fontSize: 22, marginBottom: 8 }}>{t('order')}</h2>
          <ol className={styles.order}>
            {order.map((x) => (
              <li key={x.debt.id}>
                <div>
                  <div style={{ fontWeight: 500 }}>{x.debt.name}</div>
                  <div className="small muted">
                    {formatMoney(x.debt.balance)} · {+(x.debt.rate ?? 0) || 0}%
                  </div>
                </div>
                <div className={styles.amt}>
                  <small className="muted">{t('done_by')}</small>
                  <span className="num">
                    {x.doneMonth === null
                      ? '—'
                      : formatMonthShort(addMonthsStart(today, x.doneMonth), lang)}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Columns>
    </>
  );
}
