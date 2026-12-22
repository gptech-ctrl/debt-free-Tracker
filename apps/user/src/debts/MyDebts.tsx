import { useMemo, useState } from 'react';
import { DEBT_TYPES, dueInfo, isActive, startOfDay, type DebtType } from '@dft/core';
import { formatMoney } from '../lib/money';
import type { DebtRecord } from '@dft/api';
import { Button, Chip, EmptyState, List, Meter, Row, Section, TypeIcon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts } from './data';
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
  const { open } = useSheets();
  const sample = useSample();
  const online = useOnline();
  return (
    <EmptyState
      level={1}
      title={t('empty_t')}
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
      {t('empty_p')}
    </EmptyState>
  );
}

/** My debts: filter by type, sort, open a debt; closed debts below (§7.2). */
export function MyDebts() {
  const { t } = useI18n();
  const listQ = useDebts();
  const debts = listQ.data;
  const { open } = useSheets();
  const meta = useDebtMeta();
  const [filter, setFilter] = useState<DebtType | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('due');
  const today = startOfDay();
  const plan = usePlanSummary(debts ?? []);
  const spendBudget = useSpendBudget();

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

  return (
    <>
      <DebtsSubnav />
      <div className={styles.bar}>
        <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', margin: 0 }}>{t('nav_debts')}</h1>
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
                      `${t('due')} ${info.due.getDate()}/${info.due.getMonth() + 1}`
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
  );
}
