import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { savingsTabVisible } from '@dft/api';
import { Button, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { useSample } from '../lib/sample';
import { errorKey } from '../lib/errors';
import { useDebts } from '../debts/data';
import { doneKey, TourCtx, type TourApi } from './context';
import styles from './tour.module.css';

/** The six stops: where to go (if anywhere) and what to point at. A missing target centres the card. */
type Stop = { n: number; to: string | null; sel: string };
const STOPS: Stop[] = [
  { n: 1, to: '/', sel: '[data-tour="debtfree"]' },
  { n: 2, to: '/', sel: '[data-tour="add"]' },
  { n: 3, to: '/debts', sel: '[data-tour="debts"]' },
  { n: 4, to: '/spend', sel: '[data-tour="spend"]' },
  { n: 5, to: null, sel: 'nav a[href$="/savings"]' },
  { n: 6, to: null, sel: '[data-tour="help"]' },
];
const FIND_MS = 2500;

type Phase = null | { kind: 'offer' } | { kind: 'step'; i: number };

/** Guided tour: an offer, six spotlighted stops, then clear-or-keep for the sample data. */
export function TourProvider({
  children,
  offerNow,
  onEnd,
}: {
  children: ReactNode;
  /** Show the offer (after sign-up). */
  offerNow?: boolean;
  onEnd?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { session, features } = useAuth();
  const uid = session?.user.id;
  const debtsQ = useDebts();
  const sample = useSample();
  const toast = useToast();
  const { t } = useI18n();
  const nav = useNavigate();
  // The Savings stop only when the Savings tab is there.
  const stops = useMemo(
    () => STOPS.filter((s) => s.n !== 5 || savingsTabVisible(features)),
    [features],
  );
  const running = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setPhase(null);
    setLoaded(false);
    onEnd?.();
    // Back to whatever started it (Help's button), if it is still on the page.
    const el = opener.current;
    opener.current = null;
    if (el?.isConnected) el.focus();
  }, [onEnd]);

  const finish = useCallback(() => {
    try {
      if (uid) localStorage.setItem(doneKey(uid), 'done');
    } catch {
      /* private mode: the offer may come back, which is fine */
    }
    close();
  }, [uid, close]);

  const start = useCallback(async () => {
    if (running.current) return; // a second tap while samples load
    running.current = true;
    if (!opener.current && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
    setBusy(true);
    let ok = true;
    try {
      // Sample data only when there's nothing of their own, so every screen has something to show.
      let debts = debtsQ.data;
      if (!debts) {
        const r = await debtsQ.refetch();
        if (r.isError) {
          toast.show(t(errorKey(r.error)));
          ok = false;
        }
        debts = r.data;
      }
      if (ok && !(debts ?? []).some((d) => !d.isSample)) {
        ok = await sample.load({ quiet: true });
        if (ok) setLoaded(true);
      }
    } finally {
      setBusy(false);
      running.current = false;
    }
    // Couldn't get data to show: stop here (not marked done, so it can be tried again).
    if (ok) setPhase({ kind: 'step', i: 0 });
    else close();
  }, [debtsQ, sample, toast, t, close]);

  useEffect(() => {
    if (offerNow) setPhase((p) => p ?? { kind: 'offer' });
  }, [offerNow]);

  const api = useMemo<TourApi>(
    () => ({ start: () => void start(), offer: () => setPhase({ kind: 'offer' }) }),
    [start],
  );
  const own = (debtsQ.data ?? []).some((d) => !d.isSample);

  return (
    <TourCtx.Provider value={api}>
      {children}
      {busy && phase?.kind !== 'offer' && <div className={styles.shield} aria-hidden />}
      {phase?.kind === 'offer' && (
        <TourCard
          rect={null}
          title="tr_offer_h"
          text={own ? 'tr_offer_own' : 'tr_offer_p'}
          onEscape={finish}
          actions={(t) => (
            <>
              <Button onClick={finish}>{t('tr_skip')}</Button>
              <Button variant="primary" onClick={() => void start()} disabled={busy}>
                {t('tr_start')}
              </Button>
            </>
          )}
        />
      )}
      {phase?.kind === 'step' && (
        <Step
          stops={stops}
          i={phase.i}
          loaded={loaded}
          onGo={(i) => setPhase({ kind: 'step', i })}
          onSkip={finish}
          onClear={async () => {
            await sample.clear();
            finish();
            nav('/');
          }}
        />
      )}
    </TourCtx.Provider>
  );
}

/** First visible element for a selector, or null. */
function findVisible(sel: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function Step({
  stops,
  i,
  loaded,
  onGo,
  onSkip,
  onClear,
}: {
  stops: Stop[];
  i: number;
  loaded: boolean;
  onGo: (i: number) => void;
  onSkip: () => void;
  onClear: () => Promise<void>;
}) {
  const step = stops[i]!;
  const loc = useLocation();
  const nav = useNavigate();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (step.to && loc.pathname !== step.to) nav(step.to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  useEffect(() => {
    setReady(false);
    setRect(null);
    let el: HTMLElement | null = null;
    let late = 0;
    const t0 = Date.now();
    const measure = () => el && setRect(el.getBoundingClientRect());
    const poll = window.setInterval(() => {
      el = findVisible(step.sel);
      if (el || Date.now() - t0 > FIND_MS) {
        window.clearInterval(poll);
        if (el) {
          el.scrollIntoView({ block: 'center', inline: 'nearest' });
          measure();
          // Again once the screen's entry animation has settled.
          late = window.setTimeout(measure, 450);
        }
        setReady(true);
      }
    }, 80);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(late);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [i, step.sel, loc.pathname]);

  if (!ready) return <div className={styles.shield} aria-hidden />;
  const last = i === stops.length - 1;
  return (
    <TourCard
      rect={rect}
      label={['tr_of', { n: i + 1, m: stops.length }]}
      text={`tr_${step.n}`}
      onEscape={onSkip}
      focusKey={i}
      actions={(t) =>
        last ? (
          <>
            <Button onClick={() => onGo(i - 1)}>{t('tr_back')}</Button>
            {loaded ? (
              <>
                <Button onClick={onSkip}>{t('tr_keep')}</Button>
                <Button
                  variant="primary"
                  disabled={clearing}
                  onClick={() => {
                    setClearing(true);
                    void onClear();
                  }}
                >
                  {t('tr_clear')}
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={onSkip}>
                {t('tr_done')}
              </Button>
            )}
          </>
        ) : (
          <>
            <Button onClick={onSkip}>{t('tr_skip')}</Button>
            {i > 0 && <Button onClick={() => onGo(i - 1)}>{t('tr_back')}</Button>}
            <Button variant="primary" onClick={() => onGo(i + 1)}>
              {t('tr_next')}
            </Button>
          </>
        )
      }
    />
  );
}

type T = ReturnType<typeof useI18n>['t'];
type K = Parameters<T>[0];

function TourCard({
  rect,
  title,
  label,
  text,
  actions,
  onEscape,
  focusKey,
}: {
  rect: DOMRect | null;
  title?: string;
  label?: [string, Record<string, number>];
  text: string;
  actions: (t: T) => ReactNode;
  onEscape: () => void;
  focusKey?: number;
}) {
  const { t } = useI18n();
  const card = useRef<HTMLDivElement>(null);
  const hId = useId();
  const pId = useId();
  const [pos, setPos] = useState<React.CSSProperties>({});

  useEffect(() => {
    card.current?.focus();
  }, [focusKey]);

  // Below the target if it fits, else above; centred when there's no target.
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    if (!rect) {
      setPos({});
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - w / 2, 12), vw - w - 12);
    const below = rect.bottom + 14;
    const above = rect.top - 14 - h;
    const top = below + h <= vh - 12 || above < 12 ? below : above;
    setPos({ left, top: Math.max(Math.min(top, vh - h - 12), 12), transform: 'none' });
  }, [rect, text]);

  // Keys are caught on the whole page, so a click on the dimmed area can't lose Escape or the trap.
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = card.current;
      if (!c) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const f = [...c.querySelectorAll<HTMLElement>('button:not([disabled])')];
      if (!f.length) return;
      const first = f[0]!;
      const lastEl = f[f.length - 1]!;
      const a = document.activeElement;
      if (!c.contains(a)) {
        e.preventDefault();
        (e.shiftKey ? lastEl : first).focus();
      } else if (e.shiftKey && (a === first || a === c)) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && a === lastEl) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  const pad = 6;
  return (
    <div
      className={styles.layer}
      onMouseDown={(e) => {
        // A click on the dimmed page keeps focus in the card.
        if (!card.current?.contains(e.target as Node)) {
          e.preventDefault();
          card.current?.focus();
        }
      }}
    >
      {rect ? (
        <div
          className={styles.spot}
          aria-hidden
          style={{
            left: rect.left - pad,
            top: rect.top - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
          }}
        />
      ) : (
        <div className={styles.dim} aria-hidden />
      )}
      <div
        ref={card}
        className={rect ? styles.card : `${styles.card} ${styles.center}`}
        style={pos}
        role="dialog"
        aria-modal="true"
        aria-labelledby={hId}
        aria-describedby={pId}
        tabIndex={-1}
      >
        {title ? (
          <h2 id={hId} className={styles.title}>
            {t(title as K)}
          </h2>
        ) : (
          <p id={hId} className={styles.label}>
            {t('tr_label')} · {label ? t(label[0] as K, label[1]) : ''}
          </p>
        )}
        <p id={pId} className={styles.text}>
          {t(text as K)}
        </p>
        <div className={styles.actions}>{actions(t)}</div>
      </div>
    </div>
  );
}
