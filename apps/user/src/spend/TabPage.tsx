import { useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDayMonth, parseLocalISODate } from '@dft/core';
import { Button, ButtonRow, EmptyState, Note, Section, Tag, useToast, PageTitle } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { SyncTag } from '../sync/SyncTag';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useSpendBudget } from './data';
import { useTabActions, useTabLine, useTabs } from './tabsData';
import { DueTag } from './Tabs';
import { PayTabSheet, TabSheet } from './TabSheets';
import { SpendSheet } from './SpendSheet';
import styles from './spend.module.css';
import { RouterLink } from '../lib/RouterLink';

type Open = null | 'pay' | 'edit' | 'buy';

/** One shop tab: bought / paid / due, history (tap a row to edit it), pay, buy more, close. */
export function TabPage() {
  const { t, lang } = useI18n();
  const { id } = useParams();
  const q = useTabs();
  const acts = useTabActions();
  const toast = useToast();
  const nav = useNavigate();
  const line = useTabLine();
  const b = useSpendBudget();
  const [open, setOpen] = useState<Open>(null);
  const [asking, setAsking] = useState(false);
  // The history row being edited; its sheet goes if the row does.
  const [editing, setEditing] = useState<{ kind: 'payment' | 'purchase'; id: string } | null>(null);

  if (!q.data) return <Loader queries={[q]} variant="form" />;
  const tab = q.data.find((x) => x.id === id);
  if (!tab)
    return (
      <EmptyState
        title={t('tab_not_found')}
        actions={
          <Link to="/spend" className="small">
            {t('tab_back')}
          </Link>
        }
      >
        {null}
      </EmptyState>
    );

  const s = tab.summary;
  const pay = (pid: string) => tab.payments.find((p) => p.id === pid);
  const editPay = editing?.kind === 'payment' ? pay(editing.id) : undefined;
  const editBuy =
    editing?.kind === 'purchase' ? tab.purchases.find((p) => p.id === editing.id) : undefined;
  const close = async () => {
    setAsking(false);
    if ((await acts.setClosed(tab.id, true)) !== false) toast.show(t('tab_closed_ok'));
  };

  return (
    <>
      <PageTitle back={{ href: '/spend#tabs', label: t('tab_back') }} linkComponent={RouterLink}>
        {tab.shop}
      </PageTitle>
      <div className={styles.tabHead}>
        <Button size="sm" onClick={() => setOpen('edit')}>
          {t('edit')}
        </Button>
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        {line(tab)} {tab.closed ? <Tag tone="mute">{t('tab_closed')}</Tag> : null}{' '}
        <SyncTag id={tab.id} />
      </p>

      <div className={styles.tabKpis}>
        <div data-testid="tab-bought">
          <span className="small muted">{t('tab_bought')}</span>
          <b className="num">{formatMoney(s.bought)}</b>
        </div>
        <div data-testid="tab-paid">
          <span className="small muted">{t('tab_paid')}</span>
          <b className="num" style={{ color: 'var(--ok)' }}>
            {formatMoney(s.paid)}
          </b>
        </div>
        <div data-testid="tab-due">
          <span className="small muted">{t('tab_due')}</span>
          <b className="num" style={{ color: s.due > 0 ? 'var(--red)' : 'var(--ok)' }}>
            {formatMoney(s.due)}
          </b>
        </div>
      </div>
      {s.due < 0 && <DueTag due={s.due} />}

      {!tab.closed && (
        <ButtonRow>
          <Button variant="primary" onClick={() => setOpen('pay')}>
            {t('tab_pay_btn')}
          </Button>
          <Button onClick={() => setOpen('buy')}>{t('tab_purchase_btn')}</Button>
        </ButtonRow>
      )}

      <Section title={t('tab_history')}>
        {s.history.length === 0 ? (
          <p className="muted">{t('tab_none')}</p>
        ) : (
          <ul className={styles.tabHistory}>
            {s.history.map((h) => {
              const p = h.kind === 'payment' ? pay(h.id) : undefined;
              const title =
                h.kind === 'purchase'
                  ? h.note || t('tab_purchase')
                  : h.note ||
                    (p?.mode
                      ? t('tab_paid_by_mode', { m: t(`bz_m_${p.mode as 'upi'}`) })
                      : t('tab_paid_plain'));
              // Open tabs: a payment opens Edit payment, a purchase Edit spend.
              const edit = tab.closed ? null : () => setEditing({ kind: h.kind, id: h.id });
              const rowId = `th-${h.kind}-${h.id}`; // the row's name is its words, then its amount
              return (
                <li key={`${h.kind}${h.id}`} onClick={edit ?? undefined}>
                  <span
                    id={rowId}
                    {...(edit && {
                      role: 'button',
                      'aria-labelledby': `${rowId} ${rowId}-amt`,
                      tabIndex: 0,
                      onKeyDown: (e: KeyboardEvent) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          edit();
                        }
                      },
                    })}
                  >
                    {title}
                    <span className="small muted" style={{ display: 'block' }}>
                      {formatDayMonth(parseLocalISODate(h.date), lang)} ·{' '}
                      {t(h.kind === 'purchase' ? 'tab_purchase' : 'tab_payment')}
                    </span>
                    <SyncTag id={h.id} inLink />
                  </span>
                  <b
                    id={`${rowId}-amt`}
                    className="num"
                    style={h.kind === 'payment' ? { color: 'var(--ok)' } : undefined}
                  >
                    {h.kind === 'purchase' ? '+ ' : '− '}
                    {formatMoney(h.amount)}
                  </b>
                  <span />
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {tab.closed ? (
        <ButtonRow>
          <Button onClick={() => void acts.setClosed(tab.id, false)}>{t('tab_reopen')}</Button>
        </ButtonRow>
      ) : asking ? (
        <Note
          tone="warn"
          action={
            <Button size="sm" variant="danger" onClick={() => void close()}>
              {t('tab_close_anyway')}
            </Button>
          }
        >
          {t(s.due < 0 ? 'tab_close_owed' : 'tab_close_due', { x: formatMoney(Math.abs(s.due)) })}
        </Note>
      ) : (
        <>
          <Button
            className={styles.wideBtn}
            onClick={() => (s.due !== 0 ? setAsking(true) : void close())}
          >
            {t('tab_close')}
          </Button>
          <p className="small muted">{t('tab_close_note')}</p>
        </>
      )}

      {open === 'pay' && <PayTabSheet tab={tab} onClose={() => setOpen(null)} />}
      {open === 'edit' && (
        <TabSheet
          tab={tab}
          funds={b?.funds ?? []}
          onClose={() => setOpen(null)}
          onDeleted={() => nav('/spend')}
        />
      )}
      {open === 'buy' && <SpendSheet tabId={tab.id} onClose={() => setOpen(null)} />}
      {editPay && (
        <PayTabSheet
          key={editPay.id}
          tab={tab}
          payment={editPay}
          onClose={() => setEditing(null)}
        />
      )}
      {editBuy && <SpendSheet edit={editBuy} onClose={() => setEditing(null)} />}
    </>
  );
}
