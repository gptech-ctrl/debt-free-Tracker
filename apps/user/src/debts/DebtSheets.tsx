import { ScanButton } from '../scan/ScanButton';
import { AccountSelect } from '../accounts/AccountSelect';
import { useAccountPick } from '../accounts/data';
import { useDraft } from '../lib/drafts';
import { changedFields } from '../sync/undoPatch';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  DEBT_TYPES,
  amort,
  amountDue,
  addMonthsStart,
  cardMinimum,
  debtRate,
  formatDate,
  formatDuration,
  formatMonthLong,
  startOfDay,
  toLocalISODate,
  type DebtType,
  readCard,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import { fixMessage, focusField } from '../lib/fieldErrors';
import { OtherNote } from '../lib/OtherNote';
import {
  CARD_BILL_FIELDS,
  debtFields,
  SUB_TYPES,
  debtFormToRow,
  debtToForm,
  type DebtField,
  type DebtForm,
  type DebtPaymentRow,
  type DebtRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  Checkbox,
  Chip,
  ChipGroup,
  Field,
  FieldGrid,
  FormActions,
  KeyValues,
  Meter,
  OptionCard,
  Sheet,
  TypeIcon,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useAllDebts, useDebtActions } from './data';
import { useSheets } from './sheets';
import { SyncTag } from '../sync/SyncTag';
import { BillSheet } from '../bills/BillSheet';
import { DueText, subKey, typeKey } from './text';
import { useCanTransfer } from '../accounts/data';
import { TransferSheet } from '../accounts/sheets';
import styles from './debts.module.css';

// Spending's form downloads only when "Add expense" is opened.
const CardBillSheet = lazy(() =>
  import('./CardBillSheet').then((m) => ({ default: m.CardBillSheet })),
);
const loadSpendSheet = () => import('../spend/SpendSheet');
const SpendSheet = lazy(() => loadSpendSheet().then((m) => ({ default: m.SpendSheet })));

/** Hosts every debt sheet; screens open them through useSheets(). */
export function DebtSheets() {
  // Logging an expense works offline, so its (small) form is fetched when the app opens, not on
  // tap: the connection may be gone by then.
  useEffect(() => void loadSpendSheet().catch(() => {}), []);
  const { sheet, open, close } = useSheets();
  const { data: debts = [] } = useAllDebts();
  const find = (id: string) => debts.find((d) => d.id === id);
  // A payment taken off meanwhile (another phone, an Undo): back to its debt.
  const payGone =
    sheet?.kind === 'payEdit' && !!find(sheet.id)?.paymentRows.every((p) => p.id !== sheet.payment);
  useEffect(() => {
    if (payGone && sheet?.kind === 'payEdit') open({ kind: 'detail', id: sheet.id });
  }, [payGone, sheet, open]);
  if (!sheet) return null;
  if (sheet.kind === 'addMenu') return <AddMenu />;
  if (sheet.kind === 'billAdd') return <BillSheet onClose={close} />;
  if (sheet.kind === 'transfer') return <TransferSheet onClose={close} />;
  if (sheet.kind === 'spendAdd')
    return (
      <Suspense fallback={null}>
        <SpendSheet onClose={close} />
      </Suspense>
    );
  if (sheet.kind === 'add')
    return <DebtFormSheet key="add" initialType={sheet.type} onClose={close} />;
  if (
    sheet.kind !== 'edit' &&
    sheet.kind !== 'pay' &&
    sheet.kind !== 'payEdit' &&
    sheet.kind !== 'detail' &&
    sheet.kind !== 'cardBill'
  )
    return null;
  const d = find(sheet.id);
  if (!d) return null;
  if (sheet.kind === 'cardBill')
    return (
      <Suspense fallback={null}>
        <CardBillSheet card={d} onClose={close} />
      </Suspense>
    );
  if (sheet.kind === 'edit') return <DebtFormSheet key={d.id} debt={d} onClose={close} />;
  if (sheet.kind === 'pay') return <PaymentSheet debt={d} onClose={close} />;
  if (sheet.kind === 'payEdit') {
    const p = d.paymentRows.find((x) => x.id === sheet.payment);
    return p ? <PaymentSheet key={p.id} debt={d} payment={p} onClose={close} /> : null;
  }
  return <DetailSheet debt={d} onClose={close} />;
}

