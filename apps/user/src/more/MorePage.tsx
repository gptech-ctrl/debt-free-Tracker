import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { savingsTabVisible } from '@dft/api';
import { Avatar, DrawerItem, DrawerRow, Icon, PageTitle, Tag } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { isStandalone } from '../lib/sw';
import { InstallSheet } from '../app/Install';
import { useSheets } from '../debts/sheets';
import { useSync } from '../sync/SyncProvider';
import { usePhoto } from '../sync/usePhoto';
import { useSignOutWarning } from '../sync/useSignOutWarning';
import { BusinessDrawerItem } from '../business/DrawerItem';
import { ShareSheet } from './ShareSheet';
import { ThemeSwitch } from './ThemeSwitch';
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
  const { open } = useSheets();
  const [shareOpen, setShareOpen] = useState(false);
  const [curOpen, setCurOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const name = profile?.fullName ?? '';
  const photo = usePhoto(profile);
  const adminUrl = import.meta.env.VITE_ADMIN_APP_URL as string | undefined;
  const go = (to: string) => () => nav(to);
  const { problems, waiting } = useSync();
  // Changes not synced yet stay on this phone for this user: say so before signing out.
  const out = useSignOutWarning(() => void signOut().then(() => nav('/signin', { replace: true })));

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
        <DrawerItem
          icon="savings"
          label={t('ac_h')}
          sub={t('ac_lead')}
          chevron
          onClick={go('/accounts')}
        />
        <DrawerItem
          icon="c_petrol"
          label={t('gr_h')}
          sub={t('gr_lead')}
          chevron
          onClick={go('/garage')}
        />
        <DrawerItem
          icon="insure"
          label={t('gr_pol_h')}
          sub={t('gr_pol_lead')}
          chevron
          onClick={go('/policies')}
        />
        {features.cards && (
          <DrawerItem
            icon="card"
            label={t('cc_add')}
            chevron
            onClick={() => open({ kind: 'add', type: 'card' })}
          />
        )}
        <DrawerItem
          icon="c_rent"
          label={t('rb_h')}
          sub={t('am_bill_d')}
          chevron
          onClick={go('/bills')}
        />
        {savingsTabVisible(features) && (
          <DrawerItem
            icon="savings"
            label={t('nav_wealth')}
            sub={t('mo_sav_s')}
            chevron
            onClick={go('/savings')}
          />
        )}
        <DrawerItem
          icon="spend"
          label={t('evn_h')}
          sub={t('mo_ev_s')}
          chevron
          onClick={go('/spend#events')}
        />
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

      <button type="button" className={styles.share} onClick={() => setShareOpen(true)}>
        <b>{t('rd_share_h')}</b>
        <span>{t('rd_share_s')}</span>
      </button>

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
        <div className={styles.theme}>
          <span aria-hidden="true">{t('rd_theme')}</span>
          <ThemeSwitch />
        </div>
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
        <DrawerItem
          icon="check"
          label={t('sync_more')}
          sub={
            problems.length === 1
              ? t('sync_problems_1')
              : problems.length
                ? t('sync_problems_n', { n: problems.length })
                : waiting === 1
                  ? t('sync_waiting_1')
                  : waiting
                    ? t('sync_waiting_n', { n: waiting })
                    : t('sync_empty')
          }
          chevron
          onClick={go('/sync')}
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
        {out.warning && (
          <p className="small" role="alert">
            {out.warning}
          </p>
        )}
        <button type="button" className={styles.signout} onClick={out.tap}>
          <Icon name="signout" size={20} />
          {t('signout')}
        </button>
        <button type="button" className={styles.del} onClick={() => setDelOpen(true)}>
          {t('del_acc')}
        </button>
      </div>

      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} />
      <CurrencySheet open={curOpen} onClose={() => setCurOpen(false)} />
      <DeleteAccountSheet open={delOpen} onClose={() => setDelOpen(false)} />
      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
    </section>
  );
}
