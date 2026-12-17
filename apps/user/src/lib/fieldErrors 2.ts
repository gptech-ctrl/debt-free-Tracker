import type { Key } from '@dft/i18n';

type T = (k: Key, v?: Record<string, string | number>) => string;

/** "Outstanding balance (₹) *" → "outstanding balance". */
export const bareLabel = (label: string): string => {
  const s = label
    .replace(/\s*\*$/, '')
    .replace(/\s*\([^)]*\)/g, '')
    .trim();
  return s.charAt(0).toLowerCase() + s.slice(1);
};

/** What's wrong with one field and how to fix it, for the message under that field. */
export function fixMessage(
  t: T,
  error: string,
  label: string,
  opts: { maxRate?: number; example?: number } = {},
): string {
  switch (error) {
    case 'err_req':
      return t('fx_req', { f: bareLabel(label) });
    case 'err_neg':
      return t('fx_neg');
    case 'err_day':
      return t('fx_day');
    case 'err_rate':
      return t('fx_rate', { max: opts.maxRate ?? 60 });
    case 'err_amt':
      return t('fx_amt', { x: opts.example ?? 500 });
    default:
      return t(error as Key);
  }
}

/** Move focus to a form's field by name once the message is on screen. */
export function focusField(form: HTMLFormElement | null, name: string): void {
  requestAnimationFrame(() => {
    const el = form?.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`);
    el?.focus();
  });
}
