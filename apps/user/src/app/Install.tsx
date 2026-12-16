import { useEffect, useState } from 'react';
import { Button, ButtonRow, Note, Sheet, useToast } from '@dft/ui';
import type { Key } from '@dft/i18n';
import { useI18n } from '../lib/i18n';
import {
  framed,
  onInstalled,
  platform,
  promptInstall,
  useCanPrompt,
  type Platform,
} from '../lib/install';
import { isStandalone } from '../lib/sw';
import { copyText } from '../lib/sample';
import styles from './install.module.css';

const STEPS: Record<Platform, Key[]> = {
  ios: ['in_ios1', 'in_ios2', 'in_ios3'],
  android: ['in_and1', 'in_and2', 'in_and3'],
  macsafari: ['in_mac1', 'in_mac2'],
  desktop: ['in_desk1', 'in_desk2'],
  firefox: ['in_ff1'],
  inapp: ['in_iab1', 'in_iab2', 'in_iab3'],
};

/** Install sheet (§14.2): one tap where the browser allows it, otherwise steps for the platform. */
export function InstallSheet({
  open,
  onClose,
  welcome,
}: {
  open: boolean;
  onClose: () => void;
  welcome?: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const can = useCanPrompt();
  const p = platform();
  useEffect(() => {
    onInstalled(() => {
      onClose();
      toast.show(t('in_done'));
    });
    return () => onInstalled(null);
  }, [onClose, toast, t]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(welcome ? 'in_welcome' : 'in_title')}
      closeLabel={t('close')}
    >
      <div className={styles.head}>
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={64} height={64} />
        <div>
          <b style={{ fontSize: 18 }}>{t('app')}</b>
          <div className="small muted">{t('in_sub')}</div>
        </div>
      </div>
      <ul className={`${styles.ben} small`}>
        {(['in_b1', 'in_b2', 'in_b3'] as const).map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      {can ? (
        <div>
          <Button variant="primary" className={styles.now} onClick={() => void promptInstall()}>
            {t('in_now')}
          </Button>
          <p className="small muted" style={{ textAlign: 'center', margin: '8px 0 0' }}>
            {t('in_now_d')}
          </p>
        </div>
      ) : (
        <>
          <h3 style={{ fontSize: 16, margin: '14px 0 8px' }}>{t(`in_how_${p}` as Key)}</h3>
          <ol className={styles.steps}>
            {STEPS[p].map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ol>
          {p === 'inapp' && (
            <Button
              style={{ marginTop: 10 }}
              onClick={() =>
                void copyText(location.href.split('#')[0]!).then((ok) =>
                  toast.show(t(ok ? 'copied' : 'copy_fail')),
                )
              }
            >
              {t('in_copy')}
            </Button>
          )}
        </>
      )}
      {framed() && <Note>{t('in_framed')}</Note>}
      <ButtonRow>
        <Button onClick={onClose}>{t(welcome ? 'in_later' : 'cancel')}</Button>
      </ButtonRow>
    </Sheet>
  );
}

/** "Get the app" card under the sign-in and sign-up forms. Hidden when installed. */
export function InstallStrip() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (isStandalone()) return null;
  return (
    <>
      <button type="button" className={styles.strip} onClick={() => setOpen(true)}>
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={36} height={36} />
        <span>
          <b>{t('in_strip')}</b>
          <span className="small muted">{t('in_strip_d')}</span>
        </span>
        <span className={styles.go}>{t('in_get')}</span>
      </button>
      <InstallSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
