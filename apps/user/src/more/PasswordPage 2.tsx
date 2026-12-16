import { useState, type FormEvent } from 'react';
import { checkNewPassword } from '@dft/core';
import { changePassword, createRecoveryCode } from '@dft/api';
import { Button, ButtonRow, PageTitle, Panel, Sheet, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { FormError } from '../auth/AuthLayout';
import { PasswordField } from '../auth/PasswordField';
import { useFormError } from '../auth/useAuthError';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { copyText } from '../lib/sample';
import styles from './more.module.css';

/** Drawer → Change password, with the recovery code panel (§7.11 item 2). */
export function PasswordPage() {
  const { t } = useI18n();
  const { profile, features } = useAuth();
  const toast = useToast();
  const err = useFormError();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  if (!profile || !supabase) return null;
  const client = supabase;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const bad = checkNewPassword(pw, pw2);
    if (bad) return err.set(t(bad));
    err.clear();
    setBusy(true);
    const r = await changePassword(client, profile!.email, cur, pw);
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    setCur('');
    setPw('');
    setPw2('');
    toast.show(t('pw_changed'));
  }

  async function newCode() {
    const r = await createRecoveryCode(client);
    if (r.ok) setCode(r.code);
    else toast.show(t(r.error));
  }

  return (
    <>
      <PageTitle>{t('pr_cpw')}</PageTitle>
      <div className={styles.wrap}>
        <Panel>
          <form className={styles.stack} onSubmit={submit} noValidate>
            <PasswordField
              label={t('pr_cur')}
              value={cur}
              onChange={setCur}
              autoComplete="current-password"
            />
            <PasswordField
              label={t('fp_newpw')}
              value={pw}
              onChange={setPw}
              autoComplete="new-password"
              meter
            />
            <PasswordField
              label={t('au_confirm')}
              value={pw2}
              onChange={setPw2}
              autoComplete="new-password"
            />
            <FormError>{err.error}</FormError>
            <div>
              <Button variant="primary" type="submit" disabled={busy}>
                {t('pr_cpw')}
              </Button>
            </div>
          </form>
        </Panel>
        {features.recovery && (
          <Panel>
            <h2>{t('fp_rc')}</h2>
            <p className="small muted">{t('rc_p')}</p>
            <p className="small muted">{t('pr_rc_p')}</p>
            <Button onClick={() => void newCode()}>{t('pr_rc_new')}</Button>
          </Panel>
        )}
      </div>
      <Sheet open={!!code} onClose={() => setCode(null)} title={t('rc_h')} closeLabel={t('close')}>
        <p className="muted">{t('rc_p')}</p>
        <div className={styles.rcode} data-testid="recovery-code">
          {code}
        </div>
        <ButtonRow>
          <Button
            onClick={() => void copyText(code ?? '').then((ok) => ok && toast.show(t('copied')))}
          >
            {t('copy')}
          </Button>
          <Button variant="primary" onClick={() => setCode(null)}>
            {t('rc_done')}
          </Button>
        </ButtonRow>
      </Sheet>
    </>
  );
}
