import { useRef, useState, type FormEvent } from 'react';
import { useDraft } from '../lib/drafts';
import { useNavigate } from 'react-router-dom';
import {
  expenseShares,
  formatDate,
  startOfDay,
  toLocalISODate,
  validateSplit,
  type SplitMode,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import {
  SPLIT_CATS,
  checkGroup,
  parseInvite,
  createGroup,
  deleteExpense,
  deleteGroup,
  deleteSettlement,
  memberUsed,
  restoreExpense,
  restoreSettlement,
  saveExpense,
  saveSettlement,
  updateGroup,
  type ExpenseRecord,
  type GroupRecord,
  type MemberDraft,
  type SplitCategory,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  Chip,
  ConfirmButton,
  Field,
  FieldGrid,
  KeyValues,
  OptionCard,
  Sheet,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { useSheets } from '../debts/sheets';
import { splitErrorKey, useRefreshSplit, useSplitGroups } from './data';
import { useMemberName } from './SplitPage';
import dstyles from '../debts/debts.module.css';
import styles from './split.module.css';
import { fixMessage, focusField } from '../lib/fieldErrors';
import { FieldNote } from '../lib/FieldNote';

const MODES: readonly SplitMode[] = ['equal', 'exact', 'percent', 'shares'];
const db = () => supabase!;

/** Hosts the Split sheets (§7.13). */
export function SplitSheets() {
  const { sheet, close } = useSheets();
  const { data: groups = [] } = useSplitGroups();
  if (!sheet) return null;
  if (sheet.kind === 'groupNew') return <GroupForm key="new" onClose={close} />;
  if (sheet.kind === 'pickGroup') return <PickGroup groups={groups} />;
  if (!('group' in sheet)) return null;
  const g = groups.find((x) => x.id === sheet.group);
  if (!g) return null;
  switch (sheet.kind) {
    case 'groupEdit':
      return <GroupForm key={g.id} g={g} onClose={close} />;
    case 'expAdd':
      return <ExpenseForm key="new" g={g} onClose={close} />;
    case 'expEdit': {
      const e = g.expenses.find((x) => x.id === sheet.id);
      return e ? <ExpenseForm key={e.id} g={g} e={e} onClose={close} /> : null;
    }
    case 'exp': {
      const e = g.expenses.find((x) => x.id === sheet.id);
      return e ? <ExpenseView g={g} e={e} onClose={close} /> : null;
    }
    case 'settle':
      return (
        <SettleForm key={sheet.id ?? 'new'} g={g} id={sheet.id} pre={sheet.pre} onClose={close} />
      );
    default:
      return null;
  }
}

function useRun() {
  const { t } = useI18n();
  const toast = useToast();
  const refresh = useRefreshSplit();
  return async (
    fn: () => Promise<unknown>,
    msg: Key = 'toast_saved',
    undo?: () => Promise<unknown>,
  ) => {
    try {
      await fn();
      await refresh();
      toast.show(t(msg), undo ? { onUndo: () => void undo().then(refresh) } : undefined);
      return true;
    } catch (e) {
      toast.show(t(splitErrorKey(e)));
      return false;
    }
  };
}

function PickGroup({ groups }: { groups: GroupRecord[] }) {
  const { t } = useI18n();
  const { open, close } = useSheets();
  return (
    <Sheet open onClose={close} title={t('pick_group')} closeLabel={t('close')}>
      <div className={dstyles.menu}>
        {groups
          .filter((g) => !g.locked)
          .map((g) => (
            <OptionCard
              key={g.id}
              pressed={false}
              title={g.name}
              description={`${g.members.length} ${t('people_n')}`}
              onClick={() => open({ kind: 'expAdd', group: g.id })}
            />
          ))}
        <OptionCard
          pressed={false}
          title={`+ ${t('new_group')}`}
          onClick={() => open({ kind: 'groupNew' })}
        />
      </div>
    </Sheet>
  );
}

function GroupForm({ g, onClose }: { g?: GroupRecord; onClose: () => void }) {
  const { t } = useI18n();
  const run = useRun();
  const nav = useNavigate();
  const dk = `sheet:group:${g?.id ?? 'new'}`;
  const [name, setName] = useDraft(`${dk}:name`, g?.name ?? '');
  const [members, setMembers] = useDraft<MemberDraft[]>(`${dk}:members`, () =>
    g
      ? g.members
          .filter((m) => m.id !== g.me)
          .map((m) => ({
            id: m.id,
            name: m.display_name,
            invite: m.invite_email ?? m.invite_phone ?? '',
          }))
      : [
          { name: '', invite: '' },
          { name: '', invite: '' },
        ],
  );
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const setM = (i: number, patch: Partial<MemberDraft>) => {
    setMembers((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));
    setBad(null);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = checkGroup(name, members);
    if (problem) {
      const badInvite = members.findIndex((m) => m.name.trim() && parseInvite(m.invite) === null);
      const b = !name.trim()
        ? { field: 'gname', msg: fixMessage(t, 'err_req', t('group_name')) }
        : problem === 'err_invite' && badInvite >= 0
          ? { field: `m${badInvite}inv`, msg: t('err_invite') }
          : { field: 'm0name', msg: t('fx_member') };
      setBad(b);
      focusField(formRef.current, b.field);
      return;
    }
    setBad(null);
    setBusy(true);
    let id = g?.id;
    const ok = await run(
      async () => {
        if (g) await updateGroup(db(), g, name, members);
        else id = await createGroup(db(), name, members);
      },
      g ? 'toast_saved' : 'ok_group_added',
    );
    setBusy(false);
    if (ok) {
      onClose();
      if (!g && id) nav(`/split/${id}`);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t(g ? 'edit_group' : 'new_group')} closeLabel={t('close')}>
      <form ref={formRef} onSubmit={submit} noValidate>
        <Field label={`${t('group_name')} *`} error={bad?.field === 'gname' ? bad.msg : undefined}>
          <input
            name="gname"
            type="text"
            maxLength={50}
            placeholder={t('group_ph')}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setBad(null);
            }}
          />
        </Field>
        <div className="small" style={{ fontWeight: 500, margin: '12px 0 6px' }}>
          {t('members')}
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <div className={styles.mrow}>
            <input type="text" disabled value={t('you')} aria-label={t('members')} />
          </div>
          {members.map((m, i) => {
            const cur = g?.members.find((x) => x.id === m.id);
            const used = !!(g && m.id && memberUsed(g, m.id));
            const joined = !!cur?.user_id;
            const nameBad = bad?.field === `m${i}name`;
            const invBad = bad?.field === `m${i}inv`;
            return (
              <div key={m.id ?? `n${i}`}>
                <div className={styles.mrow}>
                  <input
                    name={`m${i}name`}
                    type="text"
                    maxLength={30}
                    placeholder={t('member_ph')}
                    aria-label={`${t('members')} ${i + 2}`}
                    aria-invalid={nameBad || undefined}
                    aria-describedby={nameBad ? `gm-err-${i}` : undefined}
                    value={m.name}
                    disabled={joined}
                    onChange={(e) => setM(i, { name: e.target.value })}
                  />
                  <input
                    name={`m${i}inv`}
                    type="text"
                    maxLength={120}
                    placeholder={t('invite_ph')}
                    aria-label={`${t('invite_ph')} ${i + 2}`}
                    aria-invalid={invBad || undefined}
                    aria-describedby={invBad ? `gm-err-${i}` : undefined}
                    value={m.invite}
                    disabled={joined}
                    inputMode="email"
                    onChange={(e) => setM(i, { invite: e.target.value })}
                  />
                  {!used && cur?.role !== 'owner' ? (
                    <Button
                      type="button"
                      size="sm"
                      aria-label={t('del')}
                      onClick={() => setMembers((ms) => ms.filter((_, j) => j !== i))}
                    >
                      ×
                    </Button>
                  ) : (
                    <span />
                  )}
                </div>
                {(nameBad || invBad) && <FieldNote id={`gm-err-${i}`}>{bad!.msg}</FieldNote>}
              </div>
            );
          })}
        </div>
        <Button
          type="button"
          size="sm"
          style={{ marginTop: 8 }}
          onClick={() => setMembers((ms) => [...ms, { name: '', invite: '' }])}
        >
          + {t('add_member')}
        </Button>
        <ButtonRow>
          <Button variant="primary" type="submit" disabled={busy}>
            {t('save')}
          </Button>
          {g?.isOwner && (
            <ConfirmButton
              confirmLabel={t('del_group_sure')}
              onConfirm={() =>
                void run(() => deleteGroup(db(), g.id), 'toast_deleted').then((ok) => {
                  if (ok) {
                    onClose();
                    nav('/split');
                  }
                })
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

function ExpenseForm({
  g,
  e,
  onClose,
}: {
  g: GroupRecord;
  e?: ExpenseRecord;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const run = useRun();
  const name = useMemberName();
  const ids = g.members.map((m) => m.id);
  const dk = `sheet:exp:${g.id}:${e?.id ?? 'new'}`;
  const [title, setTitle] = useDraft(`${dk}:title`, e?.title ?? '');
  const [amount, setAmount] = useDraft(`${dk}:amount`, e ? String(e.amount) : '');
  const [paidBy, setPaidBy] = useDraft(`${dk}:paidBy`, e?.paid_by ?? g.me ?? ids[0]!);
  const [date, setDate] = useDraft(`${dk}:date`, e?.spent_on ?? toLocalISODate(startOfDay()));
  const [cat, setCat] = useDraft<SplitCategory>(`${dk}:cat`, e?.category ?? 'food');
  const [mode, setMode] = useDraft<SplitMode>(`${dk}:mode`, e?.mode ?? 'equal');
  const [on, setOn] = useDraft<Record<string, boolean>>(`${dk}:on`, () =>
    Object.fromEntries(ids.map((id) => [id, e ? (e.parts[id] ?? 0) > 0 : true])),
  );
  const [vals, setVals] = useDraft<Record<string, string>>(`${dk}:vals`, () =>
    Object.fromEntries(
      ids.map((id) => [id, e && e.mode !== 'equal' ? String(e.parts[id] ?? '') : '']),
    ),
  );
  const [badF, setBadF] = useState<{ field: 'title' | 'amount' | 'split'; msg: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const A = Number(amount) || 0;
  const parts = Object.fromEntries(
    ids.map((id) => [id, on[id] ? (mode === 'equal' ? 1 : Number(vals[id]) || 0) : 0]),
  );
  const shares = expenseShares({ amount: A, split: { mode, parts } }, ids);
  const sel = ids.filter((id) => parts[id]! > 0);
  const sum = sel.reduce((s, id) => s + parts[id]!, 0);
  let msg = '';
  let bad = false;
  if (mode === 'equal')
    msg = sel.length ? t('each_for', { x: formatMoney(A / sel.length), n: sel.length }) : '';
  else if (mode === 'exact') {
    const left = A - sum;
    bad = Math.abs(left) > 0.5;
    msg = bad
      ? left > 0
        ? `${formatMoney(left)} ${t('left_assign')}`
        : `${formatMoney(-left)} ${t('over_assign')}`
      : '✓';
  } else if (mode === 'percent') {
    bad = Math.abs(sum - 100) > 0.01;
    msg = `${sum}% / 100%`;
  } else msg = sel.length ? `${sum} ${t('sm_shares').toLowerCase()}` : '';

  // Switching mode pre-fills equal values.
  function switchMode(m: SplitMode) {
    setMode(m);
    const n = ids.filter((id) => on[id]).length || 1;
    const fill =
      m === 'percent'
        ? Math.round((100 / n) * 100) / 100
        : m === 'exact'
          ? Math.round((A / n) * 100) / 100
          : 1;
    setVals(Object.fromEntries(ids.map((id) => [id, on[id] && m !== 'equal' ? String(fill) : ''])));
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const b = !title.trim()
      ? { field: 'title' as const, msg: fixMessage(t, 'err_req', t('exp_title')) }
      : !(A > 0)
        ? { field: 'amount' as const, msg: fixMessage(t, 'err_amt', '', { example: 1200 }) }
        : bad || !validateSplit({ amount: A, split: { mode, parts } }, ids).ok
          ? { field: 'split' as const, msg: `${t('err_split')} ${msg}`.trim() }
          : null;
    setBadF(b);
    if (b) {
      if (b.field !== 'split') focusField(formRef.current, b.field);
      return;
    }
    setBusy(true);
    const ok = await run(() =>
      saveExpense(
        db(),
        g.id,
        ids,
        { title, amount: A, paidBy, date, category: cat, mode, parts },
        e?.id,
      ),
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={t(e ? 'edit_exp' : 'add_exp')} closeLabel={t('close')}>
      <p className="muted small" style={{ margin: '-8px 0 12px' }}>
        {g.name}
      </p>
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field
            label={`${t('exp_title')} *`}
            className={dstyles.wide}
            error={badF?.field === 'title' ? badF.msg : undefined}
          >
            <input
              name="title"
              type="text"
              maxLength={60}
              placeholder={t('exp_ph')}
              value={title}
              onChange={(x) => setTitle(x.target.value)}
            />
          </Field>
          <Field label={`${t('amount')} *`} error={badF?.field === 'amount' ? badF.msg : undefined}>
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
          <Field label={t('paid_by')}>
            <select value={paidBy} onChange={(x) => setPaidBy(x.target.value)}>
              {g.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {name(g, m.id)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('date')}>
            <input type="date" value={date} onChange={(x) => setDate(x.target.value)} />
          </Field>
          <Field label={t('gf_cat')}>
            <select value={cat} onChange={(x) => setCat(x.target.value as SplitCategory)}>
              {SPLIT_CATS.map((c) => (
                <option key={c} value={c}>
                  {t(`sc_${c}` as Key)}
                </option>
              ))}
            </select>
          </Field>
        </FieldGrid>
        <div className="small" style={{ fontWeight: 500, margin: '12px 0 6px' }}>
          {t('split_how')}
        </div>
        <div className={dstyles.chips} role="group" aria-label={t('split_how')}>
          {MODES.map((m) => (
            <Chip key={m} pressed={mode === m} onClick={() => switchMode(m)}>
              {t(`sm_${m}`)}
            </Chip>
          ))}
        </div>
        <div style={{ display: 'grid', gap: 6 }}>
          {g.members.map((m) => (
            <div key={m.id} className={styles.sprow}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
                <input
                  type="checkbox"
                  checked={!!on[m.id]}
                  onChange={(x) => setOn((o) => ({ ...o, [m.id]: x.target.checked }))}
                />
                {name(g, m.id)}
              </label>
              {mode !== 'equal' ? (
                <input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  placeholder={mode === 'percent' ? '%' : mode === 'shares' ? '×' : '₹'}
                  aria-label={`${name(g, m.id)} ${t(`sm_${mode}`)}`}
                  value={vals[m.id] ?? ''}
                  onChange={(x) => setVals((v) => ({ ...v, [m.id]: x.target.value }))}
                />
              ) : (
                <span />
              )}
              <span className="num muted small">
                {shares[m.id] ? formatMoney(shares[m.id]!) : ''}
              </span>
            </div>
          ))}
        </div>
        <p
          className="small"
          style={{ margin: '8px 0 0', color: bad ? 'var(--red)' : 'var(--mute)' }}
          aria-live="polite"
        >
          {msg}
        </p>
        {badF?.field === 'split' && <FieldNote id="exp-split-err">{badF.msg}</FieldNote>}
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

function ExpenseView({ g, e, onClose }: { g: GroupRecord; e: ExpenseRecord; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { open } = useSheets();
  const run = useRun();
  const name = useMemberName();
  const sh = expenseShares(
    { amount: Number(e.amount), split: { mode: e.mode, parts: e.parts } },
    g.members.map((m) => m.id),
  );
  return (
    <Sheet open onClose={onClose} title={e.title} closeLabel={t('close')}>
      <p className="muted" style={{ margin: '-6px 0 10px' }}>
        {formatDate(new Date(e.spent_on + 'T00:00'), lang)} · {t(`sc_${e.category}` as Key)} ·{' '}
        {t(`sm_${e.mode}`)}
      </p>
      <div style={{ fontFamily: 'var(--disp)', fontSize: 34, fontWeight: 600 }} className="num">
        {formatMoney(Number(e.amount))}
      </div>
      <div className="small muted">
        {name(g, e.paid_by)} {t('paid_l')}
      </div>
      <div style={{ marginTop: 12 }}>
        <KeyValues
          items={Object.keys(sh).map(
            (id) => [name(g, id), <span className="num">{formatMoney(sh[id]!)}</span>] as const,
          )}
        />
      </div>
      <ButtonRow>
        <Button onClick={() => open({ kind: 'expEdit', group: g.id, id: e.id })}>
          {t('edit')}
        </Button>
        <ConfirmButton
          confirmLabel={t('del_sure')}
          onConfirm={() =>
            void run(
              () => deleteExpense(db(), e.id),
              'toast_deleted',
              () => restoreExpense(db(), e),
            ).then(onClose)
          }
        >
          {t('del')}
        </ConfirmButton>
      </ButtonRow>
    </Sheet>
  );
}

function SettleForm({
  g,
  id,
  pre,
  onClose,
}: {
  g: GroupRecord;
  id?: string;
  pre?: { from: string; to: string; amount: number };
  onClose: () => void;
}) {
  const { t } = useI18n();
  const run = useRun();
  const name = useMemberName();
  const s = id ? g.settlements.find((x) => x.id === id) : undefined;
  const other = g.members.find((m) => m.id !== g.me)?.id ?? '';
  const dk = `sheet:settle:${g.id}:${id ?? 'new'}`;
  const [from, setFrom] = useDraft(`${dk}:from`, s?.from_member ?? pre?.from ?? g.me ?? '');
  const [to, setTo] = useDraft(`${dk}:to`, s?.to_member ?? pre?.to ?? other);
  const [amount, setAmount] = useDraft(
    `${dk}:amount`,
    s ? String(s.amount) : pre ? String(pre.amount) : '',
  );
  const [date, setDate] = useDraft(`${dk}:date`, s?.paid_on ?? toLocalISODate(startOfDay()));
  const [bad, setBad] = useState<{ field: 'amount' | 'to'; msg: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const opts = g.members.map((m) => (
    <option key={m.id} value={m.id}>
      {name(g, m.id)}
    </option>
  ));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = Number(amount) || 0;
    const b =
      from === to
        ? { field: 'to' as const, msg: t('fx_settle_to') }
        : !(a > 0)
          ? { field: 'amount' as const, msg: fixMessage(t, 'err_amt', '', { example: 500 }) }
          : null;
    setBad(b);
    if (b) return focusField(formRef.current, b.field);
    if (await run(() => saveSettlement(db(), g.id, { from, to, amount: a, date }, id))) onClose();
  }
  return (
    <Sheet open onClose={onClose} title={t('settle_up')} closeLabel={t('close')}>
      <form ref={formRef} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={t('who_paid')}>
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              {opts}
            </select>
          </Field>
          <Field label={t('to_whom')} error={bad?.field === 'to' ? bad.msg : undefined}>
            <select name="to" value={to} onChange={(e) => setTo(e.target.value)}>
              {opts}
            </select>
          </Field>
          <Field label={`${t('amount')} *`} error={bad?.field === 'amount' ? bad.msg : undefined}>
            <input
              name="amount"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={t('date')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </FieldGrid>
        <ButtonRow>
          <Button variant="primary" type="submit">
            {t('save')}
          </Button>
          {s && (
            <ConfirmButton
              confirmLabel={t('del_sure')}
              onConfirm={() =>
                void run(
                  () => deleteSettlement(db(), s.id),
                  'toast_deleted',
                  () => restoreSettlement(db(), s),
                ).then(onClose)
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
