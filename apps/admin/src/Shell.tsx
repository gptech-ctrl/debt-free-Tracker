import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, type LinkProps } from 'react-router-dom';
import { AppHeader, AppMain, Button, Icon, cx, type IconName, type TabLinkProps } from '@dft/ui';
import { useAuth } from './auth/AuthProvider';
import { useI18n } from './lib/i18n';
import { userAppUrl } from './lib/supabase';
import { drafts } from './lib/drafts';
import { devEnabled } from './dev/states';
import { StateBanner } from './dev/StateBanner';
import styles from './admin.module.css';
import auth from './auth/auth.module.css';

/** Signed-in admin frame: sidebar on desktop, scrollable tabs on phones (§8.1). */
function RouterLink({ href, ...rest }: TabLinkProps) {
  return <Link to={href} {...(rest as Omit<LinkProps, 'to'>)} />;
}

export function Shell() {
  const { t, lang, setLang } = useI18n();
  const { signOut } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  // Remember the page, to come back to it if the session ends; once back, forget it.
  useEffect(() => {
    drafts.returnTo.track(loc.pathname + loc.search);
  }, [loc.pathname, loc.search]);
  useEffect(() => drafts.returnTo.clear(), []);
  const out = () => void signOut().then(() => nav('/signin', { replace: true }));
  const items: [string, IconName, Parameters<typeof t>[0]][] = [
    ['/', 'admin', 'ad_dash'],
    ['/users', 'profile', 'ad_users'],
    ['/features', 'emi', 'ad_features'],
  ];
  return (
    <>
      <AppHeader
        appName={t('ad_brand')}
        homeHref="/"
        homeLabel={t('ad_dash')}
        linkComponent={RouterLink}
        right={
          <div className={styles.right}>
            <button
              type="button"
              className={auth.langBtn}
              lang={lang === 'en' ? 'ml' : 'en'}
              onClick={() => setLang(lang === 'en' ? 'ml' : 'en')}
            >
              {t('lang_btn')}
            </button>
            <Button size="sm" onClick={out}>
              {t('signout')}
            </Button>
          </div>
        }
      />
      <AppMain>
        <div className={styles.adm}>
          <nav className={styles.nav} aria-label={t('ad_h')}>
            <div className={styles.brandsm}>
              <b>{t('ad_h')}</b>
              <div className="small muted">{t('app')}</div>
            </div>
            {items.map(([to, icon, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className={styles.item}>
                <Icon name={icon} size={20} />
                <span>{t(label)}</span>
              </NavLink>
            ))}
            <a
              className={cx(styles.item, styles.app)}
              href={userAppUrl}
              target="_blank"
              rel="noopener"
            >
              <Icon name="prepay" size={20} />
              <span className={styles.lbl}>{t('ad_open_user')}</span>
              <span className={styles.rv}>↗</span>
            </a>
            <button type="button" className={cx(styles.item, styles.deskOnly)} onClick={out}>
              <Icon name="signout" size={20} />
              <span>{t('signout')}</span>
            </button>
          </nav>
          <section>
            <Outlet />
          </section>
        </div>
      </AppMain>
      {devEnabled && <StateBanner />}
    </>
  );
}
