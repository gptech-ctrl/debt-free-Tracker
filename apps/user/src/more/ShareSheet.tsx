import { Button, Sheet, useToast } from '@dft/ui';
import { copyOrShow } from '../lib/copy';
import { useI18n } from '../lib/i18n';
import { appShareUrl, whatsappUrl } from '../lib/share';
import styles from './MorePage.module.css';

/** Sends the app's address and nothing else: no name, email or amounts. */
export function ShareSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const url = appShareUrl(
    window.location.origin,
    import.meta.env.BASE_URL,
    import.meta.env.VITE_SHARE_URL as string | undefined,
  );
  const text = t('rd_share_msg', { url });
  return (
    <Sheet open={open} onClose={onClose} title={t('rd_share_h')} closeLabel={t('close')}>
      <p className={styles.message}>{text}</p>
      <p className="small muted">{t('rd_share_private')}</p>
      <div className={styles.shareActions}>
        <a
          className={styles.whatsapp}
          href={whatsappUrl(text)}
          target="_blank"
          rel="noreferrer noopener"
        >
          {t('rd_share_wa')}
        </a>
        <Button
          onClick={() =>
            void copyOrShow(url).then((ok) => {
              if (ok) toast.show(t('rd_share_copied'));
            })
          }
        >
          {t('rd_share_copy')}
        </Button>
        {'share' in navigator && (
          <Button onClick={() => void navigator.share({ text }).catch(() => {})}>
            {t('rd_share_more')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
