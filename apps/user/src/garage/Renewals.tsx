import { useState } from 'react';
import {
  daysBetween,
  formatDate,
  parseLocalISODate,
  startOfDay,
  toLocalISODate,
  type RenewalType,
} from '@dft/core';
import type { Renewal, Vehicle } from '@dft/api';
import { Button, ButtonRow, List, Row, Tag } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { SpendSheet } from '../spend/SpendSheet';
import { SyncTag } from '../sync/SyncTag';
import { SOON, useGarageActions } from './data';
import { RenewalSheet } from './sheets';

/** A year on, the same day (29 Feb becomes 1 Mar). */
function yearOn(iso: string) {
  const d = parseLocalISODate(iso);
  return toLocalISODate(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()));
}

/** Documents or policies with their dates; a due one can be renewed and its cost added. */
export function Renewals({
  list,
  vehicles,
  vehicleId,
  types,
}: {
  list: readonly Renewal[];
  vehicles: readonly Vehicle[];
  /** Set when a new one can be added here: the vehicle it belongs to, or null for a policy. */
  vehicleId?: string | null;
  types: readonly RenewalType[];
}) {
  const { t, lang } = useI18n();
  const acts = useGarageActions();
  const [edit, setEdit] = useState<{ renewal?: Renewal } | null>(null);
  const [paying, setPaying] = useState<Renewal | null>(null);
  const today = startOfDay();
  const title = (r: Renewal) =>
    [vehicles.find((v) => v.id === r.vehicle_id)?.nickname ?? r.name, t(`gr_t_${r.type}`)]
      .filter(Boolean)
      .join(' · ');

  async function renew(r: Renewal) {
    const { id: _id, user_id: _u, created_at: _c, updated_at: _at, ...draft } = r;
    const ok = await acts.saveRenewal(r, { ...draft, expires_on: yearOn(r.expires_on) }, title(r));
    if (ok) setPaying(r);
  }

  return (
    <>
      {list.length > 0 && (
        <List>
          {list.map((r, i) => {
            const n = daysBetween(today, parseLocalISODate(r.expires_on));
            return (
              <div key={r.id} data-testid={`renewal-${r.type}`}>
                <Row
                  index={i}
                  title={title(r)}
                  subtitle={
                    <>
                      {formatDate(parseLocalISODate(r.expires_on), lang)}{' '}
                      {n <= SOON && (
                        <Tag tone={n < 0 ? 'red' : 'blue'}>
                          {n < 0 ? t('gr_overdue') : n === 0 ? t('gr_today') : t('gr_in', { n })}
                        </Tag>
                      )}
                    </>
                  }
                  right={
                    <span>
                      {r.amount != null && <b className="num">{formatMoney(r.amount)}</b>}{' '}
                      <SyncTag id={r.id} />
                    </span>
                  }
                  onClick={() => setEdit({ renewal: r })}
                />
                {n <= SOON && (
                  <ButtonRow>
                    <Button size="sm" onClick={() => void renew(r)}>
                      {t('gr_renewed')}
                    </Button>
                  </ButtonRow>
                )}
              </div>
            );
          })}
        </List>
      )}
      {vehicleId !== undefined && (
        <ButtonRow>
          <Button onClick={() => setEdit({})}>{t('gr_add_doc')}</Button>
        </ButtonRow>
      )}
      {edit && (
        <RenewalSheet
          renewal={edit.renewal}
          vehicleId={edit.renewal ? edit.renewal.vehicle_id : (vehicleId ?? null)}
          types={types}
          onClose={() => setEdit(null)}
        />
      )}
      {paying && (
        <SpendSheet
          prefill={{
            amount: paying.amount,
            note: title(paying),
            vehicleId: paying.vehicle_id,
            sub: paying.type === 'insurance' || paying.type === 'pucc' ? paying.type : null,
          }}
          onClose={() => setPaying(null)}
        />
      )}
    </>
  );
}
