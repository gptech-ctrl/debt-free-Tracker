import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { logLogin, resendSignupCode, uploadAvatar, verifySignupCode } from '@dft/api';
import { Button, Field } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { flow, pendingSignup } from '../lib/flow';
import { useAuth } from './AuthProvider';
import { AuthLayout, FormError, InfoNote } from './AuthLayout';
import { dataUrlToBlob } from './photo';
import { useFormError } from './useAuthError';
import styles from './auth.module.css';

const RESEND_AFTER = 60;

/** Verify email (§10.1 step 2): 6-digit code, "Resend code" after 60 seconds. */
export function VerifyEmail() {
  const { t } = useI18n();
  const { status } = useAuth();
  const nav = useNavigate();
  // Read once: it is cleared as soon as the code is accepted, and a redraw before `verified` is
  // set would take that for "nothing to verify" and go to sign-in.
  const [pending] = useState(() => pendingSignup.get());
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_AFTER);
  const [info, setInfo] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const err = useFormError();

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  // Move on only once the auth provider has the new session and profile; navigating earlier
  // would meet the signed-out guard.
  useEffect(() => {
    if (!verified || status !== 'signedIn') return;
    nav('/', { replace: true, state: { welcome: true } });
  }, [verified, status, nav]);
  // Cleared once this screen is gone: clearing before the move let a last redraw of it send
  // the app Home a second time, without the welcome.
  useEffect(() => () => flow.clear(), []);

  if (!pending && !verified) return <Navigate to="/signin" replace />;
  const email = pending?.email ?? '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    if (!/^\d{6}$/.test(code.trim())) return err.set(t('fx_code'), 'code');
    err.clear();
    setBusy(true);
    // Keep this flow on screen while the new session arrives.
    flow.set('onboarding');
    const r = await verifySignupCode(supabase, email, code);
    if (!r.ok) {
      flow.clear();
      setBusy(false);
      return err.fromFailure(r);
    }
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (uid && pending?.avatar)
      await uploadAvatar(supabase, uid, await dataUrlToBlob(pending.avatar));
    void logLogin(supabase, 'user');
    pendingSignup.clear();
    setBusy(false);
    setVerified(true);
  }

  async function resend() {
    if (!supabase || wait > 0) return;
    const r = await resendSignupCode(supabase, email);
    if (!r.ok) return err.fromFailure(r);
    err.clear();
    setInfo(t('vf_sent'));
    setWait(RESEND_AFTER);
  }

  return (
    <AuthLayout>
      <h1>{t('vf_h')}</h1>
      <p className={styles.lead}>{t('vf_p', { email })}</p>
      <InfoNote>{info}</InfoNote>
      <FormError>{err.error}</FormError>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field label={t('fp_code')} error={err.at('code')}>
          <input
            name="code"
            className={styles.code}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        <Button variant="primary" type="submit" disabled={busy}>
          {t('vf_btn')}
        </Button>
        <Button type="button" onClick={() => void resend()} disabled={wait > 0}>
          {wait > 0 ? t('vf_wait', { s: wait }) : t('vf_resend')}
        </Button>
      </form>
      <p className={styles.foot}>
        <Link className={styles.link} to="/signin">
          {t('back_signin')}
        </Link>
      </p>
    </AuthLayout>
  );
}
