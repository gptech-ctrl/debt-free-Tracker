import { useEffect, useState } from 'react';
import { saveAnnouncement, saveFeatures, type FeatureKey } from '@dft/api';
import { Button, PageTitle, Panel, Switch, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import styles from '../admin.module.css';
import { errorKey } from '../lib/errors';

const GROUPS: [Parameters<ReturnType<typeof useI18n>['t']>[0], FeatureKey[]][] = [
  ['ad_g_signin', ['registration', 'otp']],
  ['ad_g_debts', ['payoff', 'breakdown', 'cards']],
  ['ad_g_savings', ['invest', 'goals', 'retire', 'compare', 'budget']],
  ['ad_g_other', ['split', 'business', 'calendar', 'emi', 'prepay', 'currency']],
];

/** Feature switches and the announcement; both reach users instantly via Realtime (§8.5). */
export function FeatureControls() {
  const { t } = useI18n();
  const { features, announcement } = useAuth();
  const toast = useToast();
  const [flags, setFlags] = useState(features);
  const [ann, setAnn] = useState(announcement);
  useEffect(() => setFlags(features), [features]);
  useEffect(() => setAnn(announcement), [announcement]);

  async function toggle(k: FeatureKey, on: boolean) {
    const next = { ...flags, [k]: on };
    setFlags(next);
    try {
      await saveFeatures(supabase!, next);
    } catch (e) {
      setFlags(flags);
      toast.show(t(errorKey(e)));
    }
  }
  async function saveAnn() {
    try {
      await saveAnnouncement(supabase!, ann);
      toast.show(t('ad_saved'));
    } catch (e) {
      toast.show(t(errorKey(e)));
    }
  }

  return (
    <>
      <PageTitle lead={t('ad_feat_p')}>{t('ad_features')}</PageTitle>
      <div className={styles.grid}>
        {GROUPS.map(([g, keys]) => (
          <Panel key={g}>
            <h2>{t(g)}</h2>
            {keys.map((k) => (
              <div key={k} className={styles.frow}>
                <span style={{ flex: 1 }}>{t(`f_${k}`)}</span>
                <Switch
                  label={t(`f_${k}`)}
                  checked={flags[k]}
                  onChange={(on) => void toggle(k, on)}
                />
              </div>
            ))}
          </Panel>
        ))}
        <Panel className={styles.wide}>
          <h2>{t('ad_ann')}</h2>
          <p className="small muted">{t('ad_ann_p')}</p>
          <textarea
            className={styles.ann}
            rows={3}
            maxLength={240}
            aria-label={t('ad_ann')}
            value={ann}
            onChange={(e) => setAnn(e.target.value)}
          />
          <div>
            <Button variant="primary" onClick={() => void saveAnn()}>
              {t('ad_ann_save')}
            </Button>
          </div>
        </Panel>
      </div>
    </>
  );
}
