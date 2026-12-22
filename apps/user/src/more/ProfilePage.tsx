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
import { updateProfile, type DftClient, type MyProfile } from '@dft/api';
import { Avatar, Button, ButtonRow, Field, PageTitle, Panel, PrefixInput, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { FormError } from '../auth/AuthLayout';
import { useFormError } from '../auth/useAuthError';
import { dataUrlToBlob, photoToDataUrl } from '../auth/photo';
import { supabase } from '../lib/supabase';
import { ProfileMissing } from '../lib/Loader';
import { errorKey } from '../lib/errors';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { useOnline } from '../lib/online';
import { useSync } from '../sync/SyncProvider';
import { usePhoto } from '../sync/usePhoto';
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
  const sync = useSync();
  const online = useOnline();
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

  const age = ageOn(dob, startOfDay());
  const annual = Math.max(0, Number(income) || 0);
  const photo = usePhoto(profile);
  const em = email.trim().toLowerCase();
  // A new email is confirmed through the email itself: that needs the internet.
  const emailNeedsNet = !online && em !== profile.email;
  const label = { area: 'settings' as const, title: t('pr_h') };
  /** Kept on this phone and sent in the background; false only if the phone couldn't keep it. */
  const keep = (f: () => Promise<unknown>) =>
    f().then(
      () => true,
      (e: unknown) => (toast.show(t(errorKey(e))), false),
    );

  async function choose(f: File | undefined) {
    if (!f) return;
    let blob: Blob;
    try {
      blob = await dataUrlToBlob(await photoToDataUrl(f));
    } catch {
      return err.set(t('err_photo'));
    }
    err.clear();
    // Shown from this phone at once; uploaded in the background (a repeat send overwrites).
    await keep(() =>
      sync.enqueue('avatar.upload', { userId: profile.id }, { rows: [profile.id], label, blob }),
    );
  }

  function clearPhoto() {
    void keep(() =>
      sync.enqueue('avatar.remove', { userId: profile.id }, { rows: [profile.id], label }),
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || emailNeedsNet) return;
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
    const input = {
      fullName: name,
      email: em,
      phone: ph,
      dob,
      annualIncome: income.trim() ? annual : null,
    };
    if (em === profile.email) {
      // Shows at once and syncs in the background.
      const kept = await keep(() =>
        sync.enqueue(
          'profile.update',
          { userId: profile.id, currentEmail: profile.email, profile: input },
          { rows: [profile.id], label },
        ),
      );
      if (!kept) return;
    } else {
      // A new email goes through Supabase Auth's confirmation: online only.
      setBusy(true);
      const r = await updateProfile(client, profile.id, profile.email, input);
      setBusy(false);
      if (!r.ok) return err.fromFailure(r);
      await refreshProfile();
    }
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
                    <Button type="button" size="sm" onClick={clearPhoto}>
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
            <Field
              label={`${t('au_email')} *`}
              className={styles.w}
              error={err.at('email') ?? (emailNeedsNet ? t('sync_needs_net') : undefined)}
              hint={!online && !emailNeedsNet ? t('sync_needs_net') : undefined}
            >
              <input
                name="email"
                type="email"
                maxLength={120}
                autoComplete="email"
                disabled={!online}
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
