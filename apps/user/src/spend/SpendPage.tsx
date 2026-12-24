import { MonthlySpend } from '../home/MonthlySpend';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useDraft } from '../lib/drafts';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useSheets } from '../debts/sheets';
import {
  JAR_KEYS,
  MAX_FUNDS,
  breakdown,
  cycleBack,
  formatDayMonth,
  fundUse,
  toLocalISODate,
  startOfDay,
  type Fund,
  type Spend,
} from '@dft/core';
import {
  Button,
  ChipGroup,
  Disclaimer,
  EmptyState,
  Fab,
  Field,
  Hero,
  FormActions,
  Meter,
  PageTitle,
  Section,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useSavingsSettings } from '../savings/data';
import { HISTORY_CYCLES, useSafeToSpend, useSpendActions, useSpendBudget, useSpends } from './data';
import { SyncTag } from '../sync/SyncTag';
import { JAR_COLORS, useCategoryName } from './categories';
import { SpendDonut } from './SpendDonut';
import { SpendSheet } from './SpendSheet';
import { FundFields, FundSheet } from './FundSheet';
import { checkFund, type FundBad } from './fundCheck';
import { TabsSection } from './Tabs';
import { useTabs } from './tabsData';
import { useEvents } from './eventsData';
import { EventsSection } from './Events';
import { focusField } from '../lib/fieldErrors';
import { cardLabel, useOpenCards } from './paidFrom';
import { RouterLink } from '../lib/RouterLink';
import styles from './spend.module.css';

