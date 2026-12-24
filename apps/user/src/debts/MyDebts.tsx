import { formatDayMonth } from '@dft/core';
import { useMemo, useState } from 'react';
import {
  DEBT_TYPES,
  debtFreeMonth,
  dueInfo,
  formatMonthLong,
  isActive,
  monthSummary,
  startOfDay,
  type DebtType,
} from '@dft/core';
import { Link } from 'react-router-dom';
import { formatMoney } from '../lib/money';
import type { DebtRecord } from '@dft/api';
import {
  Button,
  Chip,
  ChipGroup,
  EmptyState,
  List,
  Meter,
  Row,
  Section,
  TypeIcon,
  PageTitle,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebtActions, useDebts, usePlanSettings } from './data';
import { comparePlan } from '@dft/core';
import { useAuth } from '../auth/AuthProvider';
import { OverdueFocus } from './OverdueFocus';
import { useSample } from '../lib/sample';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { useSheets } from './sheets';
import { SyncTag } from '../sync/SyncTag';
import { DebtsSubnav } from './DebtsPage';
import { MonthSummary, PlanOverview } from './PlanOverview';
import { usePlanSummary } from './usePlanSummary';
import { ProgressCard } from '../habits/Progress';
import { useSpendBudget } from '../spend/data';
import { cardLevel, useDebtMeta, typeKey } from './text';
import styles from './debts.module.css';

type SortKey = 'due' | 'bal' | 'rate';

/** Empty state shared by the debt views when nothing has been added yet. */
export function DebtsEmpty() {
  const { t } = useI18n();
  // Money lent or closed debts exist, so "No debts yet" would be wrong.
  const owesNothing = !!useDebts().data?.length;
  const { open } = useSheets();
  const sample = useSample();
  const online = useOnline();
  return (
    <EmptyState
      level={1}
      title={t(owesNothing ? 'plan_none_t' : 'empty_t')}
      actions={
        <>
          <Button variant="primary" onClick={() => open({ kind: 'add' })}>
            {t('add_first')}
          </Button>
          <Button disabled={!online} onClick={() => void sample.load()}>
            {t('load_sample')}
          </Button>
          <NeedsNet />
        </>
      }
    >
      {t(owesNothing ? 'plan_none_p' : 'empty_p')}
    </EmptyState>
  );
}

