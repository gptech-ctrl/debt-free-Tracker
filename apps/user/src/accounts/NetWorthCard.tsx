import { useState } from 'react';
import { formatDayMonth, parseLocalISODate, shortMoney } from '@dft/core';
import type { NetLine } from '@dft/core';
import type { Asset } from '@dft/api';
import { Button, List, Row, Section, Switch } from '@dft/ui';
import { typeKey } from '../debts/text';
import { useGarage } from '../garage/data';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { SyncTag } from '../sync/SyncTag';
import { AssetSheet } from './AssetSheet';
import { useAccounts, useNetWorth } from './data';

/** What I have less what I owe, and the assets entered by hand. */
export function NetWorthCard() {
  const { t, lang } = useI18n();
  const [business, setBusiness] = useState(false);
  const [sheet, setSheet] = useState<{ asset?: Asset } | null>(null);
  const [vehicles, setVehicles] = useState(true);
  const n = useNetWorth(business, vehicles);
  const hasResale = (useGarage().data?.vehicles ?? []).some((v) => v.resale);
  const assets = useAccounts().data?.assets ?? [];
  const label = (key: string) => {
    const [group, sub] = key.split(':');
    if (group === 'debt') return t(typeKey(sub as Parameters<typeof typeKey>[0]));
    return t(group === 'asset' ? `nw_c_${sub as Asset['category']}` : `nw_l_${group as 'lent'}`);
  };
  const lines = (title: string, list: NetLine[], total: number) =>
    list.length > 0 && (
      <List>
        <Row title={<b>{title}</b>} right={<b className="num">{formatMoney(total)}</b>} />
        {list.map((l) => (
          <Row
            key={l.key}
            title={label(l.key)}
            right={<span className="num">{formatMoney(l.amount)}</span>}
          />
        ))}
      </List>
    );

  return (
    <>
      <Section
        title={
          <>
            {t('nw_h')}{' '}
            <span className="num" style={{ color: n.netWorth < 0 ? 'var(--red)' : undefined }}>
              {shortMoney(n.netWorth)}
            </span>
          </>
        }
      >
        <div data-testid="networth">
          {lines(t('nw_assets'), n.assets, n.totalAssets)}
          {lines(t('nw_liab'), n.liabilities, n.totalLiabilities)}
        </div>
        <Switch checked={business} onChange={setBusiness} label={t('nw_business')} />
        {hasResale && <Switch checked={vehicles} onChange={setVehicles} label={t('nw_vehicles')} />}
      </Section>
      <Section
        title={t('nw_other_h')}
        action={
          <Button size="sm" onClick={() => setSheet({})}>
            {t('nw_add')}
          </Button>
        }
      >
        <p className="muted">{t('nw_counted')}</p>
        {assets.length > 0 && (
          <List>
            {assets.map((a, i) => (
              <Row
                key={a.id}
                index={i}
                title={a.name}
                subtitle={`${t(`nw_c_${a.category}`)} · ${formatDayMonth(parseLocalISODate(a.updated_on), lang)}`}
                right={
                  <span>
                    <b className="num">{formatMoney(a.current_value)}</b> <SyncTag id={a.id} />
                  </span>
                }
                onClick={() => setSheet({ asset: a })}
              />
            ))}
          </List>
        )}
      </Section>
      {sheet && <AssetSheet asset={sheet.asset} onClose={() => setSheet(null)} />}
    </>
  );
}
