// Every key from the prototype's S.en / S.ml (§15), plus the keys in added-keys.json that the
// spec needs and the prototype never had. Placeholders are written {name}.
import en from './en.json';

export type Lang = 'en' | 'ml';
export type Key = keyof typeof en;
// English ships with the app; Malayalam (twice the size) downloads only when it is chosen.
const dicts: Partial<Record<Lang, Record<string, string>>> = { en };

/** True once `lang`'s strings are in memory. */
export const langLoaded = (lang: Lang): boolean => !!dicts[lang];

/** Download a language's strings (no-op if already loaded). */
export async function loadLang(lang: Lang): Promise<void> {
  if (dicts[lang]) return;
  if (lang === 'ml') dicts.ml = (await import('./ml.json')).default;
}

export type Vars = Record<string, string | number>;

/** Fill {name} placeholders. Unknown placeholders are left as they are. */
export function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Look up a string; falls back to English and logs missing keys in dev (§15). */
export function t(lang: Lang, key: Key, vars?: Vars): string {
  let v = dicts[lang]?.[key];
  if (v === undefined) {
    if (import.meta.env?.DEV) console.warn(`[i18n] missing ${lang}:${key}`);
    v = en[key] ?? key;
  }
  return interpolate(v, vars);
}

/** BCP-47 locale for Intl formatting. */
export const localeFor = (lang: Lang): string => (lang === 'ml' ? 'ml-IN' : 'en-IN');

export { en };
