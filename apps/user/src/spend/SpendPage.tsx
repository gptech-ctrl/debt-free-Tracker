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
  startOfDay,
  type Fund,
} from '@dft/core';
import {
  Button,
  ButtonRow,
  ChipGroup,
  Disclaimer,
  EmptyState,
  Fab,
  Field,
  FieldGrid,
  Meter,
  PageTitle,
  Panel,
  Section,
  Tag,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useSavingsSettings } from '../savings/data';
import {
  HISTORY_CYCLES,
  useSafeToSpend,
  useSpendActions,
  useSpendBudget,
  useSpends,
  type ShownSpend,
} from './data';
import { useAuth } from '../auth/AuthProvider';
import { outbox } from '../lib/outbox';
import { JAR_COLORS, useCategoryName } from './categories';
import { SpendForm } from './SpendForm';
import { SpendSheet } from './SpendSheet';
import { TabsSection } from './Tabs';
import { EventsSection } from './Events';
import { fixMessage, focusField } from '../lib/fieldErrors';
import { cardLabel, useOpenCards } from './paidFrom';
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
  const [editing, setEditing] = useState<ShownSpend | null>(null);
  const catName = useCategoryName(b?.funds ?? []);
  const cards = useOpenCards();
  const cardName = (id: string) => {
    const c = cards.find((x) => x.id === id);
    return c ? cardLabel(c) : '';
  };
  const nav = useNavigate();
  const uid = useAuth().session?.user.id;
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
  // From the month-end reminder or Home's "See all tabs": scroll to the shop tabs.
  const toTabs = params.get('show') === 'tabs' || loc.hash === '#tabs';
  const toEvents = loc.hash === '#events';
  const ready = !!spendsQ.data;
  useEffect(() => {
    if (toTabs && ready) document.getElementById('tabs')?.scrollIntoView({ block: 'start' });
    if (toEvents && ready) document.getElementById('events')?.scrollIntoView({ block: 'start' });
  }, [toTabs, toEvents, ready]);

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

  return (
    <>
      <PageTitle lead={t('sp_lead')}>{t('sp_h')}</PageTitle>
      <SafeCard />

      <div data-tour="spend">
        <Panel title={t('sp_add')}>
          <SpendForm funds={b.funds} />
        </Panel>
      </div>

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

      <Section title={t('sp_funds_h')}>
        <p className="small muted" style={{ marginTop: 0 }}>
          {t('sp_funds_p')}
        </p>
        {fu.map(({ fund, spent, left }) => (
          <div key={fund.id} className={styles.fund} data-fund={fund.name}>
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
            <button
              type="button"
              className={styles.x}
              aria-label={t('sp_fund_remove', { n: fund.name })}
              onClick={() => b.saveBudget({ funds: b.funds.filter((f) => f.id !== fund.id) })}
            >
              ×
            </button>
          </div>
        ))}
        {b.funds.length < MAX_FUNDS && (
          <AddFund
            onAdd={(f) => {
              b.saveBudget({ funds: [...b.funds, { ...f, id: newId() }] });
              toast.show(t('ok_fund_added'));
            }}
          />
        )}
      </Section>

      <TabsSection funds={b.funds} />

      <EventsSection />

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
        {inCycle.length > 0 && (
          <details className={styles.list}>
            <summary>{t('sp_entries', { n: inCycle.length })}</summary>
            <ul>
              {inCycle.map((x: ShownSpend) => (
                <li key={x.id} onClick={x.queued ? undefined : () => setEditing(x)}>
                  <span
                    {...(x.queued
                      ? {}
                      : {
                          role: 'button',
                          tabIndex: 0,
                          onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setEditing(x);
                            }
                          },
                        })}
                  >
                    {catName(x.category)}
                    {x.note ? <span className="small muted"> · {x.note}</span> : null}
                    {x.paidWith && cardName(x.paidWith) ? (
                      <span className="small muted"> · {cardName(x.paidWith)}</span>
                    ) : null}
                    <span className="small muted" style={{ display: 'block' }}>
                      {formatDayMonth(new Date(`${x.spentOn}T00:00:00`), lang)}
                    </span>
                    {x.queued && !x.queued.failed && <Tag>{t('ob_tag')}</Tag>}
                    {x.queued?.failed && (
                      <span
                        className="small"
                        role="note"
                        style={{ color: 'var(--red)', display: 'block' }}
                      >
                        {t('ob_failed', { r: t(x.queued.failed) })}{' '}
                        {uid && (
                          <Button size="sm" onClick={() => x.queued && outbox.add(uid, x.queued)}>
                            {t('try_again')}
                          </Button>
                        )}
                      </span>
                    )}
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
                      if (x.queued && uid) outbox.remove(uid, x.id);
                      else void acts.remove(x);
                    }}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </details>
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
      <Fab label={t('sp_add')} onClick={() => openSheet({ kind: 'spendAdd' })} />
      {editing && <SpendSheet edit={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function AddFund({ onAdd }: { onAdd: (f: Omit<Fund, 'id'>) => void }) {
  const { t } = useI18n();
  const [name, setName, clearName] = useDraft('page:fund:name', '');
  const [monthly, setMonthly, clearMonthly] = useDraft('page:fund:monthly', '');
  const [jar, setJar] = useDraft<'needs' | 'wants'>('page:fund:jar', 'needs');
  const [bad, setBad] = useState<{ field: 'fname' | 'fmonthly'; msg: string } | null>(null);
  return (
    <form
      className={styles.addFund}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const m = Number(monthly);
        const b = !name.trim()
          ? { field: 'fname' as const, msg: fixMessage(t, 'err_req', t('sp_fund_name')) }
          : !(m > 0)
            ? { field: 'fmonthly' as const, msg: fixMessage(t, 'err_amt', '', { example: 2000 }) }
            : null;
        setBad(b);
        if (b) return focusField(e.currentTarget, b.field);
        onAdd({ name: name.trim().slice(0, 40), monthly: Math.min(1e9, m), jar });
        setName('');
        setMonthly('');
        clearName();
        clearMonthly();
      }}
    >
      <FieldGrid>
        <Field
          label={`${t('sp_fund_name')} *`}
          error={bad?.field === 'fname' ? bad.msg : undefined}
        >
          <input
            name="fname"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label={`${t('sp_fund_monthly')} *`}
          error={bad?.field === 'fmonthly' ? bad.msg : undefined}
        >
          <input
            name="fmonthly"
            type="number"
            min={1}
            inputMode="numeric"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
          />
        </Field>
      </FieldGrid>
      <div style={{ marginTop: 10 }}>
        <ChipGroup
          label={t('sp_fund_jar')}
          value={jar}
          onChange={setJar}
          options={[
            { value: 'needs', label: t('jar_needs') },
            { value: 'wants', label: t('jar_wants') },
          ]}
        />
      </div>
      <ButtonRow>
        <Button type="submit">{t('sp_fund_add')}</Button>
      </ButtonRow>
    </form>
  );
}