/** The "+" Add menu (§7.12); options for switched-off features are hidden. */
function AddMenu() {
  const { t } = useI18n();
  const { features } = useAuth();
  const { open, close } = useSheets();
  const canMove = useCanTransfer();
  return (
    <Sheet open onClose={close} title={t('am_h')} closeLabel={t('close')}>
      <div className={styles.menu}>
        <OptionCard
          pressed={false}
          icon={<TypeIcon kind="spend" />}
          title={t('am_spend')}
          description={t('am_spend_d')}
          onClick={() => open({ kind: 'spendAdd' })}
        />
        {canMove && (
          <OptionCard
            pressed={false}
            icon={<TypeIcon kind="spend" />}
            title={t('ac_transfer')}
            description={t('ac_transfer_d')}
            onClick={() => open({ kind: 'transfer' })}
          />
        )}
        <OptionCard
          pressed={false}
          icon={<TypeIcon kind="loan" />}
          title={t('am_debt')}
          description={t('am_debt_d')}
          onClick={() => open({ kind: 'add' })}
        />
        <OptionCard
          pressed={false}
          icon={<TypeIcon kind="rent" />}
          title={t('rb_h')}
          description={t('am_bill_d')}
          onClick={() => open({ kind: 'billAdd' })}
        />
        {features.invest && (
          <OptionCard
            pressed={false}
            icon={<TypeIcon kind="invest" />}
            title={t('am_inv')}
            description={t('am_inv_d')}
            onClick={() => open({ kind: 'invType' })}
          />
        )}
        {features.goals && (
          <OptionCard
            pressed={false}
            icon={<TypeIcon kind="goal" />}
            title={t('am_goal')}
            description={t('am_goal_d')}
            onClick={() => open({ kind: 'goalAdd' })}
          />
        )}
        {features.split && (
          <OptionCard
            pressed={false}
            icon={<TypeIcon kind="split" />}
            title={t('am_exp')}
            description={t('am_exp_d')}
            onClick={() => open({ kind: 'pickGroup' })}
          />
        )}
      </div>
    </Sheet>
  );
}

const LABEL: Partial<Record<DebtField, Key>> = {
  sub: 'f_sub',
  name: 'f_name',
  lender: 'f_lender',
  rate: 'f_rate',
  tenure: 'f_tenure',
  dueDay: 'f_dueDay',
  monthlyInterest: 'f_monthlyInterest',
  renewalDate: 'f_renewalDate',
  limit: 'f_limit',
  minDue: 'f_minDue',
  instalment: 'f_instalment',
  totalMonths: 'f_totalMonths',
  monthsPaid: 'f_monthsPaid',
  chittyValue: 'f_chittyValue',
  statementDay: 'f_statementDay',
  notes: 'f_notes',
};

function fieldLabel(t: (k: Key) => string, type: DebtType, k: DebtField): string {
  if (k === 'name' && (type === 'lent' || type === 'borrowed')) return t('f_person');
  if (k === 'lender' && type === 'card') return t('f_lender_card');
  if (k === 'balance')
    return t(
      type === 'card'
        ? 'f_balance_card'
        : type === 'gold'
          ? 'f_balance_gold'
          : type === 'lent' || type === 'borrowed' || type === 'paylater'
            ? 'f_balance_lent'
            : 'f_balance',
    );
  if (k === 'dueDate')
    return t(
      type === 'lent' ? 'f_dueDate_lent' : type === 'borrowed' ? 'f_dueDate_borrowed' : 'f_dueDate',
    );
  // The prototype's "f_emi" key was reused for the EMI calculator, so use "Monthly EMI".
  if (k === 'emi') return `${t('monthly_emi')} (₹)`;
  return t(LABEL[k]!);
}

