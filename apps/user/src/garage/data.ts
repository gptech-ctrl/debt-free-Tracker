import { useQuery } from '@tanstack/react-query';
import { daysBetween, parseLocalISODate, startOfDay } from '@dft/core';
import {
  fetchGarage,
  type Renewal,
  type RenewalDraft,
  type Tagged,
  type Vehicle,
  type VehicleDraft,
} from '@dft/api';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { useQueueActions } from '../sync/actions';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/garage';

/** A renewal shows as due this many days ahead. */
export const SOON = 30;
export const isDue = (r: Renewal) =>
  daysBetween(startOfDay(), parseLocalISODate(r.expires_on)) <= SOON;

export function useGarage() {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: ['garage', uid],
    queryFn: () => fetchGarage(supabase!),
    enabled: !!uid && !!supabase,
    refetchOnMount: 'always',
  });
  return { ...q, data: useOverlaid('garage', q.data) };
}

export function useGarageActions() {
  const { keep } = useQueueActions();
  const label = (title: string, amount?: number) => ({ area: 'garage' as const, title, amount });
  /** A new row is "created" by this change; a change to one waits for that. */
  const row = (id: string, isNew: boolean, needs: string[] = []) => ({
    rows: [id],
    creates: isNew ? [id] : [],
    needs: isNew ? needs : [id, ...needs],
  });
  return {
    async saveVehicle(v: Vehicle | undefined, draft: VehicleDraft) {
      const id = v?.id ?? newId();
      return !!(await keep(
        'vehicle.save',
        { id, draft },
        { ...row(id, !v), label: label(draft.nickname) },
      ));
    },
    async removeVehicle(v: Vehicle) {
      return !!(await keep(
        'vehicle.delete',
        { id: v.id },
        { ...row(v.id, false), label: label(v.nickname) },
      ));
    },
    async saveRenewal(r: Renewal | undefined, draft: RenewalDraft, title: string) {
      const id = r?.id ?? newId();
      const needs = draft.vehicle_id ? [draft.vehicle_id] : [];
      return !!(await keep(
        'renewal.save',
        { id, draft },
        { ...row(id, !r, needs), label: label(title) },
      ));
    },
    async removeRenewal(r: Renewal, title: string) {
      return !!(await keep(
        'renewal.delete',
        { id: r.id },
        { ...row(r.id, false), label: label(title) },
      ));
    },
    async addReading(vehicleId: string, km: number, readOn: string, title: string) {
      const id = newId();
      return !!(await keep(
        'odometer.add',
        { id, vehicleId, km, readOn },
        { ...row(id, true, [vehicleId]), label: label(title) },
      ));
    },
    async tag(t: Omit<Tagged, 'vehicle_id'> & { vehicle_id: string | null }, title: string) {
      return !!(await keep('vehicleLink.set', t, {
        rows: [t.source_id],
        needs: [t.source_id, ...(t.vehicle_id ? [t.vehicle_id] : [])],
        label: label(title, t.amount),
      }));
    },
    async linkLoan(debtId: string, vehicleId: string | null, title: string) {
      return !!(await keep(
        'vehicleLoan.set',
        { debtId, vehicleId },
        { rows: [debtId], needs: vehicleId ? [vehicleId] : [], label: label(title) },
      ));
    },
  };
}
