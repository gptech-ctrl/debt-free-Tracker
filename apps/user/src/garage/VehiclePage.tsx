import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { VEHICLE_DOCS, costPerKm, netEquity, startOfDay, tco, toLocalISODate } from '@dft/core';
import { Button, ButtonRow, EmptyState, Field, List, PageTitle, Row, Section } from '@dft/ui';
import { useDebts } from '../debts/data';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useGarage, useGarageActions } from './data';
import { Renewals } from './Renewals';
import { VehicleSheet } from './sheets';

export function VehiclePage() {
  const { t } = useI18n();
  const { id } = useParams();
  const nav = useNavigate();
  const q = useGarage();
  const debts = useDebts().data ?? [];
  const acts = useGarageActions();
  const [editing, setEditing] = useState(false);
  const [km, setKm] = useState('');
  if (!q.data) return <Loader queries={[q]} variant="form" />;
  const v = q.data.vehicles.find((x) => x.id === id);
  if (!v) return <EmptyState title={t('gr_gone')}>{t('gr_lead')}</EmptyState>;

  const tagged = q.data.tagged.filter((x) => x.vehicle_id === v.id);
  const readings = q.data.readings.filter((x) => x.vehicle_id === v.id);
  const loans = debts.filter((d) => d.row.vehicle_id === v.id);
  const emiPaid = loans.reduce(
    (s, d) => s + d.paymentRows.reduce((a, p) => a + Number(p.amount), 0),
    0,
  );
  const owed = loans.reduce((s, d) => s + d.balance, 0);
  const cost = tco({ emiPaid, tagged: tagged.reduce((s, x) => s + x.amount, 0) });
  const equity = netEquity(v.resale, owed);
  const perKm = costPerKm(readings, tagged);
  const lastKm = readings.reduce((m, r) => Math.max(m, r.km), 0);
  const free = debts.filter((d) => d.type !== 'lent' && !d.row.vehicle_id);

  async function logKm() {
    const n = Number(km);
    if (!(Number.isInteger(n) && n >= 0 && km.trim())) return;
    if (await acts.addReading(v!.id, n, toLocalISODate(startOfDay()), v!.nickname)) setKm('');
  }

  return (
    <>
      <PageTitle lead={[t(`gr_v_${v.type}`), v.reg_no].filter(Boolean).join(' · ')}>
        {v.nickname}
      </PageTitle>
      <ButtonRow>
        <Button onClick={() => setEditing(true)}>{t('gr_edit')}</Button>
      </ButtonRow>
      <Section title={t('gr_docs')}>
        <Renewals
          list={q.data.renewals.filter((r) => r.vehicle_id === v.id)}
          vehicles={[v]}
          vehicleId={v.id}
          types={VEHICLE_DOCS}
        />
      </Section>
      <Section title={t('gr_insights')}>
        <div data-testid="insights">
          <List>
            <Row title={t('gr_tco')} right={<b className="num">{formatMoney(cost)}</b>} />
            {equity != null && (
              <Row title={t('gr_equity')} right={<b className="num">{formatMoney(equity)}</b>} />
            )}
            {perKm != null && (
              <Row title={t('gr_perkm')} right={<b className="num">{`₹${perKm.toFixed(2)}`}</b>} />
            )}
          </List>
        </div>
      </Section>
      <Section title={t('gr_loan')}>
        <List>
          {loans.map((d) => (
            <Row
              key={d.id}
              title={d.name}
              subtitle={formatMoney(d.balance)}
              right={
                <Button size="sm" onClick={() => void acts.linkLoan(d.id, null, d.name)}>
                  {t('gr_unlink')}
                </Button>
              }
            />
          ))}
        </List>
        {free.length > 0 && (
          <Field label={t('gr_link_loan')}>
            <select
              value=""
              onChange={(e) => {
                const d = free.find((x) => x.id === e.target.value);
                if (d) void acts.linkLoan(d.id, v.id, d.name);
              }}
            >
              <option value="">{t('ac_pick')}</option>
              {free.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </Section>
      <Section title={t('gr_odo')}>
        {lastKm > 0 && (
          <p className="muted">{t('gr_km_last', { n: lastKm.toLocaleString('en-IN') })}</p>
        )}
        <Field label={t('gr_km')}>
          <input
            type="number"
            min="0"
            inputMode="numeric"
            value={km}
            onChange={(e) => setKm(e.target.value)}
          />
        </Field>
        <ButtonRow>
          <Button onClick={() => void logKm()}>{t('gr_km_add')}</Button>
        </ButtonRow>
      </Section>
      {editing && (
        <VehicleSheet
          vehicle={v}
          onClose={() => setEditing(false)}
          onRemoved={() => void nav('/garage')}
        />
      )}
    </>
  );
}
