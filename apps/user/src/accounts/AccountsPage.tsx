import { useState } from 'react';
import { formatDayMonth, isBusinessKind, parseLocalISODate } from '@dft/core';
import type { Account } from '@dft/api';
import {
  Button,
  ButtonRow,
  ConfirmButton,
  EmptyState,
  List,
  PageTitle,
  Row,
  Section,
  Tag,
  TypeIcon,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { useSheets } from '../debts/sheets';
import { cardLabel, useOpenCards } from '../spend/paidFrom';
import { SyncTag } from '../sync/SyncTag';
import { useAccountActions, useAccounts } from './data';
import { useCanTransfer } from './data';
import { NetWorthCard } from './NetWorthCard';
import { AccountSheet, MoneyInSheet } from './sheets';

/** More → Accounts: balances, money in, transfers. Cards owed are listed as what they are. */
export function AccountsPage() {
  const { t, lang } = useI18n();
  const q = useAccounts();
  const acts = useAccountActions();
  const canMove = useCanTransfer();
  const { open: openSheet } = useSheets();
  const cards = useOpenCards().filter((c) => c.cardKind !== 'debit');
  const [sheet, setSheet] = useState<{ account?: Account } | 'moneyIn' | null>(null);
  if (!q.data) return <Loader queries={[q]} variant="form" />;
  const { accounts, moves, incomes } = q.data;
  const name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? t('ac_deleted');
  const day = (d: string) => formatDayMonth(parseLocalISODate(d), lang);
  const recent = [
    ...moves.map((m) => ({
      id: m.id,
      on: m.moved_on,
      title:
        m.kind === 'adjust'
          ? `${t('ac_adjust')} · ${name(m.from_id ?? m.to_id)}`
          : `${name(m.from_id)} → ${name(m.to_id)}`,
      amount: m.kind === 'adjust' && m.from_id ? -m.amount : m.amount,
      remove: () => acts.removeMove(m.id, t('ac_transfer'), m.amount),
    })),
    ...incomes.map((i) => ({
      id: i.id,
      on: i.received_on,
      title: i.source,
      amount: i.amount,
      remove: () => acts.removeIncome(i),
    })),
  ]
    .sort((a, b) => b.on.localeCompare(a.on))
    .slice(0, 10);
  const groups = [false, true]
    .map((business) => ({
      business,
      list: accounts.filter((a) => isBusinessKind(a.kind) === business),
    }))
    .filter((g) => g.list.length);
  const add = () => setSheet({});

  return (
    <>
      <PageTitle lead={t('ac_lead')}>{t('ac_h')}</PageTitle>
      {accounts.length ? (
        <ButtonRow>
          <Button variant="primary" onClick={add}>
            {t('ac_add')}
          </Button>
          {canMove && (
            <Button onClick={() => openSheet({ kind: 'transfer' })}>{t('ac_transfer')}</Button>
          )}
          <Button onClick={() => setSheet('moneyIn')}>{t('ac_money_in')}</Button>
        </ButtonRow>
      ) : (
        <EmptyState
          title={t('ac_empty_t')}
          actions={
            <Button variant="primary" onClick={add}>
              {t('ac_add')}
            </Button>
          }
        >
          {t('ac_empty_p')}
        </EmptyState>
      )}
      {groups.map((g) => (
        <Section key={String(g.business)} title={t(g.business ? 'ac_business' : 'ac_personal')}>
          <List>
            {g.list.map((a, i) => (
              <Row
                key={a.id}
                index={i}
                icon={<TypeIcon kind="spend" />}
                title={a.name}
                subtitle={
                  <>
                    {t(`ac_k_${a.kind}`)} {a.is_default && <Tag>{t('ac_default_tag')}</Tag>}
                    {a.closed && <Tag tone="mute">{t('ac_closed')}</Tag>}
                  </>
                }
                right={
                  <span>
                    <b className="num" data-testid={`bal-${a.name}`}>
                      {formatMoney(q.balance[a.id] ?? 0)}
                    </b>{' '}
                    <SyncTag id={a.id} />
                  </span>
                }
                onClick={() => setSheet({ account: a })}
              />
            ))}
          </List>
        </Section>
      ))}
      {accounts.length > 0 && cards.length > 0 && (
        <Section title={t('ac_cards')}>
          <List>
            {cards.map((c, i) => (
              <Row
                key={c.id}
                index={i}
                icon={<TypeIcon kind="card" />}
                title={cardLabel(c)}
                subtitle={t('ac_owed')}
                right={<b className="num">{formatMoney(c.balance)}</b>}
              />
            ))}
          </List>
        </Section>
      )}
      {recent.length > 0 && (
        <Section title={t('ac_recent')}>
          <List>
            {recent.map((r, i) => (
              <Row
                key={r.id}
                index={i}
                title={r.title}
                subtitle={day(r.on)}
                right={
                  <span>
                    <span className="num">{formatMoney(r.amount)}</span>{' '}
                    <ConfirmButton
                      size="sm"
                      confirmLabel={t('del_sure')}
                      onConfirm={() => void r.remove()}
                    >
                      {t('del')}
                    </ConfirmButton>
                  </span>
                }
              />
            ))}
          </List>
        </Section>
      )}
      <NetWorthCard />
      {sheet === 'moneyIn' && <MoneyInSheet onClose={() => setSheet(null)} />}
      {sheet && sheet !== 'moneyIn' && (
        <AccountSheet account={sheet.account} onClose={() => setSheet(null)} />
      )}
    </>
  );
}
