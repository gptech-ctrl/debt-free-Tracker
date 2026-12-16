import { useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import {
  PRESETS,
  formatDuration,
  formatMonthLong,
  hikeSplit,
  loanPayoff,
  moneyRules,
  yearlyCost,
  type Every,
} from '@dft/core';
import {
  AppHeader,
  AppMain,
  Button,
  ButtonRow,
  ChipGroup,
  Disclaimer,
  Field,
  FieldGrid,
  Panel,
  Section,
  StatTile,
  StatTiles,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useSavingsSettings } from '../savings/data';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { SalaryJars } from './SalaryJars';
import authStyles from '../auth/auth.module.css';
import styles from './tools.module.css';

/** Largest number a tool accepts, so a pasted link can't freeze the page. */
const MAX = 1e10;
const num = (s: string | null | undefined): number => Math.min(MAX, Math.max(0, Number(s) || 0));
/** A number from the link, kept as text for the input; `fallback` when missing or not a number. */
function param(q: URLSearchParams, k: string, fallback: string): string {
  const v = q.get(k);
  if (v == null || v.trim() === '' || !Number.isFinite(Number(v))) return fallback;
  return String(num(v));
}

function NumField({
  label,
  value,
  onChange,
  step,
  hint,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step?: number;
  hint?: string;
  max?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        min={0}
        max={max}
        step={step ?? 1}
        inputMode={step && step < 1 ? 'decimal' : 'numeric'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

const TOOLS = [
  { path: 'rules', label: 'tl_rules' },
  { path: 'loan', label: 'tl_loan' },
  { path: 'small', label: 'tl_small' },
  { path: 'hike', label: 'tl_hike' },
] as const;

/**
 * Free money tools, open without an account (links from the reels land here).
 * Nothing is sent anywhere; numbers can be prefilled from the link, e.g. #/tools/loan?bal=48600.
 */
export function ToolsPage() {
  const { t, lang, setLang } = useI18n();
  const { status, features } = useAuth();
  const signedIn = status === 'signedIn';
  return (
    <>
      <AppHeader
        appName={t('app')}
        right={
          <span className={styles.head}>
            <Link className={styles.headLink} to={signedIn ? '/' : '/signin'}>
              {signedIn ? t('tl_back') : t('au_signin')}
            </Link>
            <button
              type="button"
              className={authStyles.langBtn}
              lang={lang === 'en' ? 'ml' : 'en'}
              onClick={() => setLang(lang === 'en' ? 'ml' : 'en')}
            >
              {t('lang_btn')}
            </button>
          </span>
        }
      />
      <AppMain>
        <div className={`${styles.wrap} ui-enter`}>
          <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', margin: 0 }}>{t('tl_title')}</h1>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {t('tl_lead')}
          </p>
          <nav className={styles.tabs} aria-label={t('tl_title')}>
            {TOOLS.map((x) => (
              <NavLink key={x.path} to={`/tools/${x.path}`}>
                {t(x.label)}
              </NavLink>
            ))}
            <NavLink to="/learn">{t('lr_h')}</NavLink>
          </nav>
          <Routes>
            <Route index element={<Navigate to="rules" replace />} />
            <Route path="rules" element={<RulesTool />} />
            <Route path="loan" element={<LoanTool />} />
            <Route path="small" element={<SmallTool />} />
            <Route path="hike" element={<HikeTool />} />
            <Route path="*" element={<Navigate to="/tools/rules" replace />} />
          </Routes>
          {!signedIn && features.registration && (
            <Panel className={styles.cta}>
              <h2>{t('tl_cta_h')}</h2>
              <p className="muted" style={{ margin: '0 0 12px' }}>
                {t('tl_cta_p')}
              </p>
              <Link className={authStyles.link} to="/signup">
                {t('au_create')}
              </Link>
            </Panel>
          )}
          <Disclaimer>{t('b_disc')}</Disclaimer>
        </div>
      </AppMain>
    </>
  );
}

function RulesTool() {
  const { t, lang } = useI18n();
  const { status, profile } = useAuth();
  const [q] = useSearchParams();
  const fromProfile = profile?.annualIncome ? String(Math.round(profile.annualIncome / 12)) : '';
  const [income, setIncome] = useState(() => param(q, 'income', fromProfile || '30000'));
  const [exp, setExp] = useState(() => param(q, 'exp', ''));
  const inc = num(income);
  const r = moneyRules(inc, { expenses: exp === '' ? null : num(exp) });
  const rows = [
    ['mr_ess', 'mr_ess_d', r.essentials],
    ['mr_fun', 'mr_fun_d', r.fun],
    ['mr_ef', 'mr_ef_d', r.emergency],
    ['mr_rent', 'mr_rent_d', r.rentCap],
    ['mr_inv', 'mr_inv_d', r.invest],
  ] as const;
  return (
    <>
      <FieldGrid>
        <NumField label={t('income')} value={income} onChange={setIncome} step={1000} />
        <NumField label={t('mr_exp')} hint={t('mr_exp_h')} value={exp} onChange={setExp} />
      </FieldGrid>
      <SalaryJars income={inc} split={PRESETS.jars} />
      {status === 'signedIn' && <UseInBudget income={inc} />}
      <Section title={t('mr_six')}>
        <ul className={styles.rules}>
          <li data-rule="freedom">
            <span>
              <b>{t('mr_free')}</b>
              <span className="small muted" style={{ display: 'block' }}>
                {t('mr_free_d')}
              </span>
              <span className="small" style={{ display: 'block', marginTop: 2 }}>
                {r.freedomMonths === Infinity
                  ? inc > 0 && t('mr_free_never')
                  : t('mr_free_t', {
                      d: formatDuration(r.freedomMonths, lang),
                      x: formatMoney(r.invest),
                    })}
              </span>
            </span>
            <b className="num">{formatMoney(r.freedom)}</b>
          </li>
          {rows.map(([k, d, v]) => (
            <li key={k} data-rule={k}>
              <span>
                <b>{t(k)}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  {t(d)}
                </span>
              </span>
              <b className="num">
                {formatMoney(v)}
                {k !== 'mr_ef' && <small className="muted">{t('per_month')}</small>}
              </b>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

/** Signed in: copy the income into the budget, where the full rules and debt check live. */
function UseInBudget({ income }: { income: number }) {
  const { t } = useI18n();
  const { data, save } = useSavingsSettings();
  const [done, setDone] = useState(false);
  if (!data) return null;
  const same = Math.round(income) === Math.round(data.budget.income);
  return (
    <ButtonRow>
      <Button
        variant="primary"
        disabled={same || income <= 0}
        onClick={() => {
          save({ budget: { ...data.budget, income: Math.round(income) } });
          setDone(true);
        }}
      >
        {t('mr_use')}
      </Button>
      {done && same && (
        <span className="small pd" role="status">
          {t('mr_used')}
        </span>
      )}
    </ButtonRow>
  );
}

/** The bike-loan example from the reel. */
const LOAN_EXAMPLE = { bal: '48600', rate: '11', emi: '1809', extra: '3500', lump: '10000' };

function LoanTool() {
  const { t, lang } = useI18n();
  const [q] = useSearchParams();
  const fromLink = ['bal', 'rate', 'emi'].some((k) => q.has(k));
  const [v, setV] = useState(() => ({
    bal: param(q, 'bal', LOAN_EXAMPLE.bal),
    rate: param(q, 'rate', LOAN_EXAMPLE.rate),
    emi: param(q, 'emi', LOAN_EXAMPLE.emi),
    extra: param(q, 'extra', fromLink ? '0' : LOAN_EXAMPLE.extra),
    lump: param(q, 'lump', fromLink ? '0' : LOAN_EXAMPLE.lump),
  }));
  const set = (k: keyof typeof v) => (s: string) => setV((o) => ({ ...o, [k]: s }));
  const p = loanPayoff(
    num(v.bal),
    Math.min(100, num(v.rate)),
    num(v.emi),
    num(v.extra),
    num(v.lump),
    new Date(),
  );
  const month = (d: Date | null) => (d ? formatMonthLong(d, lang) : '—');
  const never = p.now.months === Infinity;
  return (
    <>
      {!fromLink && <p className={styles.tip}>{t('ln_example')}</p>}
      <Panel>
        <FieldGrid>
          <NumField label={t('ln_bal')} value={v.bal} onChange={set('bal')} step={1000} />
          <NumField
            label={t('f_rate')}
            value={v.rate}
            onChange={set('rate')}
            step={0.1}
            max={100}
          />
          <NumField label={t('ln_emi')} value={v.emi} onChange={set('emi')} step={100} />
          <NumField label={t('ln_extra')} value={v.extra} onChange={set('extra')} step={500} />
          <NumField label={t('ln_lump')} value={v.lump} onChange={set('lump')} step={1000} />
        </FieldGrid>
      </Panel>
      {never ? (
        <p role="alert" style={{ color: 'var(--red)' }}>
          {t('ln_never')}
        </p>
      ) : (
        num(v.bal) > 0 && (
          <>
            <Section title={t('ln_now')}>
              <StatTiles>
                <StatTile label={t('ln_left')}>{p.now.months}</StatTile>
                <StatTile label={t('ln_free')}>{month(p.now.freeBy)}</StatTile>
                <StatTile label={t('ln_int')}>{formatMoney(p.now.interest)}</StatTile>
              </StatTiles>
            </Section>
            {num(v.extra) > 0 && (
              <Section title={t('ln_with_extra', { x: formatMoney(num(v.extra)) })}>
                <StatTiles>
                  <StatTile label={t('ln_free')}>{month(p.extra.freeBy)}</StatTile>
                  <StatTile label={t('ln_sooner')} tone="ok">
                    {p.monthsSavedExtra}
                  </StatTile>
                  <StatTile label={t('int_saved')} tone="ok">
                    {formatMoney(p.interestSavedExtra)}
                  </StatTile>
                </StatTiles>
              </Section>
            )}
            {num(v.lump) > 0 && (
              <Section title={t('ln_with_lump', { x: formatMoney(num(v.lump)) })}>
                <StatTiles>
                  <StatTile label={t('ln_cut')} tone="ok">
                    {p.monthsSavedLump}
                  </StatTile>
                  <StatTile label={t('ln_free')}>{month(p.lump.freeBy)}</StatTile>
                  <StatTile label={t('int_saved')} tone="ok">
                    {formatMoney(p.interestSavedLump)}
                  </StatTile>
                </StatTiles>
              </Section>
            )}
            <p className={styles.tip}>{t('ln_tip')}</p>
          </>
        )
      )}
    </>
  );
}

const EVERY: readonly Every[] = ['day', 'week', 'month'];

function SmallTool() {
  const { t } = useI18n();
  const [q] = useSearchParams();
  const [amt, setAmt] = useState(() => param(q, 'amt', '15'));
  const [times, setTimes] = useState(() => param(q, 'times', '2'));
  const [every, setEvery] = useState<Every>(() => {
    const e = q.get('every');
    return EVERY.includes(e as Every) ? (e as Every) : 'day';
  });
  const year = yearlyCost(num(amt), Math.min(1000, num(times)), every);
  return (
    <>
      <Panel>
        <FieldGrid>
          <NumField label={t('sm_amt')} value={amt} onChange={setAmt} />
          <NumField label={t('sm_times')} value={times} onChange={setTimes} max={1000} />
        </FieldGrid>
        <div style={{ marginTop: 12 }}>
          <ChipGroup
            label={t('sm_every')}
            value={every}
            onChange={setEvery}
            options={EVERY.map((e) => ({ value: e, label: t(`sm_${e}`) }))}
          />
        </div>
      </Panel>
      <StatTiles>
        <StatTile label={t('sm_year')}>{formatMoney(year)}</StatTile>
        <StatTile label={t('sm_5y')}>{formatMoney(year * 5)}</StatTile>
      </StatTiles>
      <p className={styles.tip}>{t('sm_tip')}</p>
    </>
  );
}

function HikeTool() {
  const { t } = useI18n();
  const [q] = useSearchParams();
  const [v, setV] = useState(() => ({
    old: param(q, 'old', '30000'),
    neu: param(q, 'new', '35000'),
    share: param(q, 'share', '50'),
    now: param(q, 'save', '20'),
  }));
  const set = (k: keyof typeof v) => (s: string) => setV((o) => ({ ...o, [k]: s }));
  const h = hikeSplit(num(v.old), num(v.neu), num(v.share), num(v.now));
  return (
    <>
      <Panel>
        <FieldGrid>
          <NumField label={t('hk_old')} value={v.old} onChange={set('old')} step={1000} />
          <NumField label={t('hk_new')} value={v.neu} onChange={set('neu')} step={1000} />
          <NumField label={t('hk_share')} value={v.share} onChange={set('share')} max={100} />
          <NumField label={t('hk_now')} value={v.now} onChange={set('now')} max={100} />
        </FieldGrid>
      </Panel>
      {h.raise > 0 ? (
        <>
          <StatTiles>
            <StatTile label={t('hk_raise')}>{formatMoney(h.raise)}</StatTile>
            <StatTile label={t('hk_save')} tone="ok">
              {formatMoney(h.toSavings)}
            </StatTile>
            <StatTile label={t('hk_life')}>{formatMoney(h.toLifestyle)}</StatTile>
          </StatTiles>
          <p style={{ fontWeight: 500 }}>
            {t('hk_result', { a: formatMoney(h.savingsBefore), b: formatMoney(h.savingsAfter) })}
          </p>
        </>
      ) : (
        <p className="muted">{t('hk_none')}</p>
      )}
      <p className={styles.tip}>{t('hk_tip')}</p>
    </>
  );
}
