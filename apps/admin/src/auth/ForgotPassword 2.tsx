import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { checkNewPassword, maskEmail } from '@dft/core';
import { resetWithEmailCode, resolveIdentifier, sendResetCode } from '@dft/api';
import { Button, Field, OptionCard } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { flow } from '../lib/flow';
import { useAuth } from './AuthProvider';
import { AuthLayout, FormError, InfoNote } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { Turnstile, captchaRequired, type TurnstileHandle } from './Turnstile';
import { useFormError } from './useAuthError';
import styles from './auth.module.css';

type Step = 'id' | 'choose' | 'email';

/** Forgot password (§10.3): by a 6-digit code sent by email; turned off when the otp flag is off. */
export function ForgotPassword() {
  const { t } = useI18n();
  const { features } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState<Step>('id');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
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
    if (!identifier.trim()) return err.set(t('err_req'));
    setBusy(true);
    const r = await resolveIdentifier(supabase, identifier);
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    err.clear();
    setEmail(r.email);
    setStep('choose');
  }

  async function chooseEmail() {
    if (!supabase || busy) return;
    if (captchaRequired() && !token) return err.set(t('err_captcha'));
    setBusy(true);
    const r = await sendResetCode(supabase, email, token);
    captcha.current?.reset();
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    err.clear();
    setStep('email');
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    if (!/^\d{6}$/.test(code.trim())) return err.set(t('fp_bad_code'));
    const bad = checkNewPassword(pw, pw2);
    if (bad) return err.set(t(bad));
    err.clear();
    setBusy(true);
    // Verifying the code briefly signs the user in; keep this screen until we sign out again.
    flow.set('resetting');
    const r = await resetWithEmailCode(supabase, email, code, pw);
    flow.clear();
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    nav('/signin', { replace: true, state: { info: 'fp_done' } });
  }

  if (step === 'id')
    return (
      <AuthLayout>
        <h1>{t('fp_h')}</h1>
        <p className={styles.lead}>{t('fp_p')}</p>
        <FormError>{err.error}</FormError>
        <form className={styles.form} onSubmit={findAccount} noValidate>
          <Field label={t('au_id')}>
            <input
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </Field>
          <Button variant="primary" type="submit" disabled={busy}>
            {t('fp_continue')}
          </Button>
        </form>
        {back}
      </AuthLayout>
    );

  if (step === 'choose')
    return (
      <AuthLayout>
        <h1>{t('fp_h')}</h1>
        <p className={styles.lead}>{maskEmail(email)}</p>
        <FormError>{err.error}</FormError>
        <div className={styles.form}>
          <Turnstile ref={captcha} onToken={setToken} />
          <OptionCard
            pressed={false}
            title={t('fp_email')}
            onClick={() => void chooseEmail()}
            disabled={busy}
          />
        </div>
        {back}
      </AuthLayout>
    );

  return (
    <AuthLayout>
      <h1>{t('fp_email')}</h1>
      <p className={styles.lead}>{t('fp_sent_to', { email: maskEmail(email) })}</p>
      <FormError>{err.error}</FormError>
      <form className={styles.form} onSubmit={reset} noValidate>
        <Field label={t('fp_code')}>
          <input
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
        />
        <PasswordField
          label={t('au_confirm')}
          value={pw2}
          onChange={setPw2}
          autoComplete="new-password"
        />
        <Button variant="primary" type="submit" disabled={busy}>
          {t('fp_reset')}
        </Button>
        <Turnstile ref={captcha} onToken={setToken} />
        <Button type="button" onClick={() => void chooseEmail()} disabled={busy}>
          {t('fp_resend')}
        </Button>
      </form>
      {back}
    </AuthLayout>
  );
}
