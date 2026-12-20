import { Link, useNavigate } from 'react-router-dom';
import { Button, ButtonRow, EmptyState, PageTitle, Panel } from '@dft/ui';
import { formatDate } from '@dft/core';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useMarkRead, useNotificationText, useNotifications } from './data';
import styles from './notifications.module.css';

/** The bell inbox (spec §5.3): newest first; tap opens the screen and marks the row read. */
export function NotificationsPage() {
  const { t, lang } = useI18n();
  const q = useNotifications();
  const mark = useMarkRead();
  const text = useNotificationText();
  const nav = useNavigate();
  const rows = q.data;
  if (!rows)
    return (
      <>
        <PageTitle lead={t('nt_lead')}>{t('nt_title')}</PageTitle>
        <Loader queries={[q]} variant="list" />
      </>
    );
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <>
      <PageTitle lead={t('nt_lead')}>{t('nt_title')}</PageTitle>
      {rows.length ? (
        <Panel>
          {unread > 0 && (
            <ButtonRow>
              <Button size="sm" onClick={() => mark.mutate('all')}>
                {t('nt_mark_all')}
              </Button>
            </ButtonRow>
          )}
          <ul className={styles.list} aria-label={t('nt_title')}>
            {rows.map((r) => {
              const { text: line, sub } = text(r);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={styles.item}
                    data-unread={r.read_at ? undefined : ''}
                    onClick={() => {
                      if (!r.read_at) mark.mutate([r.id]);
                      nav(r.url.startsWith('/') && !r.url.startsWith('//') ? r.url : '/');
                    }}
                  >
                    {!r.read_at && <span className="sr-only">{t('nt_unread')}: </span>}
                    <span className={styles.text}>
                      {sub && <span className={styles.sub}>{sub}</span>}
                      <span>{line}</span>
                    </span>
                    <span className={`small muted ${styles.when}`}>
                      {formatDate(new Date(r.created_at), lang)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : (
        <EmptyState title={t('nt_empty_t')}>{t('nt_empty_p')}</EmptyState>
      )}
      <p className="small">
        <Link to="/reminders">{t('nt_settings')}</Link>
      </p>
    </>
  );
}
