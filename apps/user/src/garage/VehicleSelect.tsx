import { VEHICLE_SUBS, type VehicleSub } from '@dft/core';
import { Field } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useGarage } from './data';

/** "Vehicle" on a spend: optional, and not shown until there is a vehicle. */
export function VehicleSelect({
  vehicleId,
  sub,
  onChange,
}: {
  vehicleId: string;
  sub: VehicleSub | '';
  onChange: (vehicleId: string, sub: VehicleSub | '') => void;
}) {
  const { t } = useI18n();
  const vehicles = useGarage().data?.vehicles ?? [];
  if (!vehicles.length) return null;
  return (
    <>
      <Field label={t('gr_vehicle')}>
        <select value={vehicleId} onChange={(e) => onChange(e.target.value, sub)}>
          <option value="">{t('ac_none')}</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nickname}
            </option>
          ))}
        </select>
      </Field>
      {vehicleId && (
        <Field label={t('gr_sub')}>
          <select value={sub} onChange={(e) => onChange(vehicleId, e.target.value as VehicleSub)}>
            <option value="">{t('ac_pick')}</option>
            {VEHICLE_SUBS.map((s) => (
              <option key={s} value={s}>
                {t(`gr_u_${s}`)}
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  );
}