/** My debts: filter by type, sort, open a debt; closed debts below (§7.2). */
export function MyDebts() {
  const { t, lang } = useI18n();
  const listQ = useDebts();
  const debts = listQ.data;
  const { open } = useSheets();
  const meta = useDebtMeta();
  const [filter, setFilter] = useState<DebtType | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('due');
  const today = startOfDay();
  const plan = usePlanSummary(debts ?? []);
  const spendBudget = useSpendBudget();
  const actions = useDebtActions();
  const { settings } = usePlanSettings();
  const { features } = useAuth();
  // Overdue first when something is; a tap on either segment is kept.
  const [view, setView] = useState<'overdue' | 'all' | null>(null);

  const { list, closed, present } = useMemo(() => {
    const all = debts ?? [];
    const act = all.filter((d) => isActive(d));
    const key: Record<SortKey, (d: DebtRecord) => number> = {
      due: (d) => {
        const i = dueInfo(d, today);
        return 'due' in i && i.due ? i.due.getTime() : 9e15;
      },
      bal: (d) => -d.balance,
      rate: (d) => -(+(d.rate ?? 0) || 0),
    };
    return {
      list: act
        .filter((d) => filter === 'all' || d.type === filter)
        .sort((a, b) => key[sort](a) - key[sort](b)),
      closed: all.filter((d) => !isActive(d)),
      present: DEBT_TYPES.filter((ty) => act.some((d) => d.type === ty)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debts, filter, sort]);

  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  if (!debts?.length) return <DebtsEmpty />;

  const sum = monthSummary(debts, today);
  const late = sum.rows
    .filter((r) => r.info.status === 'overdue')
    .sort((a, b) => a.info.due.getTime() - b.info.due.getTime());
  const lateTotal = late.reduce((n, r) => n + (r.info.status === 'overdue' ? r.info.amount : 0), 0);
  const shown = late.length ? (view ?? 'overdue') : 'all';
  const free = debtFreeMonth(
    comparePlan(debts, settings.extra, settings.strategy, today).plan,
    today,
  );

  return (
    <>
      <PageTitle
        lead={sum.totalOwed ? (free ? t('free_by') : t('free_never')) : undefined}
        big={sum.totalOwed && free ? formatMonthLong(free, lang) : undefined}
        sub={sum.totalOwed ? t('hm_owed_left', { x: formatMoney(sum.totalOwed) }) : undefined}
      >
        {t('nav_debts')}
      </PageTitle>
      <DebtsSubnav />
      {late.length > 0 && (
        <ChipGroup
          variant="segmented"
          label={t('rd_view')}
          value={shown}
          onChange={setView}
          options={[
            {
              value: 'overdue',
              // Word over amount, so neither is squeezed on a small phone.
              label: (
                <span>
                  <span className={styles.line}>{t('overdue')}</span>{' '}
                  <span className={`num ${styles.line}`}>{formatMoney(lateTotal)}</span>
                </span>
              ),
            },
            { value: 'all', label: t('rd_all_debts') },
          ]}
        />
      )}
      {shown === 'overdue' ? (
        <OverdueFocus
          items={late}
          onMarkPaid={(d) => void actions.markPaid(d)}
          onDetails={(id) => open({ kind: 'detail', id })}
        />
      ) : (
        <>
          {features.payoff && sum.totalOwed > 0 && (
            <p className="small">
              <Link to="/debts/plan">{t('hm_see_plan')}</Link>
            </p>
          )}
          <div className={styles.bar}>
            <label className={styles.sort}>
              {t('sort')}
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                {(['due', 'bal', 'rate'] as const).map((k) => (
                  <option key={k} value={k}>
                    {t(`s_${k}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <PlanOverview debts={debts} />
          <div className={styles.chips} role="group" aria-label={t('all')}>
            {(['all', ...present] as const).map((k) => (
              <Chip key={k} pressed={filter === k} onClick={() => setFilter(k)}>
                {k === 'all' ? t('all') : t(typeKey(k))}
              </Chip>
            ))}
          </div>
          {list.length === 0 && filter !== 'all' && (
            <div role="status" className={styles.filterNone}>
              <p>{t('nr_filter_debts')}</p>
              <Button size="sm" onClick={() => setFilter('all')}>
                {t('nr_show_all_debts')}
              </Button>
            </div>
          )}
          <List data-tour="debts">
            {list.map((d, i) => {
              const info = dueInfo(d, today);
              return (
                <Row
                  key={d.id}
                  index={i}
                  icon={<TypeIcon kind={d.type} />}
                  title={d.name}
                  subtitle={
                    <>
                      {meta(d)}
                      {d.type === 'card' && (
                        <Meter
                          value={d.limit ? Math.min(1, d.balance / d.limit) : 0}
                          level={cardLevel(d)}
                          label={t('limit_used')}
                        />
                      )}
                    </>
                  }
                  right={
                    <span className={styles.amt}>
                      <span className="num">{formatMoney(d.balance)}</span>
                      <small className="muted">
                        {info.status === 'overdue' ? (
                          <span className="od">{t('overdue')}</span>
                        ) : 'due' in info && info.due ? (
                          `${t('due')} ${formatDayMonth(info.due, lang)}`
                        ) : (
                          ''
                        )}
                      </small>
                      <SyncTag id={d.id} />
                    </span>
                  }
                  onClick={() => open({ kind: 'detail', id: d.id })}
                />
              );
            })}
          </List>
          {closed.length > 0 && (
            <Section title={t('closed_h')}>
              <List>
                {closed.map((d, i) => (
                  <Row
                    key={d.id}
                    index={i}
                    icon={<TypeIcon kind={d.type} />}
                    title={d.name}
                    subtitle={<span className="pd">{t('paid_off')}</span>}
                    right={
                      <span className={styles.amt}>
                        <span className="num muted">{formatMoney(d.originalAmount ?? 0)}</span>
                        <SyncTag id={d.id} />
                      </span>
                    }
                    onClick={() => open({ kind: 'detail', id: d.id })}
                  />
                ))}
              </List>
            </Section>
          )}
          <ProgressCard
            debts={debts}
            freeBy={plan.freeBy}
            sooner={plan.sooner}
            salaryDay={spendBudget?.salaryDay ?? null}
          />
          <MonthSummary debts={debts} />
        </>
      )}
    </>
  );
}
