import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useIncomes } from '../business/data';
import {
  formatMonthLong,
  grows,
  monthlyReport,
  startOfDay,
  toISOMonth,
  type ISOMonth,
} from '@dft/core';
import { fetchSpends } from '@dft/api';
import { Button, ButtonRow, EmptyState, Field, Note, PageTitle, Panel, Section } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useAuth } from '../auth/AuthProvider';
import { useAllDebts, useDebts } from '../debts/data';
import { useSheets } from '../debts/sheets';
import { useInvestments, useSavingsSettings } from '../savings/data';
import { useSpendBudget } from '../spend/data';
import { useCategoryName } from '../spend/categories';
import { cardLabel } from '../spend/paidFrom';
import { reportCsv } from './csv';
import styles from './report.module.css';

/** The last 12 months, newest first. */
function lastMonths(today: Date): ISOMonth[] {
  return Array.from({ length: 12 }, (_, i) =>
    toISOMonth(new Date(today.getFullYear(), today.getMonth() - i, 1)),
  );
}
const monthDate = (m: ISOMonth) => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1);

/** Spends from the first of a month onward (same cache key family as the Spending screen). */
function useSpendsFrom(from: string) {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: ['spends', uid, from],
    queryFn: () => {
      if (!supabase) throw new Error('Supabase not configured');
      return fetchSpends(supabase, uid!, from);
    },
    enabled: !!uid,
  });
}

/** Monthly report: income, spent, saved, debts paid and what paid for spends; CSV and print. */
export function ReportPage() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const { open } = useSheets();
  const months = useMemo(() => lastMonths(startOfDay()), []);
  const [month, setMonth] = useState<ISOMonth>(months[0]!);
  const b = useSpendBudget();
  const settingsQ = useSavingsSettings().query;
  const debtsQ = useDebts();
  const allDebts = useAllDebts().data ?? [];
  const invsQ = useInvestments();
  const spendsQ = useSpendsFrom(`${month}-01`);
  const incQ = useIncomes();
  const catName = useCategoryName(b?.funds ?? []);

  if (!b || !debtsQ.data || !invsQ.data || !spendsQ.data)
    return (
      <Loader
        queries={[settingsQ, debtsQ, invsQ, spendsQ]}
        labels={['ld_w_settings', 'ld_w_debts', 'ld_w_inv', 'ld_w_spends']}
      />
    );

  const cards = allDebts
    .filter((d) => d.type === 'card')
    .map((d) => ({ id: d.id, name: cardLabel(d) }));
  const investmentPaid = invsQ.data
    .filter(grows)
    .reduce((a, x) => a + x.amount * (x.paid ?? []).filter((p) => p.startsWith(month)).length, 0);
  const r = monthlyReport({
    month,
    income: b.income,
    spends: spendsQ.data,
    debts: debtsQ.data,
    investmentPaid,
    cards,
    otherIncome: (incQ.data ?? [])
      .filter((x) => !x.salary)
      .map((x) => ({
        amount: Number(x.amount),
        source: x.source,
        date: x.received_on,
      })),
  });
  const source = (id: string | null, name: string) => (id ? name : t('sp_paid_savings'));
  const empty = r.spent + r.saved + r.debtPaid + r.otherIncome === 0;

  const download = () => {
    const csv = reportCsv(r, t, { category: catName, source });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `debt-free-report-${month}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const line = (label: string, v: number, strong?: boolean) => (
    <div className={styles.line}>
      <span>{label}</span>
      {strong ? (
        <b className="num">{formatMoney(v)}</b>
      ) : (
        <span className="num">{formatMoney(v)}</span>
      )}
    </div>
  );

  return (
    <div className={styles.wrap}>
      <PageTitle lead={t('rp_lead')}>{t('rp_h')}</PageTitle>
      <div className={styles.bar}>
        <Field label={t('rp_month')}>
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatMonthLong(monthDate(m), lang)}
              </option>
            ))}
          </select>
        </Field>
        {!empty && (
          <ButtonRow className={styles.noPrint}>
            <Button onClick={download}>{t('rp_csv')}</Button>
            <Button onClick={() => window.print()}>{t('rp_print')}</Button>
          </ButtonRow>
        )}
      </div>

      {empty ? (
        <EmptyState
          title={t('rp_empty_h')}
          actions={
            <Button variant="primary" onClick={() => open({ kind: 'spendAdd' })}>
              {t('rp_log')}
            </Button>
          }
        >
          {t('rp_empty')}
        </EmptyState>
      ) : (
        <>
          {!(b.income > 0) && (
            <Note
              action={
                <Button className={styles.noPrint} onClick={() => nav('/savings/budget')}>
                  {t('rp_set_income')}
                </Button>
              }
            >
              {t('rp_noinc')}
            </Note>
          )}
          <Panel title={formatMonthLong(monthDate(month), lang)}>
            <div data-testid="rp-summary">
              {line(t('rp_income'), r.income)}
              {r.otherIncome > 0 && line(`· ${t('rp_other')}`, r.otherIncome)}
              {line(t('rp_spent'), r.spent)}
              {line(t('rp_saved'), r.saved)}
              {line(t('rp_debt'), r.debtPaid)}
              {b.income > 0 && line(t('rp_left'), r.leftOver, true)}
            </div>
            <p className="small muted">
              {t('rp_saved_h')} {t('rp_inc_note')}
            </p>
          </Panel>
          {r.otherSources.length > 0 && (
            <Section title={t('rp_other')}>
              <div data-testid="rp-other">
                {r.otherSources.map((s) => (
                  <div key={s.source}>{line(s.source, s.amount)}</div>
                ))}
              </div>
            </Section>
          )}
          {r.byCategory.length > 0 && (
            <Section title={t('rp_cats_h')}>
              <div data-testid="rp-cats">
                {r.byCategory.map((c) => (
                  <div key={c.category}>{line(catName(c.category), c.amount)}</div>
                ))}
              </div>
            </Section>
          )}
          {r.bySource.length > 0 && (
            <Section title={t('rp_src_h')}>
              <div data-testid="rp-source">
                {r.bySource.map((s) => (
                  <div key={s.id ?? 'bank'}>{line(source(s.id, s.name), s.amount)}</div>
                ))}
              </div>
            </Section>
          )}
          <Section>{line(t('rp_owed'), r.owedNow)}</Section>
        </>
      )}
    </div>
  );
}
