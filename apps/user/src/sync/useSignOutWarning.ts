import { useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useSync } from './SyncProvider';

/**
 * Sign out, but with changes not yet synced the first tap says they stay on this phone for this
 * user (`warning`); the second tap signs out.
 */
export function useSignOutWarning(signOut: () => void) {
  const { waiting, problems } = useSync();
  const { t } = useI18n();
  const n = waiting + problems.length;
  const [armed, setArmed] = useState(false);
  return {
    warning:
      armed && n > 0 ? t(n === 1 ? 'sync_signout_warn_1' : 'sync_signout_warn', { n }) : null,
    tap: () => (n > 0 && !armed ? setArmed(true) : signOut()),
  };
}
