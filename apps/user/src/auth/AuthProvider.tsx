import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  featuresFromConfig,
  announcementFromConfig,
  fetchDebts,
  fetchMyProfile,
  fetchPlanSettings,
  type Features,
  type MyProfile,
  type Session,
  refreshEnded,
} from '@dft/api';
import { useQuery } from '@tanstack/react-query';
import { supabase, watchSession } from '../lib/supabase';
import { drafts } from '../lib/drafts';
import { persister, queryClient } from '../lib/query';
import { useI18n } from '../lib/i18n';
import { isCurrency } from '../lib/money';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/settings'; // how waiting profile changes show

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  session: Session | null;
  profile: MyProfile | null;
  features: Features;
  announcement: string;
  refreshProfile: () => Promise<MyProfile | null>;
  signOut: () => Promise<void>;
  /**
   * The session can't be used any more: sign out but keep what was typed and where the user was,
   * to bring them back after signing in again.
   */
  expire: () => Promise<void>;
  /** Why the user is on the sign-in screen: a disabled account, or a session that ended. */
  notice: 'err_disabled' | 'se_expired' | null;
  clearNotice: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [features, setFeatures] = useState<Features>(() => featuresFromConfig(null));
  const [announcement, setAnnouncement] = useState('');
  const [notice, setNotice] = useState<'err_disabled' | 'se_expired' | null>(null);
  const userId = useRef<string | null>(null);
  // Set while signing out on purpose, so that isn't mistaken for a session that ended.
  const leaving = useRef(false);

  const loadProfile = useCallback(async (uid: string) => {
    if (!supabase) return null;
    // Opened with no connection: carry on with the last profile seen on this device, so the
    // saved data can be read offline at once (not after the request's retries give up).
    const saved = () => queryClient.getQueryData<MyProfile | null>(['me', uid]) ?? null;
    let p: MyProfile | null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) p = saved();
    else
      try {
        p = await fetchMyProfile(supabase, uid);
        queryClient.setQueryData(['me', uid], p);
      } catch {
        // No connection or a server problem: the last profile seen here, until it can load.
        p = saved();
      }
    if (userId.current !== uid) return null;
    if (p?.disabled) {
      setNotice('err_disabled');
      leaving.current = true;
      drafts.clearAll();
      await supabase.auth.signOut();
      return null;
    }
    // Its language and currency are applied by <ProfilePrefs>, with waiting changes over them.
    setProfile(p);
    return p;
  }, []);

  useEffect(() => {
    if (!supabase) {
      setStatus('signedOut');
      return;
    }
    const client = supabase;
    const applyConfig = (rows: { key: string; value: unknown }[] | null) => {
      for (const r of rows ?? []) {
        if (r.key === 'features') setFeatures(featuresFromConfig(r.value));
        if (r.key === 'announcement') setAnnouncement(announcementFromConfig(r.value));
      }
    };
    const loadConfig = () =>
      void client
        .from('app_config')
        .select('key, value')
        .in('key', ['features', 'announcement'])
        .then(({ data }) => applyConfig(data));
    loadConfig();
    // Live updates: admin changes appear without a reload (§12).
    const live = client
      .channel(`app_config:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_config' }, loadConfig)
      .subscribe();

    const apply = (s: Session | null) => {
      setSession(s);
      const uid = s?.user.id ?? null;
      if (uid === userId.current && uid) return;
      const was = userId.current;
      userId.current = uid;
      drafts.setOwner(uid);
      if (!uid) {
        // Signed out without asking (token expired and couldn't be renewed, or ended elsewhere):
        // remember where they were; drafts stay, tagged with who typed them.
        if (was && !leaving.current) {
          drafts.returnTo.save(was);
          setNotice((n) => n ?? 'se_expired');
          queryClient.clear();
          void persister.removeClient();
        }
        leaving.current = false;
        setProfile(null);
        setStatus('signedOut');
        return;
      }
      // Home's data doesn't depend on the profile: fetch it at the same time, not after
      // (one round trip fewer between "Sign in" and Home on a slow connection).
      void queryClient.prefetchQuery({
        queryKey: ['debts', uid],
        queryFn: () => fetchDebts(client, uid),
      });
      void queryClient.prefetchQuery({
        queryKey: ['plan', uid],
        queryFn: () => fetchPlanSettings(client, uid),
      });
      // Load the profile before reporting signed-in, so guards see must-change and disabled.
      void loadProfile(uid)
        .catch(() => null)
        .then(() => {
          if (userId.current === uid) setStatus('signedIn');
        });
    };
    void client.auth.getSession().then(({ data }) => apply(data.session));
    // Data refused for the session: try renewing it once; if that fails too, it has ended.
    let checking = false;
    watchSession(() => {
      if (checking || !userId.current) return;
      checking = true;
      void client.auth
        .refreshSession()
        .then(async ({ error }) => {
          // A dropped connection isn't an ended session: keep it, the next request tries again.
          if (refreshEnded(error) && userId.current) await client.auth.signOut({ scope: 'local' });
        })
        .finally(() => {
          checking = false;
        });
    });
    const { data: sub } = client.auth.onAuthStateChange((_event, s) => {
      // Defer: Supabase forbids awaiting other auth calls inside this callback.
      setTimeout(() => apply(s), 0);
    });
    return () => {
      watchSession(null);
      sub.subscription.unsubscribe();
      void client.removeChannel(live);
    };
  }, [loadProfile]);

  const refreshProfile = useCallback(
    async () => (userId.current ? loadProfile(userId.current) : null),
    [loadProfile],
  );
  // A profile change from this phone landed (the sync refetches ['profile', uid]): load it, so the
  // waiting change it showed is replaced by the saved profile, never the old one.
  useQuery({
    queryKey: ['profile', session?.user.id],
    queryFn: async () => (await refreshProfile(), Date.now()),
    enabled: !!session,
    initialData: 0,
    staleTime: Infinity,
  });
  // Back online after opening offline: fetch the up-to-date profile.
  useEffect(() => {
    const on = () => void refreshProfile().catch(() => null);
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [refreshProfile]);
  const signOut = useCallback(async () => {
    leaving.current = true;
    drafts.clearAll();
    const out = await supabase?.auth.signOut();
    // Offline the server can't be told, and the session would stay: sign out of this phone.
    if (out?.error) await supabase?.auth.signOut({ scope: 'local' });
    // Never show one user's cached data to the next (§12), in memory or offline storage.
    queryClient.clear();
    await persister.removeClient();
  }, []);
  const expire = useCallback(async () => {
    await supabase?.auth.signOut({ scope: 'local' });
  }, []);
  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<AuthState>(
    () => ({
      status,
      session,
      profile,
      features,
      announcement,
      refreshProfile,
      signOut,
      expire,
      notice,
      clearNotice,
    }),
    [
      expire,
      status,
      session,
      profile,
      features,
      announcement,
      refreshProfile,
      signOut,
      notice,
      clearNotice,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  // With the profile changes still waiting on this phone shown over it.
  const profile = useOverlaid('profile', v.profile) ?? null;
  return useMemo(() => (profile === v.profile ? v : { ...v, profile }), [v, profile]);
}

/** The profile's language and currency, a change still waiting to sync included, used by the app. */
export function ProfilePrefs() {
  const { profile } = useAuth();
  const { setLang, setCurrency } = useI18n();
  useEffect(() => {
    if (!profile) return;
    setLang(profile.lang);
    setCurrency(isCurrency(profile.currency) ? profile.currency : 'INR');
  }, [profile, setLang, setCurrency]);
  return null;
}
