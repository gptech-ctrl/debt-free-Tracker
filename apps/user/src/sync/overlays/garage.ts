import type { GarageData, OpPayloads } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Put or replace the row with this id. */
function put<T extends { id: string }>(list: T[], id: string, row: (old: T | undefined) => T): T[] {
  const old = list.find((x) => x.id === id);
  return old ? list.map((x) => (x === old ? row(old) : x)) : [...list, row(undefined)];
}
const drop = <T extends { id: string }>(list: T[], id: string) => list.filter((x) => x.id !== id);

/** Waiting garage changes shown over the list. Safe to apply again. */
export function applyGarageOp(d: GarageData, op: Op): GarageData {
  const at = { created_at: op.createdAt, updated_at: op.createdAt, user_id: op.uid };
  switch (op.kind) {
    case 'vehicle.save': {
      const { id, draft } = op.payload as OpPayloads['vehicle.save'];
      return { ...d, vehicles: put(d.vehicles, id, (old) => ({ ...at, ...old, ...draft, id })) };
    }
    case 'vehicle.delete': {
      const { id } = op.payload as OpPayloads['vehicle.delete'];
      return {
        vehicles: drop(d.vehicles, id),
        renewals: d.renewals.filter((x) => x.vehicle_id !== id),
        readings: d.readings.filter((x) => x.vehicle_id !== id),
        tagged: d.tagged.filter((x) => x.vehicle_id !== id),
      };
    }
    case 'renewal.save': {
      const { id, draft } = op.payload as OpPayloads['renewal.save'];
      return { ...d, renewals: put(d.renewals, id, (old) => ({ ...at, ...old, ...draft, id })) };
    }
    case 'renewal.delete':
      return { ...d, renewals: drop(d.renewals, (op.payload as OpPayloads['renewal.delete']).id) };
    case 'odometer.add': {
      const p = op.payload as OpPayloads['odometer.add'];
      const row = { ...at, id: p.id, vehicle_id: p.vehicleId, km: p.km, read_on: p.readOn };
      return { ...d, readings: put(d.readings, p.id, () => row) };
    }
    case 'vehicleLink.set': {
      const p = op.payload as OpPayloads['vehicleLink.set'];
      const rest = d.tagged.filter((x) => x.source_id !== p.source_id);
      return {
        ...d,
        tagged: p.vehicle_id ? [...rest, { ...p, vehicle_id: p.vehicle_id }] : rest,
      };
    }
    default:
      return d;
  }
}

registerOverlay<GarageData>('garage', applyGarageOp);
