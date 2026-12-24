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
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * What paid for the next spend: '' = savings / bank, else a card, tab or account. The last choice
 * is kept on this device; before one, or once it is closed or deleted, `fallback` is used.
 */
export function usePaidFrom(
  cards: readonly { id: string }[],
  fallback = '',
): [string, (v: string) => void] {
  const [kept, setValue] = useState(stored);
  const value = kept ?? fallback;
  const valid = value && cards.some((c) => c.id === value) ? value : fallback;
  const chosen = kept === '' ? '' : valid;
  const set = (v: string) => {
    setValue(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // Private mode: remember for this visit only.
    }
  };
  return [chosen, set];
}
