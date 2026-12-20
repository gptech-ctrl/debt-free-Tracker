import { useRef, useState, type FormEvent } from 'react';
import { fundCategory, startOfDay, toLocalISODate, type Fund } from '@dft/core';
import type { TabRecord } from '@dft/api';
import { Button, ButtonRow, ChipGroup, Field, FieldGrid, Sheet, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { focusField } from '../lib/fieldErrors';
import { useTabActions } from './tabsData';

const MODES = ['upi', 'cash', 'bank', 'card'] as const;
type Mode = (typeof MODES)[number];

/** Open a shop tab (with an optional first purchase), or edit one's details. */
export function TabSheet({
  tab,
  funds,
  onClose,
  onOpened,
}: {
  tab?: TabRecord;
  funds: readonly Fund[];
  onClose: () => void;
  onOpened?: (id: string) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const acts = useTabActions();
  const today = toLocalISODate(startOfDay());
  const [shop, setShop] = useState(tab?.shop ?? '');
  const [purpose, setPurpose] = useState(tab?.purpose ?? '');
  const [clearBy, setClearBy] = useState(tab?.clearBy ?? '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  // 'needs' | 'wants' | 'fund:<id>'
  const [under, setUnder] = useState<string>('needs');
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amt = amount.trim() ? Number(amount) : 0;
    const b = !shop.trim()
      ? { field: 'shop', msg: t('tab_err_shop') }
      : !tab && (amt < 0 || amt > 1e9 || Number.isNaN(amt))
        ? { field: 'amount', msg: t('sp_amt_err') }
        : null;
    setBad(b);
    if (b) return focusField(form.current, b.field);
    if (busy) return;
    setBusy(true);
    const draft = { shop, purpose, clearBy: clearBy || null };
    if (tab) {
      const ok = await acts.edit(tab.id, draft);
      setBusy(false);
      if (ok !== false) onClose();
      return;
    }
    const fund = under.startsWith('fund:') ? funds.find((f) => `fund:${f.id}` === under) : null;
    const id = await acts.open(
      draft,
      amt > 0
        ? {
            amount: amt,
            jar: fund ? fund.jar : (under as 'needs' | 'wants'),
            category: fund ? fundCategory(fund.id) : 'other',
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
          {!tab && (
            <>
              <Field label={t('tab_first')} error={bad?.field === 'amount' ? bad.msg : undefined}>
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
              <Field label={t('tab_first_date')}>
                <input
                  type="date"
                  max={today}
                  value={date}
                  onChange={(x) => setDate(x.target.value || today)}
                />
              </Field>
            </>
          )}
        </FieldGrid>
        {!tab && (
          <div style={{ marginTop: 12 }}>
            <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
              {t('tab_count_under')}
            </div>
            <ChipGroup
              label={t('tab_count_under')}
              value={under}
              onChange={setUnder}
              options={[
                { value: 'needs', label: t('jar_needs') },
                { value: 'wants', label: t('jar_wants') },
                ...funds.map((f) => ({ value: `fund:${f.id}`, label: f.name })),
              ]}
            />
            <p className="small muted">{t('tab_count_note')}</p>
          </div>
        )}
        <ButtonRow>
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {t(tab ? 'save' : 'tab_open_go')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}

/** Pay the shop: part or full, with what is still owed after it. */
export function PayTabSheet({ tab, onClose }: { tab: TabRecord; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const acts = useTabActions();
  const today = toLocalISODate(startOfDay());
  const due = Math.max(0, tab.summary.due);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<Mode | ''>('upi');
  const [note, setNote] = useState('');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const amt = Number(amount);
  const after = Math.round((tab.summary.due - (amt > 0 ? amt : 0)) * 100) / 100;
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
    const ok = await acts.pay({ tabId: tab.id, amount: amt, date, mode: mode || null, note });
    setBusy(false);
    if (ok === false) return;
    toast.show(t('tab_paid_ok', { x: formatMoney(amt), shop: tab.shop }));
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('tab_pay_t', { shop: tab.shop })}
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
        <ButtonRow>
          <Button type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {t('tab_save_pay')}
          </Button>
        </ButtonRow>
      </form>
    </Sheet>
  );
}
