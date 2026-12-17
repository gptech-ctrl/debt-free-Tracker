import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { logLogin, signIn } from '@dft/api';
import { Button, Checkbox, Field } from '@dft/ui';
import { remember, supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { pendingSignup } from '../lib/flow';
import { drafts } from '../lib/drafts';
import { useAuth } from './AuthProvider';
import { AuthLayout, FormError, InfoNote } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { Turnstile, captchaRequired, type TurnstileHandle } from './Turnstile';
import { useFormError } from './useAuthError';
import { InstallStrip } from '../app/Install';
import styles from './auth.module.css';

export function SignIn() {
  const { t } = useI18n();
  const { features, notice, clearNotice } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const info = (loc.state as { info?: 'fp_done' } | null)?.info;
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [keep, setKeep] = useState(remember.getRememberMe());
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const captcha = useRef<TurnstileHandle>(null);
  const err = useFormError();
  // A session that ended is not an error the user made: say what happened, calmly.
  const [expired, setExpired] = useState(
    () => notice === 'se_expired' || drafts.returnTo.pending(),
  );

  useEffect(() => {
    if (notice === 'se_expired') {
      setExpired(true);
      clearNotice();
    } else if (notice) {
      err.set(t(notice));
      clearNotice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    if (!id.trim()) return err.set(t('fx_id'), 'id');
    if (!pw) return err.set(t('fx_pw'), 'pw');
    if (captchaRequired() && !token) return err.set(t('err_captcha'));
    err.clear();
    setBusy(true);
    remember.setRememberMe(keep);
    const r = await signIn(supabase, { identifier: id, password: pw, captchaToken: token });
    captcha.current?.reset();
    setBusy(false);
    if (!r.ok) {
      if (r.needsVerify && r.vars?.email) {
        pendingSignup.set({ email: String(r.vars.email) });
        return nav('/verify');
      }
      return err.fromFailure(r);
    }
    void logLogin(supabase, 'user');
    // The auth provider takes over: must-change goes to /set-password, otherwise Home.
  }

  return (
    <AuthLayout>
      <h1>{t('au_welcome')}</h1>
      <p className={styles.lead}>{t('au_sub')}</p>
      <InfoNote>{info ? t(info) : expired ? t('se_expired') : null}</InfoNote>
      <FormError>{err.error}</FormError>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field label={t('au_id')} error={err.at('id')}>
          <input
            name="id"
            type="text"
            autoComplete="username"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
        </Field>
        <PasswordField
          label={t('au_pw')}
          value={pw}
          onChange={setPw}
          autoComplete="current-password"
          name="pw"
          error={err.at('pw')}
        />
        <Checkbox
          label={t('au_remember')}
          checked={keep}
          onChange={(e) => setKeep(e.target.checked)}
        />
        <Turnstile ref={captcha} onToken={setToken} />
        <Button variant="primary" type="submit" disabled={busy}>
          {t('au_signin')}
        </Button>
      </form>
      <p className={styles.foot}>
        <Link className={styles.link} to="/forgot">
          {t('au_forgot')}
        </Link>
      </p>
      <p className={styles.foot}>
        <Link className={styles.link} to="/tools/rules">
          {t('tl_open')}
        </Link>
        {' · '}
        <Link className={styles.link} to="/learn">
          {t('lr_open')}
        </Link>
      </p>
      <InstallStrip />
      {features.registration && (
        <p className={styles.foot}>
          {t('au_noacc')}{' '}
          <Link className={styles.link} to="/signup">
            {t('au_create')}
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
