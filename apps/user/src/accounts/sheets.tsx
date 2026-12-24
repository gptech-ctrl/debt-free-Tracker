import { useRef, useState, type FormEvent } from 'react';
import {
  startOfDay,
  toLocalISODate,
  BUSINESS_KINDS,
  PERSONAL_KINDS,
  isBusinessKind,
} from '@dft/core';
import type { Account, AccountDraft } from '@dft/api';
import {
  Button,
  ButtonRow,
  Chip,
  ConfirmButton,
  Field,
  FieldGrid,
  FormActions,
  Sheet,
  Switch,
} from '@dft/ui';
import { useBizActions, useProjects } from '../business/data';
import { useDebtActions } from '../debts/data';
import { useI18n } from '../lib/i18n';
import { focusField } from '../lib/fieldErrors';
import { formatMoney } from '../lib/money';
import { cardLabel } from '../spend/paidFrom';
import { useSync } from '../sync/SyncProvider';
import { useAccountActions, useAccounts, useOwedCards } from './data';

const today = () => toLocalISODate(startOfDay());
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export function AccountSheet({ account, onClose }: { account?: Account; onClose: () => void }) {
  const { t } = useI18n();
  const { balance } = useAccounts();
  const acts = useAccountActions();
  const { data: projects = [] } = useProjects();
  const [name, setName] = useState(account?.name ?? '');
  const [kind, setKind] = useState(account?.kind ?? 'savings');
  const [project, setProject] = useState(account?.project_id ?? '');
  const [opening, setOpening] = useState(account ? String(account.opening) : '');
  const [date, setDate] = useState(account?.opened_on ?? today());
  const [isDefault, setDefault] = useState(account?.is_default ?? false);
  const [closed, setClosed] = useState(account?.closed ?? false);
  const [adjust, setAdjust] = useState('');
  // A change still waiting to sync isn't in the balance yet, so a correction would count it twice.
  const sync = useSync();
  const waiting = sync.waiting + sync.problems.length > 0;
  const [bad, setBad] = useState<'name' | 'opening' | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const business = isBusinessKind(kind);
  const now = account ? (balance[account.id] ?? 0) : 0;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const O = opening.trim() === '' ? 0 : Number(opening);
    const wrong = !name.trim() ? 'name' : !Number.isFinite(O) ? 'opening' : null;
    setBad(wrong);
    if (wrong) return focusField(form.current, wrong);
    const draft: AccountDraft = {
      name: name.trim(),
      kind,
      project_id: business && project ? project : null,
      opening: O,
      opened_on: date || today(),
      is_default: isDefault,
      closed,
    };
    if (await acts.save(account, draft)) onClose();
  }

  /** The difference from the bank's figure, kept as a correction: not income, not an expense. */
  async function fix() {
    const to = num(adjust);
    const d = Math.round((to - now) * 100) / 100;
    if (!account || !Number.isFinite(to) || !d) return;
    const ok = await acts.move(
      {
        from_id: d < 0 ? account.id : null,
        to_id: d > 0 ? account.id : null,
        amount: Math.abs(d),
        moved_on: today(),
        kind: 'adjust',
        note: null,
      },
      t('ac_adjust'),
    );
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={account ? account.name : t('ac_add')}
      closeLabel={t('close')}
    >
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('ac_name')} *`} error={bad === 'name' && t('ac_err_name')}>
            <input
              name="name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t('ac_type')}>
            <select value={kind} onChange={(e) => setKind(e.target.value as Account['kind'])}>
              {[PERSONAL_KINDS, BUSINESS_KINDS].map((group, i) => (
                <optgroup key={i} label={t(i ? 'ac_business' : 'ac_personal')}>
                  {group.map((k) => (
                    <option key={k} value={k}>
                      {t(`ac_k_${k}`)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          {business && (
            <Field label={t('ac_project')}>
              <select value={project} onChange={(e) => setProject(e.target.value)}>
                <option value="">{t('ac_no_project')}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.row.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={t('ac_opening')} error={bad === 'opening' && t('fx_amt', { x: 5000 })}>
            <input
              name="opening"
              type="number"
              step="any"
              inputMode="decimal"
              value={opening}
              onChange={(e) => setOpening(e.target.value)}
            />
          </Field>
          <Field label={t('ac_opened')} hint={t('ac_opened_help')}>
            <input
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </FieldGrid>
        <Switch checked={isDefault} onChange={setDefault} label={t('ac_default')} />
        {account && <Switch checked={closed} onChange={setClosed} label={t('ac_closed')} />}
        <FormActions primary={t('save')} />
      </form>
      {account && (
        <>
          <FieldGrid>
            <Field
              label={t('ac_actual')}
              hint={waiting ? t('ac_adjust_wait') : t('ac_adjust_help', { x: formatMoney(now) })}
            >
              <input
                type="number"
                step="any"
                inputMode="decimal"
                value={adjust}
                onChange={(e) => setAdjust(e.target.value)}
              />
            </Field>
          </FieldGrid>
          <ButtonRow>
            <Button disabled={waiting} onClick={() => void fix()}>
              {t('ac_adjust')}
            </Button>
            <ConfirmButton
              confirmLabel={t('del_sure')}
              onConfirm={() => void acts.remove(account).then((ok) => ok && onClose())}
            >
              {t('del')}
            </ConfirmButton>
          </ButtonRow>
        </>
      )}
    </Sheet>
  );
}

export function TransferSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { open } = useAccounts();
  const acts = useAccountActions();
  const debts = useDebtActions();
  const biz = useBizActions();
  const cards = useOwedCards();
  const { data: projects = [] } = useProjects();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [partner, setPartner] = useState(false);
  const [bad, setBad] = useState<'amount' | 'to' | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const src = open.find((a) => a.id === (from || open[0]?.id));
  const card = cards.find((c) => `card:${c.id}` === to);
  const dest = open.find((a) => a.id === to && a.id !== src?.id);
  // Between a project's money and my own: the partner ledger can note it.
  const biz_ = [src, dest].find((a) => a && isBusinessKind(a.kind) && a.project_id);
  const other = biz_ === src ? dest : src;
  const project =
    biz_ && other && !isBusinessKind(other.kind)
      ? projects.find((p) => p.id === biz_.project_id && p.me && !p.closed)
      : undefined;
  const kind = biz_ === src ? ('drawing' as const) : ('capital' as const);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    const wrong = !dest && !card ? 'to' : !(A > 0) || (card && A > card.balance) ? 'amount' : null;
    setBad(wrong);
    if (!src || wrong) return focusField(form.current, wrong ?? 'to');
    setBusy(true);
    const title = `${src.name} → ${dest?.name ?? cardLabel(card!)}`;
    let ok: boolean;
    if (card) {
      // A card is a debt: paying it is a card payment from this account.
      const id = await debts.pay(card, A, date);
      ok = !!id && (await acts.link('debt_payments', id, src.id, title));
    } else {
      ok = await acts.move(
        {
          from_id: src.id,
          to_id: dest!.id,
          amount: A,
          moved_on: date,
          kind: 'transfer',
          note: note.trim() || null,
        },
        title,
      );
      if (ok && partner && project)
        ok = await biz.saveCapital(
          project,
          undefined,
          { partnerId: project.me!, kind, amount: A, date, mode: null, note: title.slice(0, 120) },
          null,
        );
    }
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={t('ac_transfer')} closeLabel={t('close')}>
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={t('ac_from')}>
            <select value={src?.id ?? ''} onChange={(e) => setFrom(e.target.value)}>
              {open.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('ac_to')} *`} error={bad === 'to' && t('ac_err_to')}>
            <select name="to" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">{t('ac_pick')}</option>
              {open
                .filter((a) => a.id !== src?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              {cards.map((c) => (
                <option key={c.id} value={`card:${c.id}`}>
                  {cardLabel(c)} ({formatMoney(c.balance)})
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('bz_amount')} *`} error={bad === 'amount' && t('fx_amt', { x: 2000 })}>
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
          <Field label={t('sp_date')}>
            <input
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value || today())}
            />
          </Field>
          {!card && (
            <Field label={t('sp_note')}>
              <input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          )}
        </FieldGrid>
        {project && (
          <Chip pressed={partner} onClick={() => setPartner(!partner)}>
            {t(`ac_record_${kind}`)}
          </Chip>
        )}
        <FormActions primary={t('ac_transfer')} busy={busy} />
      </form>
    </Sheet>
  );
}

export function MoneyInSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { open, defaultFor } = useAccounts();
  const acts = useAccountActions();
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState('');
  const [salary, setSalary] = useState(false);
  const [date, setDate] = useState(today());
  const [into, setInto] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const account = into ?? defaultFor(false)?.id ?? '';

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const A = num(amount);
    setBad(!(A > 0));
    if (!(A > 0)) return focusField(form.current, 'amount');
    const ok = await acts.moneyIn(
      {
        amount: A,
        source: source.trim() || t(salary ? 'ac_salary' : 'ac_money_in'),
        received_on: date,
        salary,
      },
      account || null,
    );
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={t('ac_money_in')} closeLabel={t('close')}>
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('bz_amount')} *`} error={bad && t('fx_amt', { x: 5000 })}>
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
          <Field label={t('ac_source')}>
            <input maxLength={80} value={source} onChange={(e) => setSource(e.target.value)} />
          </Field>
          <Field label={t('ac_received_in')}>
            <select value={account} onChange={(e) => setInto(e.target.value)}>
              <option value="">{t('ac_none')}</option>
              {open.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('sp_date')}>
            <input
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value || today())}
            />
          </Field>
        </FieldGrid>
        <Switch checked={salary} onChange={setSalary} label={t('ac_is_salary')} />
        <FormActions primary={t('save')} />
      </form>
    </Sheet>
  );
}
