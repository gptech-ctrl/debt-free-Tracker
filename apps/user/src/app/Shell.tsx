import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, type LinkProps } from 'react-router-dom';
import {
  avatarUrl,
  insertSpend,
  logScreen,
  markInstallPromptSeen,
  savingsTabVisible,
  screenForPath,
} from '@dft/api';
import {
  AppHeader,
  AppMain,
  Avatar,
  Drawer,
  DrawerItem,
  DrawerRow,
  DrawerSeparator,
  Page,
  Skeleton,
  Tag,
  useToast,
  TabNav,
  type TabItem,
  type TabLinkProps,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { Bell } from '../notifications/Bell';
import { useSaveTimeZone } from '../notifications/data';
import { useI18n } from '../lib/i18n';
import { SheetsProvider, useSheets } from '../debts/sheets';
import { DebtSheets } from '../debts/DebtSheets';
import { CurrencySheet, DeleteAccountSheet, LangSwitch } from '../more/DrawerSheets';
import { supabase } from '../lib/supabase';
import { useOnline } from '../lib/online';
import { outbox, useOutbox } from '../lib/outbox';
import { drafts } from '../lib/drafts';
import { devEnabled } from '../dev/states';
import { StateBanner } from '../dev/StateBanner';
import { useQueryClient } from '@tanstack/react-query';
import { ScreenBoundary } from '../lib/Loader';
import { isStandalone } from '../lib/sw';
import { InstallSheet } from './Install';
import { TourProvider } from '../tour/TourProvider';
import { tourDone } from '../tour/context';
import { guideForPath } from '../help/search';
import styles from './install.module.css';
import { BusinessDrawerItem } from '../business/DrawerItem';

// Their forms download right after the app shows, not before.
const SavingsSheets = lazy(() =>
  import('../savings/SavingsSheets').then((m) => ({ default: m.SavingsSheets })),
);
const SplitSheets = lazy(() =>
  import('../split/SplitSheets').then((m) => ({ default: m.SplitSheets })),
);

function RouterLink({ href, ...rest }: TabLinkProps) {
  return <Link to={href} {...(rest as Omit<LinkProps, 'to'>)} />;
}

/** Signed-in frame: header, tabs (features switched off are hidden, §6), drawer. Screens arrive in Phases 5–9. */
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
  const { t, currency } = useI18n();
  const { profile, features, signOut, refreshProfile, session } = useAuth();
  const online = useOnline();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = session?.user.id;
  const queued = useOutbox(uid);
  const waiting = queued.filter((q) => !q.failed).length;
  const [installOpen, setInstallOpen] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [curOpen, setCurOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const [drawer, setDrawer] = useState(false);

  const tabs = useMemo<TabItem[]>(() => {
    const all: (TabItem & { show: boolean })[] = [
      { key: 'home', label: t('nav_home'), icon: 'home', href: '/', show: true },
      { key: 'debts', label: t('nav_debts'), icon: 'debts', href: '/debts', show: true },
      {
        key: 'savings',
        label: t('nav_wealth'),
        icon: 'savings',
        href: '/savings',
        show: savingsTabVisible(features),
      },
      { key: 'split', label: t('nav_split'), icon: 'split', href: '/split', show: features.split },
      {
        key: 'calendar',
        label: t('nav_cal'),
        icon: 'calendar',
        href: '/calendar',
        show: features.calendar,
      },
    ];
    return all
      .filter((x) => x.show)
      .map(({ key, label, icon, href }) => ({ key, label, icon, href }));
  }, [t, features]);
  const active =
    tabs.find((x) => x.href !== '/' && loc.pathname.startsWith(x.href))?.key ??
    (loc.pathname === '/' ? 'home' : null);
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
    if (supabase && profile)
      void markInstallPromptSeen(supabase, profile.id).then(() => refreshProfile());
  };
  // The user signed in right now, read by a send already under way (see flush's isCurrent).
  const uidNow = useRef(uid);
  useEffect(() => {
    uidNow.current = uid;
  }, [uid]);
  // While expenses wait, try again every 30 s and when the app comes back to the front: the
  // 'online' event can fire before the link really works, and a send can time out while online.
  const [kick, setKick] = useState(0);
  useEffect(() => {
    if (!waiting || !online) return;
    const again = () => setKick((n) => n + 1);
    const vis = () => document.visibilityState === 'visible' && again();
    const h = setInterval(again, 30_000);
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(h);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [waiting, online]);
  // Back online (or opening the app): send expenses that were logged offline.
  useEffect(() => {
    if (!online || !uid || !supabase) return;
    const db = supabase;
    void outbox
      .flush(
        uid,
        (x) => insertSpend(db, x, uid),
        () => uidNow.current === uid,
      )
      .then(({ sent }) => {
        if (!sent) return;
        void qc.invalidateQueries({ queryKey: ['spends', uid] });
        toast.show(sent === 1 ? t('ob_sent_1') : t('ob_sent_n', { n: sent }));
        const failed = outbox.list(uid).filter((q) => q.failed).length;
        if (failed) toast.show(t('ob_failed_n', { n: failed }));
      });
  }, [online, uid, qc, toast, t, kick]);
  // Other changes need the internet (§14.3): stop the submit, keep the form open with what was
  // typed, and say so. Expense forms (data-offline-ok) still work: they queue.
  useEffect(() => {
    if (online) return;
    const stop = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-offline-ok]')) return;
      e.preventDefault();
      e.stopPropagation();
      toast.show(t('off_blocked'));
    };
    document.addEventListener('submit', stop, true);
    return () => document.removeEventListener('submit', stop, true);
  }, [online, toast, t]);
  const photo = supabase && profile ? avatarUrl(supabase, profile.avatarPath) : null;
  const go = (to: string) => {
    setDrawer(false);
    nav(to);
  };
  const adminUrl = import.meta.env.VITE_ADMIN_APP_URL as string | undefined;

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
        user={{ name, avatarUrl: photo }}
        menuLabel={t('dr_menu')}
        onAvatarClick={() => setDrawer(true)}
        onAdd={() => sheets.open({ kind: online ? 'addMenu' : 'spendAdd' })}
        addLabel={t('add')}
        onHelp={() => nav(`/help/guides/${guideForPath(loc.pathname)}`)}
        helpLabel={t('hp_btn')}
        right={<Bell />}
        nav={
          <TabNav items={tabs} active={active} label={t('dr_menu')} linkComponent={RouterLink} />
        }
      />
      <AppMain>
        {!online && (
          <p className={styles.banner} role="status">
            {t('off_banner')}
            {waiting > 0 && (
              <>
                {' '}
                <b>{waiting === 1 ? t('ob_waiting_1') : t('ob_waiting_n', { n: waiting })}</b>
              </>
            )}
          </p>
        )}
        <Page pageKey={active ?? loc.pathname}>
          <ScreenBoundary resetKey={loc.pathname}>
            <Suspense fallback={<Skeleton label={t('loading')} />}>
              <Outlet />
            </Suspense>
          </ScreenBoundary>
        </Page>
      </AppMain>
      <DebtSheets />
      {devEnabled && <StateBanner />}
      <Suspense fallback={null}>
        <SavingsSheets />
        {features.split && <SplitSheets />}
      </Suspense>
      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        label={t('dr_menu')}
        closeLabel={t('close')}
        header={
          <>
            <Avatar name={name} src={photo} size={56} />
            <div style={{ minWidth: 0 }}>
              <b>{name}</b>
              <div className="small muted" style={{ overflowWrap: 'anywhere' }}>
                {profile?.email}
              </div>
              <Tag>{t(profile?.role === 'admin' ? 'role_admin' : 'role_user')}</Tag>
            </div>
          </>
        }
      >
        <DrawerItem icon="profile" label={t('pr_h')} onClick={() => go('/profile')} />
        <DrawerItem icon="password" label={t('pr_cpw')} onClick={() => go('/password')} />
        <DrawerRow icon="lang" label={t('dr_lang')}>
          <LangSwitch />
        </DrawerRow>
        {features.currency && (
          <DrawerItem
            icon="currency"
            label={t('dr_cur')}
            right={currency}
            onClick={() => {
              setDrawer(false);
              setCurOpen(true);
            }}
          />
        )}
        <DrawerSeparator />
        {features.business && <BusinessDrawerItem onClick={() => go('/business')} />}
        {features.emi && <DrawerItem icon="emi" label={t('emi_calc')} onClick={() => go('/emi')} />}
        {features.prepay && (
          <DrawerItem icon="prepay" label={t('prepay')} onClick={() => go('/prepay')} />
        )}
        <DrawerItem icon="invest" label={t('sp_h')} onClick={() => go('/spend')} />
        <DrawerItem icon="data" label={t('rp_h')} onClick={() => go('/report')} />
        <DrawerItem icon="calendar" label={t('md_h')} onClick={() => go('/money-date')} />
        <DrawerItem icon="goal" label={t('lr_h')} onClick={() => go('/learn')} />
        <DrawerItem icon="savings" label={t('tl_title')} onClick={() => go('/tools/rules')} />
        <DrawerItem icon="data" label={t('data')} onClick={() => go('/data')} />
        <DrawerItem icon="reminders" label={t('dr_rem')} onClick={() => go('/reminders')} />
        <DrawerItem icon="help" label={t('hp_h')} onClick={() => go('/help')} />
        {!isStandalone() && (
          <DrawerItem
            icon="install"
            label={t('in_title')}
            onClick={() => {
              setDrawer(false);
              setInstallOpen(true);
            }}
          />
        )}
        {profile?.role === 'admin' && adminUrl && (
          <>
            <DrawerSeparator />
            <DrawerItem icon="admin" label={t('dr_admin')} href={adminUrl} external />
          </>
        )}
        <DrawerSeparator />
        <DrawerItem
          icon="signout"
          label={t('signout')}
          danger
          onClick={() => {
            setDrawer(false);
            void signOut().then(() => nav('/signin', { replace: true }));
          }}
        />
        <DrawerItem
          icon="del"
          label={t('del_acc')}
          danger
          onClick={() => {
            setDrawer(false);
            setDelOpen(true);
          }}
        />
      </Drawer>
      <CurrencySheet open={curOpen} onClose={() => setCurOpen(false)} />
      <DeleteAccountSheet open={delOpen} onClose={() => setDelOpen(false)} />
      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
      <InstallSheet open={welcome} onClose={closeWelcome} welcome />
    </TourProvider>
  );
}
