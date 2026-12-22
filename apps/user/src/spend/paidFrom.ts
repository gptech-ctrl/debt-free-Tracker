import { useMemo, useState } from 'react';
import type { DebtRecord } from '@dft/api';
import { useAllDebts } from '../debts/data';

const KEY = 'dft.paidFrom';

/** "HDFC Bank · Regalia", or just the card's name when no bank was entered. */
export const cardLabel = (d: Pick<DebtRecord, 'name' | 'lender'>) =>
  d.lender ? `${d.lender} · ${d.name}` : d.name;

/** The user's open cards, credit and debit, for "Paid from". */
export function useOpenCards(): DebtRecord[] {
  const { data } = useAllDebts();
  return useMemo(() => (data ?? []).filter((d) => d.type === 'card' && !d.closed), [data]);
}

const stored = () => {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
};

/**
 * What paid for the next spend: '' = savings / bank, else a card id. The last choice is kept on
 * this device; a card that has since been closed or deleted falls back to savings / bank.
 */
export function usePaidFrom(cards: readonly { id: string }[]): [string, (v: string) => void] {
  const [value, setValue] = useState(stored);
  const valid = value && cards.some((c) => c.id === value) ? value : '';
  const set = (v: string) => {
    setValue(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // Private mode: remember for this visit only.
    }
  };
  return [valid, set];
}
