import { cardsSummary, startOfDay } from '@dft/core';
import { formatMoney } from '../lib/money';
import {
  Button,
  Disclaimer,
  EmptyState,
  KeyValues,
  Meter,
  Panel,
  StatTile,
  StatTiles,
  TypeIcon,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts } from './data';
import { useSheets } from './sheets';
import { SyncTag } from '../sync/SyncTag';
import { useCardBillsDue } from './cardBills';
import { DebtsSubnav } from './DebtsPage';
import { DueText } from './text';
import styles from './debts.module.css';

const levelColor = { good: 'var(--ok)', caution: 'var(--amber)', high: 'var(--red)' } as const;

/** Credit cards: usage against limits, bills, cost of paying only the minimum (§7.2). */
export function CardsView() {
  const { t } = useI18n();
  const listQ = useDebts();
  const debts = listQ.data ?? [];
  const { open } = useSheets();
  const billsDue = new Set(useCardBillsDue().map((x) => x.card.id));
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const s = cardsSummary(debts);
  const add = () => open({ kind: 'add', type: 'card' });
  const today = startOfDay();

  if (!s.cards.length)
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
        <Meter value={Math.min(1, s.usage)} level={s.level} marker={0.3} label={t('card_use')} />
      </div>
      <div className={styles.cardGrid}>
        {s.cards.map((c) => {
          const d = debts.find((x) => x.id === c.debt.id)!;
          return (
            <Panel key={d.id}>
              <div className={styles.cardHead}>
                <TypeIcon kind="card" />
                <div style={{ minWidth: 0 }}>
                  <b>{d.name}</b>
                  <div className="small muted">
                    <DueText d={d} today={today} />
                  </div>
                  <SyncTag id={d.id} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15 }}>
                <span>
                  {Math.round(c.usage * 100)}% {t('limit_used')}
                </span>
                <span style={{ color: levelColor[c.level], fontWeight: 600 }}>{t(c.level)}</span>
              </div>
              <Meter value={Math.min(1, c.usage)} level={c.level} label={t('limit_used')} />
              <KeyValues
                items={[
                  [t('cc_bill'), <span className="num">{formatMoney(d.balance)}</span>],
                  [t('f_minDue'), <span className="num">{formatMoney(c.minimum)}</span>],
                  [t('f_limit'), <span className="num">{formatMoney(d.limit ?? 0)}</span>],
                  [
                    t('cc_int'),
                    <span className={`num ${styles.redText}`}>
                      {formatMoney(c.interestIfMinimum)}
                      {t('per_mo_s')}
                    </span>,
                  ],
                ]}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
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
              </div>
            </Panel>
          );
        })}
      </div>
      <Disclaimer>{t('rule30')}</Disclaimer>
    </>
  );
}
