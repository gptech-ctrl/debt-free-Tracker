import {
  BUCKETS,
  budgetCheck,
  bucketAmounts,
  emergencyFund,
  formatDuration,
  freedomNumber,
  homeLoanEmi,
  presetSplit,
  splitTotal,
  splitValid,
  type Preset,
} from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import type { BudgetSettings } from '@dft/api';
import {
  BUCKET_COLORS,
  Button,
  ButtonRow,
  Chip,
  Columns,
  Disclaimer,
  Field,
  Meter,
  OptionCard,
  Panel,
  Section,
  SplitBar,
  levelColor,
  PageTitle,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts, usePlanSettings } from '../debts/data';
import { useSavingsSettings } from './data';
import { SavingsSubnav } from './SavingsPage';
import { useDraft } from './useDraft';
import { SalaryJars } from '../tools/SalaryJars';
import styles from './savings.module.css';
import { RouterLink } from '../lib/RouterLink';

const PRESETS: readonly Preset[] = ['jars', 'six', 'five', 'india', 'custom'];

/** Budget rules (§7.10). */
export function BudgetView() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const { data: debts = [] } = useDebts();
  const plan = usePlanSettings();
  const { data, save, query } = useSavingsSettings();
  const stored = data && {
    ...data.budget,
    income: data.budget.income || Math.round((profile?.annualIncome ?? 0) / 12),
  };
  const [b, setB] = useDraft<BudgetSettings>(stored, (v) => save({ budget: v }));
  if (!b) return <Loader queries={[query]} variant="form" />;
  const set = <K extends keyof BudgetSettings>(k: K, v: BudgetSettings[K]) =>
    setB((o) => ({ ...o, [k]: v }));
  const sp = presetSplit(b.preset, b.custom);
  const amt = bucketAmounts(b.income, sp);
  const tot = splitTotal(sp);
  const chk = budgetCheck({
    income: b.income,
    split: sp,
    housing: b.housing,
    essentialsSpend: b.essentials,
    debts,
  });
  const ef = emergencyFund(b.essentials, b.emergency, amt.goals);
  const fr = freedomNumber(b.income, amt.inv, b.withdrawal_rate, b.invested_now, b.real_return);
  const homeEmi = homeLoanEmi(debts);
  const lvl = { good: 'good', caution: 'caution', high: 'high' } as const;
  const rows = [
    [t('c_housing'), chk.housing, t('c_housing_rule')],
    [t('c_emi'), chk.emis, t('c_emi_rule')],
    [t('c_ess'), chk.essentials, `${t('c_ess_rule')} ${formatMoney(amt.ess)}`],
  ] as const;

  return (
    <>
      <PageTitle
        back={{ href: '/more', label: t('nav_more') }}
        linkComponent={RouterLink}
        lead={t('b_lead')}
      >
        {t('budget_h')}
      </PageTitle>
      <SavingsSubnav />
      <Columns ratio="1-1">
        <Field label={t('income')}>
          <input
            className={styles.bigin}
            type="number"
            min={0}
            step={1000}
            inputMode="numeric"
            value={b.income}
            onChange={(e) => set('income', Number(e.target.value) || 0)}
          />
        </Field>
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>
            {t('rule_set')}
          </div>
          <div
            className={styles.inputs}
            style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
          >
            {PRESETS.map((k) => (
              <OptionCard
                key={k}
                pressed={b.preset === k}
                title={t(`p_${k}`)}
                description={t(`p_${k}_d`)}
                onClick={() => set('preset', k)}
              />
            ))}
          </div>
        </div>
      </Columns>
      <SalaryJars
        income={b.income}
        split={sp}
        hint={b.preset === 'jars' ? undefined : t('jars_try')}
      />
      <div style={{ margin: '18px 0 8px' }}>
        <SplitBar
          label={t('budget_h')}
          parts={BUCKETS.filter((k) => sp[k] > 0).map((k) => ({
            value: sp[k],
            color: BUCKET_COLORS[k],
            text: sp[k] >= 5 ? `${sp[k]}%` : undefined,
          }))}
        />
      </div>
      <div>
        {BUCKETS.map((k) => (
          <div key={k} className={styles.brule}>
            <span className={styles.sw} style={{ background: BUCKET_COLORS[k] }} />
            <div>
              <div style={{ fontWeight: 500 }}>{t(`b_${k}`)}</div>
              <div className="small muted">{t(`b_${k}_d`)}</div>
            </div>
            {b.preset === 'custom' ? (
              <label className={styles.pct}>
                <input
                  type="number"
                  min={0}
                  max={100}
                  inputMode="numeric"
                  aria-label={`${t(`b_${k}`)} %`}
                  value={b.custom[k]}
                  onChange={(e) => set('custom', { ...b.custom, [k]: Number(e.target.value) || 0 })}
                />
                %
              </label>
            ) : (
              <span className="num muted">{sp[k]}%</span>
            )}
            <span className={`num ${styles.amtcell}`}>
              {formatMoney(amt[k])}
              <small className="muted">{t('per_month')}</small>
            </span>
          </div>
        ))}
      </div>
      {!splitValid(sp) && (
        <p role="alert" style={{ color: 'var(--red)' }}>
          {t('must_100')} {t('total_pct')}: {tot}%
        </p>
      )}
      <Section title={t('check_h')}>
        <div className={styles.inputs}>
          <Field
            label={t('housing')}
            hint={b.housing == null && homeEmi ? t('housing_h') : undefined}
          >
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={b.housing ?? homeEmi}
              onChange={(e) =>
                set('housing', e.target.value === '' ? null : Number(e.target.value) || 0)
              }
            />
          </Field>
          <Field label={t('ess_spend')}>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={b.essentials}
              onChange={(e) => set('essentials', Number(e.target.value) || 0)}
            />
          </Field>
        </div>
        {rows.map(([name, r, rule]) => (
          <div key={name} className={styles.crow}>
            <div className={styles.ctop}>
              <span style={{ fontWeight: 500 }}>{name}</span>
              <span style={{ color: levelColor(r.level) }}>
                <span className="num">{Math.round(r.pct * 100)}%</span>{' '}
                <b className="small">{t(lvl[r.level])}</b>
              </span>
            </div>
            <Meter value={Math.min(1, r.pct)} level={r.level} label={name} />
            <div className="small muted" style={{ marginTop: 4 }}>
              {formatMoney(r.value)}
              {t('per_month')} · {rule}
            </div>
          </div>
        ))}
        <div className={styles.crow} style={{ borderBottom: 0 }}>
          <div className={styles.ctop}>
            <span style={{ fontWeight: 500 }}>{t('c_debt')}</span>
            <b className="num">
              {formatMoney(chk.debtBudget)}
              {t('per_month')}
            </b>
          </div>
          <div className="small muted">
            {t('c_nonh')}: {formatMoney(chk.minimumsExHome)}
          </div>
          <p style={{ margin: '8px 0 0' }}>
            {chk.hasDebtLine ? (
              chk.debtDiff >= 0 ? (
                t('debt_extra', { x: formatMoney(chk.debtDiff) })
              ) : (
                <span style={{ color: 'var(--red)' }}>
                  {t('debt_short', { x: formatMoney(-chk.debtDiff) })}
                </span>
              )
            ) : (
              t('debt_none')
            )}
          </p>
          {chk.hasDebtLine && chk.debtDiff > 0 && (
            <ButtonRow>
              <Button
                variant="primary"
                onClick={() => plan.save({ ...plan.settings, extra: chk.debtDiff })}
              >
                {t('apply_x', { x: formatMoney(chk.debtDiff) })}
              </Button>
            </ButtonRow>
          )}
          {plan.settings.extra === chk.debtDiff && chk.debtDiff > 0 && (
            <p className="small pd">{t('applied')}</p>
          )}
        </div>
      </Section>
      <Columns ratio="1-1">
        <Panel title={t('efund_h')}>
          <Field label={t('efund_have')}>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={b.emergency}
              onChange={(e) => set('emergency', Number(e.target.value) || 0)}
            />
          </Field>
          <div style={{ display: 'flex', gap: 24, marginTop: 14 }}>
            <div>
              <div className="small muted">{t('efund_target')}</div>
              <b className="num">
                {formatCompact(ef.targetLow)}–{formatCompact(ef.targetHigh)}
              </b>
            </div>
            <div>
              <div className="small muted">{t('efund_have_s')}</div>
              <b className="num">{formatCompact(b.emergency)}</b>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <Meter
              value={ef.targetHigh ? Math.min(1, b.emergency / ef.targetHigh) : 0}
              marker={0.5}
              color="var(--ok)"
              label={t('efund_h')}
            />
          </div>
          <p className="small" style={{ margin: '6px 0 0' }}>
            {t('ef_cover', { n: ef.monthsCovered.toFixed(1) })}
            {ef.monthsTo3 !== null &&
              ` · ${t('ef_fill', { x: formatMoney(amt.goals), d: formatDuration(ef.monthsTo3, lang) })}`}
          </p>
        </Panel>
        <Panel title={t('free_h')}>
          <div className="small muted" style={{ marginBottom: 6 }}>
            {t('wr')}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[4, 3.5, 3].map((w) => (
              <Chip
                key={w}
                pressed={b.withdrawal_rate === w}
                onClick={() => set('withdrawal_rate', w)}
              >
                {w}% · ×{Math.round(1200 / w)}
              </Chip>
            ))}
          </div>
          <p className="small muted" style={{ margin: '6px 0 10px' }}>
            {t('wr_note')}
          </p>
          <div className={styles.inputs}>
            <Field label={t('inv_now')}>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={b.invested_now}
                onChange={(e) => set('invested_now', Number(e.target.value) || 0)}
              />
            </Field>
            <Field label={t('ret')}>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                inputMode="decimal"
                value={b.real_return}
                onChange={(e) => set('real_return', Number(e.target.value) || 0)}
              />
            </Field>
          </div>
          <div className={styles.eq}>
            <span className={styles.box}>
              <small>{t('spending')}</small>
              <span className="num">{formatMoney(fr.spending)}</span>
            </span>
            ×
            <span className={styles.box}>
              <small>{b.withdrawal_rate}%</small>
              <span className="num">{Math.round(fr.multiplier)}</span>
            </span>
            =
            <span className={`${styles.box} ${styles.out}`}>
              <small>{t('freedom')}</small>
              <span className="num">{formatCompact(fr.target)}</span>
            </span>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {t('spending')}: {t('spending_h')} · {t('todays')}
          </p>
          <p style={{ margin: '10px 0 0', fontWeight: 500 }}>
            {fr.months !== Infinity ? (
              t('reach_txt', { x: formatMoney(amt.inv), d: formatDuration(fr.months, lang) })
            ) : (
              <span style={{ color: 'var(--red)' }}>{t('reach_never')}</span>
            )}
          </p>
        </Panel>
      </Columns>
      <Disclaimer>{t('b_disc')}</Disclaimer>
    </>
  );
}
