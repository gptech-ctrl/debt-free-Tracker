import { ScanButton } from '../scan/ScanButton';
import { AccountSelect } from '../accounts/AccountSelect';
import { useAccountPick } from '../accounts/data';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatDayMonth,
  parseLocalISODate,
  formatDate,
  orderTotal,
  parseIdentifier,
  startOfDay,
  toLocalISODate,
  type OrderStatus,
  readBill,
} from '@dft/core';
import {
  BIZ_CATS,
  ORDER_STATUSES,
  PAY_MODES,
  RECEIPT_MAX,
  RECEIPT_TYPES,
  checkProject,
  inviteText,
  customerSuggestions,
  partnerUsed,
  receiptUrl,
  shareTotal,
  usesPercent,
  type BillRecord,
  type BizCategory,
  type PartnerDraft,
  type PayMode,
  type CapitalDraft,
  type ProjectDraft,
  type ProjectRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  ChipGroup,
  Field,
  FieldGrid,
  FormActions,
  Sheet,
  Switch,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { formatMoney } from '../lib/money';
import { FieldNote } from '../lib/FieldNote';
import { OtherNote } from '../lib/OtherNote';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { focusField } from '../lib/fieldErrors';
import { bizErrorKey, partnerName, useBizActions, useProjects } from './data';
import { billEditPlan, type BillPick } from './billEdit';
import { C, useBizSheets, useYou, type BizSheet } from './hooks';
import { shrinkPhoto } from './images';
import type { VehicleSub } from '@dft/core';
import { useGarage, useGarageActions } from '../garage/data';
import { VehicleSelect } from '../garage/VehicleSelect';
import { newId } from '../sync/ids';
import { useLocalBlobUrl, useSync } from '../sync/SyncProvider';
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
      return (
        <PayBillForm
          key={`${sheet.id}:${sheet.pay ?? ''}`}
          p={p}
          id={sheet.id}
          pay={sheet.pay}
          onClose={onClose}
        />
      );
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
    case 'capital':
      return <CapitalForm key={sheet.id ?? 'new'} p={p} id={sheet.id} onClose={onClose} />;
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
  const act = useBizActions();
  const [from] = useState(() => (p ? act.startOf(p.id, p.row.updated_at) : null));
  // Partners can open the project but only the owner changes it: one note, every control locked.
  const ro = !!p && !p.isOwner;
  const ownerNote = useId();
  const locked = ro ? ownerNote : undefined;
  const nav = useNavigate();
  const you = useYou();
  const auth = useAuth();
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
    setBad(null);
    setPartners((xs) => xs.filter((_, j) => j !== i));
    setShares((xs) => xs.filter((_, j) => j !== i));
    setFees((xs) => xs.filter((_, j) => j !== i));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (ro) return;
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
    const id = p?.id ?? newId();
    const ok = await act.saveProject(p, id, draft, from);
    setBusy(false);
    if (ok) {
      onClose();
      if (!p) nav(`/business/${id}`);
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
        {ro && (
          <p id={ownerNote} className="small muted">
            {t('bz_owner_only')}
          </p>
        )}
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
              disabled={ro}
              aria-describedby={locked}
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
              disabled={ro}
              aria-describedby={locked}
              onChange={(x) => setDesc(x.target.value)}
            />
          </Field>
          <Field label={t('bz_start')}>
            <input
              type="date"
              value={start}
              disabled={ro}
              aria-describedby={locked}
              onChange={(x) => setStart(x.target.value)}
            />
          </Field>
          <Field label={t('bz_end')}>
            <input
              type="date"
              value={end}
              min={start}
              disabled={ro}
              aria-describedby={locked}
              onChange={(x) => setEnd(x.target.value)}
            />
          </Field>
        </FieldGrid>
        <div className={styles.label}>{t('bz_rule')}</div>
        <ChipGroup
          label={t('bz_rule')}
          value={mode}
          onChange={pickMode}
          disabled={ro}
          describedBy={locked}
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
              disabled={ro}
              describedBy={locked}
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
            const xb = bad?.field === `px${i}`;
            const err = nb || ib || xb ? `bp-err-${i}` : undefined;
            return (
              <div key={x.id ?? `n${i}`} className={styles.pcard}>
                <div className={styles.phead}>
                  <b>{x.me ? you(x.name) : t('bz_partner_n', { n })}</b>
                  {isOwnerRow ? (
                    <span className="small muted">{t('bz_owner')}</span>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={ro}
                      aria-describedby={xb ? err : locked}
                      onClick={() =>
                        // Someone with entries stays; say why next to them.
                        used
                          ? setBad({ field: `px${i}`, msg: t('bz_err_used', { name: x.name }) })
                          : remove(i)
                      }
                    >
                      {t('bz_remove')}
                      <span className="sr-only"> {n}</span>
                    </Button>
                  )}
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
                        aria-describedby={nb || ib ? err : locked}
                        value={x.name}
                        disabled={x.joined || ro}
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
                        aria-describedby={nb || ib ? err : locked}
                        value={x.invite}
                        disabled={x.joined || ro}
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
                          disabled={ro}
                          aria-describedby={locked}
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
                          disabled={ro}
                          aria-describedby={locked}
                          onChange={(ev) => {
                            const v = ev.target.value;
                            setFees((xs) => xs.map((y, j) => (j === i ? v : y)));
                          }}
                        />
                      </label>
                    )}
                  </div>
                )}
                {err && <FieldNote id={err}>{bad!.msg}</FieldNote>}
              </div>
            );
          })}
        </div>
        {partners.length > 1 && <p className="small muted">{t('bz_invite_hint')}</p>}
        <Button type="button" size="sm" onClick={add} disabled={ro} aria-describedby={locked}>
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
        <FormActions primary={ro ? undefined : t(p ? 'save_changes' : 'bz_create')} busy={busy} />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- expense
