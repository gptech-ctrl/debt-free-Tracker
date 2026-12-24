import { useBills } from '../bills/data';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DEBT_TYPES,
  calendarEvents,
  daysInMonth,
  formatDate,
  formatMonthLong,
  investmentGroup,
  sameMonth,
  startOfDay,
  toLocalISODate,
  type CalendarEvent,
  type InvestmentGroup,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import {
  Button,
  DEBT_COLORS,
  EmptyState,
  GROUP_COLORS,
  List,
  Panel,
  Row,
  TypeIcon,
  PageTitle,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts } from '../debts/data';
import { useSheets } from '../debts/sheets';
import { typeKey } from '../debts/text';
import { useInvestments } from '../savings/data';
import { useProjects } from '../business/data';
import { useAuth } from '../auth/AuthProvider';
import styles from './calendar.module.css';

const GROUPS: readonly InvestmentGroup[] = ['invest', 'savings', 'insure'];
const evKind = (e: CalendarEvent) =>
  e.kind === 'investment'
    ? investmentGroup(e.investment)
    : e.kind === 'delivery'
      ? 'business'
      : e.kind === 'bill'
        ? 'bills'
        : e.debt.type;
const evColor = (e: CalendarEvent) =>
  e.kind === 'investment'
    ? GROUP_COLORS[investmentGroup(e.investment)]
    : e.kind === 'delivery'
      ? GROUP_COLORS.business
      : e.kind === 'bill'
        ? 'var(--amber)'
        : DEBT_COLORS[e.debt.type];

