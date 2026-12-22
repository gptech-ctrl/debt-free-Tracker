import { useState, type FormEvent } from 'react';
import { checkNewPassword } from '@dft/core';
import { changePassword } from '@dft/api';
import { Button, PageTitle, Panel, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { FormError } from '../auth/AuthLayout';
import { PasswordField } from '../auth/PasswordField';
import { useFormError } from '../auth/useAuthError';
import { supabase } from '../lib/supabase';
import { ProfileMissing } from '../lib/Loader';
import { useI18n } from '../lib/i18n';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import styles from './more.module.css';

/** Drawer → Change password (§7.11 item 2). */
export function PasswordPage() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const toast = useToast();
  const err = useFormError();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  if (!profile || !supabase) return <ProfileMissing />;
  const client = supabase;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !online) return;
    if (!cur) return err.set(t('fx_cur_pw'), 'cur');
    const bad = checkNewPassword(pw, pw2);
    if (bad) return err.key(bad);
    err.clear();
    setBusy(true);
    const r = await changePassword(client, profile!.email, cur, pw);
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    setCur('');
    setPw('');
    setPw2('');
    toast.show(t('ok_pw'));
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
              name="cur"
              error={err.at('cur')}
            />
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
            <FormError>{err.error}</FormError>
            <div>
              <Button variant="primary" type="submit" disabled={busy || !online}>
                {t('pr_cpw')}
              </Button>
              <NeedsNet />
            </div>
          </form>
        </Panel>
      </div>
    </>
  );
}
