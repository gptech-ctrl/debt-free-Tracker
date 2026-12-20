import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatDate,
  orderTotal,
  parseIdentifier,
  startOfDay,
  toLocalISODate,
  type OrderStatus,
} from '@dft/core';
import {
  BIZ_CATS,
  ORDER_STATUSES,
  PAY_MODES,
  RECEIPT_MAX,
  RECEIPT_TYPES,
  checkProject,
  inviteText,
  createProject,
  customerSuggestions,
  deleteBizExpense,
  deleteBizPayment,
  deleteOrder,
  deletePayout,
  deleteProduct,
  partnerUsed,
  receiptUrl,
  removeReceipt,
  saveBizExpense,
  payBill,
  deleteBillPayment,
  updateBillPayment,
  saveBizPayment,
  saveOrder,
  savePayout,
  saveProduct,
  setProjectStatus,
  shareTotal,
  updateProject,
  uploadReceipt,
  usesPercent,
  type BizCategory,
  type PartnerDraft,
  type PayMode,
  type ProjectDraft,
  type ProjectRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  ChipGroup,
  ConfirmButton,
  Field,
  FieldGrid,
  Sheet,
  Switch,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { formatMoney } from '../lib/money';
import { FieldNote } from '../lib/FieldNote';
import { focusField } from '../lib/fieldErrors';
import { bizErrorKey, partnerName, useProjects } from './data';
import { C, useBizRun, useBizSheets, useYou, type BizSheet } from './hooks';
import { shrinkPhoto } from './images';
import dstyles from '../debts/debts.module.css';
import styles from './business.module.css';

const db = () => supabase!;
const today = () => toLocalISODate(startOfDay());

/** Holds the open business sheet and shows it over the page. */
export function BizSheetsProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<BizSheet>(null);
  const v = useMemo(() => ({ open: setSheet, close: () => setSheet(null) }), []);
  return (
    <C.Provider value={v}>
      {children}
      <Host sheet={sheet} onClose={v.close} />
    </C.Provider>
  );
}

