import { useState } from 'react';
import { cardsSummary, cycleBack, inCycle, isDebitCard, startOfDay } from '@dft/core';
import { formatMoney } from '../lib/money';
import { Button, Disclaimer, EmptyState, Meter, StatTile, StatTiles, cx } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useOpenCards } from '../spend/paidFrom';
import { useSpendBudget, useSpends } from '../spend/data';
import { useAllDebts } from './data';
import { useSheets } from './sheets';
import { SyncTag } from '../sync/SyncTag';
import { useCardBillsDue } from './cardBills';
import { DebtsSubnav } from './DebtsPage';
import { DueText } from './text';
import styles from './debts.module.css';

const levelColor = { good: 'var(--ok)', caution: 'var(--amber)', high: 'var(--red)' } as const;

// Our own shades by bank, so a card is quick to spot. No bank's artwork or logo.
const bankColors: [RegExp, string][] = [
  [/hdfc/i, '#0b3d7a'],
  [/icici/i, '#9a3b0b'],
  [/axis/i, '#7a1540'],
  [/\bsbi\b|state bank/i, '#0f5f9e'],
  [/\byes ?bank/i, '#1f3f9c'],
];
/** The face colour for a known bank; undefined keeps the credit or debit colour. */
function bankFace(text: string) {
  const c = bankColors.find(([re]) => re.test(text))?.[1];
  return c
    ? { background: `linear-gradient(135deg, ${c}, color-mix(in srgb, ${c} 60%, #000))` }
    : undefined;
}

const focus = (el: HTMLButtonElement | null) => el?.focus();
/** Every card: a credit card's bill and usage, a debit card's spends this salary month (§7.2). */
export function CardsView() {
  const { t } = useI18n();
  const listQ = useAllDebts();
  const cards = useOpenCards();
  const budget = useSpendBudget();
  const salaryDay = budget?.salaryDay ?? null;
  const spends = useSpends(salaryDay).data;
  const { open } = useSheets();
  // The card showing its back (its buttons). One at a time.
  const [turned, setTurned] = useState<string | null>(null);
  const billsDue = new Set(useCardBillsDue().map((x) => x.card.id));
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const s = cardsSummary(cards.filter((d) => !isDebitCard(d)));
  const add = () => open({ kind: 'add', type: 'card' });
  const turnBack = (from: Element) => {
    const front = from.closest(`.${styles.flip}`)?.querySelector('button');
    setTurned(null);
    requestAnimationFrame(() => front?.focus());
  };
  const today = startOfDay();
  const month = cycleBack(today, salaryDay, 0);
  // "…" until the salary day and spends are loaded: any total would be wrong.
  const spent = (id: string) =>
    budget && spends
      ? formatMoney(
          spends.reduce((a, e) => a + (e.paidWith === id && inCycle(e, month) ? e.amount : 0), 0),
        )
      : '…';

  if (!cards.length)
    return (
      <>
        <DebtsSubnav />
        <EmptyState
          level={1}
          title={t('d_cards')}
          actions={
            <Button variant="primary" onClick={add}>
              {t('cc_add')}
            </Button>
          }
        >
          {t('no_cards')}
        </EmptyState>
      </>
    );

  return (
    <>
      <DebtsSubnav />
      <div className={styles.bar}>
        <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', margin: 0 }}>{t('d_cards')}</h1>
        <Button onClick={add}>+ {t('cc_add')}</Button>
      </div>
      <p className="muted" style={{ margin: '4px 0 18px', maxWidth: '64ch' }}>
        {t('cc_lead')}
      </p>
      {s.cards.length > 0 && (
        <>
          <StatTiles>
            <StatTile label={t('overall')}>
              <b className="num" style={{ color: levelColor[s.level] }}>
                {Math.round(s.usage * 100)}%
              </b>
              <span>{t(s.level)} · ≤ 30%</span>
            </StatTile>
            <StatTile label={t('cc_bill')} value={s.totalBill} format={(n) => formatMoney(n)}>
              <span>
                {s.cards.length} {t('cards_n')}
              </span>
            </StatTile>
            <StatTile
              label={t('cc_avail')}
              value={s.available}
              format={(n) => formatMoney(n)}
              tone="ok"
            >
              <span>/ {formatMoney(s.totalLimit)}</span>
            </StatTile>
          </StatTiles>
          <div style={{ margin: '0 0 24px' }}>
            <Meter
              value={Math.min(1, s.usage)}
              level={s.level}
              marker={0.3}
              label={t('card_use')}
            />
          </div>
        </>
      )}
      <div className={styles.cardGrid}>
        {cards.map((d) => {
          // Only credit cards are in the summary.
          const c = s.cards.find((x) => x.debt.id === d.id);
          const on = turned === d.id;
          const face = cx(styles.face, !c && styles.debit);
          const bank = bankFace(`${d.lender} ${d.name}`);
          return (
            <div key={d.id}>
              <div className={cx(styles.flip, on && styles.turned)}>
                <button
                  type="button"
                  className={face}
                  style={bank}
                  aria-expanded={on}
                  onClick={() => setTurned(d.id)}
                >
                  <span className={styles.faceTop}>
                    <span className={styles.cut}>{d.lender}</span>
                    <span className={styles.kind}>{t(c ? 'card_credit' : 'card_debit')}</span>
                  </span>
                  <b className={styles.cut}>{d.name}</b>
                  <span className={styles.chip} aria-hidden="true" />
                  <span className={styles.faceEnd}>
                    <span>{t(c ? 'cc_bill' : 'card_spent')}</span>
                    <b className="num">{c ? formatMoney(d.balance) : spent(d.id)}</b>
                    {c ? (
                      <>
                        <DueText d={d} today={today} />
                        <span>
                          {Math.round(c.usage * 100)}% {t('limit_used')}
                        </span>
                        <Meter value={c.usage} level={c.level} label={t('limit_used')} />
                      </>
                    ) : (
                      <span>{t('card_from_sav')}</span>
                    )}
                  </span>
                </button>
                {/* A tap anywhere but a button turns the card back. */}
                <div
                  className={cx(face, styles.back)}
                  style={bank}
                  onClick={(e) => {
                    if (!(e.target as Element).closest('button')) turnBack(e.currentTarget);
                  }}
                >
                  <button
                    type="button"
                    className={styles.backName}
                    ref={on ? focus : undefined}
                    aria-expanded={on}
                    onClick={(e) => turnBack(e.currentTarget)}
                  >
                    {d.name}
                  </button>
                  <div className={styles.faceBtns}>
                    {d.balance > 0 && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => open({ kind: 'pay', id: d.id })}
                      >
                        {t('cc_pay')}
                      </Button>
                    )}
                    {billsDue.has(d.id) ? (
                      <Button size="sm" onClick={() => open({ kind: 'cardBill', id: d.id })}>
                        {t('cb_btn')}
                      </Button>
                    ) : (
                      // Added without a bill yet: enter the current one whenever it's handy.
                      c &&
                      !d.lastBillOn &&
                      d.balance === 0 && (
                        <Button size="sm" onClick={() => open({ kind: 'cardBill', id: d.id })}>
                          {t('cb_add_now')}
                        </Button>
                      )
                    )}
                    <Button size="sm" onClick={() => open({ kind: 'edit', id: d.id })}>
                      {t('edit')}
                    </Button>
                    {c && (
                      <Button size="sm" onClick={() => open({ kind: 'detail', id: d.id })}>
                        {t('card_details')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <SyncTag id={d.id} />
            </div>
          );
        })}
      </div>
      <Disclaimer>{t('rule30')}</Disclaimer>
    </>
  );
}
