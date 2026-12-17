import { jarAmounts, jarPercents, type Split } from '@dft/core';
import { BUCKET_COLORS, SplitBar } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import styles from './tools.module.css';

const JARS = [
  { key: 'needs', color: BUCKET_COLORS.ess },
  { key: 'wants', color: BUCKET_COLORS.fun },
  { key: 'savings', color: BUCKET_COLORS.inv },
] as const;

/** Needs / Wants / Savings from a monthly income; recalculates as the income is typed. */
export function SalaryJars({
  income,
  split,
  hint,
}: {
  income: number;
  split: Split;
  hint?: string;
}) {
  const { t } = useI18n();
  const pct = jarPercents(split);
  const amt = jarAmounts(income, split);
  return (
    <section className={styles.jars} aria-labelledby="jars-h">
      <h2 id="jars-h" className={styles.h2}>
        {t('jars_h')}
      </h2>
      <p className="small muted" style={{ margin: '2px 0 10px' }}>
        {t('jars_p')}
      </p>
      <SplitBar
        label={t('jars_h')}
        parts={JARS.filter((j) => pct[j.key] > 0).map((j) => ({
          value: pct[j.key],
          color: j.color,
          text: pct[j.key] >= 5 ? `${pct[j.key]}%` : undefined,
        }))}
      />
      <ul className={styles.jarList}>
        {JARS.map((j) => (
          <li key={j.key} data-jar={j.key}>
            <span className={styles.dot} style={{ background: j.color }} aria-hidden="true" />
            <span>
              <b>{t(`jar_${j.key}`)}</b> <span className="muted num">{pct[j.key]}%</span>
              <span className="small muted" style={{ display: 'block' }}>
                {t(`jar_${j.key}_d`)}
              </span>
            </span>
            <b className="num">{formatMoney(amt[j.key])}</b>
          </li>
        ))}
      </ul>
      {hint && (
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          {hint}
        </p>
      )}
    </section>
  );
}
