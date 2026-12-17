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
  announcementFromConfig,
  featuresFromConfig,
  fetchMyProfile,
  type Features,
  type MyProfile,
  refreshEnded,
} from '@dft/api';
import { supabase, watchSession } from '../lib/supabase';
import { drafts } from '../lib/drafts';
import { errorKey, type ErrorMessageKey } from '../lib/errors';
import { queryClient } from '../lib/query';
import { useI18n } from '../lib/i18n';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  profile: MyProfile | null;
  features: Features;
  announcement: string;
  signOut: () => Promise<void>;
  /** The session can't be used any more: sign out, keeping drafts and the page to come back to. */
  expire: () => Promise<void>;
  notice: 'ad_noaccess' | 'err_disabled' | 'se_expired' | ErrorMessageKey | null;
  clearNotice: () => void;
}

const Ctx = createContext<AuthState | null>(null);

/** Admin session: members are signed out straight away with "no admin access" (§8.1). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useI18n();
  const [status, setStatus] = useState<Status>('loading');
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [features, setFeatures] = useState<Features>(() => featuresFromConfig(null));
  const [announcement, setAnnouncement] = useState('');
  const [notice, setNotice] = useState<AuthState['notice']>(null);
  const userId = useRef<string | null>(null);
  // Set while signing out on purpose (or turning someone away), so it isn't taken for expiry.
  const leaving = useRef(false);

  useEffect(() => {
    if (!supabase) {
      setStatus('signedOut');
      return;
    }
    const client = supabase;
    const loadConfig = () =>
      void client
        .from('app_config')
        .select('key, value')
        .in('key', ['features', 'announcement'])
        .then(({ data }) => {
          for (const r of data ?? []) {
            if (r.key === 'features') setFeatures(featuresFromConfig(r.value));
            if (r.key === 'announcement') setAnnouncement(announcementFromConfig(r.value));
          }
        });
    loadConfig();
    const live = client
      .channel(`admin_config:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_config' }, loadConfig)
      .subscribe();

    const apply = (uid: string | null) => {
      if (uid === userId.current && uid) return;
      const was = userId.current;
      userId.current = uid;
      drafts.setOwner(uid);
      if (!uid) {
        if (was && !leaving.current) {
          drafts.returnTo.save(was);
          setNotice((n) => n ?? 'se_expired');
          queryClient.clear();
        }
        leaving.current = false;
        setProfile(null);
        setStatus('signedOut');
        return;
      }
      void fetchMyProfile(client, uid).then(
        async (p) => {
          if (userId.current !== uid) return;
          if (!p || p.role !== 'admin' || p.disabled) {
            setNotice(p?.disabled ? 'err_disabled' : 'ad_noaccess');
            leaving.current = true;
            drafts.clearAll();
            await client.auth.signOut();
            return;
          }
          setProfile(p);
          setLang(p.lang);
          setStatus('signedIn');
        },
        // Couldn't check (no connection, server trouble): say that, not "no admin access".
        async (e: unknown) => {
          if (userId.current !== uid) return;
          setNotice(errorKey(e));
          leaving.current = true;
          await client.auth.signOut({ scope: 'local' });
        },
      );
    };
    void client.auth.getSession().then(({ data }) => apply(data.session?.user.id ?? null));
    // Data refused for the session: renew it once; if that fails, it has ended.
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
    const { data: sub } = client.auth.onAuthStateChange((_e, s) => {
      setTimeout(() => apply(s?.user.id ?? null), 0);
    });
    return () => {
      watchSession(null);
      sub.subscription.unsubscribe();
      void client.removeChannel(live);
    };
  }, [setLang]);

  const signOut = useCallback(async () => {
    leaving.current = true;
    drafts.clearAll();
    await supabase?.auth.signOut();
    queryClient.clear();
  }, []);
  const expire = useCallback(async () => {
    await supabase?.auth.signOut({ scope: 'local' });
  }, []);
  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<AuthState>(
    () => ({ status, profile, features, announcement, signOut, expire, notice, clearNotice }),
    [status, profile, features, announcement, signOut, expire, notice, clearNotice],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
