import { HeroContext } from '@dft/ui';
import { HeroActions } from './HeroActions';
import { useCallback, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { logScreen, screenForPath } from '@dft/api';
import { AppHeader, AppMain, Page, Skeleton, TabNav, useToast, type TabItem } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { Bell } from '../notifications/Bell';
import { useSaveTimeZone } from '../notifications/data';
import { useI18n } from '../lib/i18n';
import { SheetsProvider, useSheets } from '../debts/sheets';
import { DebtSheets } from '../debts/DebtSheets';
import { supabase } from '../lib/supabase';
import { useOnline } from '../lib/online';
import { errorKey } from '../lib/errors';
import { useSync } from '../sync/SyncProvider';
import { usePhoto } from '../sync/usePhoto';
import { drafts } from '../lib/drafts';
import { devEnabled } from '../dev/states';
import { StateBanner } from '../dev/StateBanner';
import { ScreenBoundary } from '../lib/Loader';
import { isStandalone } from '../lib/sw';
import { InstallSheet } from './Install';
import { TourProvider } from '../tour/TourProvider';
import { tourDone } from '../tour/context';
import { guideForPath } from '../help/search';
import styles from './install.module.css';
import frame from './shell.module.css';
import { RouterLink } from '../lib/RouterLink';

// Their forms download right after the app shows, not before.
const SavingsSheets = lazy(() =>
  import('../savings/SavingsSheets').then((m) => ({ default: m.SavingsSheets })),
);
const SplitSheets = lazy(() =>
  import('../split/SplitSheets').then((m) => ({ default: m.SplitSheets })),
);

/** Signed-in frame: header and the five tabs (UI_UX_SPEC B4.1). Business is hidden when its
    feature is off; everything the old side menu held is on the More tab. */
export function Shell() {
  return (
    <SheetsProvider>
      <ShellFrame />
    </SheetsProvider>
  );
}

function ShellFrame() {
  const sheets = useSheets();
  useSaveTimeZone();
  const { t } = useI18n();
  const { profile, features, session } = useAuth();
  const online = useOnline();
  const toast = useToast();
  const uid = session?.user.id;
  const sync = useSync();
  const { waiting, memoryOnly, problems } = sync;
  const [welcome, setWelcome] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();

  const tabs = useMemo<TabItem[]>(() => {
    const all: (TabItem & { show: boolean })[] = [
      { key: 'home', label: t('nav_home'), icon: 'home', href: '/', show: true },
      { key: 'spend', label: t('nav_spend'), icon: 'spend', href: '/spend', show: true },
      { key: 'debts', label: t('nav_debts'), icon: 'debts', href: '/debts', show: true },
      {
        key: 'business',
        label: t('nav_biz'),
        icon: 'business',
        href: '/business',
        show: features.business,
      },
      { key: 'split', label: t('nav_split'), icon: 'split', href: '/split', show: features.split },
      { key: 'more', label: t('nav_more'), icon: 'more', href: '/more', show: true },
    ];
    return all
      .filter((x) => x.show)
      .map(({ key, label, icon, href }) => ({ key, label, icon, href }));
  }, [t, features]);
  // Home, Spend, Debts, Business and Split own their paths; every other page (Savings, Calendar,
  // reports, tools, settings, help) lives under More.
  const active =
    loc.pathname === '/' || loc.pathname === '/due'
      ? 'home'
      : (tabs.find((x) => x.key !== 'more' && x.href !== '/' && loc.pathname.startsWith(x.href))
          ?.key ?? 'more');
  const name = profile?.fullName ?? '';
  // Remember where the user is, to come back here if the session ends; once back, forget it.
  useEffect(() => {
    drafts.returnTo.track(loc.pathname + loc.search);
  }, [loc.pathname, loc.search]);
  useEffect(() => drafts.returnTo.clear(), []);
  // Usage tracking: log_screen on route change, skipping repeats of the same screen (§16).
  const lastScreen = useRef<string | null>(null);
  useEffect(() => {
    const s = screenForPath(loc.pathname);
    if (!s || s === lastScreen.current || !supabase) return;
    lastScreen.current = s;
    void logScreen(supabase, s).catch(() => {});
  }, [loc.pathname]);
  // Once, right after sign-up: "You're all set. Add the app to your phone" (§14.2).
  // The tour is offered first; the install welcome follows when it ends.
  const fromSignup = !!(loc.state as { welcome?: boolean } | null)?.welcome;
  const arrived = useRef(false);
  if (fromSignup) arrived.current = true;
  const [tourOffer, setTourOffer] = useState(false);
  const [tourOver, setTourOver] = useState(false);
  const welcomed = useRef(false);
  useEffect(() => {
    if (!arrived.current || !profile || welcomed.current) return;
    if (!tourOver && !tourDone(uid)) {
      setTourOffer(true);
      return;
    }
    welcomed.current = true;
    if (!profile.installPromptSeen && !isStandalone()) setWelcome(true);
  }, [fromSignup, profile, uid, tourOver]);
  const closeWelcome = () => {
    setWelcome(false);
    nav(loc.pathname, { replace: true, state: null });
    // Not offered again, offline too: kept on this phone and synced in the background.
    if (profile)
      void sync
        .enqueue(
          'install.seen',
          { userId: profile.id },
          { rows: [profile.id], label: { area: 'settings', title: t('in_title') } },
        )
        .catch((e: unknown) => toast.show(t(errorKey(e))));
  };
  const photo = usePhoto(profile);
  // Screens without a hero (an empty list, still loading) get a bare one for the actions.
  const [heroes, setHeroes] = useState(0);
  const register = useCallback(() => {
    setHeroes((n) => n + 1);
    return () => setHeroes((n) => n - 1);
  }, []);
  const onAdd = () => sheets.open({ kind: 'addMenu' });
  const onHelp = () => {
    const g = guideForPath(loc.pathname);
    nav(g ? `/help/guides/${g}` : '/help');
  };

  // They sit directly under the screen's hero.
  const banners = (
    <>
      {!online && (
        <p className={styles.banner} role="status">
          {t('sync_off_banner')}
          {waiting > 0 && (
            <>
              {' '}
              <b>{waiting === 1 ? t('sync_waiting_1') : t('sync_waiting_n', { n: waiting })}</b>
            </>
          )}
        </p>
      )}
      {online && problems.length > 0 && (
        <p className={styles.banner} role="status">
          <Link to="/sync">
            {problems.length === 1
              ? t('sync_problems_1')
              : t('sync_problems_n', { n: problems.length })}
          </Link>
        </p>
      )}
      {memoryOnly && (
        <p className={styles.banner} role="status">
          {t('sync_memory_only')}
        </p>
      )}
    </>
  );

  return (
    <TourProvider
      offerNow={tourOffer}
      onEnd={() => {
        setTourOffer(false);
        setTourOver(true);
      }}
    >
      <AppHeader
        appName={t('app')}
        homeHref="/"
        homeLabel={t('nav_home')}
        linkComponent={RouterLink}
        heroOnPhones
        user={{ name, avatarUrl: photo }}
        menuLabel={t('dr_menu')}
        avatarOpensDialog={false}
        onAvatarClick={() => nav('/more')}
        onAdd={onAdd}
        addLabel={t('add')}
        onHelp={onHelp}
        helpLabel={t('hp_btn')}
        right={<Bell />}
        nav={
          <TabNav items={tabs} active={active} label={t('dr_menu')} linkComponent={RouterLink} />
        }
      />
      <AppMain>
        <HeroContext.Provider
          value={{ actions: <HeroActions onHelp={onHelp} onAdd={onAdd} />, banners, register }}
        >
          {heroes === 0 && (
            <div className={frame.bare}>
              <HeroActions onHelp={onHelp} onAdd={onAdd} />
              {banners}
            </div>
          )}
          <Page pageKey={active ?? loc.pathname}>
            <ScreenBoundary resetKey={loc.pathname}>
              <Suspense fallback={<Skeleton label={t('loading')} />}>
                <Outlet />
              </Suspense>
            </ScreenBoundary>
          </Page>
        </HeroContext.Provider>
      </AppMain>
      <DebtSheets />
      {devEnabled && <StateBanner />}
      <Suspense fallback={null}>
        <SavingsSheets />
        {features.split && <SplitSheets />}
      </Suspense>
      <InstallSheet open={welcome} onClose={closeWelcome} welcome />
    </TourProvider>
  );
}