function Host({ sheet, onClose }: { sheet: BizSheet; onClose: () => void }) {
  const { data = [] } = useProjects({ live: false });
  if (!sheet) return null;
  if (sheet.k === 'project') {
    const p = sheet.id ? data.find((x) => x.id === sheet.id) : undefined;
    if (sheet.id && !p) return null;
    return <ProjectForm key={sheet.id ?? 'new'} p={p} onClose={onClose} />;
  }
  const p = data.find((x) => x.id === sheet.p);
  if (!p || p.closed) return null;
  switch (sheet.k) {
    case 'expense':
      return <ExpenseForm key={sheet.id ?? 'new'} p={p} id={sheet.id} onClose={onClose} />;
    case 'billPay':
      return <PayBillForm key={sheet.id} p={p} id={sheet.id} onClose={onClose} />;
    case 'product':
      return <ProductForm key={sheet.id ?? 'new'} p={p} id={sheet.id} onClose={onClose} />;
    case 'order':
      return <OrderForm key={sheet.id ?? 'new'} p={p} id={sheet.id} all={data} onClose={onClose} />;
    case 'payment':
      return (
        <PaymentForm
          key={sheet.id ?? 'new'}
          p={p}
          orderId={sheet.order}
          id={sheet.id}
          onClose={onClose}
        />
      );
    case 'payout':
      return (
        <PayoutForm key={sheet.id ?? 'new'} p={p} id={sheet.id} pre={sheet.pre} onClose={onClose} />
      );
    case 'close':
      return <CloseForm p={p} onClose={onClose} />;
  }
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

// ---------------------------------------------------------------- project
function ProjectForm({ p, onClose }: { p?: ProjectRecord; onClose: () => void }) {
  const { t } = useI18n();
  const run = useBizRun();
  const nav = useNavigate();
  const you = useYou();
  const auth = useAuth();
  const uid = auth.session?.user.id ?? '';
  const myName = auth.profile?.fullName ?? '';
  const [name, setName] = useState(p?.row.name ?? '');
  const [desc, setDesc] = useState(p?.row.description ?? '');
  const [start, setStart] = useState(p?.row.start_date ?? today());
  const [end, setEnd] = useState(p?.row.end_date ?? '');
  const [mode, setMode] = useState<ProjectDraft['mode']>(
    (p?.row.split_mode as ProjectDraft['mode']) ?? 'equal',
  );
  const [rest, setRest] = useState<ProjectDraft['restMode']>(
    (p?.row.rest_mode as ProjectDraft['restMode']) ?? 'equal',
  );
  const [partners, setPartners] = useState<(PartnerDraft & { joined?: boolean })[]>(() =>
    p
      ? p.partners.map((m) => ({
          id: m.id,
          name: m.display_name,
          invite: inviteText(m),
          sharePct: Number(m.share_pct),
          fixedFee: Number(m.fixed_fee),
          me: m.id === p.me,
          joined: !!m.user_id,
        }))
      : [{ name: myName, invite: '', sharePct: 0, fixedFee: 0, me: true, joined: true }],
  );
  const [shares, setShares] = useState<string[]>(() =>
    partners.map((x) => (x.sharePct ? String(x.sharePct) : '')),
  );
  const [fees, setFees] = useState<string[]>(() =>
    partners.map((x) => (x.fixedFee ? String(x.fixedFee) : '')),
  );
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const draft: ProjectDraft = {
    name,
    description: desc,
    startDate: start,
    endDate: end || null,
    mode,
    restMode: rest,
    partners: partners.map((x, i) => ({
      ...x,
      sharePct: Number(shares[i]) || 0,
      fixedFee: Number(fees[i]) || 0,
    })),
  };
  const pct = usesPercent(draft);
  const total = shareTotal(draft);

  function evenShares(n: number) {
    const each = Math.floor((100 / n) * 100) / 100;
    setShares(
      Array.from({ length: n }, (_, i) =>
        String(i === 0 ? Math.round((100 - each * (n - 1)) * 100) / 100 : each),
      ),
    );
  }
  function pickMode(m: ProjectDraft['mode']) {
    setMode(m);
    setBad(null);
    if ((m === 'percent' || (m === 'fixed' && rest === 'percent')) && total === 0)
      evenShares(partners.length);
  }
  function add() {
    setPartners((xs) => [...xs, { name: '', invite: '', sharePct: 0, fixedFee: 0 }]);
    setShares((xs) => [...xs, '']);
    setFees((xs) => [...xs, '']);
  }
  function remove(i: number) {
    setPartners((xs) => xs.filter((_, j) => j !== i));
    setShares((xs) => xs.filter((_, j) => j !== i));
    setFees((xs) => xs.filter((_, j) => j !== i));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = checkProject(draft);
    if (problem) {
      const i = draft.partners.findIndex((x) =>
        problem === 'bz_err_partner'
          ? !x.me && !x.name.trim()
          : x.invite.trim() && !parseIdentifier(x.invite),
      );
      const b =
        problem === 'bz_err_name'
          ? { field: 'pname', msg: t('bz_err_name') }
          : problem === 'sum'
            ? { field: 'share0', msg: t('bz_sum_bad', { n: total }) }
            : problem === 'bz_err_partner'
              ? { field: `pn${i}`, msg: t('bz_err_partner') }
              : { field: `pi${i}`, msg: t('bz_err_invite') };
      setBad(b);
      focusField(formRef.current, b.field);
      return;
    }
    setBusy(true);
    let id = p?.id;
    const ok = await run(async () => {
      if (p) await updateProject(db(), p, draft);
      else id = await createProject(db(), draft, uid);
    });
    setBusy(false);
    if (ok) {
      onClose();
      if (!p && id) nav(`/business/${id}`);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(p ? 'bz_proj_edit' : 'bz_new')}
      closeLabel={t('close')}
      wide
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field
            label={`${t('bz_name')} *`}
            className={dstyles.wide}
            error={bad?.field === 'pname' ? bad.msg : undefined}
          >
            <input
              name="pname"
              type="text"
              maxLength={80}
              placeholder={t('bz_name_ph')}
              value={name}
              onChange={(x) => {
                setName(x.target.value);
                setBad(null);
              }}
            />
          </Field>
          <Field label={t('bz_desc')} className={dstyles.wide}>
            <input
              placeholder={t('bz_ph_desc')}
              type="text"
              maxLength={500}
              value={desc}
              onChange={(x) => setDesc(x.target.value)}
            />
          </Field>
          <Field label={t('bz_start')}>
            <input type="date" value={start} onChange={(x) => setStart(x.target.value)} />
          </Field>
          <Field label={t('bz_end')}>
            <input type="date" value={end} min={start} onChange={(x) => setEnd(x.target.value)} />
          </Field>
        </FieldGrid>
        <div className={styles.label}>{t('bz_rule')}</div>
        <ChipGroup
          label={t('bz_rule')}
          value={mode}
          onChange={pickMode}
          options={[
            { value: 'equal', label: t('bz_r_equal') },
            { value: 'percent', label: t('bz_r_percent') },
            { value: 'fixed', label: t('bz_r_fixed') },
          ]}
        />
        {mode === 'fixed' && (
          <>
            <div className={styles.label}>{t('bz_rest')}</div>
            <ChipGroup
              label={t('bz_rest')}
              value={rest}
              onChange={(v) => {
                setRest(v);
                if (v === 'percent' && total === 0) evenShares(partners.length);
              }}
              options={[
                { value: 'equal', label: t('bz_r_equal') },
                { value: 'percent', label: t('bz_r_percent') },
              ]}
            />
          </>
        )}
        <div className={styles.label}>{t('bz_partners')}</div>
        <div style={{ display: 'grid', gap: 10 }}>
          {partners.map((x, i) => {
            const n = i + 1;
            const used = !!(p && x.id && partnerUsed(p, x.id));
            const isOwnerRow = p ? p.partners.find((m) => m.id === x.id)?.role === 'owner' : x.me;
            const nb = bad?.field === `pn${i}`;
            const ib = bad?.field === `pi${i}`;
            return (
              <div key={x.id ?? `n${i}`} className={styles.pcard}>
                <div className={styles.phead}>
                  <b>{x.me ? you(x.name) : t('bz_partner_n', { n })}</b>
                  {isOwnerRow ? (
                    <span className="small muted">{t('bz_owner')}</span>
                  ) : !used ? (
                    <Button type="button" size="sm" onClick={() => remove(i)}>
                      {t('bz_remove')}
                      <span className="sr-only"> {n}</span>
                    </Button>
                  ) : null}
                </div>
                {!x.me && (
                  <div className={styles.pfields}>
                    <label className={styles.mini}>
                      <span>{t('bz_p_name')} *</span>
                      <input
                        name={`pn${i}`}
                        type="text"
                        maxLength={80}
                        placeholder={t('bz_ph_partner')}
                        aria-label={`${t('bz_p_name')} ${n}`}
                        aria-invalid={nb || undefined}
                        aria-describedby={nb || ib ? `bp-err-${i}` : undefined}
                        value={x.name}
                        disabled={x.joined}
                        onChange={(ev) => {
                          const v = ev.target.value;
                          setPartners((xs) => xs.map((y, j) => (j === i ? { ...y, name: v } : y)));
                          setBad(null);
                        }}
                      />
                    </label>
                    <label className={styles.mini}>
                      <span>{t('bz_invite_ph')}</span>
                      <input
                        name={`pi${i}`}
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        autoComplete="off"
                        maxLength={120}
                        placeholder={t('bz_ph_invite')}
                        aria-label={`${t('bz_invite_ph')} ${n}`}
                        aria-invalid={ib || undefined}
                        aria-describedby={nb || ib ? `bp-err-${i}` : undefined}
                        value={x.invite}
                        disabled={x.joined}
                        onChange={(ev) => {
                          const v = ev.target.value;
                          setPartners((xs) =>
                            xs.map((y, j) => (j === i ? { ...y, invite: v } : y)),
                          );
                          setBad(null);
                        }}
                      />
                    </label>
                  </div>
                )}
                {(pct || mode === 'fixed') && (
                  <div className={styles.pfields}>
                    {pct && (
                      <label className={styles.mini}>
                        <span>{t('bz_share')}</span>
                        <input
                          name={i === 0 ? 'share0' : undefined}
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          inputMode="decimal"
                          placeholder={t('bz_ph_share')}
                          aria-label={`${t('bz_share')} ${n}`}
                          value={shares[i] ?? ''}
                          onChange={(ev) => {
                            const v = ev.target.value;
                            setShares((xs) => xs.map((y, j) => (j === i ? v : y)));
                            setBad(null);
                          }}
                        />
                      </label>
                    )}
                    {mode === 'fixed' && (
                      <label className={styles.mini}>
                        <span>{t('bz_fee')}</span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          placeholder={t('bz_ph_fee')}
                          aria-label={`${t('bz_fee')} ${n}`}
                          value={fees[i] ?? ''}
                          onChange={(ev) => {
                            const v = ev.target.value;
                            setFees((xs) => xs.map((y, j) => (j === i ? v : y)));
                          }}
                        />
                      </label>
                    )}
                  </div>
                )}
                {(nb || ib) && <FieldNote id={`bp-err-${i}`}>{bad!.msg}</FieldNote>}
                {used && !isOwnerRow && (
                  <p className="small muted" style={{ margin: 0 }}>
                    {t('bz_err_used', { name: x.name })}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {partners.length > 1 && <p className="small muted">{t('bz_invite_hint')}</p>}
        <Button type="button" size="sm" onClick={add}>
          {t('bz_add_partner')}
        </Button>
        {pct && (
          <p
            className="small"
            role={bad?.field === 'share0' ? 'alert' : undefined}
            style={{ color: Math.abs(total - 100) < 0.001 ? 'var(--ok)' : 'var(--red)' }}
          >
            {Math.abs(total - 100) < 0.001 ? t('bz_sum_ok') : t('bz_sum_bad', { n: total })}
          </p>
        )}
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy}>
            {t(p ? 'save' : 'bz_create')}
          </Button>
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- expense
function ModePick({
  value,
  onChange,
}: {
  value: PayMode | null;
  onChange: (v: PayMode | null) => void;
}) {
  const { t } = useI18n();
  return (
    <Field label={t('bz_mode')}>
      <select
        value={value ?? ''}
        onChange={(x) => onChange((x.target.value || null) as PayMode | null)}
      >
        <option value="">—</option>
        {PAY_MODES.map((m) => (
          <option key={m} value={m}>
            {t(`bz_m_${m}` as Key)}
          </option>
        ))}
      </select>
    </Field>
  );
}

function PartnerPick({
  p,
  label,
  value,
  onChange,
  hint,
}: {
  p: ProjectRecord;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const you = useYou();
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(x) => onChange(x.target.value)}>
        {p.partners.map((m) => (
          <option key={m.id} value={m.id}>
            {partnerName(p, m.id, you)}
          </option>
        ))}
      </select>
    </Field>
  );
}

type PaidChoice = 'full' | 'part' | 'none';

function ExpenseForm({ p, id, onClose }: { p: ProjectRecord; id?: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const run = useBizRun();
  const toast = useToast();
  const { open } = useBizSheets();
  const you = useYou();
  const e = id ? p.expenses.find((x) => x.id === id) : undefined;
  // A bill paid in one go keeps its payment in step when it is edited (amount, payer, mode).
  const single = e && e.pays.length === 1 && e.status === 'paid' ? e.pays[0]! : null;
  const [title, setTitle] = useState(e?.title ?? '');
  const [amount, setAmount] = useState(e ? String(e.amount) : '');
  const [date, setDate] = useState(e?.spent_on ?? today());
  const [cat, setCat] = useState<BizCategory>((e?.category as BizCategory) ?? 'materials');
  const [supplier, setSupplier] = useState(e?.supplier ?? '');
  const [due, setDue] = useState(e?.due_date ?? '');
  const [paid, setPaid] = useState<PaidChoice>('full');
  const [partAmt, setPartAmt] = useState('');
  const [paidBy, setPaidBy] = useState(single?.paid_by ?? p.me ?? p.partners[0]!.id);
  const [mode, setMode] = useState<PayMode | null>((single?.mode as PayMode | null) ?? null);
  const [personal, setPersonal] = useState(e?.is_personal ?? false);
  const [receipt, setReceipt] = useState<string | null>(e?.receipt_path ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // Personal expenses are always paid in full by the partner.
  const choice: PaidChoice = personal ? 'full' : paid;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    const P = num(partAmt);
    const b = !title.trim()
      ? { field: 'title', msg: t('bz_err_title') }
      : !(A > 0)
        ? { field: 'amount', msg: t('bz_err_amount') }
        : e && !single && A < e.paid
          ? { field: 'amount', msg: t('bl_below_paid_x', { x: formatMoney(e.paid) }) }
          : !e && choice === 'part' && !(P > 0)
            ? { field: 'part', msg: t('bz_err_amount') }
            : !e && choice === 'part' && P >= A
              ? { field: 'part', msg: t('bl_err_part') }
              : null;
    setBad(b);
    if (b) return focusField(formRef.current, b.field);
    setBusy(true);
    const old = e?.receipt_path ?? null;
    const ok = await run(async () => {
      let path = receipt;
      if (file) path = await uploadReceipt(db(), p.id, file);
      const pay =
        e || choice === 'none' ? null : { amount: choice === 'full' ? A : P, paidBy, mode, date };
      const draft = {
        title,
        amount: A,
        date,
        category: cat,
        personal,
        receipt: path,
        supplier,
        due: choice === 'none' || e ? due || null : null,
        pay,
      };
      const move = single && { amount: A, paidBy, mode, date: single.paid_on };
      // Shrinking: the payment goes down first; growing: the bill goes up first.
      if (move && A < Number(single.amount)) await updateBillPayment(db(), single.id, move);
      await saveBizExpense(db(), p.id, draft, id);
      if (move && A >= Number(single.amount)) await updateBillPayment(db(), single.id, move);
      if (old && old !== path) await removeReceipt(db(), old);
    });
    setBusy(false);
    if (ok) onClose();
    else if (file) toast.show(t('bz_err_file'));
  }
  async function view() {
    if (!receipt) return;
    try {
      window.open(await receiptUrl(db(), receipt), '_blank', 'noopener');
    } catch (x) {
      toast.show(t(bizErrorKey(x)));
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(e ? 'bz_edit_exp' : 'bz_add_exp')}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field
            label={`${t('bz_e_title')} *`}
            className={dstyles.wide}
            error={bad?.field === 'title' ? bad.msg : undefined}
          >
            <input
              placeholder={t('bz_ph_exp')}
              name="title"
              type="text"
              maxLength={80}
              value={title}
              onChange={(x) => setTitle(x.target.value)}
            />
          </Field>
          <Field
            label={`${t('bz_amount')} *`}
            error={bad?.field === 'amount' ? bad.msg : undefined}
          >
            <input
              placeholder={t('bz_ph_amount')}
              name="amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(x) => setAmount(x.target.value)}
            />
          </Field>
          <Field label={t('bz_date')}>
            <input type="date" value={date} onChange={(x) => setDate(x.target.value)} />
          </Field>
          <Field label={t('bl_supplier')} className={dstyles.wide}>
            <input
              name="supplier"
              type="text"
              maxLength={80}
              value={supplier}
              onChange={(x) => setSupplier(x.target.value)}
            />
          </Field>
        </FieldGrid>
        <div className={styles.label}>{t('bz_cat')}</div>
        <ChipGroup
          label={t('bz_cat')}
          value={cat}
          onChange={setCat}
          options={BIZ_CATS.map((c) => ({ value: c, label: t(`bz_c_${c}` as Key) }))}
        />
        <div className={styles.switchRow}>
          <span>{t('bz_personal')}</span>
          <Switch checked={personal} onChange={setPersonal} label={t('bz_personal')} />
        </div>
        {e ? (
          <>
            <div className={styles.kv}>
              <span>
                {t('bl_paid_of', {
                  paid: formatMoney(e.paid),
                  total: formatMoney(Number(e.amount)),
                })}
              </span>
              {e.left > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => open({ k: 'billPay', p: p.id, id: e.id })}
                >
                  {t('bl_pay_btn')}
                </Button>
              )}
            </div>
            {single ? (
              <FieldGrid>
                <PartnerPick p={p} label={t('bz_paid_by')} value={paidBy} onChange={setPaidBy} />
                <ModePick value={mode} onChange={setMode} />
              </FieldGrid>
            ) : (
              e.left > 0 && (
                <FieldGrid>
                  <Field label={t('bl_pay_by')}>
                    <input type="date" value={due} onChange={(x) => setDue(x.target.value)} />
                  </Field>
                </FieldGrid>
              )
            )}
            {e.pays.length > 1 &&
              e.pays.map((x) => (
                <div key={x.id} className="small muted">
                  {t('bl_paid_line', {
                    who: partnerName(p, x.paid_by, you),
                    d: formatDate(new Date(x.paid_on + 'T00:00'), lang),
                  })}{' '}
                  · {formatMoney(Number(x.amount))}
                </div>
              ))}
          </>
        ) : personal ? (
          <>
            <p className="small muted">{t('bl_personal_full')}</p>
            <FieldGrid>
              <PartnerPick p={p} label={t('bz_paid_by')} value={paidBy} onChange={setPaidBy} />
              <ModePick value={mode} onChange={setMode} />
            </FieldGrid>
          </>
        ) : (
          <>
            <div className={styles.label}>{t('bl_paid_q')}</div>
            <ChipGroup
              label={t('bl_paid_q')}
              value={paid}
              onChange={setPaid}
              options={[
                { value: 'full', label: t('bl_full') },
                { value: 'part', label: t('bl_part') },
                { value: 'none', label: t('bl_none') },
              ]}
            />
            {choice === 'none' ? (
              <>
                <FieldGrid>
                  <Field label={t('bl_pay_by')}>
                    <input type="date" value={due} onChange={(x) => setDue(x.target.value)} />
                  </Field>
                </FieldGrid>
                <p className="small muted">{t('bl_none_note')}</p>
              </>
            ) : (
              <FieldGrid>
                {choice === 'part' && (
                  <Field
                    label={t('bl_amount_paid')}
                    error={bad?.field === 'part' ? bad.msg : undefined}
                  >
                    <input
                      name="part"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={partAmt}
                      onChange={(x) => setPartAmt(x.target.value)}
                    />
                  </Field>
                )}
                <PartnerPick
                  p={p}
                  label={t('bz_paid_by')}
                  value={paidBy}
                  onChange={setPaidBy}
                  hint={t('bz_paid_by_hint')}
                />
                <ModePick value={mode} onChange={setMode} />
              </FieldGrid>
            )}
          </>
        )}
        <Field label={t('bz_attach')} hint={t('bz_attach_hint')}>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(x) => {
              const input = x.target;
              const f = input.files?.[0] ?? null;
              const refuse = () => {
                toast.show(t('bz_err_file'));
                input.value = '';
                setFile(null);
              };
              if (!f) return setFile(null);
              if (!RECEIPT_TYPES[f.type]) return refuse();
              // Photos are shrunk to fit; a PDF must already be small enough.
              if (f.type === 'application/pdf') return f.size > RECEIPT_MAX ? refuse() : setFile(f);
              setBusy(true);
              shrinkPhoto(f, RECEIPT_MAX)
                .then(setFile, refuse)
                .finally(() => setBusy(false));
            }}
          />
        </Field>
        {receipt && !file && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="button" size="sm" onClick={() => void view()}>
              {t('bz_view_receipt')}
            </Button>
            <Button type="button" size="sm" onClick={() => setReceipt(null)}>
              {t('bz_remove_receipt')}
            </Button>
          </div>
        )}
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy}>
            {t('bz_save_exp')}
          </Button>
          {e && (
            <ConfirmButton
              confirmLabel={t('bz_delete_exp')}
              onConfirm={() =>
                void run(() => deleteBizExpense(db(), e), 'toast_deleted').then(
                  (ok) => ok && onClose(),
                )
              }
            >
              {t('del')}
            </ConfirmButton>
          )}
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- pay a bill
function PayBillForm({ p, id, onClose }: { p: ProjectRecord; id: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const run = useBizRun();
  const you = useYou();
  const e = p.expenses.find((x) => x.id === id);
  const [amount, setAmount] = useState('');
  const [by, setBy] = useState(p.me ?? p.partners[0]!.id);
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<PayMode | null>(null);
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  if (!e) return null;
  const left = e.left;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    const msg = !(A > 0)
      ? t('bz_err_amount')
      : A > left + 0.001
        ? t('bl_err_over', { x: formatMoney(left) })
        : '';
    setBad(msg);
    if (msg) return focusField(formRef.current, 'amount');
    setBusy(true);
    const ok = await run(
      () => payBill(db(), p.id, id, { amount: A, paidBy: by, mode, date }),
      'bl_paid_ok',
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={t('bl_pay_t', { name: e.title })} closeLabel={t('close')}>
      <form ref={formRef} onSubmit={submit} noValidate>
        <div className={styles.kv}>
          <span>{t('bl_bill')}</span>
          <b className="num">{formatMoney(Number(e.amount))}</b>
        </div>
        {e.pays.map((x) => (
          <div key={x.id} className={styles.kv}>
            <span className="small">
              {t('bl_paid_line', {
                who: partnerName(p, x.paid_by, you),
                d: formatDate(new Date(x.paid_on + 'T00:00'), lang),
              })}
              {x.mode ? ` · ${t(`bz_m_${x.mode}` as Key)}` : ''}
            </span>
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span className="num" style={{ color: 'var(--ok)' }}>
                − {formatMoney(Number(x.amount))}
              </span>
              <button
                type="button"
                className={styles.x}
                aria-label={t('bl_pay_del', { x: formatMoney(Number(x.amount)) })}
                onClick={() => void run(() => deleteBillPayment(db(), x.id), 'toast_deleted')}
              >
                ×
              </button>
            </span>
          </div>
        ))}
        <div className={styles.kv} data-testid="bill-left">
          <b>{t('bl_left')}</b>
          <b className={`num ${styles.due}`}>{formatMoney(left)}</b>
        </div>
        <FieldGrid>
          <Field label={`${t('bz_amount')} *`} error={bad || undefined}>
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
        {left > 0 && (
          <ButtonRow>
            <Button type="button" size="sm" onClick={() => setAmount(String(left))}>
              {t('bl_full_x', { x: formatMoney(left) })}
            </Button>
          </ButtonRow>
        )}
        <div className={styles.label}>{t('bl_who_paid')}</div>
        <ChipGroup
          label={t('bl_who_paid')}
          value={by}
          onChange={setBy}
          options={p.partners.map((m) => ({ value: m.id, label: partnerName(p, m.id, you) }))}
        />
        <FieldGrid>
          <Field label={t('bz_date')}>
            <input type="date" value={date} onChange={(x) => setDate(x.target.value || today())} />
          </Field>
          <ModePick value={mode} onChange={setMode} />
        </FieldGrid>
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy || left <= 0}>
            {t('bl_save_pay')}
          </Button>
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- product
function ProductForm({ p, id, onClose }: { p: ProjectRecord; id?: string; onClose: () => void }) {
  const { t } = useI18n();
  const run = useBizRun();
  const x = id ? p.products.find((y) => y.id === id) : undefined;
  const [name, setName] = useState(x?.name ?? '');
  const [price, setPrice] = useState(x ? String(x.price) : '');
  const [cost, setCost] = useState(x?.unit_cost != null ? String(x.unit_cost) : '');
  const [spec, setSpec] = useState(x?.spec ?? '');
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const P = num(price);
    const b = !name.trim()
      ? { field: 'name', msg: t('bz_err_title') }
      : !(P >= 0)
        ? { field: 'price', msg: t('bz_err_amount') }
        : null;
    setBad(b);
    if (b) return focusField(formRef.current, b.field);
    const c = num(cost);
    const ok = await run(() =>
      saveProduct(
        db(),
        p.id,
        { name, price: P, cost: c >= 0 ? c : null, spec },
        id,
        p.products.length,
      ),
    );
    if (ok) onClose();
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t(x ? 'bz_edit_product' : 'bz_add_product')}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field
            label={`${t('bz_p_title')} *`}
            className={dstyles.wide}
            error={bad?.field === 'name' ? bad.msg : undefined}
          >
            <input
              placeholder={t('bz_ph_product')}
              name="name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t('bz_spec')} hint={t('bz_spec_hint')} className={dstyles.wide}>
            <textarea
              placeholder={t('bz_ph_spec')}
              rows={2}
              maxLength={300}
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
            />
          </Field>
          <Field
            label={`${t('bz_price')} *`}
            hint={t('bz_price_hint')}
            error={bad?.field === 'price' ? bad.msg : undefined}
          >
            <input
              placeholder={t('bz_ph_rate')}
              name="price"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </Field>
          <Field label={t('bz_cost')} hint={t('bz_cost_hint')}>
            <input
              placeholder={t('bz_ph_cost')}
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </Field>
        </FieldGrid>
        <ButtonRow>
          <Button variant="primary" type="submit">
            {t('save')}
          </Button>
          {x && (
            <ConfirmButton
              confirmLabel={t('bz_delete_product')}
              onConfirm={() =>
                void run(() => deleteProduct(db(), x.id), 'toast_deleted').then(
                  (ok) => ok && onClose(),
                )
              }
            >
              {t('del')}
            </ConfirmButton>
          )}
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- order
interface LineState {
  productId: string | null;
  name: string;
  qty: string;
  price: string;
  cost: number | null;
}

function OrderForm({
  p,
  id,
  all,
  onClose,
}: {
  p: ProjectRecord;
  id?: string;
  all: ProjectRecord[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const run = useBizRun();
  const o = id ? p.orders.find((x) => x.id === id) : undefined;
  const custs = useMemo(() => customerSuggestions(all), [all]);
  const blank = (): LineState => {
    const first = p.products[0];
    return first
      ? {
          productId: first.id,
          name: first.name,
          qty: '',
          price: String(first.price),
          cost: first.unit_cost == null ? null : Number(first.unit_cost),
        }
      : { productId: null, name: '', qty: '', price: '', cost: null };
  };
  const [name, setName] = useState(o?.customer_name ?? '');
  const [phone, setPhone] = useState(o?.customer_phone ?? '');
  const [email, setEmail] = useState(o?.customer_email ?? '');
  const [address, setAddress] = useState(o?.customer_address ?? '');
  const [date, setDate] = useState(o?.order_date ?? today());
  const [deliver, setDeliver] = useState(o?.delivery_date ?? '');
  const [status, setStatus] = useState<OrderStatus>((o?.status as OrderStatus) ?? 'to_make');
  const [discount, setDiscount] = useState(o && Number(o.discount) ? String(o.discount) : '');
  const [delivery, setDelivery] = useState(
    o && Number(o.delivery_charge) ? String(o.delivery_charge) : '',
  );
  const [notes, setNotes] = useState(o?.notes ?? '');
  const [lines, setLines] = useState<LineState[]>(() =>
    o?.lines.length
      ? o.lines.map((l) => ({
          productId: l.product_id,
          name: l.name,
          qty: String(l.qty),
          price: String(l.unit_price),
          cost: l.unit_cost == null ? null : Number(l.unit_cost),
        }))
      : [blank()],
  );
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const setL = (i: number, patch: Partial<LineState>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    setBad(null);
  };
  const clean = lines
    .map((l) => ({
      productId: l.productId,
      name: l.name.trim(),
      qty: Number(l.qty) || 0,
      price: Number(l.price) || 0,
      cost: l.cost,
    }))
    .filter((l) => l.name && l.qty > 0);
  const total = orderTotal({
    id: '',
    status,
    lines: clean.map((l) => ({
      productId: l.productId,
      name: l.name,
      qty: l.qty,
      unitPrice: l.price,
      unitCost: l.cost,
    })),
    discount: Number(discount) || 0,
    delivery: Number(delivery) || 0,
  });

  function pickName(v: string) {
    setName(v);
    setBad(null);
    const c = custs.find((x) => x.name.toLowerCase() === v.trim().toLowerCase());
    if (c) {
      if (!phone) setPhone(c.phone);
      if (!email) setEmail(c.email);
      if (!address) setAddress(c.address);
    }
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const b = !name.trim()
      ? { field: 'cname', msg: t('bz_err_cust') }
      : !clean.length
        ? { field: 'qty0', msg: t('bz_err_items') }
        : null;
    setBad(b);
    if (b) return focusField(formRef.current, b.field);
    setBusy(true);
    const ok = await run(() =>
      saveOrder(
        db(),
        p.id,
        {
          name,
          phone,
          email,
          address,
          date,
          deliver: deliver || null,
          status,
          discount: Number(discount) || 0,
          delivery: Number(delivery) || 0,
          notes,
          lines: clean,
        },
        id,
      ),
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(o ? 'bz_edit_order' : 'bz_add_order')}
      closeLabel={t('close')}
      wide
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field
            label={`${t('bz_cust_name')} *`}
            className={dstyles.wide}
            error={bad?.field === 'cname' ? bad.msg : undefined}
          >
            <input
              placeholder={t('bz_ph_cust')}
              name="cname"
              type="text"
              maxLength={80}
              list="bz-custs"
              autoComplete="off"
              value={name}
              onChange={(x) => pickName(x.target.value)}
            />
          </Field>
          <datalist id="bz-custs">
            {custs.map((c) => (
              <option key={c.name} value={c.name} />
            ))}
          </datalist>
          <Field label={t('bz_phone')}>
            <input
              placeholder={t('bz_ph_phone')}
              type="tel"
              inputMode="tel"
              maxLength={20}
              value={phone}
              onChange={(x) => setPhone(x.target.value)}
            />
          </Field>
          <Field label={t('bz_email')}>
            <input
              placeholder={t('bz_ph_cust_email')}
              type="email"
              inputMode="email"
              maxLength={120}
              value={email}
              onChange={(x) => setEmail(x.target.value)}
            />
          </Field>
          <Field label={t('bz_address')} className={dstyles.wide}>
            <input
              placeholder={t('bz_ph_address')}
              type="text"
              maxLength={300}
              value={address}
              onChange={(x) => setAddress(x.target.value)}
            />
          </Field>
        </FieldGrid>
        <div className={styles.label}>{t('bz_items')}</div>
        <div style={{ display: 'grid', gap: 8 }}>
          <div className={`${styles.lrow} ${styles.lhead}`} aria-hidden="true">
            <span>{t('bz_col_item')}</span>
            <span>{t('bz_qty')}</span>
            <span>{t('bz_rate')}</span>
            <span />
          </div>
          {lines.map((l, i) => {
            const n = i + 1;
            const qb = i === 0 && bad?.field === 'qty0';
            return (
              <div key={i}>
                <div className={styles.lrow}>
                  <select
                    aria-label={`${t('bz_item')} ${n}`}
                    value={l.productId ?? ''}
                    onChange={(x) => {
                      const pr = p.products.find((y) => y.id === x.target.value);
                      setL(
                        i,
                        pr
                          ? {
                              productId: pr.id,
                              name: pr.name,
                              price: String(pr.price),
                              cost: pr.unit_cost == null ? null : Number(pr.unit_cost),
                            }
                          : { productId: null, name: '', price: '', cost: null },
                      );
                    }}
                  >
                    {p.products.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.name}
                      </option>
                    ))}
                    <option value="">{t('bz_other_item')}</option>
                  </select>
                  <input
                    name={i === 0 ? 'qty0' : undefined}
                    type="number"
                    min={0}
                    step="any"
                    inputMode="decimal"
                    placeholder={t('bz_ph_qty')}
                    aria-label={`${t('bz_qty')} ${n}`}
                    aria-invalid={qb || undefined}
                    aria-describedby={qb ? 'bz-items-err' : undefined}
                    value={l.qty}
                    onChange={(x) => setL(i, { qty: x.target.value })}
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    inputMode="decimal"
                    placeholder={t('bz_ph_rate')}
                    aria-label={`${t('bz_rate')} ${n}`}
                    value={l.price}
                    onChange={(x) => setL(i, { price: x.target.value })}
                  />
                  {lines.length > 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      aria-label={`${t('bz_remove')} ${n}`}
                      onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                    >
                      ×
                    </Button>
                  ) : (
                    <span />
                  )}
                </div>
                {!l.productId && (
                  <input
                    type="text"
                    maxLength={80}
                    style={{ marginTop: 6 }}
                    placeholder={t('bz_ph_other')}
                    aria-label={`${t('bz_other_item')} ${n}`}
                    value={l.name}
                    onChange={(x) => setL(i, { name: x.target.value })}
                  />
                )}
              </div>
            );
          })}
          {bad?.field === 'qty0' && <FieldNote id="bz-items-err">{bad.msg}</FieldNote>}
        </div>
        <Button
          type="button"
          size="sm"
          style={{ marginTop: 8 }}
          onClick={() => setLines((ls) => [...ls, blank()])}
        >
          {t('bz_add_item')}
        </Button>
        <FieldGrid>
          <Field label={t('bz_discount')}>
            <input
              placeholder={t('bz_ph_discount')}
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={discount}
              onChange={(x) => setDiscount(x.target.value)}
            />
          </Field>
          <Field label={t('bz_delivery_ch')}>
            <input
              placeholder={t('bz_ph_delivery')}
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={delivery}
              onChange={(x) => setDelivery(x.target.value)}
            />
          </Field>
          <Field label={t('bz_order_date')}>
            <input type="date" value={date} onChange={(x) => setDate(x.target.value)} />
          </Field>
          <Field label={t('bz_deliver_on')}>
            <input type="date" value={deliver} onChange={(x) => setDeliver(x.target.value)} />
          </Field>
        </FieldGrid>
        <div className={styles.label}>{t('bz_status')}</div>
        <ChipGroup
          label={t('bz_status')}
          value={status}
          onChange={setStatus}
          options={ORDER_STATUSES.map((s) => ({ value: s, label: t(`bz_s_${s}` as Key) }))}
        />
        <Field label={t('bz_notes')}>
          <input
            placeholder={t('bz_ph_notes')}
            type="text"
            maxLength={500}
            value={notes}
            onChange={(x) => setNotes(x.target.value)}
          />
        </Field>
        <p className={styles.total}>
          {t('bz_total')} <b className="num">{formatMoney(total)}</b>
        </p>
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy}>
            {t('bz_save_order')}
          </Button>
          {o && (
            <ConfirmButton
              confirmLabel={t('bz_delete_order')}
              onConfirm={() =>
                void run(() => deleteOrder(db(), o.id), 'toast_deleted').then(
                  (ok) => ok && onClose(),
                )
              }
            >
              {t('del')}
            </ConfirmButton>
          )}
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- payment
function PaymentForm({
  p,
  orderId,
  id,
  onClose,
}: {
  p: ProjectRecord;
  orderId: string;
  id?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const run = useBizRun();
  const o = p.orders.find((x) => x.id === orderId);
  const x = id ? p.payments.find((y) => y.id === id) : undefined;
  const [amount, setAmount] = useState(x ? String(x.amount) : o && o.due > 0 ? String(o.due) : '');
  const [date, setDate] = useState(x?.paid_on ?? today());
  const [by, setBy] = useState(x?.received_by ?? p.me ?? p.partners[0]!.id);
  const [mode, setMode] = useState<PayMode | null>((x?.mode as PayMode | null) ?? null);
  const [bad, setBad] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  if (!o) return null;
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    if (!(A > 0)) {
      setBad(t('bz_err_amount'));
      return focusField(formRef.current, 'amount');
    }
    const ok = await run(() =>
      saveBizPayment(db(), p.id, { orderId, amount: A, date, receivedBy: by, mode }, id),
    );
    if (ok) onClose();
  }
  return (
    <Sheet open onClose={onClose} title={t('bz_record_pay')} closeLabel={t('close')}>
      <p className="muted small" style={{ margin: '-8px 0 12px' }}>
        {o.customer_name} ·{' '}
        {t('bz_recv_of', { paid: formatMoney(o.paid), total: formatMoney(o.total) })}
      </p>
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('bz_pay_amt')} *`} error={bad ?? undefined}>
            <input
              placeholder={t('bz_ph_paid')}
              name="amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setBad(null);
              }}
            />
          </Field>
          <Field label={t('bz_date')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <PartnerPick
            p={p}
            label={t('bz_recv_by')}
            value={by}
            onChange={setBy}
            hint={t('bz_recv_by_hint')}
          />
          <ModePick value={mode} onChange={setMode} />
        </FieldGrid>
        <ButtonRow>
          <Button variant="primary" type="submit">
            {t('bz_save_pay')}
          </Button>
          {x && (
            <ConfirmButton
              confirmLabel={t('bz_delete_pay')}
              onConfirm={() =>
                void run(() => deleteBizPayment(db(), x.id), 'toast_deleted').then(
                  (ok) => ok && onClose(),
                )
              }
            >
              {t('del')}
            </ConfirmButton>
          )}
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- payout
function PayoutForm({
  p,
  id,
  pre,
  onClose,
}: {
  p: ProjectRecord;
  id?: string;
  pre?: { from: string; to: string; amount: number };
  onClose: () => void;
}) {
  const { t } = useI18n();
  const run = useBizRun();
  const x = id ? p.payouts.find((y) => y.id === id) : undefined;
  const ids = p.partners.map((m) => m.id);
  const [from, setFrom] = useState(x?.from_partner ?? pre?.from ?? ids[1] ?? ids[0]!);
  const [to, setTo] = useState(x?.to_partner ?? pre?.to ?? ids[0]!);
  const [amount, setAmount] = useState(
    x ? String(x.amount) : pre ? String(Math.round(pre.amount * 100) / 100) : '',
  );
  const [date, setDate] = useState(x?.paid_on ?? today());
  const [mode, setMode] = useState<PayMode | null>((x?.mode as PayMode | null) ?? null);
  const [bad, setBad] = useState<string | null>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    if (from === to) return setBad(t('bz_err_same'));
    if (!(A > 0)) return setBad(t('bz_err_amount'));
    const ok = await run(() => savePayout(db(), p.id, { from, to, amount: A, date, mode }, id));
    if (ok) onClose();
  }
  return (
    <Sheet open onClose={onClose} title={t('bz_payout_h')} closeLabel={t('close')}>
      <form onSubmit={submit} noValidate>
        <FieldGrid>
          <PartnerPick p={p} label={t('bz_from')} value={from} onChange={setFrom} />
          <PartnerPick p={p} label={t('bz_to')} value={to} onChange={setTo} />
          <Field label={`${t('bz_amount')} *`}>
            <input
              placeholder={t('bz_ph_amount')}
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={t('bz_date')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <ModePick value={mode} onChange={setMode} />
        </FieldGrid>
        {bad && (
          <p role="alert" className="small" style={{ color: 'var(--red)' }}>
            {bad}
          </p>
        )}
        <ButtonRow>
          <Button variant="primary" type="submit">
            {t('bz_save_payout')}
          </Button>
          {x && (
            <ConfirmButton
              confirmLabel={t('bz_delete_payout')}
              onConfirm={() =>
                void run(() => deletePayout(db(), x.id), 'toast_deleted').then(
                  (ok) => ok && onClose(),
                )
              }
            >
              {t('del')}
            </ConfirmButton>
          )}
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- close
function CloseForm({ p, onClose }: { p: ProjectRecord; onClose: () => void }) {
  const { t } = useI18n();
  const run = useBizRun();
  const unsettled = p.summary.transfers.length > 0;
  return (
    <Sheet open onClose={onClose} title={t('bz_close_h')} closeLabel={t('close')}>
      <p>{t('bz_close_p')}</p>
      {p.summary.pending > 0 && (
        <p className="small">{t('bz_close_pending', { amt: formatMoney(p.summary.pending) })}</p>
      )}
      {unsettled && <p className="small">{t('bz_close_unsettled')}</p>}
      <ButtonRow>
        <Button
          variant="primary"
          onClick={() =>
            void run(() => setProjectStatus(db(), p.id, 'closed')).then((ok) => ok && onClose())
          }
        >
          {t('bz_close')}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
      </ButtonRow>
    </Sheet>
  );
}
