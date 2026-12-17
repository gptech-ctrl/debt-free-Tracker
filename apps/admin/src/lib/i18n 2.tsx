import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  langLoaded,
  loadLang,
  localeFor,
  t as translate,
  type Key,
  type Lang,
  type Vars,
} from '@dft/i18n';
import { swapCurrencySymbol, type CurrencyCode } from '@dft/core';
import { setMoneyCurrency } from './money';

const DEVICE_KEY = 'dft.lang';

interface I18n {
  lang: Lang;
  locale: string;
  setLang: (l: Lang) => void;
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  t: (key: Key, vars?: Vars) => string;
}

const Ctx = createContext<I18n | null>(null);

function deviceLang(): Lang {
  try {
    return window.localStorage.getItem(DEVICE_KEY) === 'ml' ? 'ml' : 'en';
  } catch {
    return 'en';
  }
}

/** Language: profiles.lang when signed in, the device's choice on sign-in screens (§15). */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(deviceLang);
  const setLang = useCallback((l: Lang) => {
    // Switch only once the language's strings are here, so text never flashes English.
    void loadLang(l).then(() => setLangState(l));
    try {
      window.localStorage.setItem(DEVICE_KEY, l);
    } catch {
      /* private mode */
    }
  }, []);
  const [currency, setCurrencyState] = useState<CurrencyCode>('INR');
  const setCurrency = useCallback((c: CurrencyCode) => {
    setMoneyCurrency(c);
    setCurrencyState(c);
  }, []);
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    document.documentElement.lang = lang;
    if (!langLoaded(lang)) void loadLang(lang).then(() => setLoaded((n) => n + 1));
  }, [lang]);
  const value = useMemo<I18n>(
    () => ({
      lang,
      locale: localeFor(lang),
      setLang,
      currency,
      setCurrency,
      // Labels containing ₹ show the selected symbol, as the prototype's t() does (§15).
      t: (key, vars) => swapCurrencySymbol(translate(lang, key, vars), currency),
    }),
    // `loaded` makes screens re-render once a language's strings arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, setLang, currency, setCurrency, loaded],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}
