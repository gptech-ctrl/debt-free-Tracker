import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { hasAccounts, logLogin, signIn } from '@dft/api';
import { Button, Checkbox, Field } from '@dft/ui';
import { remember, supabase, userAppUrl } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from './AuthProvider';
import { drafts } from '../lib/drafts';
import { AuthLayout, FormError, InfoNote } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { Turnstile, captchaRequired, type TurnstileHandle } from './Turnstile';
import { useFormError } from './useAuthError';
import styles from './auth.module.css';

/** Admin sign-in: no sign-up link (§8.1). */
export function SignIn() {
  const { t } = useI18n();
  const { notice, clearNotice } = useAuth();
  const loc = useLocation();
  const info = (loc.state as { info?: 'fp_done' } | null)?.info;
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  // A session that ended isn't a mistake: say what happened, calmly.
  const [expired, setExpired] = useState(
    () => notice === 'se_expired' || drafts.returnTo.pending(),
  );
  const [keep, setKeep] = useState(remember.getRememberMe());
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  // Signed in fine, but not an admin: say why, and where their own data is.
  const [noAccess, setNoAccess] = useState(false);
  const captcha = useRef<TurnstileHandle>(null);
  const err = useFormError();

  useEffect(() => {
    if (supabase) void hasAccounts(supabase).then((yes) => setEmpty(!yes));
  }, []);
  useEffect(() => {
    if (notice === 'se_expired') {
      setExpired(true);
      clearNotice();
    } else if (notice) {
      setNoAccess(notice === 'ad_noaccess');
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
    if (!r.ok) return err.fromFailure(r);
    void logLogin(supabase, 'admin');
  }

  return (
    <AuthLayout>
      <h1>{t('ad_full')}</h1>
      <p className={styles.lead}>{t('ad_login_sub')}</p>
      {empty && (
        <InfoNote>
          {t('ad_first')}{' '}
          <a className={styles.link} href={userAppUrl}>
            {t('ad_open_user')} ↗
          </a>
        </InfoNote>
      )}
      <InfoNote>{info ? t(info) : expired ? t('se_expired') : null}</InfoNote>
      <FormError>{err.error}</FormError>
      {noAccess && err.error && (
        <InfoNote>
          {t('pd_admin_why')}{' '}
          <a className={styles.link} href={userAppUrl}>
            {t('ad_open_user')} ↗
          </a>
        </InfoNote>
      )}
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
    </AuthLayout>
  );
}
