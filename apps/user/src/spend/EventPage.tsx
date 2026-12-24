import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  eventSummary,
  type Spend,
  formatDayMonth,
  parseLocalISODate,
  toLocalISODate,
} from '@dft/core';
import type { EventRecord } from '@dft/api';
import { Button, ButtonRow, EmptyState, Meter, Section, Tag, useToast, PageTitle } from '@dft/ui';
import { t as tr } from '@dft/i18n';
import { useI18n } from '../lib/i18n';
import { SyncTag } from '../sync/SyncTag';
import { Loader } from '../lib/Loader';
import { formatMoney, moneyCurrency } from '../lib/money';
import { useAllDebts } from '../debts/data';
import { canShareFiles, saveFile, shareFile } from '../business/share';
import { useSpendBudget } from './data';
import { JAR_COLORS, useCategoryName } from './categories';
import { cardLabel } from './paidFrom';
import { useTabs } from './tabsData';
import { useEventActions, useEventSpends, useEvents } from './eventsData';
import { EventSheet } from './EventSheet';
import { SpendSheet } from './SpendSheet';
import { buildEventPdf } from './eventCanvas';
import { eventCsv, eventFileName } from './eventExport';
import styles from './spend.module.css';
import { RouterLink } from '../lib/RouterLink';

type Open = null | 'edit' | 'add';

/** "12 – 16 Dec 2026", "28 Nov – 2 Dec 2026", or "12 Dec 2026" for one day. */
function useRange() {
  const { lang } = useI18n();
  return (a: string, b: string) => {
    const da = parseLocalISODate(a);
    const db = parseLocalISODate(b);
    const year = db.getFullYear();
    if (a === b) return `${formatDayMonth(da, lang)} ${year}`;
    const sameMonth = da.getMonth() === db.getMonth() && da.getFullYear() === year;
    const from = sameMonth ? String(da.getDate()) : formatDayMonth(da, lang);
    const yearA = da.getFullYear() === year ? '' : ` ${da.getFullYear()}`;
    return `${from}${yearA} – ${formatDayMonth(db, lang)} ${year}`;
  };
}

function Bars({ rows }: { rows: { key: string; label: string; amount: number; color: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <ul className={styles.cats}>
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.label}</span>
          <span className={styles.bar} aria-hidden="true">
            <i style={{ width: `${(r.amount / max) * 100}%`, background: r.color }} />
          </span>
          <b className="num">{formatMoney(r.amount)}</b>
        </li>
      ))}
    </ul>
  );
}

