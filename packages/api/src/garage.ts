/** Garage and renewals (spec 2026-12-29). */
import type { Cover, Fuel, RenewalType, Stage, VehicleSub, VehicleType } from '@dft/core';
import type { DftClient } from './client';
import type { Tables } from './database.types';

export type Vehicle = Omit<Tables<'vehicles'>, 'type' | 'fuel' | 'stage'> & {
  type: VehicleType;
  fuel: Fuel | null;
  stage: Stage | null;
};
export type VehicleDraft = Omit<Vehicle, 'id' | 'user_id' | 'created_at' | 'updated_at'>;
export type Renewal = Omit<Tables<'renewals'>, 'type' | 'cover'> & {
  type: RenewalType;
  cover: Cover | null;
};
export type RenewalDraft = Omit<Renewal, 'id' | 'user_id' | 'created_at' | 'updated_at'>;
export type Reading = Tables<'odometer_readings'>;
export type VehicleSource = 'expenses' | 'bpt_expenses';
/** A spend tagged to a vehicle, with what it cost. */
export interface Tagged {
  source: VehicleSource;
  source_id: string;
  vehicle_id: string;
  sub: VehicleSub | null;
  date: string;
  amount: number;
}
export interface GarageData {
  vehicles: Vehicle[];
  renewals: Renewal[];
  readings: Reading[];
  tagged: Tagged[];
}

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export async function fetchGarage(client: DftClient): Promise<GarageData> {
  const v = await client.from('vehicles').select('*').order('created_at');
  // A later update: empty until the database has it.
  if (['PGRST205', '42P01'].includes((v.error as { code?: string } | null)?.code ?? ''))
    return { vehicles: [], renewals: [], readings: [], tagged: [] };
  const [renewals, readings, links] = await Promise.all([
    client.from('renewals').select('*').order('expires_on'),
    client.from('odometer_readings').select('*').order('read_on'),
    client.from('vehicle_links').select('source, source_id, vehicle_id, sub'),
  ]);
  const rows = (check(links) ?? []) as Omit<Tagged, 'date' | 'amount'>[];
  const costs = new Map<string, { date: string; amount: number }>();
  for (const source of ['expenses', 'bpt_expenses'] as const) {
    const ids = rows.filter((l) => l.source === source).map((l) => l.source_id);
    for (let at = 0; at < ids.length; at += 200) {
      const got = check(
        await client
          .from(source)
          .select('id, amount, spent_on')
          .in('id', ids.slice(at, at + 200)),
      );
      for (const x of got ?? []) costs.set(x.id, { date: x.spent_on, amount: Number(x.amount) });
    }
  }
  return {
    vehicles: check(v) as unknown as Vehicle[],
    renewals: check(renewals) as unknown as Renewal[],
    readings: check(readings) ?? [],
    // A tag whose spend was deleted no longer counts.
    tagged: rows.flatMap((l) => {
      const cost = costs.get(l.source_id);
      return cost ? [{ ...l, ...cost }] : [];
    }),
  };
}

export async function saveVehicle(client: DftClient, id: string, draft: VehicleDraft) {
  check(await client.from('vehicles').upsert({ id, ...draft }));
}
export async function deleteVehicle(client: DftClient, id: string) {
  check(await client.from('vehicles').delete().eq('id', id));
}
export async function saveRenewal(client: DftClient, id: string, draft: RenewalDraft) {
  check(await client.from('renewals').upsert({ id, ...draft }));
}
export async function deleteRenewal(client: DftClient, id: string) {
  check(await client.from('renewals').delete().eq('id', id));
}
export async function addReading(
  client: DftClient,
  id: string,
  vehicleId: string,
  km: number,
  readOn: string,
) {
  check(
    await client
      .from('odometer_readings')
      .upsert({ id, vehicle_id: vehicleId, km, read_on: readOn }),
  );
}
export async function setVehicleLink(
  client: DftClient,
  uid: string,
  source: VehicleSource,
  sourceId: string,
  vehicleId: string | null,
  sub: VehicleSub | null,
) {
  check(
    vehicleId
      ? await client
          .from('vehicle_links')
          .upsert(
            { user_id: uid, source, source_id: sourceId, vehicle_id: vehicleId, sub },
            { onConflict: 'user_id,source,source_id' },
          )
      : await client.from('vehicle_links').delete().eq('source', source).eq('source_id', sourceId),
  );
}
export async function setDebtVehicle(client: DftClient, debtId: string, vehicleId: string | null) {
  check(await client.from('debts').update({ vehicle_id: vehicleId }).eq('id', debtId));
}
