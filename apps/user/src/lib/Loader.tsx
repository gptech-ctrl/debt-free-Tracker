import { Component, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { errorKind } from '@dft/api';
import type { Key } from '@dft/i18n';
import { Button, EmptyState, Skeleton } from '@dft/ui';
import { useI18n } from './i18n';
import { errorKey } from './errors';
import { useAuth } from '../auth/AuthProvider';
import { useSheetsOptional } from '../debts/sheets';
import { useSignOutWarning } from '../sync/useSignOutWarning';
import styles from './loader.module.css';

/** The parts of a TanStack query result the loader needs. */
export interface LoadingQuery {
  error: unknown;
  isFetching: boolean;
  fetchStatus?: 'fetching' | 'paused' | 'idle';
  status?: 'pending' | 'error' | 'success';
  refetch: () => unknown;
}

/** After this long, the skeleton shows how far the load has got. */
export const PROGRESS_MS = 3_000;
/** After this long, a screen that is still loading offers "Try again" and a lighter option. */
export const SLOW_MS = 12_000;

/**
 * Placeholder while a screen's data loads, in the shape of the screen. Never spins forever:
 * after 3 s it shows real progress (requests done of total), after 12 s Try again and a
 * lighter option; a failed request says what went wrong and how to fix it; offline says what
 * still works.
 */
export function Loader({
  queries,
  variant = 'list',
  labels,
}: {
  queries: readonly (LoadingQuery | null | undefined)[];
  variant?: 'list' | 'hero' | 'form';
  /** What each query loads, for "still loading Investments". */
  labels?: readonly (Key | null)[];
}) {
  const { t } = useI18n();
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setMs(Date.now() - start), 500);
    return () => clearInterval(id);
  }, []);
  const qs = queries.filter((q): q is LoadingQuery => !!q);
  const failed = qs.find((q) => q.error && !q.isFetching);
  const paused = qs.some((q) => q.fetchStatus === 'paused');
  const retry = () => {
    setMs(0);
    for (const q of qs) void q.refetch();
  };
  if (failed) return <LoadFailed error={failed.error} retry={retry} />;
  if (paused) return <OfflineNotLoaded retry={retry} />;

  const total = qs.length;
  const done = qs.filter((q) => q.status === 'success').length;
  const waitingAt = queries.findIndex((q) => q && q.status !== 'success');
  const what = waitingAt >= 0 && labels?.[waitingAt] ? t(labels[waitingAt]!) : null;
  const multi = total > 1;
  const pct = multi ? Math.round((done / total) * 100) : undefined;
  return (
    <>
      {ms >= SLOW_MS && <SlowPanel retry={retry} />}
      {ms >= PROGRESS_MS && (
        <div className={styles.progress} aria-live="polite">
          <div
            className={styles.bar}
            role="progressbar"
            aria-label={t('loading')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <i
              className={pct === undefined ? styles.indeterminate : undefined}
              style={pct === undefined ? undefined : { width: `${Math.max(pct, 4)}%` }}
            />
          </div>
          <p className="small muted">
            {multi
              ? what
                ? t('ld_progress_w', { done, total, what })
                : t('ld_progress_n', { done, total })
              : t('ld_progress_1', { s: Math.floor(ms / 1000) })}
          </p>
        </div>
      )}
      <Skeleton variant={variant} label={t('loading')} />
    </>
  );
}

/** Another way out of a failed screen: Home, or a reload when already there. */
function OtherWay() {
  const { t } = useI18n();
  const loc = useLocation();
  return loc.pathname === '/' ? (
    <Button onClick={() => window.location.reload()}>{t('ld_reload')}</Button>
  ) : (
    <Link className={styles.link} to="/">
      {t('ld_home')}
    </Link>
  );
}

function LoadFailed({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  const { signOut, expire } = useAuth();
  const nav = useNavigate();
  const kind = errorKind(error);
  // A session that ended keeps drafts and comes back here after signing in; no access signs out.
  const out = useSignOutWarning(() => void signOut().then(() => nav('/signin', { replace: true })));
  // An ended session: the sign-out itself saves this screen and goes to sign-in; navigating
  // here first would save the wrong screen.
  const again = () => (kind === 'session' ? void expire() : out.tap());
  return (
    <div role="alert">
      <EmptyState
        title={t('ld_fail_h')}
        actions={
          kind === 'denied' || kind === 'session' ? (
            <>
              {out.warning && (
                <p className="small" role="alert">
                  {out.warning}
                </p>
              )}
              <Button variant="primary" onClick={again}>
                {t(kind === 'denied' ? 'ld_signin_again' : 'ld_signin')}
              </Button>
              <Button onClick={retry}>{t('try_again')}</Button>
            </>
          ) : (
            <>
              <Button variant="primary" onClick={retry}>
                {t('try_again')}
              </Button>
              <OtherWay />
            </>
          )
        }
      >
        {t(errorKey(error))}
      </EmptyState>
    </div>
  );
}

function OfflineNotLoaded({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  const sheets = useSheetsOptional();
  return (
    <div role="alert">
      <EmptyState
        title={t('ld_off_h')}
        actions={
          <>
            <Button variant="primary" onClick={retry}>
              {t('try_again')}
            </Button>
            {sheets && (
              <Button onClick={() => sheets.open({ kind: 'spendAdd' })}>{t('rp_log')}</Button>
            )}
          </>
        }
      >
        {t('ld_offline')} {t('ld_off_works')}
      </EmptyState>
    </div>
  );
}

function SlowPanel({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  const sheets = useSheetsOptional();
  return (
    <div role="alert" className={styles.slow}>
      <p>{t('ld_slow')}</p>
      <div className={styles.actions}>
        <Button variant="primary" onClick={retry}>
          {t('try_again')}
        </Button>
        {sheets ? (
          <Button onClick={() => sheets.open({ kind: 'spendAdd' })}>{t('ld_light')}</Button>
        ) : (
          <OtherWay />
        )}
      </div>
    </div>
  );
}

/**
 * Catches a screen that fails to open (usually its code couldn't download after an update or
 * on a bad connection) and offers to reload, instead of leaving a blank page.
 */
export class ScreenBoundary extends Component<
  { children: ReactNode; resetKey?: string },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey)
      this.setState({ failed: false });
  }
  override render() {
    return this.state.failed ? <ScreenFailed /> : this.props.children;
  }
}

function ScreenFailed() {
  const { t } = useI18n();
  return (
    <div role="alert">
      <EmptyState
        title={t('ld_fail_h')}
        actions={
          <>
            <Button variant="primary" onClick={() => window.location.reload()}>
              {t('ld_reload')}
            </Button>
            <a href="./">{t('ld_home')}</a>
          </>
        }
      >
        {t('ld_crash')}
      </EmptyState>
    </div>
  );
}

/** A screen that needs the profile, opened when it could not be loaded: why, and two ways on. */
export function ProfileMissing() {
  const { t } = useI18n();
  const { refreshProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  const retry = () => {
    setBusy(true);
    void refreshProfile()
      .catch(() => null)
      .then((p) => {
        setBusy(false);
        setFailed(!p);
      });
  };
  return (
    <div role="alert">
      <EmptyState
        title={t('pf_missing_h')}
        actions={
          <>
            <Button variant="primary" onClick={retry} disabled={busy}>
              {t('try_again')}
            </Button>
            <OtherWay />
          </>
        }
      >
        {t(offline ? 'pf_missing_off' : 'pf_missing')}
        {failed && ` ${t('pf_missing_still')}`}
      </EmptyState>
    </div>
  );
}
