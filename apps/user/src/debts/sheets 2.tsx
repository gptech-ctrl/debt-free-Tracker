import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { DebtType } from '@dft/core';
import type { InvestmentKind } from '@dft/api';

export type DebtSheet =
  | { kind: 'add'; type?: DebtType }
  | { kind: 'edit'; id: string }
  | { kind: 'detail'; id: string }
  | { kind: 'pay'; id: string }
  | { kind: 'addMenu' }
  | { kind: 'invType' }
  | { kind: 'invAdd'; type: InvestmentKind }
  | { kind: 'invEdit'; id: string }
  | { kind: 'inv'; id: string }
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

/** One sheet open at a time, reachable from any screen (Home, Calendar, Debts, the "+" menu). */
export function SheetsProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<DebtSheet>(null);
  const v = useMemo(() => ({ sheet, open: setSheet, close: () => setSheet(null) }), [sheet]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

export function useSheets(): Ctx {
  const v = useContext(C);
  if (!v) throw new Error('useSheets outside SheetsProvider');
  return v;
}
