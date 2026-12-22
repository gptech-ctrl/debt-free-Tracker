import { useRef, useState, type FormEvent } from 'react';
import { useDraft } from '../lib/drafts';
import { changedFields } from '../sync/undoPatch';
import {
  FREQ_PER_YEAR,
  INVESTMENT_KINDS,
  addMonthsStart,
  formatDate,
  formatMonthLong,
  formatMonthShort,
  goalSchedule,
  grows,
  investmentDues,
  investmentGroup,
  investmentPaid,
  investmentSchedule,
  investmentValue,
  startOfDay,
  toISOMonth,
  toLocalISODate,
  type Frequency,
  type InvestmentGroup,
} from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import { fixMessage, focusField } from '../lib/fieldErrors';
import { OtherNote } from '../lib/OtherNote';
import {
  goalFormToRow,
  goalToForm,
  investmentFormToRow,
  investmentGrows,
  investmentToForm,
  newGoalForm,
  newInvestmentForm,
  type GoalCategory,
  type GoalForm,
  type GoalRecord,
  type InvestmentForm,
  type InvestmentKind,
  type InvestmentPaymentRow,
  type InvestmentRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  Checkbox,
  Field,
  FieldGrid,
  FormActions,
  GOAL_CATEGORY_COLORS,
  GROUP_COLORS,
  KeyValues,
  Meter,
  Panel,
  Sheet,
  TypeIcon,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useSheets } from '../debts/sheets';
import { SyncTag } from '../sync/SyncTag';
import { useGoals, useInvestments, useMarkInvestmentPaid, useSavingsActions } from './data';
import styles from '../debts/debts.module.css';

export const GOAL_CATS: readonly GoalCategory[] = [
  'travel',
  'house',
  'education',
  'wedding',
  'festival',
  'birthday',
  'emergency',
  'vehicle',
  'gadget',
  'medical',
  'renovation',
  'gold',
  'pilgrimage',
  'child',
  'parents',
  'yearly',
  'business',
  'charity',
  'pet',
  'other',
];
const FREQS: readonly Frequency[] = ['monthly', 'quarterly', 'half', 'yearly', 'once'];
const GROUPS: readonly InvestmentGroup[] = ['invest', 'savings', 'insure'];
const KINDS = Object.keys(INVESTMENT_KINDS) as InvestmentKind[];

export function usePayOf() {
  const { t } = useI18n();
  return (k: number, n: number) =>
    n === Infinity ? t('pay_of_open', { k }) : t('pay_of', { k, n });
}

/** Investment and goal sheets, opened through useSheets(). */
export function SavingsSheets() {
  const { sheet, close } = useSheets();
  const { data: invs = [] } = useInvestments();
  const { data: goals = [] } = useGoals();
  if (!sheet) return null;
  switch (sheet.kind) {
    case 'invType':
      return <InvTypeSheet />;
    case 'invAdd':
      return <InvFormSheet key={sheet.type} kind={sheet.type} onClose={close} />;
    case 'invEdit': {
      const x = invs.find((v) => v.id === sheet.id);
      return x ? <InvFormSheet key={x.id} kind={x.kind} inv={x} onClose={close} /> : null;
    }
    case 'inv': {
      const x = invs.find((v) => v.id === sheet.id);
      return x ? <InvDetailSheet x={x} onClose={close} /> : null;
    }
    case 'invPayEdit': {
      const x = invs.find((v) => v.id === sheet.id);
      const p = x?.paymentRows.find((r) => r.id === sheet.payment);
      return x && p ? <InvPaymentSheet key={p.id} x={x} payment={p} onClose={close} /> : null;
    }
    case 'goalAdd':
      return <GoalFormSheet key="new" onClose={close} />;
    case 'goalEdit': {
      const g = goals.find((v) => v.id === sheet.id);
      return g ? <GoalFormSheet key={g.id} goal={g} onClose={close} /> : null;
    }
    case 'goal': {
      const g = goals.find((v) => v.id === sheet.id);
      return g ? <GoalDetailSheet g={g} onClose={close} /> : null;
    }
    default:
      return null;
  }
}

