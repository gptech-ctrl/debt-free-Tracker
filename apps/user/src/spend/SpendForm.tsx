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
import { Chip, Field, FieldGrid, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { useSpendActions } from './data';
import { JAR_COLORS, useCategoryName } from './categories';
import { cardLabel, useOpenCards, usePaidFrom } from './paidFrom';
import styles from './spend.module.css';

/**
 * Two-tap logging: type the amount, pick what paid for it, tap what it was for. Used on the
 * Spending screen and in the "+" menu's Add expense sheet. A card spend never changes the card's
 * balance; the monthly bill does.
 */
export function SpendForm({ funds, onLogged }: { funds: readonly Fund[]; onLogged?: () => void }) {
  const { t } = useI18n();
  const acts = useSpendActions();
  const toast = useToast();
  const today = startOfDay();
  const catName = useCategoryName(funds);
  const cards = useOpenCards();
  const [paidFrom, setPaidFrom] = usePaidFrom(cards);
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
      paidWith: paidFrom || null,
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
      <p className="small muted" style={{ margin: '10px 0 4px' }}>
        {t('sp_tap')}
      </p>
      {JAR_KEYS.map((jar) => (
        <div key={jar} className={styles.chipRow}>
          <span className={styles.jarTag} style={{ color: JAR_COLORS[jar] }}>
            {t(`jar_${jar}`)}
          </span>
          <div role="group" aria-label={t(`jar_${jar}`)} className={styles.chips}>
            {funds
              .filter((f) => f.jar === jar)
              .map((f) => (
                <Chip key={f.id} disabled={busy} onClick={() => void log(jar, fundCategory(f.id))}>
                  {f.name}
                </Chip>
              ))}
            {SPEND_CATEGORIES.filter((c) => c.jar === jar).map((c) => (
              <Chip key={c.key} disabled={busy} onClick={() => void log(jar, c.key)}>
                {t(`spc_${c.key}`)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
