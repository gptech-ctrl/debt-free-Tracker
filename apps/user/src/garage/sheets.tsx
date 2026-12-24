import { ScanButton } from '../scan/ScanButton';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  COVERS,
  FUELS,
  STAGES,
  VEHICLE_TYPES,
  startOfDay,
  toLocalISODate,
  type RenewalType,
  readRc,
  readPucc,
} from '@dft/core';
import type { Renewal, Vehicle } from '@dft/api';
import { ButtonRow, ConfirmButton, Field, FieldGrid, FormActions, Sheet } from '@dft/ui';
import { focusField } from '../lib/fieldErrors';
import { useI18n } from '../lib/i18n';
import { useGarageActions } from './data';

/** Text fields of a form, keyed by name; empty text is stored as nothing. */
function useFields<K extends string>(start: Record<K, string>) {
  const [v, set] = useState(start);
  return {
    v,
    /** Scanned values go only into fields still empty. */
    fill: (found: Partial<Record<K, string>>) => {
      set((x) => {
        const next = { ...x };
        for (const k in found) if (!next[k]) next[k] = found[k]!;
        return next;
      });
      return Object.keys(found).length > 0;
    },
    bind: (k: K) => ({
      name: k,
      value: v[k],
      onChange: (e: { target: { value: string } }) => set((x) => ({ ...x, [k]: e.target.value })),
    }),
  };
}
const text = (s: string) => s.trim() || null;
const num = (s: string) => (s.trim() === '' ? null : Number(s));

function Options<T extends string>({
  list,
  label,
}: {
  list: readonly T[];
  label: (x: T) => ReactNode;
}) {
  return (
    <>
      {list.map((x) => (
        <option key={x} value={x}>
          {label(x)}
        </option>
      ))}
    </>
  );
}

function Delete({ onConfirm }: { onConfirm: () => void }) {
  const { t } = useI18n();
  return (
    <ButtonRow>
      <ConfirmButton confirmLabel={t('del_sure')} onConfirm={onConfirm}>
        {t('del')}
      </ConfirmButton>
    </ButtonRow>
  );
}

