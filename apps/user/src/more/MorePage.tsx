import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { avatarUrl, savingsTabVisible } from '@dft/api';
import { Avatar, DrawerItem, DrawerRow, Icon, PageTitle, Tag } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { isStandalone } from '../lib/sw';
import { InstallSheet } from '../app/Install';
import { BusinessDrawerItem } from '../business/DrawerItem';
import { CurrencySheet, DeleteAccountSheet, LangSwitch } from './DrawerSheets';
import styles from './MorePage.module.css';

/**
 * The More tab (UI_UX_SPEC B4.1): everything the old side menu held, with the profile on top.
 * Rows keep the menu's labels, so "Savings" or "Your data" are found the same way as before.
 */
export function MorePage() {
  const { t, currency } = useI18n();
  const { profile, features, signOut } = useAuth();
  const nav = useNavigate();
  const [curOpen, setCurOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const name = profile?.fullName ?? '';
  const photo = supabase && profile ? avatarUrl(supabase, profile.avatarPath) : null;
  const adminUrl = import.meta.env.VITE_ADMIN_APP_URL as string | undefined;
  const go = (to: string) => () => nav(to);

  return (
    <section aria-label={t('nav_more')}>
      <PageTitle>{t('nav_more')}</PageTitle>
      <Link to="/profile" className={styles.profile}>
        <Avatar name={name} src={photo} size={56} />
        <span className={styles.who}>
          <b>{name}</b>
          <span className={styles.email}>{profile?.email}</span>
          <Tag>{t(profile?.role === 'admin' ? 'role_admin' : 'role_user')}</Tag>
        </span>
        <Icon name="chevronRight" size={20} />
      </Link>

      <h2 className={styles.group}>{t('mo_g_money')}</h2>
      <div className={styles.card}>
        {savingsTabVisible(features) && (
          <DrawerItem
            icon="savings"
            label={t('nav_wealth')}
            sub={t('mo_sav_s')}
            chevron
            onClick={go('/savings')}
          />
        )}
        {features.split && (
          <DrawerItem
            icon="split"
            label={t('nav_split')}
            sub={t('mo_split_s')}
            chevron
            onClick={go('/split')}
          />
        )}
        {features.calendar && (
          <DrawerItem
            icon="calendar"
            label={t('nav_cal')}
            sub={t('mo_cal_s')}
            chevron
            onClick={go('/calendar')}
          />
        )}
        <DrawerItem
          icon="data"
          label={t('rp_h')}
          sub={t('mo_rep_s')}
          chevron
          onClick={go('/report')}
        />
        <DrawerItem
          icon="goal"
          label={t('md_h')}
          sub={t('mo_md_s')}
          chevron
          onClick={go('/money-date')}
        />
        {features.business && <BusinessDrawerItem onClick={go('/business')} />}
      </div>

      <h2 className={styles.group}>{t('mo_g_tools')}</h2>
      <div className={styles.card}>
        <DrawerItem
          icon="prepay"
          label={t('tl_title')}
          sub={t('mo_tools_s')}
          chevron
          onClick={go('/tools/rules')}
        />
        {features.emi && (
          <DrawerItem icon="emi" label={t('emi_calc')} chevron onClick={go('/emi')} />
        )}
        {features.prepay && (
          <DrawerItem icon="prepay" label={t('prepay')} chevron onClick={go('/prepay')} />
        )}
        <DrawerItem
          icon="help"
          label={t('lr_h')}
          sub={t('mo_learn_s')}
          chevron
          onClick={go('/learn')}
        />
      </div>

      <h2 className={styles.group}>{t('mo_g_set')}</h2>
      <div className={styles.card}>
        <DrawerItem
          icon="reminders"
          label={t('dr_rem')}
          sub={t('mo_rem_s')}
          chevron
          onClick={go('/reminders')}
        />
        <DrawerRow icon="lang" label={t('dr_lang')}>
          <LangSwitch />
        </DrawerRow>
        {features.currency && (
          <DrawerItem
            icon="currency"
            label={t('dr_cur')}
            right={currency}
            onClick={() => setCurOpen(true)}
          />
        )}
        <DrawerItem
          icon="data"
          label={t('data')}
          sub={t('mo_data_s')}
          chevron
          onClick={go('/data')}
        />
        <DrawerItem icon="password" label={t('pr_cpw')} chevron onClick={go('/password')} />
        {!isStandalone() && (
          <DrawerItem
            icon="install"
            label={t('in_title')}
            sub={t('mo_inst_s')}
            chevron
            onClick={() => setInstallOpen(true)}
          />
        )}
      </div>

      <h2 className={styles.group}>{t('mo_g_help')}</h2>
      <div className={styles.card}>
        <DrawerItem
          icon="help"
          label={t('hp_h')}
          sub={t('mo_help_s')}
          chevron
          onClick={go('/help')}
        />
        {profile?.role === 'admin' && adminUrl && (
          <DrawerItem icon="admin" label={t('dr_admin')} href={adminUrl} external />
        )}
      </div>

      <div className={styles.end}>
        <button
          type="button"
          className={styles.signout}
          onClick={() => void signOut().then(() => nav('/signin', { replace: true }))}
        >
          <Icon name="signout" size={20} />
          {t('signout')}
        </button>
        <button type="button" className={styles.del} onClick={() => setDelOpen(true)}>
          {t('del_acc')}
        </button>
      </div>

      <CurrencySheet open={curOpen} onClose={() => setCurOpen(false)} />
      <DeleteAccountSheet open={delOpen} onClose={() => setDelOpen(false)} />
      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
    </section>
  );
}
