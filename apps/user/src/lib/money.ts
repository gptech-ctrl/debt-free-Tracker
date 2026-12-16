/**
 * Money formatting in the user's chosen currency (§15: display only, no conversion).
 * I18nProvider sets the currency; every screen formats through these wrappers.
 */
import {
  CURRENCIES,
  formatCompact as compact,
  formatMoney as money,
  type CurrencyCode,
} from '@dft/core';

let current: CurrencyCode = 'INR';

export const isCurrency = (c: unknown): c is CurrencyCode =>
  typeof c === 'string' && c in CURRENCIES;
export const setMoneyCurrency = (c: CurrencyCode) => {
  current = c;
};
export const moneyCurrency = (): CurrencyCode => current;
export const formatMoney = (n: number): string => money(n, current);
export const formatCompact = (n: number): string => compact(n, current);