function ModePick({
  value,
  onChange,
  disabled,
}: {
  value: PayMode | null;
  onChange: (v: PayMode | null) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Field label={t('bz_mode')}>
      <select
        value={value ?? ''}
        disabled={disabled}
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
  disabled,
  name,
  error,
}: {
  p: ProjectRecord;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  disabled?: boolean;
  name?: string;
  error?: string;
}) {
  const you = useYou();
  return (
    <Field label={label} hint={hint} error={error}>
      <select
        name={name}
        value={value}
        disabled={disabled}
        onChange={(x) => onChange(x.target.value)}
      >
        {p.partners.map((m) => (
          <option key={m.id} value={m.id}>
            {partnerName(p, m.id, you)}
          </option>
        ))}
      </select>
    </Field>
  );
}

type PaidChoice = BillPick;

/** A bill's payments, each a button that opens Edit payment. */
function BillPayList({ p, e }: { p: ProjectRecord; e: BillRecord }) {
  const { t, lang } = useI18n();
  const { open } = useBizSheets();
  const you = useYou();
  return e.pays.map((x) => {
    const edit = () => open({ k: 'billPay', p: p.id, id: e.id, pay: x.id });
    return (
      <div
        key={x.id}
        className={`${styles.kv} ${styles.payTap}`}
        role="button"
        tabIndex={0}
        onClick={edit}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            edit();
          }
        }}
      >
        <span className="small">
          {t('bl_paid_line', {
            who: partnerName(p, x.paid_by, you),
            d: formatDate(new Date(x.paid_on + 'T00:00'), lang),
          })}
          {x.mode ? ` · ${t(`bz_m_${x.mode}` as Key)}` : ''}
        </span>
        <span className="num" style={{ color: 'var(--ok)' }}>
          − {formatMoney(Number(x.amount))}
        </span>
      </div>
    );
  });
}

