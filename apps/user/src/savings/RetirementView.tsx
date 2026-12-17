import { ageOn, grows, investmentValue, retirementPlan, startOfDay } from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import type { RetirementSettings } from '@dft/api';
import {
  ChartLegend,
  Checkbox,
  Disclaimer,
  Field,
  Panel,
  PayoffChart,
  StatTile,
  StatTiles,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useInvestments, useSavingsSettings } from './data';
import { SavingsSubnav } from './SavingsPage';
import { useDraft } from './useDraft';
import styles from './savings.module.css';

const FIELDS: readonly [
  keyof RetirementSettings,
  'r_age' | 'r_retage' | 'r_life' | 'r_exp' | 'r_inf' | 'r_pre' | 'r_post' | 'r_step',
  number,
  number,
  number,
][] = [
  ['age', 'r_age', 18, 80, 1],
  ['ret_age', 'r_retage', 30, 80, 1],
  ['life', 'r_life', 50, 100, 1],
  ['exp', 'r_exp', 0, 1e9, 1000],
  ['infl', 'r_inf', 0, 15, 0.5],
  ['pre', 'r_pre', 0, 20, 0.5],
  ['post', 'r_post', 0, 15, 0.5],
  ['step', 'r_step', 0, 25, 1],
];

/** Retirement planner (§7.8, §11.9). */
export function RetirementView() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const { data: invs = [] } = useInvestments();
  const { data, save, query } = useSavingsSettings();
  const today = startOfDay();
  // Age defaults to the date of birth until the user changes it.
  const stored = data && {
    ...data.retirement,
    age: data.retirement.age_set
      ? data.retirement.age
      : (ageOn(profile?.dob, today) ?? data.retirement.age),
  };
  const [R, setR] = useDraft<RetirementSettings>(stored, (v) => save({ retirement: v }));
  if (!R) return <Loader queries={[query]} variant="form" />;
  const c = retirementPlan(
    {
      age: R.age,
      retireAge: R.ret_age,
      planUntil: R.life,
      expenses: R.exp,
      inflationPct: R.infl,
      preReturnPct: R.pre,
      postReturnPct: R.post,
      stepUpPct: R.step,
      otherSavings: R.other,
      includeInvestments: R.use_inv,
    },
    invs,
    today,
  );
  const tagged = invs.filter((x) => x.forRetirement && grows(x) && !x.closed);
  const set = (k: keyof RetirementSettings, v: number | boolean) =>
    setR((o) => ({ ...o, [k]: v, ...(k === 'age' ? { age_set: true } : {}) }));

  return (
    <>
      <SavingsSubnav />
      <h1 style={{ fontSize: 'clamp(30px,4vw,40px)' }}>{t('ret_h')}</h1>
      <p className="muted" style={{ margin: '6px 0 16px', maxWidth: '64ch' }}>
        {t('ret_lead')}
      </p>
      <section aria-live="polite">
        <span className="muted">
          {t('r_then', {
            now: formatMoney(R.exp),
            then: formatMoney(c.expenseAtRetirement),
            a: c.retireAge,
          })}
        </span>
        <div className={styles.big}>
          {t('r_need', { c: formatCompact(c.corpus), a: c.retireAge })}
        </div>
      </section>
      <PayoffChart
        plan={c.withSipPath}
        base={c.currentPath}
        baseOnTop
        start={today}
        locale={locale}
        formatAxis={(v) => formatCompact(v)}
        label={t('ret_h')}
      />
      <ChartLegend
        items={[
          { label: t('r_with') },
          { label: t('r_cur'), dashed: true },
          { label: `${c.retireAge} → ${c.retirementDate.getFullYear()}` },
        ]}
      />
      <StatTiles>
        <StatTile label={t('r_proj')}>
          <b className="num">{formatCompact(c.atRetirement)}</b>
          <span>{t('r_from', { x: formatMoney(c.investmentsNow) })}</span>
        </StatTile>
        <StatTile label={t('r_gap')}>
          <b className="num" style={{ color: c.shortfall ? 'var(--red)' : 'var(--ok)' }}>
            {c.shortfall ? formatCompact(c.shortfall) : formatMoney(0)}
          </b>
          <span>
            {c.shortfall
              ? c.runOutAge !== null
                ? t('r_lasts', { a: c.runOutAge })
                : ''
              : t('r_covered')}
          </span>
        </StatTile>
        <StatTile label={t('r_sip')}>
          <b className="num" style={{ color: 'var(--blue)' }}>
            {formatMoney(c.flatSip)}
          </b>
          {c.shortfall > 0 && (
            <span>
              {t('r_rising', { s: R.step })} <b className="num">{formatMoney(c.stepUpSip)}</b>
            </span>
          )}
        </StatTile>
      </StatTiles>
      {!c.shortfall && (
        <p className="small" style={{ color: 'var(--ok)', fontWeight: 600, marginTop: -10 }}>
          {t('r_lasts_ok', { a: c.planUntil })}
        </p>
      )}
      <Panel title={t('r_inputs')} style={{ marginTop: 18 }}>
        <div className={styles.inputs}>
          {FIELDS.map(([k, label, min, max, step]) => (
            <Field key={k} label={t(label)}>
              <input
                type="number"
                inputMode="decimal"
                min={min}
                max={max}
                step={step}
                value={R[k] as number}
                onChange={(e) => set(k, Number(e.target.value) || 0)}
              />
            </Field>
          ))}
          <Field label={t('r_other')} hint={t('r_other_h')}>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={R.other}
              onChange={(e) => set('other', Number(e.target.value) || 0)}
            />
          </Field>
        </div>
        <Checkbox
          checked={R.use_inv}
          onChange={(e) => set('use_inv', e.target.checked)}
          label={
            <>
              {t('r_useinv')}{' '}
              <span className="muted small">
                ({tagged.length} ·{' '}
                {formatMoney(tagged.reduce((s, x) => s + investmentValue(x, today, today), 0))})
              </span>
            </>
          }
        />
      </Panel>
      <Disclaimer>{t('r_assume')}</Disclaimer>
    </>
  );
}
