import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { checkNewPassword } from '@dft/core';
import { setNewPassword } from '@dft/api';
import { Button, useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from './AuthProvider';
import { AuthLayout, FormError } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { useFormError } from './useAuthError';
import { useSignOutWarning } from '../sync/useSignOutWarning';
import styles from './auth.module.css';

/** Must change password (§10.2): after an admin set a temporary password. */
export function SetPassword() {
  const { t } = useI18n();
  const { refreshProfile, signOut } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const err = useFormError();
  const out = useSignOutWarning(() => void signOut());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    const bad = checkNewPassword(pw, pw2);
    if (bad) return err.key(bad);
    setBusy(true);
    const r = await setNewPassword(supabase, pw);
    if (!r.ok) {
      setBusy(false);
      return err.fromFailure(r);
    }
    await refreshProfile();
    setBusy(false);
    toast.show(t('pw_changed'));
    nav('/', { replace: true });
  }

  return (
    <AuthLayout>
      <h1>{t('mc_h')}</h1>
      <p className={styles.lead}>{t('mc_p')}</p>
      <FormError>{err.error}</FormError>
      <form className={styles.form} onSubmit={submit} noValidate>
        <PasswordField
          label={t('fp_newpw')}
          value={pw}
          onChange={setPw}
          autoComplete="new-password"
          meter
          name="pw"
          error={err.at('pw')}
        />
        <PasswordField
          label={t('au_confirm')}
          value={pw2}
          onChange={setPw2}
          autoComplete="new-password"
          name="pw2"
          error={err.at('pw2')}
        />
        <Button variant="primary" type="submit" disabled={busy}>
          {t('save')}
        </Button>
      </form>
      {out.warning && (
        <p className="small" role="alert">
          {out.warning}
        </p>
      )}
      <p className={styles.foot}>
        <button type="button" className={styles.link} onClick={out.tap}>
          {t('signout')}
        </button>
      </p>
    </AuthLayout>
  );
}
