import { AccountSelect } from '../accounts/AccountSelect';
import { useAccountPick } from '../accounts/data';
import { useRef, useState, type FormEvent } from 'react';
import type { BillEvery, BillKind } from '@dft/core';
import type { ProjectRecord } from '@dft/api';
import { ChipGroup, Field, FieldGrid, FormActions, Sheet } from '@dft/ui';
import { useYou } from '../business/hooks';
import { useI18n } from '../lib/i18n';
import { fixMessage, focusField } from '../lib/fieldErrors';
import { OtherNote } from '../lib/OtherNote';
import { useEvents } from '../spend/eventsData';
import { useTabs } from '../spend/tabsData';
import { EVERY, useBillActions, type Bill } from './data';

const KINDS: readonly BillKind[] = [
  'rent',
  'electricity',
  'water',
  'gas',
  'internet',
  'phone',
  'other',
];

const okAmount = (s: string) => Number(s) > 0 && Number(s) <= 1e9;

/** Add rent or a utility bill, or edit (and delete) `bill`; of `project`, or my own. */
export function BillSheet({
  bill,
  project,
  onClose,
}: {
  bill?: Bill;
  project?: ProjectRecord;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const acts = useBillActions(project);
  const [start] = useState(() => (bill ? acts.startOf(bill.id, bill.updated_at) : null));
  const [kind, setKind] = useState<BillKind>(bill?.kind ?? 'rent');
  const [name, setName] = useState(bill?.name ?? '');
  const [details, setDetails] = useState(bill?.details ?? '');
  const [amount, setAmount] = useState(bill ? String(bill.amount) : '');
  const [every, setEvery] = useState<BillEvery>(bill?.every_months ?? 1);
  const [date, setDate] = useState(bill?.start_date ?? '');
  // "event:<id>", "tab:<id>" or none. A closed one stays listed while this bill names it.
  const [link, setLink] = useState(
    bill?.event_id ? `event:${bill.event_id}` : bill?.tab_id ? `tab:${bill.tab_id}` : '',
  );
  const events = useEvents().events.filter((e) => !e.closed || e.id === bill?.event_id);
  const tabs = (useTabs().data ?? []).filter((x) => !x.closed || x.id === bill?.tab_id);
  const linkedId = (kind: string) =>
    link.startsWith(`${kind}:`) ? link.slice(kind.length + 1) : null;
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const error = (field: string) => (bad?.field === field ? bad.msg : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const b = !name.trim()
      ? { field: 'name', msg: fixMessage(t, 'err_req', t('f_name')) }
      : !okAmount(amount)
        ? { field: 'amount', msg: t('fx_amt', { x: 8000 }) }
        : !date
          ? { field: 'date', msg: fixMessage(t, 'err_req', t('rb_first')) }
          : kind === 'other' && !details.trim()
            ? { field: 'note', msg: t('oth_err') }
            : null;
    setBad(b);
    if (b) return focusField(form.current, b.field);
    setBusy(true);
    const ok = await acts.save(
      bill,
      {
        kind,
        name: name.trim(),
        details: details.trim() || null,
        amount: Number(amount),
        every_months: every,
        start_date: date,
        // Sent only when there is a link to set or clear.
        ...(link || bill?.event_id || bill?.tab_id
          ? { event_id: linkedId('event'), tab_id: linkedId('tab') }
          : {}),
      },
      start,
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={t(bill ? 'rb_edit' : 'rb_add')} closeLabel={t('close')}>
      <form ref={form} onSubmit={submit} noValidate>
        <ChipGroup
          label={t('evn_kind')}
          value={kind}
          onChange={setKind}
          options={KINDS.map((k) => ({ value: k, label: t(`rb_k_${k}`) }))}
        />
        <FieldGrid>
          <Field label={`${t('f_name')} *`} error={error('name')}>
            <input
              name="name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={`${t('bz_amount')} *`} error={error('amount')}>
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
          <Field label={t('freq_l')}>
            <select value={every} onChange={(e) => setEvery(Number(e.target.value) as BillEvery)}>
              {Object.entries(EVERY).map(([n, k]) => (
                <option key={n} value={n}>
                  {t(k)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('rb_first')} *`} hint={bill && t('rb_first_h')} error={error('date')}>
            <input name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {kind === 'other' ? (
            <OtherNote
              value={details}
              onChange={setDetails}
              error={error('note')}
              maxLength={120}
            />
          ) : (
            <Field label={t('rb_details')}>
              <input maxLength={120} value={details} onChange={(e) => setDetails(e.target.value)} />
            </Field>
          )}
          {!project && (
            <Field label={t('rb_link')}>
              <select value={link} onChange={(e) => setLink(e.target.value)}>
                <option value="">{t('sp_event_none')}</option>
                {events.length > 0 && (
                  <optgroup label={t('rb_link_events')}>
                    {events.map((e) => (
                      <option key={e.id} value={`event:${e.id}`}>
                        {e.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {tabs.length > 0 && (
                  <optgroup label={t('rb_link_tabs')}>
                    {tabs.map((x) => (
                      <option key={x.id} value={`tab:${x.id}`}>
                        {x.shop}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </Field>
          )}
        </FieldGrid>
        <FormActions
          primary={t(bill ? 'save_changes' : 'save')}
          busy={busy}
          onDelete={bill && (() => void acts.remove(bill).then((ok) => ok && onClose()))}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}

/** Mark a bill as paid: this time's amount and, in a project, who paid it. */
export function PayBillSheet({
  bill: live,
  project,
  onClose,
}: {
  bill: Bill;
  project?: ProjectRecord;
  onClose: () => void;
}) {
  const { t } = useI18n();
  // As it was when the sheet opened: paid from another phone meanwhile, it is refused, not paid twice.
  const [bill] = useState(live);
  const you = useYou();
  const acts = useBillActions(project);
  const [amount, setAmount] = useState(String(bill.amount));
  const [by, setBy] = useState(project?.me ?? project?.partners[0]!.id ?? '');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const account = useAccountPick(!!project, project?.id ?? null);
  // A partner's payment, or one put on a shop tab, doesn't come out of my account.
  const mine = project ? by === project.me : !bill.tab_id;
  const form = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBad(!okAmount(amount));
    if (!okAmount(amount)) return focusField(form.current, 'amount');
    setBusy(true);
    const ok = await acts.pay(bill, Number(amount), by);
    if (ok)
      await (project
        ? account.save('bpt_expense_payments', ok.payId, bill.name, mine)
        : account.save('expenses', ok.entry, bill.name, mine));
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('bl_pay_t', { name: bill.name })}
      closeLabel={t('close')}
    >
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('bz_amount')} *`} error={bad && t('fx_amt', { x: 8000 })}>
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
          {project && (
            <Field label={t('bz_paid_by')}>
              <select value={by} onChange={(e) => setBy(e.target.value)}>
                {project.partners.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === project.me ? you(m.display_name) : m.display_name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {mine && <AccountSelect pick={account} label={t('ac_paid_from')} />}
        </FieldGrid>
        <FormActions primary={t('mark_paid')} busy={busy} />
      </form>
    </Sheet>
  );
}
