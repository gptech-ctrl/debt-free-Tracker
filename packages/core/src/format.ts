/** Money, duration and date formatting (§11.14, §15). */

export type CurrencyCode =
  'INR' | 'AED' | 'SAR' | 'QAR' | 'KWD' | 'OMR' | 'BHD' | 'USD' | 'GBP' | 'EUR';
export type Lang = 'en' | 'ml';

/** Code → [symbol prefix, locale, English name]. Display only, no conversion. */
export const CURRENCIES: Record<CurrencyCode, readonly [string, string, string]> = {
  INR: ['₹', 'en-IN', 'Indian rupee'],
  AED: ['AED ', 'en-AE', 'UAE dirham'],
  SAR: ['SAR ', 'en-SA', 'Saudi riyal'],
  QAR: ['QAR ', 'en-QA', 'Qatari riyal'],
  KWD: ['KWD ', 'en-KW', 'Kuwaiti dinar'],
  OMR: ['OMR ', 'en-OM', 'Omani rial'],
  BHD: ['BHD ', 'en-BH', 'Bahraini dinar'],
  USD: ['$', 'en-US', 'US dollar'],
  GBP: ['£', 'en-GB', 'British pound'],
  EUR: ['€', 'en-IE', 'Euro'],
};

const MINUS = '−';

/** Whole-unit money with grouping, e.g. ₹1,23,456 and −₹500. */
export function formatMoney(n: number, cur: CurrencyCode = 'INR'): string {
  const [sym, locale] = CURRENCIES[cur];
  const v = Math.round(n || 0);
  return (v < 0 ? MINUS : '') + sym + Math.abs(v).toLocaleString(locale);
}

/** Compact money: INR ₹x.xxCr / ₹x.xL / ₹xK; others B / M / K. */
export function formatCompact(v: number, cur: CurrencyCode = 'INR'): string {
  if (v < 0) return MINUS + formatCompact(-v, cur);
  const c = CURRENCIES[cur][0];
  const trim = (x: number, d: number): string => String(+x.toFixed(d));
  if (cur === 'INR') {
    if (v >= 1e7) return `${c}${trim(v / 1e7, 2)}Cr`;
    if (v >= 1e5) return `${c}${trim(v / 1e5, 1)}L`;
    if (v >= 1e3) return `${c}${trim(v / 1e3, 0)}K`;
    return c + Math.round(v);
  }
  if (v >= 1e9) return `${c}${trim(v / 1e9, 2)}B`;
  if (v >= 1e6) return `${c}${trim(v / 1e6, 2)}M`;
  if (v >= 1e3) return `${c}${trim(v / 1e3, 1)}K`;
  return c + Math.round(v);
}

/** A headline figure: ₹1.35L and ₹1.20Cr from one lakh up, whole rupees below. */
export function shortMoney(n: number, cur: CurrencyCode = 'INR'): string {
  const v = Math.abs(n);
  if (cur !== 'INR' || v < 1e5) return formatMoney(n, cur);
  const s = v >= 1e7 ? `${(v / 1e7).toFixed(2)}Cr` : `${(v / 1e5).toFixed(2)}L`;
  return (n < 0 ? MINUS : '') + CURRENCIES[cur][0] + s;
}

/** Swap ₹ in a label for the selected currency symbol (as the prototype's t() does). */
export function swapCurrencySymbol(label: string, cur: CurrencyCode): string {
  return cur === 'INR' ? label : label.replace(/₹/g, CURRENCIES[cur][0].trim());
}

/** "5 yrs 4 mo" / "5 വർഷം 4 മാസം". */
export function formatDuration(months: number, lang: Lang = 'en'): string {
  const y = Math.floor(months / 12);
  const r = months % 12;
  if (lang === 'ml')
    return [y ? `${y} വർഷം` : '', r ? `${r} മാസം` : ''].filter(Boolean).join(' ') || '0 മാസം';
  return (
    [y ? `${y} yr${y > 1 ? 's' : ''}` : '', r ? `${r} mo` : ''].filter(Boolean).join(' ') || '0 mo'
  );
}

const locale = (lang: Lang): string => (lang === 'ml' ? 'ml-IN' : 'en-IN');

/** "7 Dec". */
export const formatDayMonth = (d: Date, lang: Lang = 'en'): string =>
  new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short' }).format(d);
/** "7 Dec 2026". */
export const formatDate = (d: Date, lang: Lang = 'en'): string =>
  new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' }).format(
    d,
  );
/** "Dec 2026". */
export const formatMonthShort = (d: Date, lang: Lang = 'en'): string =>
  new Intl.DateTimeFormat(locale(lang), { month: 'short', year: 'numeric' }).format(d);
/** "December 2026". */
export const formatMonthLong = (d: Date, lang: Lang = 'en'): string =>
  new Intl.DateTimeFormat(locale(lang), { month: 'long', year: 'numeric' }).format(d);

/** "3 days late" / "3 ദിവസം വൈകി". */
export function formatDaysLate(n: number, lang: Lang = 'en'): string {
  return lang === 'ml' ? `${n} ദിവസം വൈകി` : `${n} day${n === 1 ? '' : 's'} late`;
}

/**
 * Relative due text. Returns a key for "today"/"tomorrow" so the caller can
 * translate it, else "in N days" / "N ദിവസം കൂടി".
 */
export function formatDaysLeft(
  n: number,
  lang: Lang = 'en',
): { key: 'today' | 'tomorrow' } | { text: string } {
  if (n <= 0) return { key: 'today' };
  if (n === 1) return { key: 'tomorrow' };
  return { text: lang === 'ml' ? `${n} ദിവസം കൂടി` : `in ${n} days` };
}