/** One event: spent / budget / left, where it went, every spend, PDF and CSV, close. */
export function EventPage() {
  const { t, lang } = useI18n();
  const { id = '' } = useParams();
  const { query, events } = useEvents();
  const spendsQ = useEventSpends(id);
  const acts = useEventActions();
  const toast = useToast();
  const nav = useNavigate();
  const b = useSpendBudget();
  const catName = useCategoryName(b?.funds ?? []);
  const debts = useAllDebts().data ?? [];
  const tabs = useTabs().data ?? [];
  const range = useRange();
  const [open, setOpen] = useState<Open>(null);
  const [editing, setEditing] = useState<Spend | null>(null);

  if (!query.data) return <Loader queries={[query]} variant="form" />;
  const found: EventRecord | undefined = events.find((x) => x.id === id);
  if (!found)
    return (
      <EmptyState
        title={t('evn_not_found')}
        actions={
          <Link to="/spend" className="small">
            {t('evn_back')}
          </Link>
        }
      >
        {null}
      </EmptyState>
    );
  if (!spendsQ.data) return <Loader queries={[spendsQ]} variant="form" />;
  const ev: EventRecord = found;

  const spends = spendsQ.data;
  const s = eventSummary(ev, spends);
  const paidName = (key: string, savings = t('sp_paid_savings')) => {
    if (key.startsWith('card:')) {
      const d = debts.find((x) => x.id === key.slice(5));
      if (d) return cardLabel(d);
    } else if (key.startsWith('tab:')) {
      const tab = tabs.find((x) => x.id === key.slice(4));
      if (tab) return tab.shop;
    }
    return savings;
  };
  const dates = ev.endDate
    ? range(ev.startDate, ev.endDate)
    : s.first && s.last
      ? range(s.first, s.last)
      : t('evn_line_from', { a: `${formatDayMonth(parseLocalISODate(ev.startDate), lang)}` });
  const head = [
    t(`evn_k_${ev.kind}`),
    ...(ev.kind === 'other' && ev.notes ? [ev.notes] : []),
    dates,
    s.count === 1 ? t('evn_n_spend') : t('evn_n_spends', { n: s.count }),
  ].join(' · ');
  const hasBudget = s.left !== null;
  const over = hasBudget && s.left! < 0;

  // PDF and CSV are English only; a fund, card or shop keeps the name the user gave it.
  const english = {
    cat: (c: string) => (c.startsWith('fund:') ? catName(c) : tr('en', `spc_${c}` as 'spc_tea')),
    paid: (key: string) => paidName(key, tr('en', 'sp_paid_savings')),
  };
  const today = toLocalISODate(new Date());
  /** Hand a file to the share sheet where there is one, else download it. */
  async function deliver(file: File) {
    if (canShareFiles()) {
      if ((await shareFile(file, ev.name)) === 'fail') saveFile(file);
    } else saveFile(file);
  }
  const csv = () =>
    void deliver(
      new File(['\ufeff' + eventCsv(ev, spends, english)], eventFileName(ev, 'csv', today), {
        type: 'text/csv;charset=utf-8',
      }),
    );
  async function pdf() {
    try {
      await deliver(
        await buildEventPdf(
          { event: ev, spends, names: english },
          moneyCurrency(),
          eventFileName(ev, 'pdf', today),
        ),
      );
    } catch {
      toast.show(t('evn_pdf_fail'));
    }
  }
  const close = async () => {
    if (await acts.setClosed(ev.id, true)) toast.show(t('evn_closed_ok'));
  };

  return (
    <>
      <PageTitle back={{ href: '/spend#events', label: t('evn_back') }} linkComponent={RouterLink}>
        {ev.name}
      </PageTitle>
      <div className={styles.tabHead}>
        <Button size="sm" onClick={() => setOpen('edit')}>
          {t('edit')}
        </Button>
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        {head} {ev.closed ? <Tag tone="mute">{t('evn_closed')}</Tag> : null} <SyncTag id={ev.id} />
      </p>

      <div className={styles.tabKpis}>
        <div data-testid="event-spent">
          <span className="small muted">{t('evn_spent')}</span>
          <b className="num">{formatMoney(s.spent)}</b>
        </div>
        {hasBudget ? (
          <>
            <div data-testid="event-budget">
              <span className="small muted">{t('evn_budget_k')}</span>
              <b className="num">{formatMoney(ev.budget!)}</b>
            </div>
            <div data-testid="event-left">
              <span className="small muted">{t(over ? 'evn_over_k' : 'evn_left_k')}</span>
              <b className="num" style={{ color: over ? 'var(--red)' : 'var(--ok)' }}>
                {formatMoney(Math.abs(s.left!))}
              </b>
            </div>
          </>
        ) : (
          <div data-testid="event-count">
            <span className="small muted">{t('evn_spends_k')}</span>
            <b className="num">{s.count}</b>
          </div>
        )}
      </div>
      {hasBudget && (
        <Meter value={Math.min(1, s.ratio!)} level={s.level!} label={t('evn_budget_used')} />
      )}

      <ButtonRow>
        {!ev.closed && (
          <Button variant="primary" onClick={() => setOpen('add')}>
            {t('evn_add_spend')}
          </Button>
        )}
        <Button onClick={() => void pdf()}>{t('evn_pdf')}</Button>
        <Button onClick={csv}>{t('evn_csv')}</Button>
      </ButtonRow>

      {s.count > 0 && (
        <>
          <Section title={t('evn_by_cat')}>
            <Bars
              rows={s.byCategory.map((c) => ({
                key: `${c.jar}|${c.category}`,
                label: catName(c.category),
                amount: c.amount,
                color: JAR_COLORS[c.jar],
              }))}
            />
          </Section>
          <Section title={t('evn_paid_from')}>
            <Bars
              rows={s.byPaidFrom.map((p) => ({
                key: p.key,
                label: paidName(p.key),
                amount: p.amount,
                color: JAR_COLORS.savings,
              }))}
            />
          </Section>
        </>
      )}

      <Section title={t('evn_spends')}>
        {spends.length === 0 ? (
          <p className="muted">{t('evn_no_spends')}</p>
        ) : (
          <ul className={styles.tabHistory} aria-label={t('evn_spends')}>
            {spends.map((x) => (
              <li key={x.id} onClick={() => setEditing(x)}>
                <span
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEditing(x);
                    }
                  }}
                >
                  {x.note || catName(x.category)}
                  <span className="small muted" style={{ display: 'block' }}>
                    {formatDayMonth(parseLocalISODate(x.spentOn), lang)} · {catName(x.category)} ·{' '}
                    {paidName(x.tabId ? `tab:${x.tabId}` : x.paidWith ? `card:${x.paidWith}` : '')}
                  </span>
                  <SyncTag id={x.id} inLink />
                </span>
                <b className="num">{formatMoney(x.amount)}</b>
                <span />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {ev.closed ? (
        <ButtonRow>
          <Button onClick={() => void acts.setClosed(ev.id, false)}>{t('evn_reopen')}</Button>
        </ButtonRow>
      ) : (
        <>
          <Button className={styles.wideBtn} onClick={() => void close()}>
            {t('evn_close')}
          </Button>
          <p className="small muted">{t('evn_close_note')}</p>
        </>
      )}

      {open === 'edit' && (
        <EventSheet event={ev} onClose={() => setOpen(null)} onDeleted={() => nav('/spend')} />
      )}
      {open === 'add' && <SpendSheet eventId={ev.id} onClose={() => setOpen(null)} />}
      {editing && <SpendSheet edit={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
