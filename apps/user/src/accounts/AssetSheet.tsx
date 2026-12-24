import { useRef, useState, type FormEvent } from 'react';
import { ASSET_CATEGORIES, startOfDay, toLocalISODate } from '@dft/core';
import type { Asset } from '@dft/api';
import { ButtonRow, ConfirmButton, Field, FieldGrid, FormActions, Sheet } from '@dft/ui';
import { focusField } from '../lib/fieldErrors';
import { useI18n } from '../lib/i18n';
import { useAccountActions } from './data';

const amount = (s: string) => (s.trim() === '' ? 0 : Number(s));

export function AssetSheet({ asset, onClose }: { asset?: Asset; onClose: () => void }) {
  const { t } = useI18n();
  const acts = useAccountActions();
  const today = toLocalISODate(startOfDay());
  const [name, setName] = useState(asset?.name ?? '');
  const [category, setCategory] = useState(asset?.category ?? 'mutual_funds');
  const [invested, setInvested] = useState(asset ? String(asset.invested) : '');
  const [value, setValue] = useState(asset ? String(asset.current_value) : '');
  const [date, setDate] = useState(asset?.updated_on ?? today);
  const [bad, setBad] = useState<'name' | 'value' | null>(null);
  const form = useRef<HTMLFormElement>(null);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const [put, now] = [amount(invested), amount(value)];
    const wrong = !name.trim() ? 'name' : !(put >= 0 && now >= 0) ? 'value' : null;
    setBad(wrong);
    if (wrong) return focusField(form.current, wrong);
    const draft = {
      name: name.trim(),
      category,
      invested: put,
      current_value: now,
      updated_on: date || today,
    };
    if (await acts.saveAsset(asset, draft)) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={asset ? asset.name : t('nw_add')} closeLabel={t('close')}>
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('nw_name')} *`} error={bad === 'name' && t('ac_err_name')}>
            <input
              name="name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t('nw_category')}>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
            >
              {ASSET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`nw_c_${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('nw_invested')}>
            <input
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={invested}
              onChange={(e) => setInvested(e.target.value)}
            />
          </Field>
          <Field label={t('nw_current')} error={bad === 'value' && t('fx_amt', { x: 5000 })}>
            <input
              name="value"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <Field label={t('nw_updated')}>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </FieldGrid>
        <FormActions primary={t('save')} />
      </form>
      {asset && (
        <ButtonRow>
          <ConfirmButton
            confirmLabel={t('del_sure')}
            onConfirm={() => void acts.removeAsset(asset).then((ok) => ok && onClose())}
          >
            {t('del')}
          </ConfirmButton>
        </ButtonRow>
      )}
    </Sheet>
  );
}
