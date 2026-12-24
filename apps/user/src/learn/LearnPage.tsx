import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import {
  AppHeader,
  AppMain,
  Button,
  ButtonRow,
  Disclaimer,
  Panel,
  useToast,
  PageTitle,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { progressImage, shareImage } from '../habits/share';
import { QUIZ_ANSWERS, QUIZ_SECONDS } from './quiz';
import authStyles from '../auth/auth.module.css';
import toolStyles from '../tools/tools.module.css';
import styles from './learn.module.css';

/** Lesson → where to try it. `app: true` needs an account. */
const BASICS = [
  { k: 'l1', to: '/spend', app: true },
  { k: 'l2', to: '/tools/rules' },
  { k: 'l3', to: '/spend', app: true },
  { k: 'l4', to: '/spend', app: true },
  { k: 'l5', to: '/tools/loan' },
  { k: 'l6', to: '/tools/rules' },
  { k: 'l7', to: '/savings/investments', app: true },
  { k: 'l8', to: '/tools/small' },
  { k: 'l9', to: '/tools/hike' },
  { k: 'l10', to: '/money-date', app: true },
] as const;
const SAFETY = [
  { k: 's1', to: '/tools/rules' },
  { k: 's2', to: null },
  { k: 's3', to: '/savings/investments', app: true },
  { k: 's4', to: '/savings/investments', app: true },
  { k: 's5', to: '/debts', app: true },
  { k: 's6', to: null },
] as const;

/** Learn: Money basics (10 rules), Safety net, and the 60-second quiz. Open without an account. */
export function LearnPage() {
  const { t, lang, setLang } = useI18n();
  const { status, features } = useAuth();
  const signedIn = status === 'signedIn';
  // Signed in, the page sits inside the app frame (tabs, menu); signed out, it has its own header.
  const body = (
    <div className={`${toolStyles.wrap} ui-enter`}>
      <PageTitle lead={t('lr_lead')}>{t('lr_h')}</PageTitle>
      <nav className={toolStyles.tabs} aria-label={t('lr_h')}>
        <NavLink to="/learn/basics">{t('lr_m1')}</NavLink>
        <NavLink to="/learn/safety">{t('lr_m2')}</NavLink>
        <NavLink to="/learn/quiz">{t('qz_h')}</NavLink>
        <NavLink to="/tools/rules">{t('tl_title')}</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to="basics" replace />} />
        <Route
          path="basics"
          element={
            <Module
              title={t('lr_m1')}
              lead={t('lr_m1_p')}
              items={BASICS}
              signedIn={signedIn}
              signUp={features.registration}
              quiz
            />
          }
        />
        <Route
          path="safety"
          element={
            <Module
              title={t('lr_m2')}
              lead={t('lr_m2_p')}
              items={SAFETY}
              signedIn={signedIn}
              signUp={features.registration}
            />
          }
        />
        <Route path="quiz" element={<Quiz />} />
        <Route path="*" element={<Navigate to="/learn/basics" replace />} />
      </Routes>
      <Disclaimer>{t('b_disc')}</Disclaimer>
    </div>
  );
  if (signedIn) return body;
  return (
    <>
      <AppHeader
        appName={t('app')}
        right={
          <span className={toolStyles.head}>
            <Link className={toolStyles.headLink} to="/signin">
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

function Module({
  title,
  lead,
  items,
  signedIn,
  signUp,
  quiz,
}: {
  title: string;
  lead: string;
  items: readonly { k: string; to: string | null; app?: boolean }[];
  signedIn: boolean;
  signUp: boolean;
  quiz?: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      <h2 className={styles.h2}>{title}</h2>
      <p className="muted" style={{ marginTop: 4 }}>
        {lead}
      </p>
      <ol className={styles.cards}>
        {items.map((x, i) => (
          <li key={x.k} className={styles.card} data-lesson={x.k}>
            <span className={styles.n} aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <h3>{t(`${x.k}_t` as 'l1_t')}</h3>
              <p>{t(`${x.k}_p` as 'l1_p')}</p>
              {x.to && (
                <Link
                  className={styles.try}
                  to={x.app && !signedIn ? (signUp ? '/signup' : '/signin') : x.to}
                >
                  {x.app && !signedIn && signUp ? t('lr_try_acc') : t('lr_try')}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
      {quiz && (
        <Panel className={styles.cta}>
          <p style={{ margin: '0 0 10px', fontWeight: 600 }}>{t('qz_cta')}</p>
          <Link className={styles.try} to="/learn/quiz">
            {t('qz_start')}
          </Link>
        </Panel>
      )}
    </>
  );
}

type Phase = 'ready' | 'run' | 'done';

function shuffle(a: number[]): number[] {
  const r = [...a];
  for (let k = r.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    [r[k], r[j]] = [r[j]!, r[k]!];
  }
  return r;
}

function Quiz() {
  const { t } = useI18n();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('ready');
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [left, setLeft] = useState(QUIZ_SECONDS);
  // Options are shown in a new random order each time, so the answer isn't always in one place.
  const [orders, setOrders] = useState<number[][]>([]);
  const ends = useRef(0);
  const n = QUIZ_ANSWERS.length;

  useEffect(() => {
    if (phase !== 'run') return;
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((ends.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setPhase('done');
    }, 250);
    return () => window.clearInterval(id);
  }, [phase]);

  const start = () => {
    ends.current = Date.now() + QUIZ_SECONDS * 1000;
    setAnswers(Array(n).fill(null));
    setOrders(QUIZ_ANSWERS.map(() => shuffle([0, 1, 2])));
    setI(0);
    setLeft(QUIZ_SECONDS);
    setPhase('run');
  };
  const pick = (a: number) => {
    const next = [...answers];
    next[i] = a;
    setAnswers(next);
    if (i + 1 < n) setI(i + 1);
    else setPhase('done');
  };
  const score = answers.filter((a, k) => a === QUIZ_ANSWERS[k]).length;

  async function share() {
    const blob = await progressImage(
      t('qz_share_title', { n: score }),
      [{ label: t('qz_h'), value: `${score}/${n}` }],
      t('app'),
    );
    const r = blob
      ? await shareImage(blob, 'money-quiz.png', t('qz_share_title', { n: score }))
      : 'failed';
    if (r === 'saved') toast.show(t('pg_saved'));
    if (r === 'failed') toast.show(t('pg_share_failed'));
  }

  if (phase === 'ready')
    return (
      <Panel title={t('qz_h')}>
        <p style={{ marginTop: 0 }}>{t('qz_p', { n, s: QUIZ_SECONDS })}</p>
        <ButtonRow>
          <Button variant="primary" onClick={start}>
            {t('qz_start')}
          </Button>
        </ButtonRow>
      </Panel>
    );

  if (phase === 'run') {
    const q = `qz_q${i + 1}` as 'qz_q1';
    return (
      <Panel>
        <div className={styles.hud}>
          <span>{t('qz_of', { i: i + 1, n })}</span>
          <span className={left <= 10 ? styles.hurry : undefined} role="timer" aria-live="off">
            {t('qz_left', { s: left })}
          </span>
        </div>
        <h2 className={styles.q}>{t(q)}</h2>
        <div className={styles.opts} role="group" aria-label={t(q)}>
          {(orders[i] ?? [0, 1, 2]).map((a) => (
            <button key={a} type="button" className={styles.opt} onClick={() => pick(a)}>
              {t(`${q}_${'abc'[a]}` as 'qz_q1_a')}
            </button>
          ))}
        </div>
      </Panel>
    );
  }

  return (
    <Panel title={t('qz_done_h')}>
      <p className={styles.score} role="status">
        {t('qz_score', { s: score, n })}
      </p>
      <p>{score === n ? t('qz_perfect') : score >= 7 ? t('qz_good') : t('qz_more')}</p>
      <ButtonRow>
        <Button variant="primary" onClick={() => void share()}>
          {t('qz_share')}
        </Button>
        <Button onClick={start}>{t('qz_again')}</Button>
      </ButtonRow>
      <ol className={styles.review}>
        {QUIZ_ANSWERS.map((right, k) => {
          const q = `qz_q${k + 1}` as 'qz_q1';
          const mine = answers[k];
          const ok = mine === right;
          return (
            <li key={k} data-correct={ok}>
              <b>{t(q)}</b>
              <span className={ok ? styles.ok : styles.bad}>
                {ok ? '✓ ' : '✗ '}
                {t(`${q}_${'abc'[right]}` as 'qz_q1_a')}
                {mine === null && ` · ${t('qz_skipped')}`}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="small">
        <Link to="/learn/basics">{t('qz_back')}</Link>
      </p>
    </Panel>
  );
}
