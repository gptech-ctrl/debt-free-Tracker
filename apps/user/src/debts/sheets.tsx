import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { drafts } from '../lib/drafts';
import type { DebtType } from '@dft/core';
import type { InvestmentKind } from '@dft/api';

export type DebtSheet =
  | { kind: 'add'; type?: DebtType }
  | { kind: 'edit'; id: string }
  | { kind: 'detail'; id: string }
  | { kind: 'pay'; id: string }
  | { kind: 'payEdit'; id: string; payment: string }
  | { kind: 'addMenu' }
  | { kind: 'spendAdd' }
  | { kind: 'billAdd' }
  | { kind: 'transfer' }
  | { kind: 'cardBill'; id: string }
  | { kind: 'invType' }
  | { kind: 'invAdd'; type: InvestmentKind }
  | { kind: 'invEdit'; id: string }
  | { kind: 'inv'; id: string }
  | { kind: 'invPayEdit'; id: string; payment: string }
  | { kind: 'goalAdd' }
  | { kind: 'goalEdit'; id: string }
  | { kind: 'goal'; id: string }
  | { kind: 'groupNew' }
  | { kind: 'groupEdit'; group: string }
  | { kind: 'pickGroup' }
  | { kind: 'expAdd'; group: string }
  | { kind: 'expEdit'; group: string; id: string }
  | { kind: 'exp'; group: string; id: string }
  | {
      kind: 'settle';
      group: string;
      id?: string;
      pre?: { from: string; to: string; amount: number };
    }
  | null;

interface Ctx {
  sheet: DebtSheet;
  open: (s: DebtSheet) => void;
  close: () => void;
}
const C = createContext<Ctx | null>(null);

/**
 * One sheet open at a time, reachable from any screen (Home, Calendar, Debts, the "+" menu).
 * The open sheet is kept with the drafts, so it opens again when the user signs back in after the
 * session ended mid-form (not on an ordinary reload). Forms in sheets keep their drafts under
 * "sheet:"; closing a sheet forgets them.
 */
export function SheetsProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<DebtSheet>(() =>
    drafts.returnTo.returning() ? (drafts.get<DebtSheet>('ui:sheet') ?? null) : null,
  );
  useEffect(() => drafts.set('ui:sheet', sheet), [sheet]);
  const v = useMemo(
    () => ({
      sheet,
      open: setSheet,
      close: () => {
        drafts.clearPrefix('sheet:');
        setSheet(null);
      },
    }),
    [sheet, setSheet],
  );
  return <C.Provider value={v}>{children}</C.Provider>;
}

/** The sheets, or null outside the signed-in shell (the loader uses this for its shortcut). */
export function useSheetsOptional(): Ctx | null {
  return useContext(C);
}

export function useSheets(): Ctx {
  const v = useContext(C);
  if (!v) throw new Error('useSheets outside SheetsProvider');
  return v;
}
