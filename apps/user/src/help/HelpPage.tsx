import { useEffect, useId, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Button, Field, Panel } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { useTour } from '../tour/context';
import { COMMON_FAQ, FAQ_COUNT, START_STEPS, visibleGuides } from './guides';
import { searchFaq, type GuideId } from './search';
import type { Key } from '@dft/i18n';
import toolStyles from '../tools/tools.module.css';
import styles from './help.module.css';

/** Help: Getting started, a guide per screen, and searchable questions. */
export function HelpPage() {
  const { t } = useI18n();
  return (
    <div className={`${toolStyles.wrap} ui-enter`}>
      <h1 className={styles.h1}>{t('hp_h')}</h1>
      <p className="muted" style={{ margin: '6px 0 0' }}>
        {t('hp_lead')}
      </p>
      <nav className={toolStyles.tabs} aria-label={t('hp_h')}>
        <NavLink to="/help/start">{t('hp_tab_start')}</NavLink>
        <NavLink to="/help/guides">{t('hp_tab_guides')}</NavLink>
        <NavLink to="/help/faq">{t('hp_tab_faq')}</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to="start" replace />} />
        <Route path="start" element={<Start />} />
        <Route path="guides" element={<Guides />} />
        <Route path="guides/:id" element={<Guides />} />
        <Route path="faq" element={<Faq />} />
        <Route path="*" element={<Navigate to="/help/start" replace />} />
      </Routes>
    </div>
  );
}

function Start() {
  const { t } = useI18n();
  const { features } = useAuth();
  const tour = useTour();
  const steps = START_STEPS.filter((s) => !s.flag || features[s.flag]);
  return (
    <>
      <p className={styles.lead}>{t('hp_start_lead')}</p>
      <ol className={styles.steps}>
        {steps.map((s, i) => (
          <li key={s.n}>
            <Link to={s.to} className={styles.step}>
              <span className={styles.num} aria-hidden>
                {i + 1}
              </span>
              <span>
                <b>{t(`hs_${s.n}_t` as Key)}</b>
                <span className="muted">{t(`hs_${s.n}_p` as Key)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Panel className={styles.tour}>
        <div>
          <b>{t('hp_tour')}</b>
          <p className="muted">{t('hp_tour_p')}</p>
        </div>
        <Button variant="primary" onClick={() => tour.start()}>
          {t('hp_tour')}
        </Button>
      </Panel>
      <p className={styles.more}>
        <Link to="/learn">{t('hp_learn')}</Link>
      </p>
    </>
  );
}

/** One open/close item; used for guides and questions. */
function Item({
  id,
  title,
  open,
  onToggle,
  children,
}: {
  id?: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const panel = useId();
  return (
    <section className={styles.item} id={id} data-open={open || undefined}>
      <h2 className={styles.itemH}>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span>{title}</span>
          <span className={styles.chev} aria-hidden />
        </button>
      </h2>
      <div id={panel} className={styles.body} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

function Guides() {
  const { t } = useI18n();
  const { features } = useAuth();
  const { id } = useParams<{ id: GuideId }>();
  const guides = useMemo(() => visibleGuides(features), [features]);
  const known = !id || guides.some((g) => g.id === id);
  const [open, setOpen] = useState<Set<string>>(() => new Set(id ? [id] : []));
  useEffect(() => {
    if (!id) return;
    setOpen((s) => new Set(s).add(id));
    // Wait a frame so the opened guide has its height before scrolling to it.
    const f = requestAnimationFrame(() =>
      document.getElementById(`guide-${id}`)?.scrollIntoView({ block: 'start' }),
    );
    return () => cancelAnimationFrame(f);
  }, [id]);
  const toggle = (g: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (!n.delete(g)) n.add(g);
      return n;
    });
  // A guide that doesn't exist or is switched off: show the list instead.
  if (!known) return <Navigate to="/help/guides" replace />;
  return (
    <>
      <p className={styles.lead}>{t('hp_guides_lead')}</p>
      <div className={styles.items}>
        {guides.map((g) => (
          <Item
            key={g.id}
            id={`guide-${g.id}`}
            title={t(`hg_${g.id}_t` as Key)}
            open={open.has(g.id)}
            onToggle={() => toggle(g.id)}
          >
            <p>{t(`hg_${g.id}_p` as Key)}</p>
            <ol className={styles.howto}>
              {t(`hg_${g.id}_s` as Key)
                .split('\n')
                .map((s) => (
                  <li key={s}>{s}</li>
                ))}
            </ol>
            <Link to={g.to} className={styles.open}>
              {t('hp_open')} →
            </Link>
          </Item>
        ))}
      </div>
    </>
  );
}

function Faq() {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const items = useMemo(
    () =>
      Array.from({ length: FAQ_COUNT }, (_, i) => ({
        n: i + 1,
        q: t(`hf_${i + 1}_q` as Key),
        a: t(`hf_${i + 1}_a` as Key),
      })),
    [t],
  );
  const shown = q.trim() ? searchFaq(q, items).map((i) => items[i]!) : items;
  const toggle = (n: number) =>
    setOpen((s) => {
      const x = new Set(s);
      if (!x.delete(n)) x.add(n);
      return x;
    });
  const list = (rows: typeof items) => (
    <div className={styles.items}>
      {rows.map((f) => (
        <Item key={f.n} title={f.q} open={open.has(f.n)} onToggle={() => toggle(f.n)}>
          <p>{f.a}</p>
        </Item>
      ))}
    </div>
  );
  return (
    <>
      <div className={styles.search}>
        <Field label={t('hp_faq_search')}>
          <input
            type="search"
            value={q}
            placeholder={t('hp_faq_ph')}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
          />
        </Field>
      </div>
      <p className="small muted" role="status" aria-live="polite">
        {q.trim() && shown.length > 0 ? t('hp_faq_n', { n: shown.length, m: items.length }) : ''}
      </p>
      {shown.length > 0 ? (
        list(shown)
      ) : (
        <div className={styles.none}>
          <p>
            <b>{t('hp_none', { q: q.trim() })}</b>
          </p>
          <p className="muted">{t('hp_none_try')}</p>
          {list(items.filter((f) => COMMON_FAQ.includes(f.n)))}
          <div className={styles.noneBtns}>
            <Button onClick={() => setQ('')}>{t('hp_clear')}</Button>
            <Link to="/help/guides" className={styles.open}>
              {t('hp_browse')} →
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
