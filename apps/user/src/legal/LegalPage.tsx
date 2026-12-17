import { Link } from 'react-router-dom';
import { AppHeader, AppMain, Panel, type TabLinkProps } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import authStyles from '../auth/auth.module.css';
import styles from '../tools/tools.module.css';

function RouterLink({ href, ...rest }: TabLinkProps) {
  return <Link to={href} {...rest} />;
}

const TEXT = {
  privacy: { title: 'au_privacy', paras: ['lg_p1', 'lg_p2', 'lg_p3', 'lg_p4', 'lg_p5'] },
  terms: { title: 'au_terms', paras: ['lg_t1', 'lg_t2', 'lg_t3', 'lg_t4', 'lg_t5'] },
} as const;

/** Privacy Policy and Terms: public pages, linked from sign-up. */
export function LegalPage({ kind }: { kind: keyof typeof TEXT }) {
  const { t, lang, setLang } = useI18n();
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const page = TEXT[kind];
  // Signed in, the page sits inside the app frame (tabs, menu); signed out, it has its own header.
  const body = (
    <div className={`${styles.wrap} ui-enter`}>
      <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', margin: 0 }}>{t(page.title)}</h1>
      <p className="muted small">{t('lg_updated')}</p>
      <Panel>
        {page.paras.map((k) => (
          <p key={k}>{t(k)}</p>
        ))}
      </Panel>
      <p>
        <Link className={authStyles.link} to={kind === 'privacy' ? '/terms' : '/privacy'}>
          {t(kind === 'privacy' ? 'au_terms' : 'au_privacy')}
        </Link>
      </p>
    </div>
  );
  if (signedIn) return body;
  return (
    <>
      <AppHeader
        appName={t('app')}
        homeHref={signedIn ? '/' : '/signin'}
        homeLabel={t(signedIn ? 'nav_home' : 'au_signin')}
        linkComponent={RouterLink}
        right={
          <span className={styles.head}>
            <Link className={styles.headLink} to="/signin">
              {t('au_signin')}
            </Link>
            <button
              type="button"
              className={authStyles.langBtn}
              lang={lang === 'en' ? 'ml' : 'en'}
              onClick={() => setLang(lang === 'en' ? 'ml' : 'en')}
            >
              {t('lang_btn')}
            </button>
          </span>
        }
      />
      <AppMain>{body}</AppMain>
    </>
  );
}
