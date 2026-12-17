import { useRef, useState, type FormEvent } from 'react';
import { useDraft } from '../lib/drafts';
import {
  ageOn,
  formatDate,
  isValidEmail,
  isValidPhone,
  normalizePhone,
  startOfDay,
} from '@dft/core';
import {
  avatarUrl,
  removeAvatar,
  updateProfile,
  uploadAvatar,
  type DftClient,
  type MyProfile,
} from '@dft/api';
import { Avatar, Button, ButtonRow, Field, PageTitle, Panel, PrefixInput, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { FormError } from '../auth/AuthLayout';
import { useFormError } from '../auth/useAuthError';
import { dataUrlToBlob, photoToDataUrl } from '../auth/photo';
import { supabase } from '../lib/supabase';
import { ProfileMissing } from '../lib/Loader';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import styles from './more.module.css';

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Drawer → Profile (§7.11 item 1). */
export function ProfilePage() {
  const { profile } = useAuth();
  if (!profile || !supabase) return <ProfileMissing />;
  // Mounted once the profile is here, so the boxes start from it (also after Try again).
  return <ProfileForm key={profile.id} profile={profile} client={supabase} />;
}

function ProfileForm({ profile, client }: { profile: MyProfile; client: DftClient }) {
  const { t, lang } = useI18n();
  const { refreshProfile } = useAuth();
  const toast = useToast();
  const err = useFormError();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName, clearName] = useDraft('page:profile:name', profile.fullName);
  const [email, setEmail, clearEmail] = useDraft('page:profile:email', profile.email ?? '');
  const [phone, setPhone, clearPhone] = useDraft('page:profile:phone', profile.phone ?? '');
  const [income, setIncome, clearIncome] = useDraft(
    'page:profile:income',
    profile.annualIncome ? String(profile.annualIncome) : '',
  );
  const [dob, setDob, clearDob] = useDraft('page:profile:dob', profile.dob ?? '');
  const [busy, setBusy] = useState(false);
  const [bust, setBust] = useState('');

  const age = ageOn(dob, startOfDay());
  const annual = Math.max(0, Number(income) || 0);
  const photo = avatarUrl(client, profile.avatarPath, bust);

  async function choose(f: File | undefined) {
    if (!f) return;
    try {
      const blob = await dataUrlToBlob(await photoToDataUrl(f));
      const r = await uploadAvatar(client, profile.id, blob);
      if (!r.ok) return err.fromFailure(r);
      setBust(String(Date.now()));
      await refreshProfile();
    } catch {
      err.set(t('err_photo'));
    }
  }

  async function clearPhoto() {
    const r = await removeAvatar(client, profile.id);
    if (!r.ok) return err.fromFailure(r);
    await refreshProfile();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const em = email.trim().toLowerCase();
    const ph = normalizePhone(phone);
    const problem = !name.trim()
      ? 'err_name'
      : !isValidEmail(em)
        ? 'err_email'
        : !isValidPhone(ph)
          ? 'err_mobile'
          : age === null || age < 13 || age > 110
            ? 'err_dob'
            : null;
    if (problem) return err.key(problem);
    err.clear();
    setBusy(true);
    const r = await updateProfile(client, profile.id, profile.email, {
      fullName: name,
      email: em,
      phone: ph,
      dob,
      annualIncome: income.trim() ? annual : null,
    });
    setBusy(false);
    if (!r.ok) return err.fromFailure(r);
    await refreshProfile();
    for (const c of [clearName, clearEmail, clearPhone, clearIncome, clearDob]) c();
    toast.show(t('ok_profile'));
  }

  return (
    <>
      <PageTitle>{t('pr_h')}</PageTitle>
      <div className={styles.wrap}>
        <Panel>
          <form className={styles.form} onSubmit={submit} noValidate>
            <div className={`${styles.w} ${styles.phrow}`}>
              <Avatar name={profile.fullName} src={photo} size={88} />
              <div>
                <b style={{ fontSize: 20 }}>{profile.fullName}</b>
                <div className="small muted">
                  {t(profile.role === 'admin' ? 'role_admin' : 'role_user')}
                  {profile.createdAt &&
                    ` · ${t('member_since')} ${formatDate(new Date(profile.createdAt), lang)}`}
                </div>
                <ButtonRow>
                  <Button type="button" size="sm" onClick={() => file.current?.click()}>
                    {t('au_choose')}
                  </Button>
                  {profile.avatarPath && (
                    <Button type="button" size="sm" onClick={() => void clearPhoto()}>
                      {t('au_remove')}
                    </Button>
                  )}
                </ButtonRow>
                <input
                  ref={file}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  aria-label={t('au_photo')}
                  onChange={(e) => void choose(e.target.files?.[0])}
                />
              </div>
            </div>
            <Field label={`${t('au_name')} *`} className={styles.w} error={err.at('name')}>
              <input
                name="name"
                type="text"
                maxLength={120}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label={`${t('au_email')} *`} className={styles.w} error={err.at('email')}>
              <input
                name="email"
                type="email"
                maxLength={120}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label={`${t('au_mobile')} *`} error={err.at('phone')}>
              <PrefixInput
                name="phone"
                prefix="+91"
                type="tel"
                inputMode="numeric"
                maxLength={14}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <Field
              label={t('au_income')}
              hint={
                annual > 0
                  ? t('au_income_mo', { x: formatMoney(Math.round(annual / 12)) })
                  : t('pr_income_h')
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
                max={ymd(startOfDay())}
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </Field>
            <div>
              <span>{t('au_age')}</span>
              <output className={styles.ageout}>
                {age !== null && age >= 0 ? `${age} ${t('au_years')}` : '—'}
              </output>
            </div>
            <div className={styles.w}>
              <FormError>{err.error}</FormError>
              <Button variant="primary" type="submit" disabled={busy}>
                {t('pr_save')}
              </Button>
            </div>
          </form>
        </Panel>
      </div>
    </>
  );
}
