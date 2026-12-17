import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ageOn,
  checkNewPassword,
  isValidEmail,
  isValidPhone,
  normalizePhone,
  startOfDay,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import { signUp } from '@dft/api';
import { Avatar, Button, Checkbox, Field, PrefixInput } from '@dft/ui';
import { appConfig } from '../../../../app.config';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { pendingSignup } from '../lib/flow';
import { useAuth } from './AuthProvider';
import { AuthLayout, FormError } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { FieldNote } from '../lib/FieldNote';
import { Turnstile, captchaRequired, type TurnstileHandle } from './Turnstile';
import { photoToDataUrl } from './photo';
import { useFormError } from './useAuthError';
import { InstallStrip } from '../app/Install';
import styles from './auth.module.css';

const todayISO = () => {
  const d = startOfDay();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Create account (§10.1). Hidden when the registration flag is off. */
export function SignUp() {
  const { t, lang } = useI18n();
  const { features } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [income, setIncome] = useState('');
  const [dob, setDob] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [consent, setConsent] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const captcha = useRef<TurnstileHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const err = useFormError();

  if (!features.registration) return <Navigate to="/signin" replace />;

  const age = ageOn(dob, startOfDay());
  const annual = Math.max(0, Number(income) || 0);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    try {
      setPhoto(await photoToDataUrl(file));
      err.clear();
    } catch {
      err.set(t('err_photo'));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    const ph = normalizePhone(phone);
    const em = email.trim().toLowerCase();
    const problem = !name.trim()
      ? 'err_name'
      : !isValidEmail(em)
        ? 'err_email'
        : !isValidPhone(ph)
          ? 'err_mobile'
          : age === null || age < 13 || age > 110
            ? 'err_dob'
            : checkNewPassword(pw, pw2)
              ? checkNewPassword(pw, pw2)!
              : !consent
                ? 'err_consent'
                : captchaRequired() && !token
                  ? 'err_captcha'
                  : null;
    if (problem) return err.key(problem);
    err.clear();
    setBusy(true);
    const r = await signUp(supabase, {
      fullName: name,
      email: em,
      phone: ph,
      dob,
      annualIncome: income.trim() ? annual : null,
      password: pw,
      lang,
      captchaToken: token,
    });
    captcha.current?.reset();
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    pendingSignup.set({ email: em, avatar: photo });
    nav('/verify');
  }

  // Split around the {privacy} and {terms} placeholders so they can become links.
  const consentText = t('au_consent').split(/(\{privacy\}|\{terms\})/);

  return (
    <AuthLayout>
      <h1>{t('au_reg_h')}</h1>
      <FormError>{err.error}</FormError>
      <form className={styles.form2} onSubmit={submit} noValidate>
        <div className={`${styles.w} ${styles.phrow}`}>
          {photo ? (
            <img src={photo} alt="" width={64} height={64} style={{ borderRadius: '50%' }} />
          ) : (
            <Avatar name={name} size={64} />
          )}
          <div>
            <div className="small" style={{ fontWeight: 500 }}>
              {t('au_photo')} <small className="muted">{t('optional')}</small>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <Button type="button" size="sm" onClick={() => fileInput.current?.click()}>
                {t('au_choose')}
              </Button>
              {photo && (
                <Button type="button" size="sm" onClick={() => setPhoto(null)}>
                  {t('au_remove')}
                </Button>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              aria-label={t('au_photo')}
              onChange={(e) => void choosePhoto(e.target.files?.[0])}
            />
          </div>
        </div>
        <Field label={`${t('au_name')} *`} className={styles.w} error={err.at('name')}>
          <input
            name="name"
            type="text"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={`${t('au_email')} *`} className={styles.w} error={err.at('email')}>
          <input
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            maxLength={120}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label={`${t('au_mobile')} *`} error={err.at('phone')}>
          <PrefixInput
            name="phone"
            prefix="+91"
            type="tel"
            autoComplete="tel-national"
            inputMode="numeric"
            maxLength={14}
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <Field
          label={t('au_income')}
          hint={
            annual > 0 ? t('au_income_mo', { x: formatMoney(Math.round(annual / 12)) }) : undefined
          }
        >
          <input
            type="number"
            min={0}
            step={10000}
            inputMode="numeric"
            value={income}
            onChange={(e) => setIncome(e.target.value)}
          />
        </Field>
        <Field label={`${t('au_dob')} *`} error={err.at('dob')}>
          <input
            name="dob"
            type="date"
            max={todayISO()}
            value={dob}
            onChange={(e) => setDob(e.target.value)}
          />
        </Field>
        <div className={styles.fcol}>
          <span>{t('au_age')}</span>
          <output className={styles.ageout}>
            {age !== null && age >= 0 ? `${age} ${t('au_years')}` : '—'}
          </output>
        </div>
        <div className={styles.w}>
          <PasswordField
            label={t('au_pw')}
            required
            value={pw}
            onChange={setPw}
            autoComplete="new-password"
            meter
            name="pw"
            error={err.at('pw')}
          />
        </div>
        <div className={styles.w}>
          <PasswordField
            label={t('au_confirm')}
            required
            value={pw2}
            onChange={setPw2}
            autoComplete="new-password"
            name="pw2"
            error={err.at('pw2')}
          />
        </div>
        <div className={styles.w}>
          <Checkbox
            name="consent"
            aria-invalid={err.at('consent') ? true : undefined}
            aria-describedby={err.at('consent') ? 'consent-err' : undefined}
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            label={consentText.map((part, i) =>
              part === '{privacy}' ? (
                <Link key={i} to={appConfig.privacyUrl} target="_blank" rel="noopener">
                  {t('au_privacy')}
                </Link>
              ) : part === '{terms}' ? (
                <Link key={i} to={appConfig.termsUrl} target="_blank" rel="noopener">
                  {t('au_terms')}
                </Link>
              ) : (
                part
              ),
            )}
          />
          {err.at('consent') && <FieldNote id="consent-err">{err.at('consent')}</FieldNote>}
        </div>
        <div className={styles.w}>
          <Turnstile ref={captcha} onToken={setToken} />
        </div>
        <div className={styles.w}>
          <Button variant="primary" type="submit" className={styles.full} disabled={busy}>
            {t('au_create')}
          </Button>
        </div>
      </form>
      <InstallStrip />
      <p className={styles.foot}>
        {t('au_haveacc')}{' '}
        <Link className={styles.link} to="/signin">
          {t('au_signin')}
        </Link>
      </p>
    </AuthLayout>
  );
}
