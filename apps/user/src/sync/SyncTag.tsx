import { Link } from 'react-router-dom';
import { Tag } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useSync } from './SyncProvider';

/**
 * On a row: "Waiting to sync" until its change lands, or a link to what couldn't sync. Inside a
 * card or row that is itself a link or button (`inLink`), the problem shows as a tag instead.
 */
export function SyncTag({ id, inLink }: { id: string; inLink?: boolean }) {
  const { t } = useI18n();
  const state = useSync().stateOf(id);
  if (state === 'waiting') return <Tag>{t('sync_tag')}</Tag>;
  if (state === 'problem' && inLink) return <Tag tone="red">{t('sync_problem_tag')}</Tag>;
  if (state === 'problem')
    return (
      <Link
        to="/sync"
        className="small"
        style={{ color: 'var(--red)', display: 'block' }}
        onClick={(e) => e.stopPropagation()}
      >
        {t('sync_problem_tag')}
      </Link>
    );
  return null;
}
