import { useState, type FormEvent } from 'react';
import { useDraft } from '../lib/drafts';
import {
  JAR_KEYS,
  SPEND_CATEGORIES,
  fundCategory,
  startOfDay,
  toLocalISODate,
  type Fund,
  type Jar,
} from '@dft/core';
import { Chip, Field, FieldGrid, Icon, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { useSpendActions } from './data';
import { CATEGORY_ICON, JAR_COLORS, useCategoryName } from './categories';
import { cardLabel, useOpenCards, usePaidFrom } from './paidFrom';
import { useOpenTabs } from './tabsData';
import styles from './spend.module.css';

/**
 * Two-tap logging: type the amount, pick what paid for it, tap what it was for. Used on the
 * Spending screen and in the "+" menu's Add expense sheet. A card spend never changes the card's
 * balance; the monthly bill does.
 */
export function SpendForm({
  funds,
  onLogged,
  tabId,
}: {
  funds: readonly Fund[];
  onLogged?: () => void;
  /** Opened from a tab's "+ Purchase": that tab is picked. */
  tabId?: string;
}) {
  const { t } = useI18n();
  const acts = useSpendActions();
  const toast = useToast();
  const today = startOfDay();
  const catName = useCategoryName(funds);
  const cards = useOpenCards();
  const tabs = useOpenTabs();
  const choices = [...cards, ...tabs.map((x) => ({ id: `tab:${x.id}` }))];
  const [remembered, setRemembered] = usePaidFrom(choices);
  // From a tab page the tab is picked for this sheet only; it isn't remembered for later.
  const [fromTab, setFromTab] = useState<string | null>(tabId ? `tab:${tabId}` : null);
  const paidFrom = fromTab ?? remembered;
  const setPaidFrom = (v: string) => {
    setFromTab(null);
    setRemembered(v);
  };
  const tab = paidFrom.startsWith('tab:')
    ? tabs.find((x) => `tab:${x.id}` === paidFrom)
    : undefined;
  // In the + sheet its draft goes when the sheet closes; on the Spending page when it's logged.
  const dk = onLogged ? 'sheet:spend' : 'page:spend';
  const [amount, setAmount, clearAmount] = useDraft(`${dk}:amount`, '');
  const [note, setNote, clearNote] = useDraft(`${dk}:note`, '');
  const [date, setDate] = useDraft(`${dk}:date`, () => toLocalISODate(today));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function log(jar: Jar, category: string) {
    const amt = Number(amount);
    if (!(amt > 0) || amt > 1e9) {
      setErr(t('sp_amt_err'));
      return;
    }
    if (busy) return;
    setErr('');
    setBusy(true);
    const ok = await acts.add({
      amount: amt,
      jar,
      category,
      note,
      spentOn: date,
      paidWith: tab || !paidFrom ? null : paidFrom,
      tabId: tab ? tab.id : null,
    });
    setBusy(false);
    if (ok) {
      toast.show(
        ok === 'queued'
          ? t('ob_saved', { x: formatMoney(amt), c: catName(category) })
          : `${t('sp_saved', { x: formatMoney(amt), c: catName(category) })}. ${t('ok_spend_next')}`,
      );
      setAmount('');
      setNote('');
      clearAmount();
      clearNote();
      onLogged?.();
    }
  }

  return (
    <>
      <form
        // Expenses can be logged offline: they wait on the phone and send later.
        data-offline-ok=""
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void log('wants', 'other');
        }}
      >
        <FieldGrid>
          <Field label={t('sp_amount')} error={err || undefined}>
            <input
              className={styles.amt}
              type="number"
              min={1}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={t('sp_paid_from')}>
            <select value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)}>
              <option value="">{t('sp_paid_savings')}</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {cardLabel(c)}
                </option>
              ))}
              {tabs.length > 0 && (
                <optgroup label={t('tab_h')}>
                  {tabs.map((x) => (
                    <option key={x.id} value={`tab:${x.id}`}>
                      {x.purpose ? t('tab_opt', { shop: x.shop, purpose: x.purpose }) : x.shop}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          <Field label={t('sp_date')}>
            <input
              type="date"
              max={toLocalISODate(today)}
              value={date}
              onChange={(e) => setDate(e.target.value || toLocalISODate(today))}
            />
          </Field>
          <Field label={t('sp_note')}>
            <input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </FieldGrid>
      </form>
      {tab && Number(amount) > 0 && (
        <p className="small muted" role="status" style={{ margin: '10px 0 0' }}>
          {t('tab_adds', {
            x: formatMoney(Number(amount)),
            shop: tab.shop,
            y: formatMoney(Math.round((tab.summary.due + Number(amount)) * 100) / 100),
          })}
        </p>
      )}
      <p className="small muted" style={{ margin: '10px 0 4px' }}>
        {t('sp_tap')}
      </p>
      {JAR_KEYS.map((jar) => (
        <div key={jar} className={styles.chipRow}>
          <span className={styles.jarTag}>
            <i style={{ background: JAR_COLORS[jar] }} aria-hidden="true" />
            {t(`jar_${jar}`)}
          </span>
          <div role="group" aria-label={t(`jar_${jar}`)} className={styles.chips}>
            {funds
              .filter((f) => f.jar === jar)
              .map((f) => (
                <Chip key={f.id} disabled={busy} onClick={() => void log(jar, fundCategory(f.id))}>
                  <Icon name="c_saved" size={16} />
                  {f.name}
                </Chip>
              ))}
            {SPEND_CATEGORIES.filter((c) => c.jar === jar).map((c) => (
              <Chip key={c.key} disabled={busy} onClick={() => void log(jar, c.key)}>
                <Icon name={CATEGORY_ICON[c.key]} size={16} />
                {t(`spc_${c.key}`)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