const HINT: Partial<Record<DebtField, Key>> = {
  tenure: 'f_tenure_h',
  monthlyInterest: 'f_monthlyInterest_h',
  statementDay: 'f_statementDay_h',
};
const NUMERIC = new Set<DebtField>([
  'balance',
  'rate',
  'emi',
  'tenure',
  'dueDay',
  'monthlyInterest',
  'limit',
  'minDue',
  'instalment',
  'totalMonths',
  'monthsPaid',
  'chittyValue',
  'statementDay',
]);

/** Add (type grid, then fields) or edit a debt (§7.2). */
function DebtFormSheet({
  debt,
  initialType,
  onClose,
}: {
  debt?: DebtRecord;
  initialType?: DebtType;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const actions = useDebtActions();
  const { open } = useSheets();
  const [form, setForm] = useDraft<DebtForm | null>(
    debt ? `sheet:debt:${debt.id}` : 'sheet:debt:new',
    () => (debt ? debtToForm(debt) : initialType ? { type: initialType } : null),
  );
  const [bad, setBad] = useState<{ field: DebtField | 'cardKind'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The row as the form opened: an edit sends only what differs from it.
  // An old Others without a description would fail the check, so its notes are put in after it.
  const [start] = useState(() => {
    const r = debt && debtFormToRow({ ...debtToForm(debt), notes: '-' });
    return r?.ok ? { ...r.row, notes: debt!.notes || null } : null;
  });

  if (!form)
    return (
      <Sheet open onClose={onClose} title={t('choose_type')} closeLabel={t('close')}>
        <div className={styles.typeGrid}>
          {DEBT_TYPES.map((ty) => (
            <button
              key={ty}
              type="button"
              className={styles.typeBtn}
              onClick={() => setForm({ type: ty })}
            >
              <TypeIcon kind={ty} />
              <span>{t(typeKey(ty))}</span>
            </button>
          ))}
        </div>
      </Sheet>
    );

  const set = (k: DebtField, v: string) => {
    setForm((f) => ({ ...f!, [k]: v }));
    if (bad?.field === k) setBad(null);
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (debt && debt.balance > 0 && form!.cardKind === 'debit') {
      setBad({ field: 'cardKind', msg: t('card_debit_bill', { x: formatMoney(debt.balance) }) });
      formRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
      return;
    }
    const r = debtFormToRow(form!);
    if (!r.ok) {
      const label = fieldLabel(t, form!.type, r.field);
      const msg = r.error === 'err_min' ? t('cb_err_min') : fixMessage(t, r.error, label);
      setBad({ field: r.field, msg });
      focusField(formRef.current, r.error === 'err_other' ? 'note' : r.field);
      return;
    }
    setBad(null);
    const patch = start ? changedFields(start, r.row) : r.row;
    // Paying its bill in full closed the card; as a debit card it is in use.
    if (debt?.closed && r.row.card_kind === 'debit') patch.closed = false;
    if (debt && !Object.keys(patch).length) return onClose();
    setBusy(true);
    const ok = debt
      ? await actions.edit(debt, patch)
      : await actions.add(
          r.row,
          // A new card without its bill: the bill is the next step, now or when the statement comes.
          r.row.type === 'card' && (form!.balance ?? '').trim() === ''
            ? (id) => ({ label: t('cb_add_now'), onClick: () => open({ kind: 'cardBill', id }) })
            : undefined,
        );
    setBusy(false);
    if (ok) onClose();
  }

  const debit = form.cardKind === 'debit';
  const fields = debtFields(form.type, form.cardKind);
  const bill = (k: DebtField) => form.type === 'card' && CARD_BILL_FIELDS.has(k);
  const field = ([k, req]: readonly [DebtField, boolean]) => {
    const error = bad?.field === k ? bad.msg : undefined;
    const label = `${fieldLabel(t, form.type, k)}${req ? ' *' : ''}`;
    const hint = HINT[k] ? t(HINT[k]!) : undefined;
    if (k === 'sub')
      return (
        <Field key={k} label={label} error={error}>
          <select name={k} value={form.sub ?? ''} onChange={(e) => set('sub', e.target.value)}>
            <option value="">—</option>
            {SUB_TYPES[form.type]!.map((s) => (
              <option key={s} value={s}>
                {t(subKey(s))}
              </option>
            ))}
          </select>
        </Field>
      );
    if (k === 'notes' && form.sub === 'other')
      return (
        <OtherNote
          key="note"
          value={form.notes ?? ''}
          onChange={(v) => set('notes', v)}
          error={error}
          maxLength={1000}
        />
      );
    if (k === 'notes')
      return (
        <Field key={k} label={`${label} (${t('optional')})`} className={styles.wide}>
          <textarea
            name={k}
            rows={2}
            maxLength={1000}
            value={form.notes ?? ''}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
      );
    const type =
      k === 'renewalDate' || k === 'dueDate' ? 'date' : NUMERIC.has(k) ? 'number' : 'text';
    return (
      <Field key={k} label={label} hint={hint} error={error}>
        <input
          name={k}
          type={type}
          inputMode={type === 'number' ? (k === 'rate' ? 'decimal' : 'numeric') : undefined}
          min={type === 'number' ? 0 : undefined}
          step={k === 'rate' ? '0.01' : undefined}
          maxLength={type === 'text' ? 120 : undefined}
          value={form[k] ?? ''}
          onChange={(e) => set(k, e.target.value)}
        />
      </Field>
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(
        form.type === 'card' ? (debt ? 'edit_card' : 'cc_add') : debt ? 'edit_debt' : 'new_debt',
      )}
      closeLabel={t('close')}
    >
      <p className={styles.typeLine}>
        <TypeIcon kind={form.type} size={28} /> {t(typeKey(form.type))}
      </p>
      {form.type === 'card' && !debt && (
        <ScanButton
          onText={(x) => {
            // Only the bank, a name and the last four digits come out of the photo's text.
            const c = readCard(x);
            const name = [c.nickname, c.last4 && `••${c.last4}`].filter(Boolean).join(' ');
            setForm((f) => ({
              ...f!,
              lender: f!.lender || c.bank,
              name: f!.name || name || undefined,
            }));
            return !!(c.bank || c.last4);
          }}
        />
      )}
      <form ref={formRef} onSubmit={submit} noValidate>
        {form.type === 'card' && (
          <ChipGroup
            label={t('card_type')}
            value={form.cardKind ?? 'credit'}
            onChange={(cardKind) => {
              setForm({ ...form, cardKind });
              setBad(null);
            }}
            options={[
              { value: 'credit', label: t('card_credit') },
              { value: 'debit', label: t('card_debit') },
            ]}
            describedBy={debit ? 'card-kind' : undefined}
          />
        )}
        {bad?.field === 'cardKind' ? (
          <p id="card-kind" className={styles.err} role="alert">
            {bad.msg}
          </p>
        ) : (
          debit && (
            <p id="card-kind" className="small muted">
              {t('card_debit_note')}
            </p>
          )
        )}
        <FieldGrid>{fields.filter(([k]) => !bill(k)).map(field)}</FieldGrid>
        {form.type === 'card' && !debit && (
          <>
            <h3 className={styles.h3}>{t('cb_details')}</h3>
            <FieldGrid>{fields.filter(([k]) => bill(k)).map(field)}</FieldGrid>
          </>
        )}
        {form.type === 'chitty' && (
          <Checkbox
            label={t('f_prizeTaken')}
            checked={!!form.prizeTaken}
            onChange={(e) => setForm({ ...form, prizeTaken: e.target.checked })}
          />
        )}
        <FormActions
          primary={t(debt ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={debt ? () => void actions.remove(debt).then(onClose) : undefined}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

/** Debt detail (§7.2). */
function DetailSheet({ debt: d, onClose }: { debt: DebtRecord; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { open } = useSheets();
  const actions = useDebtActions();
  const today = startOfDay();
  const original =
    d.type === 'chitty'
      ? (d.totalMonths ?? 0) * (d.instalment ?? 0)
      : (d.originalAmount ?? d.balance);
  const progress = original > 0 ? Math.max(0, Math.min(1, 1 - d.balance / original)) : 0;
  const money = (n: number | null | undefined) => formatMoney(+(n ?? 0));
  const rows: [string, string][] = [];
  const other = d.sub === 'other' && d.notes;
  if (d.sub) rows.push([t('f_sub'), t(subKey(d.sub)) + (other ? ` · ${d.notes}` : '')]);
  if (d.lender) rows.push([t('f_lender'), d.lender]);
  rows.push([fieldLabel(t, d.type, 'balance'), money(d.balance)]);
  if (d.rate) rows.push([t('f_rate'), `${+d.rate}%`]);
  if (d.type === 'loan') {
    rows.push([t('monthly_emi'), money(d.emi)]);
    const a = amort(d.balance, debtRate(d), +(d.emi ?? 0));
    rows.push([
      t('months_left'),
      a.months === Infinity
        ? t('never')
        : `${formatDuration(a.months, lang)} · ${formatMonthLong(addMonthsStart(today, Math.max(0, a.months - 1)), lang)}`,
    ]);
  }
  if (d.type === 'gold') {
    rows.push([t('f_monthlyInterest'), money(d.monthlyInterest)]);
    if (d.renewalDate)
      rows.push([t('f_renewalDate'), formatDate(new Date(d.renewalDate + 'T00:00'), lang)]);
  }
  if (d.type === 'card') {
    rows.push([t('f_limit'), money(d.limit)]);
    const min = cardMinimum(d.balance, d.minDue);
    rows.push([t('f_minDue'), money(min)]);
    rows.push([t('cc_int'), money((d.balance - min) * debtRate(d)) + t('per_mo_s')]);
  }
  if (d.type === 'chitty') {
    rows.push([t('f_instalment'), money(d.instalment)]);
    rows.push([t('f_monthsPaid'), `${d.monthsPaid ?? 0} / ${d.totalMonths ?? 0}`]);
    if (d.chittyValue) rows.push([t('f_chittyValue'), money(d.chittyValue)]);
  }
  const last = [...d.paymentRows].sort((a, b) => b.paid_on.localeCompare(a.paid_on)).slice(0, 12);

  return (
    <Sheet open onClose={onClose} title={d.name} closeLabel={t('close')}>
      <p className={styles.typeLine}>
        <TypeIcon kind={d.type} size={28} /> {t(typeKey(d.type))} · <DueText d={d} today={today} />
      </p>
      <div className="small muted">
        {t('progress')} · {Math.round(progress * 100)}%
      </div>
      <Meter value={progress} label={t('progress')} />
      <div style={{ marginTop: 14 }}>
        <KeyValues items={rows} />
      </div>
      {d.notes && !other && <p className="small">{d.notes}</p>}
      <h3 className={styles.h3}>{t('history')}</h3>
      {last.length ? (
        <ul className={styles.hist}>
          {last.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={styles.histBtn}
                onClick={() => open({ kind: 'payEdit', id: d.id, payment: p.id })}
              >
                <span>{formatDate(new Date(p.paid_on + 'T00:00'), lang)}</span>
                <span className="num">
                  {money(Number(p.amount))}
                  {p.interest_part != null && Number(p.interest_part) > 0 && (
                    <small className="muted">
                      {' '}
                      · {money(Number(p.interest_part))} {t('interest_part')}
                    </small>
                  )}
                  <SyncTag id={p.id} inLink />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">{t('no_pay')}</p>
      )}
      <ButtonRow>
        {!d.closed && (
          <Button variant="primary" onClick={() => open({ kind: 'pay', id: d.id })}>
            {t(d.type === 'lent' ? 'received' : 'record')}
          </Button>
        )}
        <Button onClick={() => open({ kind: 'edit', id: d.id })}>{t('edit')}</Button>
        <Button onClick={() => void actions.setClosed(d, !d.closed).then(onClose)}>
          {t(d.closed ? 'reopen' : 'close_debt')}
        </Button>
      </ButtonRow>
    </Sheet>
  );
}

/**
 * Record a payment (§7.2): amount pre-filled with what's due, date today; cards get bill chips.
 * With `payment`: the same form, Edit payment, prefilled, with Delete.
 */
function PaymentSheet({
  debt: d,
  payment,
  onClose,
}: {
  debt: DebtRecord;
  payment?: DebtPaymentRow;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const actions = useDebtActions();
  const account = useAccountPick(false, null, payment?.id);
  const draft = `sheet:pay:${d.id}:${payment?.id ?? 'new'}`;
  const [amount, setAmount] = useDraft(`${draft}:amount`, () =>
    payment ? String(Number(payment.amount)) : String(Math.round(amountDue(d)) || ''),
  );
  const [date, setDate] = useDraft(`${draft}:date`, () =>
    payment ? payment.paid_on : toLocalISODate(startOfDay()),
  );
  const [bad, setBad] = useState<{ field: 'amount' | 'date'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => setBad((b) => (b?.field === 'amount' ? null : b)), [amount]);
  useEffect(() => setBad((b) => (b?.field === 'date' ? null : b)), [date]);
  // The bill this payment is set against: in Edit, the payment being changed counts as unpaid.
  const bill = d.balance + (payment ? Number(payment.principal_part ?? payment.amount) : 0);
  const min = d.type === 'card' ? Math.round(cardMinimum(bill, d.minDue)) : 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = Math.round(Number(amount) * 100) / 100;
    // Up to ₹100 crore and a date, as the server takes it (and the investment payment form checks).
    if (!(n > 0) || n > 1e9) {
      const msg = fixMessage(t, 'err_amt', '', { example: Math.round(amountDue(d)) || 500 });
      setBad({ field: 'amount', msg });
      focusField(formRef.current, 'amount');
      return;
    }
    if (!date) {
      setBad({ field: 'date', msg: fixMessage(t, 'err_req', t('date')) });
      focusField(formRef.current, 'date');
      return;
    }
    if (date > toLocalISODate(startOfDay())) {
      setBad({ field: 'date', msg: t('fx_future') });
      focusField(formRef.current, 'date');
      return;
    }
    setBad(null);
    setBusy(true);
    const ok = payment
      ? (await actions.editPayment(d, payment, n, date)) && payment.id
      : await actions.pay(d, n, date);
    if (ok) await account.save('debt_payments', ok, d.name);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${t(payment ? 'edit_payment' : d.type === 'lent' ? 'received' : 'record')} · ${d.name}`}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        {d.type === 'card' && (
          <div className={styles.chips}>
            <Chip
              pressed={amount === String(Math.round(bill))}
              onClick={() => setAmount(String(Math.round(bill)))}
            >
              {t('full_bill')} · {formatMoney(bill)}
            </Chip>
            <Chip pressed={amount === String(min)} onClick={() => setAmount(String(min))}>
              {t('minimum')} · {formatMoney(min)}
            </Chip>
          </div>
        )}
        <FieldGrid>
          <Field label={t('amount')} error={bad?.field === 'amount' ? bad.msg : undefined}>
            <input
              name="amount"
              type="number"
              inputMode="decimal"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={t('date')} error={bad?.field === 'date' ? bad.msg : undefined}>
            <input
              name="date"
              type="date"
              value={date}
              max={toLocalISODate(startOfDay())}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <AccountSelect
            pick={account}
            label={t(d.type === 'lent' ? 'ac_received_in' : 'ac_paid_from')}
          />
        </FieldGrid>
        <FormActions
          primary={t(payment ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={
            payment ? () => void actions.deletePayment(d, payment).then(onClose) : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}
