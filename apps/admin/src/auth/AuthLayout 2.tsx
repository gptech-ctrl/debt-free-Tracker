import type { ReactNode } from 'react';
import { AppHeader, AppMain, Icon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import styles from './auth.module.css';

/** Signed-out screens: header with the language switch, then a centred card (prototype .authwrap). */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  return (
    <>
      <AppHeader
        appName={t('ad_brand')}
        right={
          <button
            type="button"
            className={styles.langBtn}
            lang={lang === 'en' ? 'ml' : 'en'}
            onClick={() => setLang(lang === 'en' ? 'ml' : 'en')}
          >
            {t('lang_btn')}
          </button>
        }
      />
      <AppMain>
        <div className={`${styles.wrap} ui-enter`}>
          <div className={styles.art} aria-hidden="true">
            <Icon name="brand" size={30} strokeWidth={2} />
          </div>
          <div className={styles.card}>{children}</div>
        </div>
      </AppMain>
    </>
  );
}

/** Error line under the heading; announced when it changes. */
export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p className={styles.err} role="alert">
      {children}
    </p>
  );
}

export function InfoNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p className={styles.info} role="status">
      {children}
    </p>
  );
}
