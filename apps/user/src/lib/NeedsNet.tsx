import { useI18n } from './i18n';
import { useOnline } from './online';

/** Under a control that needs the internet: "This needs the internet." while offline. */
export function NeedsNet() {
  const online = useOnline();
  const { t } = useI18n();
  if (online) return null;
  return <p className="small muted">{t('sync_needs_net')}</p>;
}
