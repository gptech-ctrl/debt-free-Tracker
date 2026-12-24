import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { POLICY_TYPES, VEHICLE_DOCS } from '@dft/core';
import { Button, ButtonRow, EmptyState, List, PageTitle, Row, Section, TypeIcon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { isDue, useGarage } from './data';
import { Renewals } from './Renewals';
import { VehicleSheet } from './sheets';

/** More → Garage: what is due first, then the vehicles. */
export function GaragePage() {
  const { t } = useI18n();
  const nav = useNavigate();
  const q = useGarage();
  const [adding, setAdding] = useState(false);
  if (!q.data) return <Loader queries={[q]} variant="form" />;
  const { vehicles, renewals } = q.data;
  const due = renewals.filter((r) => r.vehicle_id && isDue(r));
  const add = (
    <Button variant="primary" onClick={() => setAdding(true)}>
      {t('gr_add')}
    </Button>
  );
  return (
    <>
      <PageTitle lead={t('gr_lead')}>{t('gr_h')}</PageTitle>
      {/* Always mounted: renewing empties the list while its expense is still open. */}
      <Section title={due.length > 0 ? t('gr_due') : undefined}>
        <Renewals list={due} vehicles={vehicles} types={VEHICLE_DOCS} />
      </Section>
      {vehicles.length ? (
        <>
          <List>
            {vehicles.map((v, i) => (
              <Row
                key={v.id}
                index={i}
                icon={<TypeIcon kind="spend" />}
                title={v.nickname}
                subtitle={[t(`gr_v_${v.type}`), v.reg_no].filter(Boolean).join(' · ')}
                onClick={() => void nav(`/garage/${v.id}`)}
              />
            ))}
          </List>
          <ButtonRow>{add}</ButtonRow>
        </>
      ) : (
        <EmptyState title={t('gr_empty')} actions={add}>
          {t('gr_lead')}
        </EmptyState>
      )}
      {adding && <VehicleSheet onClose={() => setAdding(false)} />}
    </>
  );
}

/** More → Policies: health, life, home and ID renewals. */
export function PoliciesPage() {
  const { t } = useI18n();
  const q = useGarage();
  if (!q.data) return <Loader queries={[q]} variant="form" />;
  return (
    <>
      <PageTitle lead={t('gr_pol_lead')}>{t('gr_pol_h')}</PageTitle>
      <Renewals
        list={q.data.renewals.filter((r) => !r.vehicle_id)}
        vehicles={[]}
        vehicleId={null}
        types={POLICY_TYPES}
      />
    </>
  );
}