function InvTypeSheet() {
  const { t } = useI18n();
  const { open, close } = useSheets();
  return (
    <Sheet open onClose={close} title={t('inv_type')} closeLabel={t('close')}>
      {GROUPS.map((g) => (
        <div key={g}>
          <h3 className="muted" style={{ fontSize: 16, margin: '12px 0 8px' }}>
            {t(`g_${g}`)}
          </h3>
          <div className={styles.typeGrid}>
            {KINDS.filter((k) => INVESTMENT_KINDS[k][0] === g).map((k) => (
              <button
                key={k}
                type="button"
                className={styles.typeBtn}
                onClick={() => open({ kind: 'invAdd', type: k })}
              >
                <TypeIcon kind={g} />
                <span>{t(`k_${k}` as Key)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </Sheet>
  );
}

function InvFormSheet({
  kind,
  inv,
  onClose,
}: {
  kind: InvestmentKind;
  inv?: InvestmentRecord;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const actions = useSavingsActions();
  const today = startOfDay();
  const [f, setF] = useDraft<InvestmentForm>(
    inv ? `sheet:inv:${inv.id}` : `sheet:inv:new:${kind}`,
    () => (inv ? investmentToForm(inv) : newInvestmentForm(kind, toLocalISODate(today))),
  );
  const [bad, setBad] = useState<{ field: keyof InvestmentForm; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The row as the form opened: an edit sends only what differs from it.
  const [start] = useState(() => (inv ? investmentFormToRow(investmentToForm(inv)) : null));
  const g = INVESTMENT_KINDS[kind][0];
  const ins = g === 'insure';
  const growsK = investmentGrows(kind);
  const set = <K extends keyof InvestmentForm>(k: K, v: InvestmentForm[K]) => {
    setF((o) => ({ ...o, [k]: v }));
    if (bad?.field === k) setBad(null);
  };
  const labels: Partial<Record<keyof InvestmentForm, string>> = {
    name: t('f_name'),
    amount: t(ins ? 'i_premium' : 'i_amount'),
    startDate: t('i_start'),
    ret: t('i_ret'),
  };
  const err = (k: keyof InvestmentForm) => (bad?.field === k ? bad.msg : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = investmentFormToRow(f);
    if (!r.ok) {
      setBad({
        field: r.field,
        msg: fixMessage(t, r.error, labels[r.field] ?? '', { maxRate: 40 }),
      });
      focusField(formRef.current, r.field);
      return;
    }
    setBad(null);
    const patch = start?.ok ? changedFields(start.row, r.row) : r.row;
    if (inv && !Object.keys(patch).length) return onClose();
    setBusy(true);
    const ok = inv ? await actions.editInvestment(inv, patch) : await actions.addInvestment(r.row);
    setBusy(false);
    if (ok) onClose();
  }

  // Live preview (§7.6).
  const draft = {
    id: 'draft',
    kind,
    name: f.name,
    amount: Number(f.amount) || 0,
    freq: f.freq,
    startDate: f.startDate,
    tenureY: Number(f.tenureY) || null,
    tenureM: Number(f.tenureM) || null,
    ret: Number(f.ret) || 0,
    currentValue: f.currentValue ? Number(f.currentValue) : null,
  };
  const s = investmentSchedule(draft, today);
  let preview: React.ReactNode = <span className="muted">{t('i_tenure_h')}</span>;
  if (s && draft.amount) {
    const mv = grows(draft)
      ? investmentValue(draft, s.end ?? addMonthsStart(today, 120), today, s)
      : 0;
    preview = s.ongoing ? (
      `${t('ongoing')} · ${formatMoney(draft.amount * FREQ_PER_YEAR[f.freq])} ${t('a_year_s')}${grows(draft) ? ` · ${t('in_10y')} ≈ ${formatCompact(mv)}` : ''}`
    ) : (
      <>
        {t('prev_end', {
          d: formatDate(s.end ?? s.start, lang),
          n: s.count,
          tot: formatMoney(draft.amount * s.count),
        })}
        {grows(draft) && s.end ? (
          <>
            <br />
            <span style={{ color: 'var(--ok)' }}>
              {t('maturity_val')}: {formatMoney(mv)}
            </span>
          </>
        ) : f.maturity ? (
          <>
            <br />
            <span style={{ color: 'var(--ok)' }}>
              {t('i_maturity')}: {formatMoney(Number(f.maturity))}
            </span>
          </>
        ) : null}
      </>
    );
  }
  const num = (k: keyof InvestmentForm, label: string, hint?: string, extra?: { max?: number }) => (
    <Field label={label} hint={hint} error={err(k)}>
      <input
        name={k}
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        value={f[k] as string}
        max={extra?.max}
        onChange={(e) => set(k, e.target.value as never)}
      />
    </Field>
  );

  return (
    <Sheet open onClose={onClose} title={t(inv ? 'edit_inv' : 'new_inv')} closeLabel={t('close')}>
      <p className={styles.typeLine}>
        <TypeIcon kind={g} size={28} />{' '}
        <b style={{ color: 'var(--ink)' }}>{t(`k_${kind}` as Key)}</b>
      </p>
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('f_name')} *`} className={styles.wide} error={err('name')}>
            <input
              name="name"
              type="text"
              maxLength={60}
              value={f.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <Field label={t('i_provider')} className={styles.wide}>
            <input
              type="text"
              maxLength={60}
              value={f.provider}
              onChange={(e) => set('provider', e.target.value)}
            />
          </Field>
          {num('amount', `${t(ins ? 'i_premium' : 'i_amount')} *`)}
          <Field label={t('i_freq')}>
            <select value={f.freq} onChange={(e) => set('freq', e.target.value as Frequency)}>
              {FREQS.map((q) => (
                <option key={q} value={q}>
                  {t(`fq_${q}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('i_start')} *`} error={err('startDate')}>
            <input
              name="startDate"
              type="date"
              value={f.startDate}
              onChange={(e) => set('startDate', e.target.value)}
            />
          </Field>
          <div />
          {num('tenureY', t('i_years'))}
          {num('tenureM', t('i_months'), undefined, { max: 11 })}
          <p className={`small muted ${styles.wide}`} style={{ margin: '-4px 0 0' }}>
            {t('i_tenure_h')}
          </p>
          {growsK && num('ret', t('i_ret'), t('i_ret_h'))}
          {ins ? (
            <>
              {num('cover', t('i_cover'))}
              {num('maturity', t('i_maturity'), t('optional'))}
            </>
          ) : (
            num('currentValue', t('i_cur'), t('i_cur_h'))
          )}
        </FieldGrid>
        {growsK && (
          <Checkbox
            label={t('i_forret')}
            checked={f.forRet}
            onChange={(e) => set('forRet', e.target.checked)}
          />
        )}
        <Field label={`${t('f_notes')} (${t('optional')})`}>
          <input
            type="text"
            maxLength={120}
            value={f.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
        <Panel style={{ padding: '12px 14px', fontWeight: 500 }}>
          <div aria-live="polite">{preview}</div>
        </Panel>
        <FormActions
          primary={t(inv ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={inv ? () => void actions.removeInvestment(inv).then(onClose) : undefined}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

function InvDetailSheet({ x, onClose }: { x: InvestmentRecord; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { open } = useSheets();
  const actions = useSavingsActions();
  const pay = useMarkInvestmentPaid();
  const payOf = usePayOf();
  const today = startOfDay();
  const s = investmentSchedule(x, today);
  const g = investmentGroup(x);
  if (!s) return null;
  const kv: [string, React.ReactNode][] = [];
  if (x.provider) kv.push([t('i_provider'), x.provider]);
  kv.push([t('freq_l'), `${formatMoney(x.amount)} · ${t(`fq_${x.freq}`)}`]);
  kv.push([t('i_start'), formatDate(s.start, lang)]);
  kv.push([
    t('ends'),
    x.closed ? t('stopped') : s.ongoing ? t('ongoing') : formatDate(s.end ?? s.start, lang),
  ]);
  kv.push([t('payments'), payOf(s.paidCount, s.count)]);
  if (s.next) kv.push([t('next_pay'), formatDate(s.next, lang)]);
  kv.push([
    grows(x) ? t('s_invested') : t('premiums_paid'),
    formatMoney(investmentPaid(x, today, s)),
  ]);
  if (grows(x)) {
    kv.push([
      t('s_value'),
      <span style={{ color: 'var(--ok)' }}>
        {formatMoney(investmentValue(x, today, today, s))}
      </span>,
    ]);
    if (s.end && !x.closed)
      kv.push([t('maturity_val'), formatMoney(investmentValue(x, s.end, today, s))]);
    kv.push([t('i_ret'), `${+(x.ret ?? 0)}%`]);
  }
  if (s.count !== Infinity && !s.once) kv.push([t('total_in'), formatMoney(x.amount * s.count)]);
  if (x.cover) kv.push([t('i_cover'), formatMoney(x.cover)]);
  if (x.maturityBenefit) kv.push([t('i_maturity'), formatMoney(x.maturityBenefit)]);
  if (x.forRetirement) kv.push([t('i_forret'), '✓']);
  if (x.notes) kv.push([t('f_notes'), x.notes]);
  const lim = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 31);
  const nextDue = investmentDues(x, lim, today).find((o) => !o.paid);
  const prog = s.count !== Infinity && !s.once ? s.paidCount / s.count : null;
  const history = [...x.paymentRows]
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on) || b.due_date.localeCompare(a.due_date))
    .slice(0, 12);

  return (
    <Sheet open onClose={onClose} title={x.name} closeLabel={t('close')}>
      <p className={styles.typeLine}>
        <TypeIcon kind={g} size={28} /> {t(`k_${x.kind}` as Key)}
      </p>
      {prog !== null && (
        <>
          <div className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{t('progress')}</span>
            <span className="num">{Math.round(prog * 100)}%</span>
          </div>
          <Meter value={prog} color={GROUP_COLORS[g]} label={t('progress')} />
        </>
      )}
      <div style={{ marginTop: 14 }}>
        <KeyValues items={kv} />
      </div>
      {nextDue && (
        <>
          <p className="small muted" style={{ margin: '6px 0 0' }}>
            {t('next_pay')}: {formatDate(nextDue.date, lang)}
            {nextDue.overdue && (
              <>
                {' · '}
                <span className="od">{t('overdue')}</span>
              </>
            )}
          </p>
          <ButtonRow>
            <Button variant="primary" onClick={() => void pay(x, nextDue.key)}>
              {t('mark_next')}
            </Button>
          </ButtonRow>
        </>
      )}
      <h3 className={styles.h3}>{t('history')}</h3>
      {history.length ? (
        <ul className={styles.hist}>
          {history.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={styles.histBtn}
                onClick={() => open({ kind: 'invPayEdit', id: x.id, payment: p.id })}
              >
                <span>{formatDate(isoDay(p.paid_on), lang)}</span>
                <span className="num">
                  {formatMoney(Number(p.amount ?? x.amount))}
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
        <Button onClick={() => open({ kind: 'invEdit', id: x.id })}>{t('edit')}</Button>
        <Button onClick={() => void actions.stopInvestment(x, !x.closed)}>
          {t(x.closed ? 'resume' : 'stop_inv')}
        </Button>
      </ButtonRow>
    </Sheet>
  );
}

/** "2026-12-05" as that day, local time. */
const isoDay = (d: string) => new Date(d + 'T00:00');

/** Edit one recorded investment payment: amount and paid-on date; its due stays. Delete = unmark. */
export function InvPaymentSheet({
  x,
  payment,
  onClose,
}: {
  x: InvestmentRecord;
  payment: InvestmentPaymentRow;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const actions = useSavingsActions();
  const today = toLocalISODate(startOfDay());
  const draft = `sheet:invpay:${payment.id}`;
  const [amount, setAmount] = useDraft(`${draft}:amount`, () =>
    String(Number(payment.amount ?? x.amount)),
  );
  const [date, setDate] = useDraft(`${draft}:date`, () => payment.paid_on);
  const [bad, setBad] = useState<{ field: 'amount' | 'date'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = Math.round(Number(amount) * 100) / 100;
    // Up to ₹100 crore, as the other payment forms allow.
    if (!(n > 0) || n > 1e9) {
      setBad({ field: 'amount', msg: fixMessage(t, 'err_amt', '', { example: x.amount }) });
      focusField(formRef.current, 'amount');
      return;
    }
    if (!date) {
      setBad({ field: 'date', msg: fixMessage(t, 'err_req', t('date')) });
      focusField(formRef.current, 'date');
      return;
    }
    setBad(null);
    setBusy(true);
    const ok = await actions.editInvestmentPayment(x, payment, n, date);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${t('edit_payment')} · ${x.name}`}
      closeLabel={t('close')}
    >
      <p className={styles.typeLine}>
        {t('inv_pay_for', { d: formatDate(isoDay(payment.due_date), lang) })}
      </p>
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('amount')} *`} error={bad?.field === 'amount' ? bad.msg : undefined}>
            <input
              name="amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (bad?.field === 'amount') setBad(null);
              }}
            />
          </Field>
          <Field label={t('date')} error={bad?.field === 'date' ? bad.msg : undefined}>
            <input
              name="date"
              type="date"
              value={date}
              max={today}
              onChange={(e) => {
                setDate(e.target.value);
                if (bad?.field === 'date') setBad(null);
              }}
            />
          </Field>
        </FieldGrid>
        <FormActions
          primary={t('save_changes')}
          busy={busy}
          onDelete={() => void actions.deleteInvestmentPayment(x, payment).then(onClose)}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

function GoalFormSheet({ goal, onClose }: { goal?: GoalRecord; onClose: () => void }) {
  const { t, lang } = useI18n();
  const actions = useSavingsActions();
  const today = startOfDay();
  const [f, setF] = useDraft<GoalForm>(goal ? `sheet:goal:${goal.id}` : 'sheet:goal:new', () =>
    goal ? goalToForm(goal) : newGoalForm(toISOMonth(today)),
  );
  const [bad, setBad] = useState<{ field: keyof GoalForm; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The row as the form opened: an edit sends only what differs from it.
  // An old Others without a description would fail the check, so its note is put in after it.
  const [start] = useState(() => {
    const r = goal && goalFormToRow({ ...goalToForm(goal), note: '-' });
    return r?.ok ? { ...r.row, note: goal!.row.note ?? null } : null;
  });
  const set = <K extends keyof GoalForm>(k: K, v: GoalForm[K]) => {
    setF((o) => ({ ...o, [k]: v }));
    if (bad?.field === k) setBad(null);
  };
  const labels: Partial<Record<keyof GoalForm, string>> = {
    name: t('gf_name'),
    monthly: t('gf_monthly'),
    target: t('gf_target'),
    startMonth: t('gf_start'),
    saved: t('gf_saved'),
  };
  const err = (k: keyof GoalForm) => (bad?.field === k ? bad.msg : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = goalFormToRow(f);
    if (!r.ok) {
      setBad({ field: r.field, msg: fixMessage(t, r.error, labels[r.field] ?? '') });
      focusField(formRef.current, r.field);
      return;
    }
    setBad(null);
    const patch = start ? changedFields(start, r.row) : r.row;
    if (goal && !Object.keys(patch).length) return onClose();
    setBusy(true);
    const ok = goal ? await actions.editGoal(goal, patch) : await actions.addGoal(r.row);
    setBusy(false);
    if (ok) onClose();
  }

  const monthly = Number(f.monthly) || 0;
  const target = Number(f.target) || 0;
  const s = goalSchedule(
    {
      id: 'draft',
      name: f.name,
      monthly,
      target,
      saved: Number(f.saved) || 0,
      startMonth: f.startMonth || null,
      needBy: f.needBy || null,
      bank: f.bank,
    },
    today,
  );
  const num = (k: 'monthly' | 'target' | 'saved', label: string, hint?: string) => (
    <Field label={label} hint={hint} error={err(k)}>
      <input
        name={k}
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        value={f[k]}
        onChange={(e) => set(k, e.target.value)}
      />
    </Field>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(goal ? 'goal_edit' : 'goal_new')}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('gf_name')} *`} className={styles.wide} error={err('name')}>
            <input
              name="name"
              type="text"
              maxLength={60}
              value={f.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <Field label={t('gf_cat')} className={styles.wide}>
            <select value={f.cat} onChange={(e) => set('cat', e.target.value as GoalCategory)}>
              {GOAL_CATS.map((c) => (
                <option key={c} value={c}>
                  {t(`c_${c}` as Key)}
                </option>
              ))}
            </select>
          </Field>
          {f.cat === 'other' && (
            <OtherNote
              value={f.note}
              onChange={(v) => set('note', v)}
              error={err('note')}
              maxLength={120}
            />
          )}
          {num('monthly', `${t('gf_monthly')} *`)}
          {num('target', `${t('gf_target')} *`)}
          <Field label={`${t('gf_start')} *`} error={err('startMonth')}>
            <input
              name="startMonth"
              type="month"
              value={f.startMonth}
              onChange={(e) => set('startMonth', e.target.value)}
            />
          </Field>
          {num('saved', t('gf_saved'), t('optional'))}
          <Field label={t('gf_need')} hint={t('optional')}>
            <input type="month" value={f.needBy} onChange={(e) => set('needBy', e.target.value)} />
          </Field>
        </FieldGrid>
        <Checkbox
          checked={f.bank}
          onChange={(e) => set('bank', e.target.checked)}
          label={
            <>
              {t('gf_bank')} <span className="muted small">({t('gf_bank_h')})</span>
            </>
          }
        />
        <Panel style={{ padding: '12px 14px' }}>
          <div aria-live="polite">
            {!monthly || !target ? (
              <span className="muted">{t('never_reach')}</span>
            ) : (
              <>
                <KeyValues
                  items={[
                    [
                      t('payments_needed'),
                      <span className="num">
                        {s.payments === Infinity ? '—' : s.payments}
                        {f.bank && s.plainPayments !== s.payments && (
                          <small className="muted">
                            {' '}
                            · {t('without_int')}: {s.plainPayments}
                          </small>
                        )}
                      </span>,
                    ],
                    [
                      t('g_ready'),
                      <span className="num">
                        {s.readyBy ? formatMonthShort(s.readyBy, lang) : '—'}
                      </span>,
                    ],
                    ...(f.bank
                      ? [
                          [
                            t('interest_earned'),
                            <span className="num pd">{formatMoney(s.interest)}</span>,
                          ] as [string, React.ReactNode],
                        ]
                      : []),
                  ]}
                />
                {s.late && s.readyBy && (
                  <p className="small" style={{ color: 'var(--red)', margin: '8px 0 0' }}>
                    {t('late_by', {
                      d: formatMonthShort(s.readyBy, lang),
                      need: formatMoney(s.required ?? 0),
                    })}
                  </p>
                )}
              </>
            )}
          </div>
        </Panel>
        <FormActions
          primary={t(goal ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={goal ? () => void actions.removeGoal(goal).then(onClose) : undefined}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

function GoalDetailSheet({ g, onClose }: { g: GoalRecord; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { open } = useSheets();
  const actions = useSavingsActions();
  const payOf = usePayOf();
  const today = startOfDay();
  const s = goalSchedule(g, today);
  const color = GOAL_CATEGORY_COLORS[g.row.category] ?? '#666';
  const kv: [string, React.ReactNode][] = [
    [t('gf_cat'), t(`c_${g.row.category}` as Key) + (g.row.note ? ` · ${g.row.note}` : '')],
    [t('gf_monthly'), formatMoney(g.monthly)],
    [t('gf_target'), formatMoney(g.target)],
    [t('gf_start'), formatMonthLong(s.start, lang)],
  ];
  if (g.saved) kv.push([t('gf_saved'), formatMoney(g.saved)]);
  kv.push([
    t('payments_needed'),
    s.payments === Infinity
      ? '—'
      : `${s.payments}${g.bank && s.plainPayments !== s.payments ? ` (${t('without_int')} ${s.plainPayments})` : ''}`,
  ]);
  kv.push([t('g_ready'), s.readyBy ? formatMonthLong(s.readyBy, lang) : '—']);
  if (g.bank)
    kv.push([t('interest_earned'), <span className="pd">{formatMoney(s.interest)}</span>]);
  if (s.needBy) kv.push([t('gf_need'), formatMonthLong(s.needBy, lang)]);
  kv.push([
    t('gs_saved'),
    `${formatMoney(s.savedNow)} · ${payOf(Math.min(s.depositsSoFar, s.payments), s.payments)}`,
  ]);
  return (
    <Sheet open onClose={onClose} title={g.name} closeLabel={t('close')}>
      <Meter
        value={g.target ? Math.min(1, s.savedNow / g.target) : 0}
        color={color}
        label={t('gs_saved')}
      />
      <div style={{ marginTop: 14 }}>
        <KeyValues items={kv} />
      </div>
      {s.late && !g.done && s.readyBy && (
        <p className="small" style={{ color: 'var(--red)' }}>
          {t('late_by', {
            d: formatMonthShort(s.readyBy, lang),
            need: formatMoney(s.required ?? 0),
          })}
        </p>
      )}
      <ButtonRow>
        <Button onClick={() => open({ kind: 'goalEdit', id: g.id })}>{t('edit')}</Button>
        <Button onClick={() => void actions.setGoalDone(g, !g.done)}>
          {t(g.done ? 'reopen_goal' : 'mark_achieved')}
        </Button>
      </ButtonRow>
    </Sheet>
  );
}
