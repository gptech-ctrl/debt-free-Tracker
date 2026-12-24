import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { checkNewPassword, maskEmail } from '@dft/core';
import { resetWithEmailCode, resolveIdentifier, sendResetCode } from '@dft/api';
import { Button, Field, useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { flow } from '../lib/flow';
import { useAuth } from './AuthProvider';
import { AuthLayout, FormError, InfoNote } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { Turnstile, captchaRequired, type TurnstileHandle } from './Turnstile';
import { useFormError } from './useAuthError';
import styles from './auth.module.css';

type Step = 'id' | 'email';

/**
 * Forgot password (§10.3): Continue emails a 6-digit code straight away and opens the reset
 * form. Turned off when the otp flag is off.
 */
export function ForgotPassword() {
  const { t } = useI18n();
  const { features, status } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState<Step>('id');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const captcha = useRef<TurnstileHandle>(null);
  const err = useFormError();

  const back = (
    <p className={styles.foot}>
      <Link className={styles.link} to="/signin">
        {t('back_signin')}
      </Link>
    </p>
  );

  // Go to sign-in only once signed out again, or the signed-in guard would send us Home and the
  // "Password changed" message would be lost. The marker goes with the screen.
  useEffect(() => {
    if (done && status === 'signedOut')
      nav('/signin', { replace: true, state: { info: 'fp_done' } });
  }, [done, status, nav]);
  useEffect(() => () => flow.clear(), []);

  if (!features.otp)
    return (
      <AuthLayout>
        <h1>{t('fp_h')}</h1>
        <InfoNote>{t('fp_none')}</InfoNote>
        {back}
      </AuthLayout>
    );

  async function findAccount(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    if (!identifier.trim()) return err.set(t('fx_id'), 'id');
    if (captchaRequired() && !token) return err.set(t('err_captcha'));
    setBusy(true);
    const r = resolveIdentifier(identifier);
    if (!r.ok) {
      setBusy(false);
      return err.fromFailure(r);
    }
    setEmail(r.email);
    const sent = await sendCode(r.email);
    setBusy(false);
    if (sent) setStep('email');
  }

  /** Email a reset code; true when it went out. */
  async function sendCode(to: string): Promise<boolean> {
    if (!supabase) return false;
    const r = await sendResetCode(supabase, to, token);
    captcha.current?.reset();
    if (!r.ok) {
      err.fromFailure(r);
      return false;
    }
    err.clear();
    toast.show(t('fp_sent_toast'));
    return true;
  }

  async function resend() {
    if (busy) return;
    if (captchaRequired() && !token) return err.set(t('err_captcha'));
    setBusy(true);
    await sendCode(email);
    setBusy(false);
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    if (!/^\d{6}$/.test(code.trim())) return err.set(t('fx_code'), 'code');
    const bad = checkNewPassword(pw, pw2);
    if (bad) return err.key(bad);
    err.clear();
    setBusy(true);
    // Verifying the code briefly signs the user in; keep this screen until we sign out again.
    flow.set('resetting');
    const r = await resetWithEmailCode(supabase, email, code, pw);
    setBusy(false);
    if (!r.ok) {
      flow.clear();
      return err.fromFailure(r);
    }
    setDone(true);
  }

  if (step === 'id')
    return (
      <AuthLayout>
        <h1>{t('fp_h')}</h1>
        <p className={styles.lead}>{t('fp_p')}</p>
        <FormError>{err.error}</FormError>
        <form className={styles.form} onSubmit={findAccount} noValidate>
          <Field label={t('au_email')} error={err.at('id')}>
            <input
              name="id"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </Field>
          <Turnstile ref={captcha} onToken={setToken} />
          <Button variant="primary" type="submit" disabled={busy}>
            {t('fp_continue')}
          </Button>
        </form>
        {back}
      </AuthLayout>
    );

  return (
    <AuthLayout>
      <h1>{t('fp_h')}</h1>
      <p className={styles.lead}>{t('fp_sent_to', { email: maskEmail(email) })}</p>
      <FormError>{err.error}</FormError>
      <form className={styles.form} onSubmit={reset} noValidate>
        <Field label={t('fp_code')} error={err.at('code')}>
          <input
            name="code"
            className={styles.code}
            type="text"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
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
          {t('fp_reset')}
        </Button>
        <Turnstile ref={captcha} onToken={setToken} />
        <Button type="button" onClick={() => void resend()} disabled={busy}>
          {t('fp_resend')}
        </Button>
      </form>
      {back}
    </AuthLayout>
  );
}
