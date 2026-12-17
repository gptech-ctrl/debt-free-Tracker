import { useDraft } from '../lib/drafts';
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
} from '@dft/core';
import { formatMoney } from '../lib/money';
import { fixMessage, focusField } from '../lib/fieldErrors';
import {
  debtFields,
  SUB_TYPES,
  debtFormToRow,
  debtToForm,
  type DebtField,
  type DebtForm,
  type DebtRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  Checkbox,
  Chip,
  ConfirmButton,
  Field,
  FieldGrid,
  KeyValues,
  Meter,
  OptionCard,
  Sheet,
  TypeIcon,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useDebtActions, useDebts } from './data';
import { useSheets } from './sheets';
import { DueText, subKey, typeKey } from './text';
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
  const { sheet, close } = useSheets();
  const { data: debts = [] } = useDebts();
  const find = (id: string) => debts.find((d) => d.id === id);
  if (!sheet) return null;
  if (sheet.kind === 'addMenu') return <AddMenu />;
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
  return <DetailSheet debt={d} onClose={close} />;
}

/** The "+" Add menu (§7.12); options for switched-off features are hidden. */
function AddMenu() {
  const { t } = useI18n();
  const { features } = useAuth();
  const { open, close } = useSheets();
  return (
    <Sheet open onClose={close} title={t('am_h')} closeLabel={t('close')}>
      <div className={styles.menu}>
        <OptionCard
          pressed={false}
          title={t('am_spend')}
          description={t('am_spend_d')}
          onClick={() => open({ kind: 'spendAdd' })}
        />
        <OptionCard
          pressed={false}
          title={t('am_debt')}
          description={t('am_debt_d')}
          onClick={() => open({ kind: 'add' })}
        />
        {features.invest && (
          <OptionCard
            pressed={false}
            title={t('am_inv')}
            description={t('am_inv_d')}
            onClick={() => open({ kind: 'invType' })}
          />
        )}
        {features.goals && (
          <OptionCard
            pressed={false}
            title={t('am_goal')}
            description={t('am_goal_d')}
            onClick={() => open({ kind: 'goalAdd' })}
          />
        )}
        {features.split && (
          <OptionCard
            pressed={false}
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
  const [bad, setBad] = useState<{ field: DebtField; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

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
    const r = debtFormToRow(form!, debt ? 'edit' : 'add');
    if (!r.ok) {
      const label = fieldLabel(t, form!.type, r.field);
      setBad({ field: r.field, msg: fixMessage(t, r.error, label) });
      focusField(formRef.current, r.field);
      return;
    }
    setBad(null);
    setBusy(true);
    const ok = debt
      ? await actions.edit(debt, r.row)
      : await actions.add(
          r.row,
          // A new card: its current bill is the next step, now or when the statement comes.
          r.row.type === 'card'
            ? (id) => ({ label: t('cb_add_now'), onClick: () => open({ kind: 'cardBill', id }) })
            : undefined,
        );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(debt ? 'edit_debt' : 'new_debt')}
      closeLabel={t('close')}
    >
      <p className={styles.typeLine}>
        <TypeIcon kind={form.type} size={28} /> {t(typeKey(form.type))}
      </p>
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          {debtFields(form.type, debt ? 'edit' : 'add').map(([k, req]) => {
            const error = bad?.field === k ? bad.msg : undefined;
            const label = `${fieldLabel(t, form.type, k)}${req ? ' *' : ''}`;
            const hint = HINT[k] ? t(HINT[k]!) : undefined;
            if (k === 'sub')
              return (
                <Field key={k} label={label} error={error}>
                  <select
                    name={k}
                    value={form.sub ?? ''}
                    onChange={(e) => set('sub', e.target.value)}
                  >
                    <option value="">—</option>
                    {SUB_TYPES[form.type]!.map((s) => (
                      <option key={s} value={s}>
                        {t(subKey(s))}
                      </option>
                    ))}
                  </select>
                </Field>
              );
            if (k === 'notes')
              return (
                <Field
                  key={k}
                  label={`${label} (${t('optional')})`}
                  className={styles.wide}
                  error={error}
                >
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
          })}
        </FieldGrid>
        {form.type === 'chitty' && (
          <Checkbox
            label={t('f_prizeTaken')}
            checked={!!form.prizeTaken}
            onChange={(e) => setForm({ ...form, prizeTaken: e.target.checked })}
          />
        )}
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy}>
            {t('save')}
          </Button>
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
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
  if (d.sub) rows.push([t('f_sub'), t(subKey(d.sub))]);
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
    rows.push([t('f_minDue'), money(cardMinimum(d.balance, d.minDue))]);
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
      {d.notes && <p className="small">{d.notes}</p>}
      <h3 className={styles.h3}>{t('history')}</h3>
      {last.length ? (
        <ul className={styles.hist}>
          {last.map((p) => (
            <li key={p.id}>
              <span>{formatDate(new Date(p.paid_on + 'T00:00'), lang)}</span>
              <span className="num">
                {money(Number(p.amount))}
                {p.interest_part != null && Number(p.interest_part) > 0 && (
                  <small className="muted">
                    {' '}
                    · {money(Number(p.interest_part))} {t('interest_part')}
                  </small>
                )}
              </span>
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
        <ConfirmButton
          confirmLabel={t('del_sure')}
          onConfirm={() => void actions.remove(d).then(onClose)}
        >
          {t('del')}
        </ConfirmButton>
      </ButtonRow>
    </Sheet>
  );
}

/** Record a payment (§7.2): amount pre-filled with what's due, date today; cards get bill chips. */
function PaymentSheet({ debt: d, onClose }: { debt: DebtRecord; onClose: () => void }) {
  const { t } = useI18n();
  const actions = useDebtActions();
  const [amount, setAmount] = useDraft(`sheet:pay:${d.id}:amount`, () =>
    String(Math.round(amountDue(d)) || ''),
  );
  const [date, setDate] = useDraft(`sheet:pay:${d.id}:date`, () => toLocalISODate(startOfDay()));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => setError(null), [amount]);
  const min = d.type === 'card' ? Math.round(cardMinimum(d.balance, d.minDue)) : 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(amount);
    if (!(n > 0)) {
      setError(fixMessage(t, 'err_amt', '', { example: Math.round(amountDue(d)) || 500 }));
      focusField(formRef.current, 'amount');
      return;
    }
    setBusy(true);
    const ok = await actions.pay(d, n, date);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${t(d.type === 'lent' ? 'received' : 'record')} · ${d.name}`}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        {d.type === 'card' && (
          <div className={styles.chips}>
            <Chip
              pressed={amount === String(Math.round(d.balance))}
              onClick={() => setAmount(String(Math.round(d.balance)))}
            >
              {t('full_bill')} · {formatMoney(d.balance)}
            </Chip>
            <Chip pressed={amount === String(min)} onClick={() => setAmount(String(min))}>
              {t('minimum')} · {formatMoney(min)}
            </Chip>
          </div>
        )}
        <FieldGrid>
          <Field label={t('amount')} error={error ?? undefined}>
            <input
              name="amount"
              type="number"
              inputMode="decimal"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={t('date')}>
            <input
              type="date"
              value={date}
              max={toLocalISODate(startOfDay())}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </FieldGrid>
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy}>
            {t('save')}
          </Button>
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}
