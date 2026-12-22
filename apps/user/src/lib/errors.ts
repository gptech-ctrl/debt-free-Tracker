import { errorKind, SyncConflict } from '@dft/api';

export type ErrorMessageKey =
  'err_network' | 'err_session' | 'err_denied' | 'err_server' | 'err_generic' | 'sync_no_space';

/**
 * The message for a failed request, by what went wrong: no connection, signed out, no access,
 * changed meanwhile, or trouble on the server. Each says how to fix it.
 */
export const errorKey = (e: unknown): ErrorMessageKey => {
  // The phone's storage is full, so a change couldn't be kept on it to sync later.
  if ((e as { name?: unknown } | null)?.name === 'QuotaExceededError') return 'sync_no_space';
  // Someone changed or deleted it meanwhile, or a row in use: reloading shows why.
  if (e instanceof SyncConflict) return e.reason === 'refused' ? 'err_denied' : 'err_generic';
  const hint = (e as { hint?: string } | null)?.hint;
  if (hint === 'member_used' || hint === 'partner_used') return 'err_generic';
  const k = errorKind(e);
  return k === 'network'
    ? 'err_network'
    : k === 'session'
      ? 'err_session'
      : k === 'denied'
        ? 'err_denied'
        : 'err_server';
};
