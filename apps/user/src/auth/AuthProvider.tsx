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
} from '@dft/api';
import { supabase } from '../lib/supabase';
import { persister, queryClient } from '../lib/query';
import { useI18n } from '../lib/i18n';
import { isCurrency } from '../lib/money';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  session: Session | null;
  profile: MyProfile | null;
  features: Features;
  announcement: string;
  refreshProfile: () => Promise<MyProfile | null>;
  signOut: () => Promise<void>;
  /** Set when a disabled account was signed out; the sign-in screen shows it. */
  notice: 'err_disabled' | null;
  clearNotice: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang, setCurrency } = useI18n();
  const [status, setStatus] = useState<Status>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [features, setFeatures] = useState<Features>(() => featuresFromConfig(null));
  const [announcement, setAnnouncement] = useState('');
  const [notice, setNotice] = useState<'err_disabled' | null>(null);
  const userId = useRef<string | null>(null);

  const loadProfile = useCallback(
    async (uid: string) => {
      if (!supabase) return null;
      const p = await fetchMyProfile(supabase, uid);
      if (userId.current !== uid) return null;
      if (p?.disabled) {
        setNotice('err_disabled');
        await supabase.auth.signOut();
        return null;
      }
      setProfile(p);
      if (p) {
        setLang(p.lang);
        setCurrency(isCurrency(p.currency) ? p.currency : 'INR');
      }
      return p;
    },
    [setLang, setCurrency],
  );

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
      userId.current = uid;
      if (!uid) {
        setProfile(null);
        setStatus('signedOut');
        return;
      }
      // Home's data doesn't depend on the profile: fetch it at the same time, not after
      // (one round trip fewer between "Sign in" and Home on a slow connection).
      void queryClient.prefetchQuery({
        queryKey: ['debts', uid],
        queryFn: () => fetchDebts(client),
      });
      void queryClient.prefetchQuery({
        queryKey: ['plan', uid],
        queryFn: () => fetchPlanSettings(client),
      });
      // Load the profile before reporting signed-in, so guards see must-change and disabled.
      void loadProfile(uid).then(() => {
        if (userId.current === uid) setStatus('signedIn');
      });
    };
    void client.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = client.auth.onAuthStateChange((_event, s) => {
      // Defer: Supabase forbids awaiting other auth calls inside this callback.
      setTimeout(() => apply(s), 0);
    });
    return () => {
      sub.subscription.unsubscribe();
      void client.removeChannel(live);
    };
  }, [loadProfile]);

  const refreshProfile = useCallback(
    async () => (userId.current ? loadProfile(userId.current) : null),
    [loadProfile],
  );
  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    // Never show one user's cached data to the next (§12), in memory or offline storage.
    queryClient.clear();
    await persister.removeClient();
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
      notice,
      clearNotice,
    }),
    [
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
  return v;
}
