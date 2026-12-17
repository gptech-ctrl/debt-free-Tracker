import { useMemo, useState } from 'react';
import { debtRate, emi, emiSchedule, isActive, prepayment } from '@dft/core';
import {
  Button,
  ChipGroup,
  Disclaimer,
  EmptyState,
  Field,
  FieldGrid,
  PageTitle,
  Panel,
  Section,
  StatTile,
  StatTiles,
} from '@dft/ui';
import { useDebts } from '../debts/data';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSheets } from '../debts/sheets';
import { formatMoney } from '../lib/money';
import styles from './more.module.css';

const num = (s: string) => Math.max(0, Number(s) || 0);

/** Drawer → EMI calculator with a year-by-year table (§7.11 item 5). */
export function EmiPage() {
  const { t } = useI18n();
  const [p, setP] = useState('500000');
  const [rate, setRate] = useState('10.5');
  const [n, setN] = useState('60');
  const P = num(p);
  const r = num(rate) / 1200;
  const months = Math.round(num(n));
  const E = emi(P, r, months);
  const years = useMemo(() => {
    const rows = emiSchedule(P, r, months);
    const out: { y: number; pr: number; int: number; bal: number }[] = [];
    rows.forEach((row, i) => {
      const y = Math.floor(i / 12);
      out[y] ??= { y: y + 1, pr: 0, int: 0, bal: 0 };
      out[y].pr += row.principal;
      out[y].int += row.interest;
      out[y].bal = row.balance;
    });
    return out;
  }, [P, r, months]);
  const mx = Math.max(1, ...years.map((x) => x.pr + x.int));

  return (
    <>
      <PageTitle>{t('emi_calc')}</PageTitle>
      <Panel>
        <FieldGrid>
          <Field label={t('principal')}>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={p}
              onChange={(e) => setP(e.target.value)}
            />
          </Field>
          <Field label={t('f_rate')}>
            <input
              type="number"
              min={0}
              step={0.1}
              inputMode="decimal"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </Field>
          <Field label={t('tenure_m')}>
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={n}
              onChange={(e) => setN(e.target.value)}
            />
          </Field>
        </FieldGrid>
        <StatTiles>
          <StatTile label={t('monthly_emi')}>{formatMoney(E)}</StatTile>
          <StatTile label={t('total_int')}>{formatMoney(E * months - P)}</StatTile>
          <StatTile label={t('total_paid')}>{formatMoney(E * months)}</StatTile>
        </StatTiles>
      </Panel>
      {years.length > 0 && P > 0 && (
        <Section title={t('emi_sched')}>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t('col_year')}</th>
                  <th />
                  <th className={styles.r}>{t('col_principal')}</th>
                  <th className={styles.r}>{t('col_interest')}</th>
                  <th className={styles.r}>{t('col_balance')}</th>
                </tr>
              </thead>
              <tbody>
                {years.map((x) => (
                  <tr key={x.y}>
                    <td>{x.y}</td>
                    <td style={{ width: '30%' }}>
                      <div
                        className={styles.bars}
                        style={{ width: `${((x.pr + x.int) / mx) * 100}%` }}
                      >
                        <i style={{ flex: x.pr }} />
                        <i style={{ flex: x.int }} />
                      </div>
                    </td>
                    <td className={`${styles.r} num`}>{formatMoney(x.pr)}</td>
                    <td className={`${styles.r} num`}>{formatMoney(x.int)}</td>
                    <td className={`${styles.r} num`}>{formatMoney(x.bal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <Disclaimer>{t('disclaimer')}</Disclaimer>
    </>
  );
}

/** Drawer → Prepayment calculator (§7.11 item 6). */
export function PrepayPage() {
  const { t } = useI18n();
  const { open } = useSheets();
  const debtsQ = useDebts();
  const debts = debtsQ.data ?? [];
  const loans = debts.filter((d) => isActive(d) && d.type === 'loan' && (d.emi ?? 0) > 0);
  const [id, setId] = useState('');
  const [lump, setLump] = useState('100000');
  const [mode, setMode] = useState<'tenure' | 'emi'>('tenure');
  const loan = loans.find((d) => d.id === id) ?? loans[0];
  const res = loan
    ? prepayment(loan.balance, debtRate(loan), loan.emi ?? 0, num(lump), mode)
    : null;

  if (!debtsQ.data)
    return (
      <>
        <PageTitle>{t('prepay')}</PageTitle>
        <Loader queries={[debtsQ]} variant="form" />
      </>
    );
  if (!loan)
    return (
      <>
        <PageTitle>{t('prepay')}</PageTitle>
        <EmptyState
          title={t('pp_empty_h')}
          actions={
            <Button variant="primary" onClick={() => open({ kind: 'add', type: 'loan' })}>
              {t('pp_add_loan')}
            </Button>
          }
        >
          {t('no_loans')}
        </EmptyState>
        <Disclaimer>{t('disclaimer')}</Disclaimer>
      </>
    );
  return (
    <>
      <PageTitle>{t('prepay')}</PageTitle>
      <Panel>
        {!loan || !res ? (
          <p className="muted">{t('no_loans')}</p>
        ) : (
          <>
            <FieldGrid>
              <Field label={t('which_loan')}>
                <select value={loan.id} onChange={(e) => setId(e.target.value)}>
                  {loans.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('lump')}>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={lump}
                  onChange={(e) => setLump(e.target.value)}
                />
              </Field>
            </FieldGrid>
            <ChipGroup
              label={t('prepay')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'tenure', label: t('red_ten') },
                { value: 'emi', label: t('red_emi') },
              ]}
            />
            {res.never ? (
              <p className="muted">{t('never')}</p>
            ) : (
              <StatTiles>
                <StatTile label={t('months_saved')}>{res.monthsSaved}</StatTile>
                <StatTile label={t('int_saved')} tone="ok">
                  {formatMoney(res.interestSaved)}
                </StatTile>
                <StatTile label={t('new_emi')}>{formatMoney(res.newEmi)}</StatTile>
              </StatTiles>
            )}
          </>
        )}
      </Panel>
      <Disclaimer>{t('disclaimer')}</Disclaimer>
    </>
  );
}