/** "₹420 safe to spend today" with what's left until salary. Home shows it too. */
export function SafeCard({ link }: { link?: boolean }) {
  const { t, lang } = useI18n();
  const s = useSafeToSpend();
  if (!s) return null;
  return (
    <div className={styles.safe} data-testid="safe-card">
      <div className="small">{t('sp_safe_h')}</div>
      <b className={`num ${styles.safeNum}`}>{formatMoney(s.today)}</b>
      <div className="small">
        {t('sp_safe_left', {
          x: formatMoney(s.left),
          n: s.cycle.daysLeft,
          d: formatDayMonth(s.cycle.end, lang),
        })}
      </div>
      {s.billsDue > 0 && (
        <div className="small">{t('sp_safe_bills', { x: formatMoney(s.billsDue) })}</div>
      )}
      {link && (
        <Link className={styles.safeLink} to="/spend">
          {t('sp_add')}
        </Link>
      )}
    </div>
  );
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const VIEWS = ['funds', 'tabs', 'events'] as const;

/** Spending (Phase C): salary jars, two-tap logging, funds, month-end breakdown. */
export function SpendPage() {
  const { t, lang } = useI18n();
  const b = useSpendBudget();
  const settingsQ = useSavingsSettings().query;
  const spendsQ = useSpends(b?.salaryDay ?? null);
  const s = useSafeToSpend();
  const acts = useSpendActions();
  const toast = useToast();
  const today = startOfDay();
  const [back, setBack] = useState(0);
  const [editing, setEditing] = useState<Spend | null>(null);
  const [editingFund, setEditingFund] = useState<Fund | null>(null);
  // Loaded here so the add sheet can offer them offline, whichever view was opened.
  useTabs();
  useEvents();
  const catName = useCategoryName(b?.funds ?? []);
  const cards = useOpenCards();
  const cardName = (id: string) => {
    const c = cards.find((x) => x.id === id);
    return c ? cardLabel(c) : '';
  };
  const nav = useNavigate();
  const openSheet = useSheets().open;
  const [params] = useSearchParams();
  const loc = useLocation();
  // From the evening reminder or banner: open "Add an expense" once, then drop ?add from the URL.
  const addToday = params.get('add') === 'today';
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!addToday || handled.current === loc.key) return;
    handled.current = loc.key;
    openSheet({ kind: 'spendAdd' });
    nav({ pathname: loc.pathname, hash: loc.hash }, { replace: true });
  }, [addToday, loc.key, loc.pathname, loc.hash, openSheet, nav]);
  // #funds, #tabs and #events are views of this page; ?show=tabs comes from reminders and Home.
  const view = params.get('show') === 'tabs' ? 'tabs' : VIEWS.find((v) => loc.hash === `#${v}`);

  if (!b) return <Loader queries={[settingsQ]} variant="form" />;
  if (!(b.income > 0))
    return (
      <>
        <PageTitle lead={t('sp_lead')}>{t('sp_h')}</PageTitle>
        <EmptyState
          title={t('sp_noinc_t')}
          actions={
            <Button variant="primary" onClick={() => nav('/savings/budget')}>
              {t('sp_noinc_btn')}
            </Button>
          }
        >
          {t('sp_noinc_p')}
        </EmptyState>
      </>
    );

  if (!spendsQ.data)
    return (
      <>
        <PageTitle lead={t('sp_lead')}>{t('sp_h')}</PageTitle>
        <Loader queries={[spendsQ]} variant="form" />
      </>
    );

  const spends = s?.spends ?? [];
  const cycle = cycleBack(today, b.salaryDay, back);
  const bd = breakdown(spends, cycle);
  const fu = fundUse(b.funds, spends, cycle);
  const max = Math.max(1, ...bd.byCategory.map((c) => c.amount));
  const inCycle = spends.filter((x) => {
    const d = new Date(`${x.spentOn}T00:00:00`);
    return d >= cycle.start && d < cycle.end;
  });
  const last = new Date(cycle.end.getFullYear(), cycle.end.getMonth(), cycle.end.getDate() - 1);
  const range = (n: number) => {
    const c = cycleBack(today, b.salaryDay, n);
    const e = new Date(c.end.getFullYear(), c.end.getMonth(), c.end.getDate() - 1);
    return `${formatDayMonth(c.start, lang)} – ${formatDayMonth(e, lang)}`;
  };

  const spendRow = (x: Spend) => (
    <li key={x.id} onClick={() => setEditing(x)}>
      <span
        role="button"
        tabIndex={0}
        onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setEditing(x);
          }
        }}
      >
        {catName(x.category)}
        {x.note ? <span className="small muted"> · {x.note}</span> : null}
        {x.paidWith && cardName(x.paidWith) ? (
          <span className="small muted"> · {cardName(x.paidWith)}</span>
        ) : null}
        <SyncTag id={x.id} inLink />
      </span>
      <b className="num">{formatMoney(x.amount)}</b>
      <button
        type="button"
        className={styles.x}
        aria-label={t('sp_delete', {
          c: catName(x.category),
          x: formatMoney(x.amount),
        })}
        onClick={(e) => {
          e.stopPropagation();
          void acts.remove(x);
        }}
      >
        ×
      </button>
    </li>
  );
  const back2 = (
    <PageTitle back={{ href: '/spend', label: t('sp_h') }} linkComponent={RouterLink}>
      {t(view === 'funds' ? 'sp_funds_h' : view === 'tabs' ? 'tab_h' : 'evn_h')}
    </PageTitle>
  );
  const sheets = (
    <>
      <Fab label={t('sp_add')} onClick={() => openSheet({ kind: 'spendAdd' })} />
      {editing && <SpendSheet edit={editing} onClose={() => setEditing(null)} />}
      {editingFund && <FundSheet fund={editingFund} onClose={() => setEditingFund(null)} />}
    </>
  );
  if (view)
    return (
      <>
        {back2}
        {view === 'tabs' && <TabsSection funds={b.funds} />}
        {view === 'events' && <EventsSection />}
        {view === 'funds' && (
          <Section title={t('sp_funds_h')}>
            <p className="small muted" style={{ marginTop: 0 }}>
              {t('sp_funds_p')}
            </p>
            {fu.map(({ fund, spent, left }) => (
              <button
                type="button"
                key={fund.id}
                className={styles.fund}
                data-fund={fund.name}
                onClick={() => setEditingFund(fund)}
              >
                <span>
                  <b>{fund.name}</b>{' '}
                  <span className="small muted">
                    {t(`jar_${fund.jar}`)} ·{' '}
                    {t('sp_of', { x: formatMoney(spent), y: formatMoney(fund.monthly) })}
                  </span>
                  <Meter
                    value={fund.monthly ? Math.min(1, spent / fund.monthly) : 0}
                    level={spent > fund.monthly ? 'high' : 'good'}
                    label={fund.name}
                  />
                </span>
                <span className="num small">{t('sp_left', { x: formatMoney(left) })}</span>
              </button>
            ))}
            {b.funds.length < MAX_FUNDS && (
              <AddFund
                onAdd={(f) => {
                  const id = newId();
                  b.saveFund(id, { ...f, id }, f.name);
                  toast.show(t('ok_fund_added'));
                }}
              />
            )}
          </Section>
        )}
        {sheets}
      </>
    );

  const days = [...inCycle]
    .sort((x, y) => y.spentOn.localeCompare(x.spentOn))
    .reduce(
      (m, x) => m.set(x.spentOn, [...(m.get(x.spentOn) ?? []), x]),
      new Map<string, Spend[]>(),
    );
  const dayName = (iso: string) => {
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (iso === toLocalISODate(today)) return t('ad_today');
    if (iso === toLocalISODate(yesterday)) return t('ad_yesterday');
    return formatDayMonth(new Date(`${iso}T00:00:00`), lang);
  };

  return (
    <>
      <Hero title={t('sp_h')} lead={t('sp_lead')}>
        {s && (
          <SpendDonut
            parts={JAR_KEYS.map((jar) => ({
              label: t(`jar_${jar}`),
              value: s.spent[jar],
              color: JAR_COLORS[jar],
            }))}
            total={JAR_KEYS.reduce((n, jar) => n + s.spent[jar], 0)}
            income={b.income}
            format={formatMoney}
          />
        )}
        <SafeCard />
      </Hero>
      <div className={`${styles.chips} ${styles.pills}`} data-testid="spend-pills">
        <Button onClick={() => nav('#funds')}>
          {t('sp_funds_h')} {b.funds.length}
        </Button>
        <Button onClick={() => nav('#tabs')}>{t('tab_h')}</Button>
        <Button onClick={() => nav('#events')}>{t('evn_h')}</Button>
      </div>

      <section data-tour="spend" data-testid="spend-list">
        {inCycle.length === 0 && (
          <p className="muted">{t(spends.length ? 'sp_none_cycle' : 'sp_none')}</p>
        )}
        {[...days].map(([iso, list]) => (
          <div key={iso} className={styles.list}>
            <h2 className={styles.day}>{dayName(iso)}</h2>
            <ul>{list.map(spendRow)}</ul>
          </div>
        ))}
      </section>

      {s && (
        <Section title={t('sp_jars_h')}>
          {JAR_KEYS.map((jar) => {
            const budget = s.budget[jar];
            const spent = s.spent[jar];
            const pct = budget ? spent / budget : spent ? 1 : 0;
            return (
              <div key={jar} className={styles.jarRow} data-jar-meter={jar}>
                <div className={styles.jarTop}>
                  <b>{t(`jar_${jar}`)}</b>
                  <span className="num small">
                    {t('sp_of', { x: formatMoney(spent), y: formatMoney(budget) })}
                  </span>
                </div>
                <Meter
                  value={Math.min(1, pct)}
                  level={
                    jar === 'savings' ? 'good' : pct > 1 ? 'high' : pct > 0.9 ? 'caution' : 'good'
                  }
                  color={jar === 'savings' ? JAR_COLORS.savings : undefined}
                  label={t(`jar_${jar}`)}
                />
              </div>
            );
          })}
          {s.commitments > 0 && (
            <p className="small muted">{t('sp_emis', { x: formatMoney(s.commitments) })}</p>
          )}
        </Section>
      )}

      <MonthlySpend />

      <Section title={t('sp_month_h')}>
        <ChipGroup
          label={t('sp_month_h')}
          value={String(back)}
          onChange={(v) => setBack(Number(v))}
          options={Array.from({ length: HISTORY_CYCLES }, (_, n) => ({
            value: String(n),
            label: n === 0 ? t('sp_this') : range(n),
          }))}
        />
        <p className="small muted">
          {formatDayMonth(cycle.start, lang)} – {formatDayMonth(last, lang)} ·{' '}
          {t('sp_total', { x: formatMoney(bd.total) })}
        </p>
        {bd.byCategory.length === 0 ? (
          <p className="muted">{t(spends.length ? 'sp_none_cycle' : 'sp_none')}</p>
        ) : (
          <ul className={styles.cats}>
            {bd.byCategory.map((c) => (
              <li key={`${c.jar}|${c.category}`} data-cat={c.category}>
                <span>
                  {catName(c.category)} <span className="small muted">· {t(`jar_${c.jar}`)}</span>
                </span>
                <span className={styles.bar} aria-hidden="true">
                  <i
                    style={{ width: `${(c.amount / max) * 100}%`, background: JAR_COLORS[c.jar] }}
                  />
                </span>
                <b className="num">{formatMoney(c.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('sp_salary_h')}>
        <Field label={t('sp_salary_day')} hint={t('sp_salary_hint')}>
          <select
            value={b.salaryDay ?? ''}
            onChange={(e) =>
              b.saveBudget({ salary_day: e.target.value ? Number(e.target.value) : null })
            }
          >
            <option value="">{t('sp_salary_unset')}</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </Field>
        <p className="small" style={{ marginBottom: 0 }}>
          <Link to="/savings/budget">{t('sp_budget_link')}</Link>
        </p>
      </Section>
      <Disclaimer>{t('b_disc')}</Disclaimer>
      {sheets}
    </>
  );
}

function AddFund({ onAdd }: { onAdd: (f: Omit<Fund, 'id'>) => void }) {
  const { t } = useI18n();
  const [name, setName, clearName] = useDraft('page:fund:name', '');
  const [monthly, setMonthly, clearMonthly] = useDraft('page:fund:monthly', '');
  const [jar, setJar] = useDraft<Fund['jar']>('page:fund:jar', 'needs');
  const [bad, setBad] = useState<FundBad>(null);
  return (
    <form
      className={styles.addFund}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const r = checkFund(t, name, monthly, jar);
        setBad(r.bad);
        if (!r.fund) return focusField(e.currentTarget, r.bad!.field);
        onAdd(r.fund);
        setName('');
        setMonthly('');
        clearName();
        clearMonthly();
      }}
    >
      <FundFields
        name={name}
        monthly={monthly}
        jar={jar}
        onName={setName}
        onMonthly={setMonthly}
        onJar={setJar}
        bad={bad}
      />
      <FormActions primary={t('sp_fund_add')} />
    </form>
  );
}
