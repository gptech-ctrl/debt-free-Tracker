import { Link } from 'react-router-dom';
import {
  MONEY_DATE_STEPS,
  formatMonthLong,
  startOfDay,
  toISOMonth,
  toggleMoneyDateStep,
  type MoneyDateStep,
} from '@dft/core';
import { Checkbox, Disclaimer, PageTitle, Panel } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useHabits } from '../spend/data';
import styles from './habits.module.css';

const LINKS: Record<MoneyDateStep, string> = {
  paid: '/debts',
  balances: '/debts',
  spending: '/spend',
  jars: '/savings/budget',
  savings: '/savings/investments',
  next: '/debts/plan',
};

/** Money Date: 15 minutes once a month to look at the numbers (rule 10). */
export function MoneyDatePage() {
  const { t, lang } = useI18n();
  const { data, save, query } = useHabits();
  const today = startOfDay();
  const month = toISOMonth(today);
  if (!data) return <Loader queries={[query]} variant="form" />;
  const done = new Set(data.money_dates[month] ?? []);
  const past = Object.entries(data.money_dates)
    .filter(([m]) => m < month)
    .sort(([a], [b]) => (a < b ? 1 : -1));
  return (
    <>
      <PageTitle lead={t('md_lead')}>{t('md_h')}</PageTitle>
      <Panel title={formatMonthLong(today, lang)}>
        <p className="small muted" style={{ marginTop: 0 }} role="status">
          {t('md_progress', { n: done.size, m: MONEY_DATE_STEPS.length })}
        </p>
        <ol className={styles.steps}>
          {MONEY_DATE_STEPS.map((s) => (
            <li key={s}>
              <Checkbox
                label={t(`md_${s}`)}
                checked={done.has(s)}
                onChange={() =>
                  void save({ money_dates: toggleMoneyDateStep(data.money_dates, month, s) })
                }
              />
              <Link className={styles.go} to={LINKS[s]}>
                {t('md_open')}
              </Link>
            </li>
          ))}
        </ol>
        {done.size === MONEY_DATE_STEPS.length && <p className={styles.done}>{t('md_done')}</p>}
      </Panel>
      {past.length > 0 && (
        <Panel title={t('md_past')}>
          <ul className={styles.past}>
            {past.map(([m, steps]) => (
              <li key={m}>
                <span>{formatMonthLong(new Date(`${m}-01T00:00:00`), lang)}</span>
                <b className="num">
                  {steps.length}/{MONEY_DATE_STEPS.length}
                </b>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <p className="small">
        <Link to="/reminders">{t('md_remind')}</Link>
      </p>
      <Disclaimer>{t('b_disc')}</Disclaimer>
    </>
  );
}