export function VehicleSheet({
  vehicle,
  onClose,
  onRemoved,
}: {
  vehicle?: Vehicle;
  onClose: () => void;
  onRemoved?: () => void;
}) {
  const { t } = useI18n();
  const acts = useGarageActions();
  const s = (x: unknown) => (x == null ? '' : String(x));
  const { v, bind, fill } = useFields({
    type: vehicle?.type ?? 'two_wheeler',
    nickname: s(vehicle?.nickname),
    maker: s(vehicle?.maker),
    model: s(vehicle?.model),
    variant: s(vehicle?.variant),
    year: s(vehicle?.year),
    fuel: s(vehicle?.fuel),
    reg_no: s(vehicle?.reg_no),
    stage: s(vehicle?.stage),
    engine_no: s(vehicle?.engine_no),
    chassis_no: s(vehicle?.chassis_no),
    resale: s(vehicle?.resale),
  });
  const [bad, setBad] = useState<'nickname' | 'year' | 'resale' | null>(null);
  const form = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const year = num(v.year);
    const resale = num(v.resale);
    const wrong = !v.nickname.trim()
      ? 'nickname'
      : year != null && !(Number.isInteger(year) && year >= 1950 && year <= 2100)
        ? 'year'
        : resale != null && !(resale >= 0)
          ? 'resale'
          : null;
    setBad(wrong);
    if (wrong) return focusField(form.current, wrong);
    const ok = await acts.saveVehicle(vehicle, {
      type: v.type as Vehicle['type'],
      nickname: v.nickname.trim(),
      maker: text(v.maker),
      model: text(v.model),
      variant: text(v.variant),
      year,
      fuel: (v.fuel || null) as Vehicle['fuel'],
      reg_no: text(v.reg_no),
      stage: (v.stage || null) as Vehicle['stage'],
      engine_no: text(v.engine_no),
      chassis_no: text(v.chassis_no),
      resale,
    });
    if (ok) onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={vehicle ? vehicle.nickname : t('gr_add')}
      closeLabel={t('close')}
    >
      {!vehicle && (
        <ScanButton
          onText={(x) => {
            const r = readRc(x);
            return fill({
              ...(r.regNo && { reg_no: r.regNo }),
              ...(r.maker && { maker: r.maker }),
              ...(r.model && { model: r.model, nickname: r.model }),
            });
          }}
        />
      )}
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('gr_nickname')} *`} error={bad === 'nickname' && t('ac_err_name')}>
            <input maxLength={40} {...bind('nickname')} />
          </Field>
          <Field label={t('ac_type')}>
            <select {...bind('type')}>
              <Options list={VEHICLE_TYPES} label={(x) => t(`gr_v_${x}`)} />
            </select>
          </Field>
          <Field label={t('gr_maker')}>
            <input maxLength={40} {...bind('maker')} />
          </Field>
          <Field label={t('gr_model')}>
            <input maxLength={40} {...bind('model')} />
          </Field>
          <Field label={t('gr_variant')}>
            <input maxLength={40} {...bind('variant')} />
          </Field>
          <Field label={t('gr_year')} error={bad === 'year' && t('fx_amt', { x: 2022 })}>
            <input type="number" inputMode="numeric" {...bind('year')} />
          </Field>
          <Field label={t('gr_fuel')}>
            <select {...bind('fuel')}>
              <option value="">{t('ac_pick')}</option>
              <Options list={FUELS} label={(x) => t(`gr_f_${x}`)} />
            </select>
          </Field>
          <Field label={t('gr_reg')}>
            <input maxLength={20} autoCapitalize="characters" {...bind('reg_no')} />
          </Field>
          <Field label={t('gr_stage')}>
            <select {...bind('stage')}>
              <option value="">{t('ac_pick')}</option>
              <Options list={STAGES} label={(x) => t(`gr_s_${x}`)} />
            </select>
          </Field>
          <Field label={t('gr_engine')}>
            <input maxLength={40} {...bind('engine_no')} />
          </Field>
          <Field label={t('gr_chassis')}>
            <input maxLength={40} {...bind('chassis_no')} />
          </Field>
          <Field label={t('gr_resale')} error={bad === 'resale' && t('fx_amt', { x: 60000 })}>
            <input type="number" min="0" inputMode="decimal" {...bind('resale')} />
          </Field>
        </FieldGrid>
        <FormActions primary={t('save')} />
      </form>
      {vehicle && (
        <Delete
          onConfirm={() =>
            void acts.removeVehicle(vehicle).then((ok) => {
              if (!ok) return;
              onClose();
              onRemoved?.();
            })
          }
        />
      )}
    </Sheet>
  );
}

export function RenewalSheet({
  renewal,
  vehicleId,
  types,
  onClose,
}: {
  renewal?: Renewal;
  vehicleId: string | null;
  types: readonly RenewalType[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const acts = useGarageActions();
  const s = (x: unknown) => (x == null ? '' : String(x));
  const { v, bind, fill } = useFields({
    type: renewal?.type ?? types[0]!,
    name: s(renewal?.name),
    provider: s(renewal?.provider),
    ref_no: s(renewal?.ref_no),
    cover: s(renewal?.cover),
    tested_on: s(renewal?.tested_on),
    expires_on: s(renewal?.expires_on),
    amount: s(renewal?.amount),
  });
  const [bad, setBad] = useState<'expires_on' | 'amount' | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const title = t(`gr_t_${v.type as RenewalType}`);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amount = num(v.amount);
    const wrong = !v.expires_on ? 'expires_on' : amount != null && !(amount >= 0) ? 'amount' : null;
    setBad(wrong);
    if (wrong) return focusField(form.current, wrong);
    const ok = await acts.saveRenewal(
      renewal,
      {
        vehicle_id: renewal?.vehicle_id ?? vehicleId,
        type: v.type as RenewalType,
        name: text(v.name),
        provider: text(v.provider),
        ref_no: text(v.ref_no),
        cover: (v.type === 'insurance' && v.cover ? v.cover : null) as Renewal['cover'],
        tested_on: v.type === 'pucc' && v.tested_on ? v.tested_on : null,
        expires_on: v.expires_on,
        amount,
        account_id: renewal?.account_id ?? null,
        project_id: renewal?.project_id ?? null,
      },
      title,
    );
    if (ok) onClose();
  }

  return (
    <Sheet open onClose={onClose} title={renewal ? title : t('gr_add_doc')} closeLabel={t('close')}>
      {!renewal && (
        <ScanButton
          onText={(x) => {
            const r = readPucc(x);
            return fill({
              ...(r.expiresOn && { expires_on: r.expiresOn }),
              ...(v.type === 'pucc' && r.certNo && { ref_no: r.certNo }),
              ...(v.type === 'pucc' && r.testedOn && { tested_on: r.testedOn }),
            });
          }}
        />
      )}
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={t('ac_type')}>
            <select {...bind('type')}>
              <Options list={types} label={(x) => t(`gr_t_${x}`)} />
            </select>
          </Field>
          {v.type === 'insurance' && (
            <Field label={t('gr_cover')}>
              <select {...bind('cover')}>
                <option value="">{t('ac_pick')}</option>
                <Options list={COVERS} label={(x) => t(`gr_c_${x}`)} />
              </select>
            </Field>
          )}
          {!vehicleId && (
            <Field label={t('nw_name')}>
              <input maxLength={60} {...bind('name')} />
            </Field>
          )}
          <Field label={t('gr_provider')}>
            <input maxLength={60} {...bind('provider')} />
          </Field>
          <Field label={t('gr_ref')}>
            <input maxLength={40} {...bind('ref_no')} />
          </Field>
          {v.type === 'pucc' && (
            <Field label={t('gr_tested')}>
              <input type="date" max={toLocalISODate(startOfDay())} {...bind('tested_on')} />
            </Field>
          )}
          <Field label={`${t('gr_expires')} *`} error={bad === 'expires_on' && t('gr_err_date')}>
            <input type="date" {...bind('expires_on')} />
          </Field>
          <Field label={t('gr_amount')} error={bad === 'amount' && t('fx_amt', { x: 1500 })}>
            <input type="number" min="0" step="any" inputMode="decimal" {...bind('amount')} />
          </Field>
        </FieldGrid>
        <FormActions primary={t('save')} />
      </form>
      {renewal && (
        <Delete
          onConfirm={() => void acts.removeRenewal(renewal, title).then((ok) => ok && onClose())}
        />
      )}
    </Sheet>
  );
}