/** Month calendar of dues (§7.14). */
export function CalendarPage() {
  const { t, lang, locale } = useI18n();
  const debtsQ = useDebts();
  const invsQ = useInvestments();
  const debts = useMemo(() => debtsQ.data ?? [], [debtsQ.data]);
  const invs = useMemo(() => invsQ.data ?? [], [invsQ.data]);
  const bizOn = useAuth().features.business;
  const bizQ = useProjects({ live: false, enabled: bizOn });
  const deliveries = useMemo(
    () =>
      bizOn
        ? (bizQ.data ?? []).flatMap((p) =>
            p.orders
              .filter((o) => o.delivery_date)
              .map((o) => ({
                id: `${p.id}:${o.id}`,
                name: o.customer_name,
                project: p.row.name,
                date: o.delivery_date!,
                status: o.status,
              })),
          )
        : [],
    [bizOn, bizQ.data],
  );
  const billsQ = useBills(null);
  const bills = billsQ.data;
  const { open } = useSheets();
  const nav = useNavigate();
  const today = startOfDay();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [sel, setSel] = useState(() => toLocalISODate(today));
  const y = month.getFullYear();
  const m = month.getMonth();
  const ev = useMemo(
    () => calendarEvents(y, m, debts, invs, today, deliveries, bills),
    // `today` is fixed for the visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [y, m, debts, invs, deliveries, bills],
  );
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const n = daysInMonth(y, m);
  const wd = [...Array(7)].map((_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i)),
  );
  const selDate = new Date(sel + 'T00:00');
  const selEv =
    selDate.getFullYear() === y && selDate.getMonth() === m
      ? ev.filter((e) => e.date.getDate() === selDate.getDate())
      : [];
  const step = (k: number) => setMonth(new Date(y, m + k, 1));
  const isPaid = (e: CalendarEvent) =>
    (e.kind === 'debt' || e.kind === 'investment' || e.kind === 'bill') && e.paid;
  if (!debtsQ.data || !invsQ.data)
    return <Loader queries={[debtsQ, invsQ]} labels={['ld_w_debts', 'ld_w_inv']} />;

  return (
    <div className={styles.wrap}>
      <div>
        <PageTitle>{formatMonthLong(month, lang)}</PageTitle>
        <div className={styles.head}>
          <Button size="sm" aria-label={t('prev')} onClick={() => step(-1)}>
            ‹
          </Button>
          <Button size="sm" aria-label={t('next')} onClick={() => step(1)}>
            ›
          </Button>
        </div>
        <div className={styles.cal}>
          {wd.map((w, i) => (
            <div key={i} className={styles.wd} aria-hidden="true">
              {w}
            </div>
          ))}
          {[...Array(first)].map((_, i) => (
            <div key={`o${i}`} aria-hidden="true" />
          ))}
          {[...Array(n)].map((_, i) => {
            const d = i + 1;
            const dt = new Date(y, m, d);
            const key = toLocalISODate(dt);
            const es = ev.filter((e) => e.date.getDate() === d);
            const od = es.some(
              (e) =>
                e.kind === 'debt' &&
                !e.paid &&
                e.debt.type !== 'lent' &&
                dt < today &&
                sameMonth(dt, today),
            );
            return (
              <button
                key={key}
                type="button"
                className={[styles.day, +dt === +today && styles.today, od && styles.od]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={sel === key}
                aria-label={`${formatDate(dt, lang)}${es.length ? `, ${es.length}` : ''}`}
                onClick={() => setSel(key)}
              >
                <span>{d}</span>
                <span className={styles.dots}>
                  {es.map((e, j) => (
                    <i key={j} style={{ background: isPaid(e) ? 'var(--line)' : evColor(e) }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className={styles.legend}>
          {DEBT_TYPES.filter((ty) =>
            ev.some((e) => (e.kind === 'debt' || e.kind === 'renewal') && e.debt.type === ty),
          ).map((ty) => (
            <span key={ty}>
              <i style={{ borderColor: DEBT_COLORS[ty] }} />
              {t(typeKey(ty))}
            </span>
          ))}
          {GROUPS.filter((g) =>
            ev.some((e) => e.kind === 'investment' && investmentGroup(e.investment) === g),
          ).map((g) => (
            <span key={g}>
              <i style={{ borderColor: GROUP_COLORS[g] }} />
              {t(`g_${g}`)}
            </span>
          ))}
        </div>
      </div>
      {!debts.length && !invs.length && !bills?.length && !deliveries.length ? (
        <EmptyState
          title={t('cal_empty_h')}
          actions={
            <Button variant="primary" onClick={() => open({ kind: 'add' })}>
              {t('add_first')}
            </Button>
          }
        >
          {t('cal_empty_p')}
        </EmptyState>
      ) : (
        <Panel title={formatDate(selDate, lang)}>
          <List>
            {selEv.length ? (
              selEv.map((e, i) => {
                if (e.kind === 'delivery')
                  return (
                    <Row
                      key={i}
                      index={i}
                      icon={<TypeIcon kind="business" />}
                      title={e.name}
                      subtitle={`${t('bz_cal_deliver')} · ${e.project}`}
                      onClick={() => nav(`/business/${e.id.split(':')[0]}/orders`)}
                    />
                  );
                if (e.kind === 'bill')
                  return (
                    <Row
                      key={i}
                      index={i}
                      icon={<TypeIcon kind="bills" />}
                      title={e.name}
                      subtitle={e.paid ? <span className="pd">{t('paid')}</span> : t('bl_bill')}
                      right={<span className="num">{formatMoney(e.amount)}</span>}
                      onClick={() => nav('/bills')}
                    />
                  );
                const name = e.kind === 'investment' ? e.investment.name : e.debt.name;
                const g = e.kind === 'investment' ? investmentGroup(e.investment) : null;
                const sub =
                  g === 'insure'
                    ? t('ins_cal')
                    : g === 'savings'
                      ? t('sav_cal')
                      : g === 'invest'
                        ? t('inv_cal')
                        : e.kind === 'renewal'
                          ? t('renewal')
                          : null;
                return (
                  <Row
                    key={i}
                    index={i}
                    icon={<TypeIcon kind={evKind(e)} />}
                    title={name}
                    subtitle={
                      sub ??
                      (isPaid(e) ? (
                        <span className="pd">{t('paid')}</span>
                      ) : e.kind !== 'investment' ? (
                        t(typeKey(e.debt.type))
                      ) : (
                        ''
                      ))
                    }
                    right={<span className="num">{formatMoney(e.amount)}</span>}
                    onClick={() =>
                      e.kind === 'investment'
                        ? nav('/savings')
                        : open({ kind: 'detail', id: e.debt.id })
                    }
                  />
                );
              })
            ) : (
              <p className="muted">{t('no_due')}</p>
            )}
          </List>
        </Panel>
      )}
    </div>
  );
}
