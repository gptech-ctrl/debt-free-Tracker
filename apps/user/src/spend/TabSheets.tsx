import { AccountSelect } from '../accounts/AccountSelect';
import { useAccountPick } from '../accounts/data';
import { useRef, useState, type FormEvent } from 'react';
import { startOfDay, toLocalISODate, type Fund, type Spend } from '@dft/core';
import type { TabPaymentRow, TabRecord } from '@dft/api';
import {
  Button,
  ButtonRow,
  ChipGroup,
  Field,
  FieldGrid,
  FormActions,
  Sheet,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { focusField } from '../lib/fieldErrors';
import { underJar, useTabActions } from './tabsData';

const MODES = ['upi', 'cash', 'bank', 'card'] as const;
type Mode = (typeof MODES)[number];

/** The chip a saved purchase sits under: its fund's, else its jar's. */
const chipOf = (s: Spend) => (s.category.startsWith('fund:') ? s.category : s.jar);

/** Open a shop tab (with an optional first purchase), or edit one's details and first purchase. */
export function TabSheet({
  tab,
  funds,
  onClose,
  onOpened,
  onDeleted,
}: {
  tab?: TabRecord;
  funds: readonly Fund[];
  onClose: () => void;
  onOpened?: (id: string) => void;
  onDeleted?: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const acts = useTabActions();
  const today = toLocalISODate(startOfDay());
  const [shop, setShop] = useState(tab?.shop ?? '');
  const [purpose, setPurpose] = useState(tab?.purpose ?? '');
  const [clearBy, setClearBy] = useState(tab?.clearBy ?? '');
  const first = tab?.firstPurchase ?? null;
  const [amount, setAmount] = useState(first ? String(first.amount) : '');
  const [date, setDate] = useState(first?.spentOn ?? today);
  // 'needs' | 'wants' | 'fund:<id>'
  const [under, setUnder] = useState<string>(first ? chipOf(first) : 'needs');
  // A first purchase keeps its jar and category (e.g. food) unless a chip is tapped.
  const [moved, setMoved] = useState(false);
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amt = amount.trim() ? Number(amount) : 0;
    const b = !shop.trim()
      ? { field: 'shop', msg: t('tab_err_shop') }
      : amt < 0 || amt > 1e9 || Number.isNaN(amt)
        ? { field: 'amount', msg: t('sp_amt_err') }
        : first && !(amt > 0)
          ? { field: 'amount', msg: t('tab_first_keep') }
          : null;
    setBad(b);
    if (b) return focusField(form.current, b.field);
    if (busy) return;
    setBusy(true);
    const draft = { shop, purpose, clearBy: clearBy || null };
    if (tab) {
      const ok = await acts.edit(
        tab.id,
        draft,
        amt > 0 ? { amount: amt, spentOn: date, under: first && !moved ? null : under } : null,
      );
      setBusy(false);
      if (ok !== false) onClose();
      return;
    }
    const id = await acts.open(
      draft,
      amt > 0
        ? {
            ...underJar(under, funds),
            amount: amt,
            note: purpose.trim() || t('tab_first_note'),
            spentOn: date,
          }
        : null,
    );
    setBusy(false);
    if (id === false) return;
    toast.show(t('tab_opened_ok', { shop: shop.trim() }));
    onClose();
    onOpened?.(id);
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(tab ? 'tab_edit_t' : 'tab_open_t')}
      closeLabel={t('close')}
    >
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('tab_shop')} *`} error={bad?.field === 'shop' ? bad.msg : undefined}>
            <input
              name="shop"
              maxLength={60}
              placeholder="Ravi Paints"
              value={shop}
              onChange={(x) => setShop(x.target.value)}
            />
          </Field>
          <Field label={t('tab_purpose')}>
            <input
              name="purpose"
              maxLength={80}
              placeholder="Home painting"
              value={purpose}
              onChange={(x) => setPurpose(x.target.value)}
            />
          </Field>
          <Field label={t('tab_clear_by')}>
            <input
              name="clearBy"
              type="date"
              value={clearBy}
              onChange={(x) => setClearBy(x.target.value)}
            />
          </Field>
          <Field label={t('tab_first')} error={bad?.field === 'amount' ? bad.msg : undefined}>
            <input
              name="amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(x) => {
                setAmount(x.target.value);
                if (bad?.field === 'amount') setBad(null);
              }}
            />
          </Field>
          <Field label={t('tab_first_date')}>
            <input
              type="date"
              max={today}
              value={date}
              onChange={(x) => setDate(x.target.value || today)}
            />
          </Field>
        </FieldGrid>
        <div style={{ marginTop: 12 }}>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
            {t('tab_count_under')}
          </div>
          <ChipGroup
            label={t('tab_count_under')}
            value={under}
            onChange={(v) => {
              setUnder(v);
              // Back on (or still on) the first purchase's own chip: it keeps its category.
              setMoved(!first || v !== chipOf(first));
            }}
            options={[
              { value: 'needs', label: t('jar_needs') },
              { value: 'wants', label: t('jar_wants') },
              ...funds.map((f) => ({ value: `fund:${f.id}`, label: f.name })),
            ]}
          />
          <p className="small muted">{t('tab_count_note')}</p>
        </div>
        <FormActions
          primary={t(tab ? 'save_changes' : 'tab_open_go')}
          busy={busy}
          onDelete={
            tab
              ? () =>
                  void acts.remove(tab.id).then((ok) => {
                    if (ok === false) return;
                    toast.show(t('tab_deleted_ok'));
                    onClose();
                    onDeleted?.();
                  })
              : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
          note={tab ? t('tab_delete_note') : undefined}
        />
      </form>
    </Sheet>
  );
}

/** Pay the shop: part or full, with what is still owed after it; or edit / delete `payment`. */
export function PayTabSheet({
  tab,
  payment,
  onClose,
}: {
  tab: TabRecord;
  payment?: TabPaymentRow;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const acts = useTabActions();
  const today = toLocalISODate(startOfDay());
  // In Edit this payment counts as not paid yet.
  const owed = tab.summary.due + (payment ? Number(payment.amount) : 0);
  const due = Math.max(0, owed);
  const [amount, setAmount] = useState(payment ? String(Number(payment.amount)) : '');
  const [date, setDate] = useState(payment?.paid_on ?? today);
  const [mode, setMode] = useState<Mode | ''>(payment ? ((payment.mode as Mode) ?? '') : 'upi');
  const [note, setNote] = useState(payment?.note ?? '');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const account = useAccountPick(false, null, payment?.id);
  const form = useRef<HTMLFormElement>(null);
  const amt = Number(amount);
  const after = Math.round((owed - (amt > 0 ? amt : 0)) * 100) / 100;
  const half = Math.round(due * 50) / 100;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!(amt > 0) || amt > 1e9) {
      setBad(t('sp_amt_err'));
      return focusField(form.current, 'amount');
    }
    setBad('');
    if (busy) return;
    setBusy(true);
    const d = { tabId: tab.id, amount: amt, date, mode: mode || null, note };
    const ok = payment ? (await acts.editPayment(payment.id, d)) && payment.id : await acts.pay(d);
    if (ok) await account.save('tab_payments', ok, tab.shop);
    setBusy(false);
    if (!ok) return;
    if (!payment) toast.show(t('tab_paid_ok', { x: formatMoney(amt), shop: tab.shop }));
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={payment ? `${t('edit_payment')} · ${tab.shop}` : t('tab_pay_t', { shop: tab.shop })}
      closeLabel={t('close')}
    >
      <form ref={form} onSubmit={submit} noValidate>
        <p className="small muted" style={{ marginTop: 0 }}>
          {t('tab_due_now', { x: formatMoney(due) })}
        </p>
        <FieldGrid>
          <Field label={`${t('tab_amount')} *`} error={bad || undefined}>
            <input
              name="amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(x) => setAmount(x.target.value)}
            />
          </Field>
        </FieldGrid>
        {due > 0 && (
          <ButtonRow>
            <Button type="button" size="sm" onClick={() => setAmount(String(due))}>
              {t('tab_full', { x: formatMoney(due) })}
            </Button>
            <Button type="button" size="sm" onClick={() => setAmount(String(half))}>
              {t('tab_half', { x: formatMoney(half) })}
            </Button>
          </ButtonRow>
        )}
        <FieldGrid>
          <Field label={t('tab_date')}>
            <input
              type="date"
              max={today}
              value={date}
              onChange={(x) => setDate(x.target.value || today)}
            />
          </Field>
          <Field label={t('tab_paid_by')}>
            <select value={mode} onChange={(x) => setMode(x.target.value as Mode | '')}>
              <option value="">—</option>
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`bz_m_${m}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('tab_pay_note')}>
            <input maxLength={120} value={note} onChange={(x) => setNote(x.target.value)} />
          </Field>
          <AccountSelect pick={account} label={t('ac_paid_from')} />
        </FieldGrid>
        {amt > 0 && (
          <p className="small muted" role="status">
            {after > 0
              ? t('tab_still_owe', { x: formatMoney(after) })
              : after === 0
                ? t('tab_settled')
                : t('tab_over', { x: formatMoney(-after) })}
          </p>
        )}
        <FormActions
          primary={t(payment ? 'save_changes' : 'tab_save_pay')}
          busy={busy}
          onDelete={
            payment
              ? () =>
                  void acts.removePayment(payment.id).then((ok) => {
                    if (ok !== false) onClose();
                  })
              : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}
