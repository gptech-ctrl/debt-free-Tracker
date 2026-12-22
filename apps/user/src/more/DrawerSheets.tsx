import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CURRENCIES, type CurrencyCode } from '@dft/core';
import { deleteAccount } from '@dft/api';
import { ButtonRow, Button, ConfirmButton, Sheet, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { errorKey } from '../lib/errors';
import { useI18n } from '../lib/i18n';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { useSync } from '../sync/SyncProvider';
import styles from './more.module.css';

/** Saves the language or currency to the profile in the background; shown here at once. */
function useSavePrefs() {
  const { t } = useI18n();
  const { session } = useAuth();
  const sync = useSync();
  const toast = useToast();
  return (prefs: { lang?: 'en' | 'ml'; currency?: string }) => {
    if (!session) return;
    const userId = session.user.id;
    // Not kept on this phone (it is full): say so; it applies only until the profile reloads.
    void sync
      .enqueue(
        'prefs.save',
        { userId, prefs },
        { rows: [userId], label: { area: 'settings', title: t(prefs.lang ? 'dr_lang' : 'cur_h') } },
      )
      .catch((e: unknown) => toast.show(t(errorKey(e))));
  };
}

/** Currency list (§7.11 item 4). Display only. */
export function CurrencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, currency, setCurrency } = useI18n();
  const save = useSavePrefs();
  const pick = (c: CurrencyCode) => {
    setCurrency(c);
    save({ currency: c });
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('cur_h')} closeLabel={t('close')}>
      <p className="small muted">{t('cur_p')}</p>
      <div className={styles.curlist}>
        {(Object.keys(CURRENCIES) as CurrencyCode[]).map((k) => (
          <button
            key={k}
            type="button"
            className={styles.cur}
            aria-pressed={currency === k}
            onClick={() => pick(k)}
          >
            <span className={styles.sym} aria-hidden="true">
              {CURRENCIES[k][0].trim()}
            </span>
            <div>
              <div>
                <b>{k}</b>
              </div>
              <div className="small muted">{CURRENCIES[k][2]}</div>
            </div>
            <span aria-hidden="true">{currency === k ? '✓' : ''}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** English | മലയാളം switch, applied instantly and saved to the profile (§7.11 item 3). */
export function LangSwitch() {
  const { lang, setLang } = useI18n();
  const save = useSavePrefs();
  const pick = (l: 'en' | 'ml') => {
    setLang(l);
    save({ lang: l });
  };
  return (
    <span className={styles.langsw}>
      <button type="button" aria-pressed={lang === 'en'} onClick={() => pick('en')}>
        English
      </button>
      <button type="button" aria-pressed={lang === 'ml'} onClick={() => pick('ml')} lang="ml">
        മലയാളം
      </button>
    </span>
  );
}

/** Delete my account: confirm sheet, then two-tap (§7.11 item 12, §10.5). */
export function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { signOut } = useAuth();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  const online = useOnline();
  const go = async () => {
    if (!supabase) return;
    const r = await deleteAccount(supabase);
    if (!r.ok) return setErr(t(r.error));
    await signOut();
    nav('/signin', { replace: true });
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('del_acc_h')} closeLabel={t('close')}>
      <p>{t('del_acc_p')}</p>
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
      <ButtonRow>
        <ConfirmButton confirmLabel={t('del_sure')} disabled={!online} onConfirm={() => void go()}>
          {t('del_acc')}
        </ConfirmButton>
        <Button onClick={onClose}>{t('cancel')}</Button>
      </ButtonRow>
      <NeedsNet />
    </Sheet>
  );
}
