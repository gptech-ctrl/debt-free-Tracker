import {
  daysBetween,
  formatDate,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  formatMonthShort,
  grows,
  investmentDueRows,
  investmentGroup,
  investmentPaid,
  investmentSchedule,
  investmentTotals,
  investmentValue,
  startOfDay,
  type InvestmentGroup,
} from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import type { InvestmentRecord } from '@dft/api';
import {
  Button,
  Columns,
  EmptyState,
  GROUP_COLORS,
  List,
  Meter,
  Panel,
  Row,
  StatTile,
  StatTiles,
  TypeIcon,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSheets } from '../debts/sheets';
import { useInvestments, useMarkInvestmentPaid } from './data';
import { SavingsSubnav } from './SavingsPage';
import styles from '../debts/debts.module.css';

const GROUPS: readonly InvestmentGroup[] = ['invest', 'savings', 'insure'];

/** Investments and insurance (§7.6). */
export function InvestmentsView() {
  const { t, lang } = useI18n();
  const listQ = useInvestments();
  const list = listQ.data ?? [];
  const { open } = useSheets();
  const pay = useMarkInvestmentPaid();
  const today = startOfDay();
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const add = () => open({ kind: 'invType' });
  if (!list.length)
    return (
      <>
        <SavingsSubnav />
        <EmptyState
          level={1}
          title={t('no_inv')}
          actions={
            <Button variant="primary" onClick={add}>
              {t('add_inv')}
            </Button>
          }
        >
          {t('no_inv_p')}
        </EmptyState>
      </>
    );
  const T = investmentTotals(list, today);
  const due = investmentDueRows(list, today, 30);
  const left = (n: number) => {
    const r = formatDaysLeft(n, lang);
    return 'key' in r ? t(r.key) : r.text;
  };

  const row = (x: InvestmentRecord, i: number) => {
    const s = investmentSchedule(x, today);
    if (!s) return null;
    const g = investmentGroup(x);
    const when = x.closed
      ? t('stopped')
      : s.matured
        ? t('matured')
        : today < s.start
          ? `${t('starts')} ${formatDate(s.start, lang)}`
          : s.ongoing
            ? t('ongoing')
            : s.end
              ? `${t('ends')} ${formatMonthShort(s.end, lang)}`
              : '';
    return (
      <Row
        key={x.id}
        index={i}
        icon={<TypeIcon kind={g} />}
        title={x.name}
        subtitle={
          <>
            {formatMoney(x.amount)} {t(`fq_${x.freq}`).toLowerCase()} · {when}
            {s.count !== Infinity && !s.once && (
              <Meter value={s.paidCount / s.count} color={GROUP_COLORS[g]} label={t('progress')} />
            )}
          </>
        }
        right={
          grows(x) ? (
            <span className={styles.amt}>
              <span className="num">{formatMoney(investmentValue(x, today, today, s))}</span>
              <small className="muted">
                {formatMoney(investmentPaid(x, today, s))} {t('invested_s')}
              </small>
            </span>
          ) : (
            <span className={styles.amt}>
              <span className="num">
                {x.cover ? formatCompact(x.cover) : formatMoney(x.amount)}
              </span>
              <small className="muted">
                {x.cover ? t('s_cover').toLowerCase() : t(`fq_${x.freq}`)}
              </small>
            </span>
          )
        }
        onClick={() => open({ kind: 'inv', id: x.id })}
      />
    );
  };

  return (
    <>
      <SavingsSubnav />
      <div className={styles.bar}>
        <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', margin: 0 }}>{t('inv_h')}</h1>
        <Button variant="primary" onClick={add}>
          {t('add_inv')}
        </Button>
      </div>
      <p className="muted" style={{ margin: '4px 0 18px', maxWidth: '64ch' }}>
        {t('inv_lead')}
      </p>
      <StatTiles>
        <StatTile
          label={t('s_value')}
          value={T.value}
          format={(n) => formatMoney(n)}
          tone="ok"
          index={0}
        >
          <span>
            {T.gain >= 0 ? '+' : ''}
            {formatMoney(T.gain)} {t('s_gain')}
          </span>
        </StatTile>
        <StatTile label={t('s_invested')} value={T.paid} format={(n) => formatMoney(n)} index={1}>
          <span>
            + {formatMoney(T.premiums)} {t('premiums_paid').toLowerCase()}
          </span>
        </StatTile>
        <StatTile
          label={t('s_outflow')}
          value={T.monthlyOutflow}
          format={(n) => formatMoney(n)}
          index={2}
        >
          <span>{t('out_sub')}</span>
        </StatTile>
        <StatTile label={t('s_cover')} value={T.cover} format={(n) => formatCompact(n)} index={3}>
          <span>{t('cover_sub')}</span>
        </StatTile>
      </StatTiles>
      <Columns>
        <Panel title={t('upcoming_h')}>
          <List>
            {due.length ? (
              due.map((o, i) => {
                const x = o.investment as InvestmentRecord;
                return (
                  <Row
                    key={`${x.id}-${o.key}`}
                    index={i}
                    icon={<TypeIcon kind={investmentGroup(x)} />}
                    title={x.name}
                    subtitle={
                      o.paid ? (
                        <>
                          <span className="pd">{t('paid')}</span> · {formatDayMonth(o.date, lang)}
                        </>
                      ) : o.overdue ? (
                        <span className="od">
                          {t('overdue')} · {formatDaysLate(daysBetween(o.date, today), lang)}
                        </span>
                      ) : (
                        `${formatDayMonth(o.date, lang)} · ${left(daysBetween(today, o.date))}`
                      )
                    }
                    right={
                      // Amount over the button keeps the name readable on a phone.
                      <span
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          alignItems: 'flex-end',
                        }}
                      >
                        <span className="num">{formatMoney(x.amount)}</span>
                        {!o.paid && (
                          <Button
                            size="sm"
                            onClick={(e) => (e.stopPropagation(), void pay(x, o.key))}
                          >
                            {t('mark_paid')}
                          </Button>
                        )}
                      </span>
                    }
                    onClick={() => open({ kind: 'inv', id: x.id })}
                  />
                );
              })
            ) : (
              <p className="muted">{t('nothing_30')}</p>
            )}
          </List>
        </Panel>
        <div>
          {GROUPS.map((g) => {
            const a = list.filter((x) => investmentGroup(x) === g);
            return a.length ? (
              <div key={g} style={{ marginBottom: 22 }}>
                <h2 style={{ fontSize: 22, margin: '0 0 4px' }}>{t(`g_${g}`)}</h2>
                <List>{a.map(row)}</List>
              </div>
            ) : null;
          })}
        </div>
      </Columns>
    </>
  );
}