/** Add and Edit expense: one form. In Edit the Paid? chips start at the bill's status. */
function ExpenseForm({ p, id, onClose }: { p: ProjectRecord; id?: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const act = useBizActions();
  const toast = useToast();
  const { open } = useBizSheets();
  const e = id ? p.expenses.find((x) => x.id === id) : undefined;
  const n = e?.pays.length ?? 0;
  // One payment moves with the form; with several, they are changed one by one from the list.
  const one = n === 1 ? e!.pays[0]! : null;
  const latest = e?.pays.at(-1);
  const [title, setTitle] = useState(e?.title ?? '');
  const [amount, setAmount] = useState(e ? String(e.amount) : '');
  const [date, setDate] = useState(e?.spent_on ?? today());
  const [cat, setCat] = useState<BizCategory>((e?.category as BizCategory) ?? 'materials');
  const [note, setNote] = useState(e?.note ?? '');
  const [order, setOrder] = useState(e?.order_id ?? '');
  const [gst, setGst] = useState(e?.gst == null ? '' : String(e.gst));
  const [supplier, setSupplier] = useState(e?.supplier ?? '');
  const [due, setDue] = useState(e?.due_date ?? '');
  const [paid, setPaid] = useState<PaidChoice>(
    !e || e.status === 'paid' ? 'full' : e.status === 'part' ? 'part' : 'none',
  );
  const [partAmt, setPartAmt] = useState(one ? String(Number(one.amount)) : '');
  const [paidBy, setPaidBy] = useState(latest?.paid_by ?? p.me ?? p.partners[0]!.id);
  const [mode, setMode] = useState<PayMode | null>((latest?.mode as PayMode | null) ?? null);
  const [personal, setPersonal] = useState(e?.is_personal ?? false);
  const [receipt, setReceipt] = useState<string | null>(e?.receipt_path ?? null);
  const [start] = useState(() => (e ? act.startOf(e.id, e.updated_at) : null));
  const account = useAccountPick(true, p.id, one?.id);
  const tagged = useGarage().data?.tagged.find((x) => x.source_id === e?.id);
  const tagVehicle = useGarageActions().tag;
  const [vehicle, setVehicle] = useState<{ id: string; sub: VehicleSub | '' } | null>(null);
  const vehicleId = vehicle?.id ?? tagged?.vehicle_id ?? '';
  const vehicleSub = vehicle?.sub ?? tagged?.sub ?? '';
  // The one payment that moves with the bill is clash-checked from where it was now.
  const [payStart] = useState(() => (one ? act.startOf(one.id, one.updated_at) : null));
  // A receipt waiting to upload, or one opened before, opens from this phone.
  const local = useLocalBlobUrl(receipt);
  const online = useOnline();
  const { seen } = useSync();
  /** The old receipt kept on this phone goes once the bill no longer uses it. */
  const forgetOld = () => {
    if (e?.receipt_path && (file || receipt !== e.receipt_path)) seen.forget(e.receipt_path);
  };
  const [file, setFile] = useState<File | null>(null);
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const chipsErr = useId();
  // Personal expenses are always paid in full by the partner.
  const choice: PaidChoice = personal ? 'full' : paid;
  // Several payments: Part paid keeps them as they are; Paid in full adds the rest today.
  const many = n >= 2;
  const locked = many && choice === 'part';
  // What Paid in full would add, worked out as the save does.
  const rest = many ? (billEditPlan(e!, 'full', num(amount), NaN).pay?.amount ?? 0) : 0;

  function pick(v: PaidChoice) {
    setPaid(v);
    if (bad?.field === 'paid') setBad(null);
  }

  function scanned(text: string) {
    const b = readBill(text);
    if (b.amount) setAmount((v) => v || String(b.amount));
    if (b.merchant) {
      setTitle((v) => v || b.merchant!);
      setSupplier((v) => v || b.merchant!);
    }
    if (b.date) setDate((v) => (v === today() ? b.date! : v));
    return !!(b.amount || b.date);
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    const plan = billEditPlan(e ?? { amount: A, paid: 0, pays: [] }, choice, A, num(partAmt));
    const b = !title.trim()
      ? { field: 'title', msg: t('bz_err_title') }
      : !(A > 0)
        ? { field: 'amount', msg: t('bz_err_amount') }
        : plan.error
          ? {
              field: plan.error.field,
              msg: t(plan.error.key, {
                ...(plan.error.x !== undefined && { x: formatMoney(plan.error.x) }),
                ...(plan.error.n !== undefined && { n: plan.error.n }),
              }),
            }
          : cat === 'other' && !note.trim()
            ? { field: 'note', msg: t('oth_err') }
            : p.row.gst_on && gst.trim() && !(num(gst) >= 0 && num(gst) <= A)
              ? { field: 'gst', msg: t('bz_err_gst') }
              : null;
    setBad(b);
    if (b) {
      if (b.field !== 'paid') return focusField(formRef.current, b.field);
      const chips = `[role="group"][aria-label="${CSS.escape(t('bl_paid_q'))}"]`;
      return formRef.current?.querySelector<HTMLElement>(`${chips} [aria-pressed="true"]`)?.focus();
    }
    const mine = plan.pay?.id ? e?.pays.find((x) => x.id === plan.pay!.id) : undefined;
    // The bill's own payment left exactly as it was needs no write.
    const same =
      !!mine &&
      plan.pay!.amount === Number(mine.amount) &&
      paidBy === mine.paid_by &&
      (mode ?? null) === (mine.mode ?? null);
    const pay =
      plan.pay && !same
        ? {
            id: plan.pay.id ?? newId(),
            amount: plan.pay.amount,
            paidBy,
            mode,
            // A moved payment keeps its day; the rest of a bill paid in parts is paid today.
            date: mine?.paid_on ?? (many ? today() : date),
          }
        : null;
    const G = num(gst);
    setBusy(true);
    const draft = {
      title,
      amount: A,
      date,
      category: cat,
      personal,
      receipt,
      supplier,
      due: choice === 'full' ? null : due || null,
      pay,
      note: cat === 'other' ? note : null,
      // Sent only when there is something to set or clear, so older data saves as before.
      ...(order || e?.order_id
        ? { orderId: p.orders.some((o) => o.id === order) ? order : null }
        : {}),
      ...(p.row.gst_on ? { gst: gst.trim() ? G : null } : {}),
    };
    const billId = e?.id ?? newId();
    const ok = await act.saveExpense(p, e, draft, { file, start, payStart, id: billId });
    // Sent again when already tagged, so the vehicle's costs follow a changed amount.
    if (ok && (vehicle ? vehicleId || tagged : tagged))
      await tagVehicle(
        {
          source: 'bpt_expenses',
          source_id: billId,
          vehicle_id: vehicleId || null,
          sub: vehicleSub || null,
          amount: A,
          date,
        },
        title,
      );
    const payId = typeof ok === 'string' ? ok : plan.pay ? mine?.id : undefined;
    if (ok && payId) await account.save('bpt_expense_payments', payId, title, paidBy === p.me);
    setBusy(false);
    if (!ok) return;
    forgetOld();
    onClose();
  }
  async function view() {
    if (!receipt) return;
    if (local) return void window.open(local, '_blank', 'noopener');
    let url: string;
    try {
      url = await receiptUrl(db(), receipt);
    } catch (x) {
      return toast.show(t(bizErrorKey(x)));
    }
    window.open(url, '_blank', 'noopener');
    // Kept on this phone for this user, so it opens offline next time.
    const path = receipt;
    void fetch(url)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => b && seen.keep(path, b))
      .catch(() => {});
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(e ? 'bz_edit_exp' : 'bz_add_exp')}
      closeLabel={t('close')}
    >
      {!e && <ScanButton onText={scanned} />}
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
        <FieldGrid>
          {p.orders.length > 0 && (
            <Field label={t('bz_for_order')} className={dstyles.wide}>
              <select value={order} onChange={(x) => setOrder(x.target.value)}>
                <option value="">—</option>
                {p.orders
                  .filter((o) => o.status !== 'cancelled' || o.id === order)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.customer_name} · {formatDayMonth(parseLocalISODate(o.order_date), lang)} ·{' '}
                      {formatMoney(o.payable)}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {p.row.gst_on && (
            <Field label={t('bz_gst_amount')} error={bad?.field === 'gst' ? bad.msg : undefined}>
              <input
                name="gst"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={gst}
                onChange={(x) => setGst(x.target.value)}
              />
            </Field>
          )}
        </FieldGrid>
        <div className={styles.label}>{t('bz_cat')}</div>
        <ChipGroup
          label={t('bz_cat')}
          value={cat}
          onChange={setCat}
          options={BIZ_CATS.map((c) => ({ value: c, label: t(`bz_c_${c}` as Key) }))}
        />
        {cat === 'other' && (
          <OtherNote
            value={note}
            onChange={setNote}
            error={bad?.field === 'note' ? bad.msg : undefined}
            maxLength={120}
          />
        )}
        <div className={styles.switchRow}>
          <span>{t('bz_personal')}</span>
          <FieldGrid>
            <VehicleSelect
              vehicleId={vehicleId}
              sub={vehicleSub}
              onChange={(id, sub) => setVehicle({ id, sub })}
            />
          </FieldGrid>
          <Switch checked={personal} onChange={setPersonal} label={t('bz_personal')} />
        </div>
        {e && (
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
        )}
        {personal ? (
          <p className="small muted">{t('bl_personal_full')}</p>
        ) : (
          <>
            <div className={styles.label}>{t('bl_paid_q')}</div>
            <ChipGroup
              label={t('bl_paid_q')}
              value={paid}
              onChange={pick}
              describedBy={bad?.field === 'paid' ? chipsErr : undefined}
              options={[
                { value: 'full', label: t('bl_full') },
                { value: 'part', label: t('bl_part') },
                { value: 'none', label: t('bl_none') },
              ]}
            />
            {bad?.field === 'paid' && <FieldNote id={chipsErr}>{bad.msg}</FieldNote>}
          </>
        )}
        {choice === 'full' && many && rest > 0 && (
          <p className="small muted" role="status">
            {t('bl_full_rest', { x: formatMoney(rest) })}
          </p>
        )}
        {choice !== 'none' && (
          <FieldGrid>
            {choice === 'part' && (
              <Field
                label={t('bl_amount_paid')}
                hint={locked ? t('bl_part_many', { n }) : undefined}
                error={bad?.field === 'part' ? bad.msg : undefined}
              >
                <input
                  name="part"
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  readOnly={locked}
                  value={locked ? String(e!.paid) : partAmt}
                  onChange={(x) => setPartAmt(x.target.value)}
                />
              </Field>
            )}
            <PartnerPick
              p={p}
              label={t('bz_paid_by')}
              value={paidBy}
              onChange={setPaidBy}
              hint={personal ? undefined : t('bz_paid_by_hint')}
              disabled={locked}
            />
            <ModePick value={mode} onChange={setMode} disabled={locked} />
            {paidBy === p.me && !locked && (
              <AccountSelect pick={account} label={t('ac_paid_from')} />
            )}
          </FieldGrid>
        )}
        {choice !== 'full' && (
          <FieldGrid>
            <Field label={t('bl_pay_by')}>
              <input type="date" value={due} onChange={(x) => setDue(x.target.value)} />
            </Field>
          </FieldGrid>
        )}
        {choice === 'none' && <p className="small muted">{t('bl_none_note')}</p>}
        {many && <BillPayList p={p} e={e!} />}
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
            <Button
              type="button"
              size="sm"
              disabled={!local && !online}
              onClick={() => void view()}
            >
              {t('bz_view_receipt')}
            </Button>
            <Button type="button" size="sm" onClick={() => setReceipt(null)}>
              {t('bz_remove_receipt')}
            </Button>
          </div>
        )}
        {/* One on this phone (waiting, or opened before) opens offline; one never opened needs the internet. */}
        {receipt && !file && !local && <NeedsNet />}
        <FormActions
          primary={t(e ? 'save_changes' : 'bz_save_exp')}
          busy={busy}
          onDelete={
            e
              ? () =>
                  void act.deleteExpense(p, e).then((ok) => {
                    if (!ok) return;
                    if (e.receipt_path) seen.forget(e.receipt_path);
                    onClose();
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

// ---------------------------------------------------------------- pay a bill
/** Pay a bill, or (`pay` given) edit or delete that payment of it. */
function PayBillForm({
  p,
  id,
  pay,
  onClose,
}: {
  p: ProjectRecord;
  id: string;
  pay?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const act = useBizActions();
  const you = useYou();
  const e = p.expenses.find((x) => x.id === id);
  const x = pay ? e?.pays.find((y) => y.id === pay) : undefined;
  const [amount, setAmount] = useState(x ? String(Number(x.amount)) : '');
  const [by, setBy] = useState(x?.paid_by ?? p.me ?? p.partners[0]!.id);
  const [date, setDate] = useState(x?.paid_on ?? today());
  const [mode, setMode] = useState<PayMode | null>((x?.mode as PayMode | null) ?? null);
  const [start] = useState(() => (x ? act.startOf(x.id, x.updated_at) : null));
  const account = useAccountPick(true, p.id, x?.id);
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The bill or the payment being edited is gone (deleted here or by a partner): close.
  const gone = !e || (!!pay && !x);
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  if (!e || (pay && !x)) return null;
  const bill = e;
  // In Edit this payment counts as not paid yet.
  const left = Math.round((e.left + (x ? Number(x.amount) : 0)) * 100) / 100;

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
    const draft = { amount: A, paidBy: by, mode, date };
    const ok = x
      ? (await act.updateBillPayment(p, bill, x, draft, start)) && x.id
      : await act.payBill(p, bill, draft);
    if (ok) await account.save('bpt_expense_payments', ok, bill.title, by === p.me);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={x ? `${t('edit_payment')} · ${e.title}` : t('bl_pay_t', { name: e.title })}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <div className={styles.kv}>
          <span>{t('bl_bill')}</span>
          <b className="num">{formatMoney(Number(e.amount))}</b>
        </div>
        <BillPayList p={p} e={e} />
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
              onChange={(v) => setAmount(v.target.value)}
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
            <input type="date" value={date} onChange={(v) => setDate(v.target.value || today())} />
          </Field>
          <ModePick value={mode} onChange={setMode} />
          {by === p.me && <AccountSelect pick={account} label={t('ac_paid_from')} />}
        </FieldGrid>
        <FormActions
          primary={t(x ? 'save_changes' : 'bl_save_pay')}
          busy={busy}
          disabled={left <= 0}
          onDelete={
            x
              ? () => void act.deleteBillPayment(p, bill, x).then((ok) => ok && onClose())
              : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- product
function ProductForm({ p, id, onClose }: { p: ProjectRecord; id?: string; onClose: () => void }) {
  const { t } = useI18n();
  const act = useBizActions();
  const x = id ? p.products.find((y) => y.id === id) : undefined;
  const [start] = useState(() => (x ? act.startOf(x.id, x.updated_at) : null));
  const [name, setName] = useState(x?.name ?? '');
  const [price, setPrice] = useState(x ? String(x.price) : '');
  const [cost, setCost] = useState(x?.unit_cost != null ? String(x.unit_cost) : '');
  const [spec, setSpec] = useState(x?.spec ?? '');
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const P = num(price);
    const b = !name.trim()
      ? { field: 'name', msg: t('bz_err_pname') }
      : !(P >= 0)
        ? { field: 'price', msg: t('bz_err_rate') }
        : null;
    setBad(b);
    if (b) return focusField(formRef.current, b.field);
    const c = num(cost);
    setBusy(true);
    const ok = await act.saveProduct(
      p,
      x,
      { name, price: P, cost: c >= 0 ? c : null, spec },
      start,
    );
    setBusy(false);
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
        <FormActions
          primary={t(x ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={
            x ? () => void act.deleteProduct(p, x).then((ok) => ok && onClose()) : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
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
  const act = useBizActions();
  const o = id ? p.orders.find((x) => x.id === id) : undefined;
  const [start] = useState(() => (o ? act.startOf(o.id, o.updated_at) : null));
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
    const ok = await act.saveOrder(
      p,
      o,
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
      start,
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
        <FormActions
          primary={t(o ? 'save_changes' : 'bz_save_order')}
          busy={busy}
          onDelete={o ? () => void act.deleteOrder(p, o).then((ok) => ok && onClose()) : undefined}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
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
  const act = useBizActions();
  const o = p.orders.find((x) => x.id === orderId);
  const x = id ? p.payments.find((y) => y.id === id) : undefined;
  const [start] = useState(() => (x ? act.startOf(x.id, x.updated_at) : null));
  const account = useAccountPick(true, p.id, x?.id);
  const [amount, setAmount] = useState(x ? String(x.amount) : o && o.due > 0 ? String(o.due) : '');
  const [date, setDate] = useState(x?.paid_on ?? today());
  const [by, setBy] = useState(x?.received_by ?? p.me ?? p.partners[0]!.id);
  const [mode, setMode] = useState<PayMode | null>((x?.mode as PayMode | null) ?? null);
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The payment being edited is gone (deleted here or by a partner): nothing to show.
  if (!o || (id && !x)) return null;
  const customer = o.customer_name;
  // In Edit this payment counts as not received yet.
  const paidBefore = Math.round((o.paid - (x?.amount ?? 0)) * 100) / 100;
  const left = Math.max(0, Math.round((o.payable - paidBefore) * 100) / 100);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    // Over what is left: refused, unless it only keeps or lowers a payment already saved.
    const msg = !(A > 0)
      ? t('bz_err_amount')
      : A > left && A > (x?.amount ?? 0)
        ? t('bl_err_over', { x: formatMoney(left) })
        : null;
    if (msg) {
      setBad(msg);
      return focusField(formRef.current, 'amount');
    }
    setBusy(true);
    const ok = await act.savePayment(
      p,
      x,
      { orderId, amount: A, date, receivedBy: by, mode },
      customer,
      start,
    );
    if (ok) await account.save('bpt_payments', ok, customer, by === p.me);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={x ? `${t('edit_payment')} · ${customer}` : t('bz_record_pay')}
      closeLabel={t('close')}
    >
      <p className="muted small" style={{ margin: '-8px 0 12px' }}>
        {o.customer_name} ·{' '}
        {t('bz_recv_of', { paid: formatMoney(paidBefore), total: formatMoney(o.payable) })}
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
          {by === p.me && <AccountSelect pick={account} label={t('ac_received_in')} />}
        </FieldGrid>
        <FormActions
          primary={t(x ? 'save_changes' : 'bz_save_pay')}
          busy={busy}
          onDelete={
            x
              ? () => void act.deletePayment(p, x, customer).then((ok) => ok && onClose())
              : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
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
  const act = useBizActions();
  const x = id ? p.payouts.find((y) => y.id === id) : undefined;
  const [start] = useState(() => (x ? act.startOf(x.id, x.updated_at) : null));
  const ids = p.partners.map((m) => m.id);
  const [from, setFrom] = useState(x?.from_partner ?? pre?.from ?? ids[1] ?? ids[0]!);
  const [to, setTo] = useState(x?.to_partner ?? pre?.to ?? ids[0]!);
  const [amount, setAmount] = useState(
    x ? String(x.amount) : pre ? String(Math.round(pre.amount * 100) / 100) : '',
  );
  const [date, setDate] = useState(x?.paid_on ?? today());
  const [mode, setMode] = useState<PayMode | null>((x?.mode as PayMode | null) ?? null);
  const [bad, setBad] = useState<{ field: 'to' | 'amount'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The payout being edited is gone (deleted here or by a partner): nothing to show.
  if (id && !x) return null;
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    const b =
      from === to
        ? ({ field: 'to', msg: t('bz_err_same') } as const)
        : !(A > 0)
          ? ({ field: 'amount', msg: t('bz_err_amount') } as const)
          : null;
    setBad(b);
    if (b) return focusField(formRef.current, b.field);
    setBusy(true);
    const ok = await act.savePayout(p, x, { from, to, amount: A, date, mode }, start);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t(x ? 'bz_edit_payout' : 'bz_payout_h')}
      closeLabel={t('close')}
    >
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <PartnerPick p={p} label={t('bz_from')} value={from} onChange={setFrom} />
          <PartnerPick
            p={p}
            label={t('bz_to')}
            name="to"
            value={to}
            onChange={(v) => {
              setTo(v);
              setBad(null);
            }}
            error={bad?.field === 'to' ? bad.msg : undefined}
          />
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
              onChange={(e) => {
                setAmount(e.target.value);
                setBad(null);
              }}
            />
          </Field>
          <Field label={t('bz_date')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <ModePick value={mode} onChange={setMode} />
        </FieldGrid>
        <FormActions
          primary={t(x ? 'save_changes' : 'bz_save_payout')}
          busy={busy}
          onDelete={x ? () => void act.deletePayout(p, x).then((ok) => ok && onClose()) : undefined}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- capital + drawings
function CapitalForm({ p, id, onClose }: { p: ProjectRecord; id?: string; onClose: () => void }) {
  const { t } = useI18n();
  const act = useBizActions();
  const x = id ? (p.capital ?? []).find((y) => y.id === id) : undefined;
  const [start] = useState(() => (x ? act.startOf(x.id, x.updated_at) : null));
  const [kind, setKind] = useState<CapitalDraft['kind']>(
    (x?.kind as CapitalDraft['kind']) ?? 'capital',
  );
  const [partner, setPartner] = useState(x?.partner_id ?? p.me ?? p.partners[0]!.id);
  const [amount, setAmount] = useState(x ? String(x.amount) : '');
  const [date, setDate] = useState(x?.entry_date ?? today());
  const [mode, setMode] = useState<PayMode | null>((x?.mode as PayMode | null) ?? null);
  const [note, setNote] = useState(x?.note ?? '');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  if (id && !x) return null;
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    if (!(A > 0)) {
      setBad(t('bz_err_amount'));
      return focusField(formRef.current, 'amount');
    }
    setBusy(true);
    const draft = { partnerId: partner, kind, amount: A, date, mode, note };
    const ok = await act.saveCapital(p, x, draft, start);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Sheet open onClose={onClose} title={t('bz_capital_h')} closeLabel={t('close')}>
      <form ref={formRef} onSubmit={submit} noValidate>
        <ChipGroup
          label={t('bz_capital_h')}
          value={kind}
          onChange={setKind}
          options={(['capital', 'drawing'] as const).map((k) => ({
            value: k,
            label: t(`bz_k_${k}`),
          }))}
        />
        <p className="small muted">{t(`bz_k_${kind}_help`)}</p>
        <FieldGrid>
          <PartnerPick p={p} label={t('st_partner')} value={partner} onChange={setPartner} />
          <Field label={`${t('bz_amount')} *`} error={bad || undefined}>
            <input
              placeholder={t('bz_ph_amount')}
              name="amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setBad('');
              }}
            />
          </Field>
          <Field label={t('bz_date')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <ModePick value={mode} onChange={setMode} />
          <Field label={t('bz_capital_note')} className={dstyles.wide}>
            <input
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </FieldGrid>
        <FormActions
          primary={t(x ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={
            x ? () => void act.deleteCapital(p, x).then((ok) => ok && onClose()) : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- close
function CloseForm({ p, onClose }: { p: ProjectRecord; onClose: () => void }) {
  const { t } = useI18n();
  const act = useBizActions();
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
          onClick={() => void act.setStatus(p, 'closed').then((ok) => ok && onClose())}
        >
          {t('bz_close')}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
      </ButtonRow>
    </Sheet>
  );
}
