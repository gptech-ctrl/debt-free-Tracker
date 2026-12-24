import { useEffect, useState, type FormEvent } from 'react';
import { useDraft } from '../lib/drafts';
import {
  cardSpendTotal,
  formatDate,
  parseLocalISODate,
  toLocalISODate,
  startOfDay,
} from '@dft/core';
import type { DebtRecord } from '@dft/api';
import { Button, Field, FieldGrid, Sheet, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { errorKey } from '../lib/errors';
import { useSync } from '../sync/SyncProvider';
import { useSpendBudget, useSpends } from '../spend/data';
import { cardLabel } from '../spend/paidFrom';
import { useSheets } from './sheets';
import { useCardBillsDue } from './cardBills';

/**
 * Enter this month's card bill. Prefilled with what was logged on the card since the last
 * statement; saving sets the balance and minimum due (card spends never change the balance).
 */
export function CardBillSheet({ card, onClose }: { card: DebtRecord; onClose: () => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const { open } = useSheets();
  const b = useSpendBudget();
  const { data: spends = [] } = useSpends(b?.salaryDay ?? null);
  const due = useCardBillsDue().find((x) => x.card.id === card.id);
  const logged = due ? cardSpendTotal(spends, card.id, due.from, due.statementOn) : 0;
  // Card spends don't change the balance, so the bill is roughly what's owed plus new spends.
  const guess = Math.round((card.balance + logged) * 100) / 100;
  const [total, setTotal] = useDraft(`sheet:bill:${card.id}:total`, () =>
    guess > 0 ? String(guess) : '',
  );
  const [typed, setTyped] = useDraft(`sheet:bill:${card.id}:typed`, false);
  // Spends can arrive after the sheet opens: prefill until the user types.
  useEffect(() => {
    if (!typed && guess > 0) setTotal(String(guess));
  }, [guess, typed, setTotal]);
  const [min, setMin] = useDraft(`sheet:bill:${card.id}:min`, '');
  const [errs, setErrs] = useState<{ total?: string; min?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const tot = Number(total);
    const m = min.trim() === '' ? null : Number(min);
    const next: typeof errs = {};
    if (total.trim() === '' || !Number.isFinite(tot) || tot < 0) next.total = t('cb_err_total');
    if (m !== null && (!Number.isFinite(m) || m < 0 || m > tot)) next.min = t('cb_err_min');
    setErrs(next);
    if (next.total || next.min || busy) return;
    setBusy(true);
    try {
      // Shows at once and syncs in the background.
      await sync.enqueue(
        'cardBill.save',
        {
          id: card.id,
          bill: {
            balance: tot,
            minDue: m,
            statementOn: due?.statementOn ?? toLocalISODate(startOfDay()),
          },
        },
        {
          rows: [card.id],
          needs: [card.id],
          label: { area: 'debt', title: card.name, amount: tot },
        },
      );
      toast.show(t('cb_saved', { name: card.name, x: formatMoney(tot) }), {
        action: { label: t('ok_pay_now'), onClick: () => open({ kind: 'pay', id: card.id }) },
      });
      onClose();
    } catch (err) {
      toast.show(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('cb_h', { name: cardLabel(card) })}
      closeLabel={t('close')}
    >
      {due && (
        <p className="muted" style={{ marginTop: 0 }}>
          {t('cb_stmt', { d: formatDate(parseLocalISODate(due.statementOn), lang) })}{' '}
          {t('cb_logged', {
            x: formatMoney(logged),
            d: formatDate(parseLocalISODate(due.from), lang),
          })}
        </p>
      )}
      <form onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={t('cb_total')} error={errs.total}>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={total}
              onChange={(e) => {
                setTyped(true);
                setTotal(e.target.value);
              }}
            />
          </Field>
          <Field label={t('f_minDue')} error={errs.min}>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </Field>
        </FieldGrid>
        <p className="small muted">{t('cb_note')}</p>
        <Button type="submit" variant="primary" disabled={busy}>
          {t('cb_save')}
        </Button>
      </form>
    </Sheet>
  );
}
