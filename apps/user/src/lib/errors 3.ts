import { errorKind } from '@dft/api';

export type ErrorMessageKey = 'err_network' | 'err_session' | 'err_denied' | 'err_server';

/**
 * The message for a failed request, by what went wrong: no connection, signed out, no access,
 * or trouble on the server. Each says how to fix it.
 */
export const errorKey = (e: unknown): ErrorMessageKey => {
  const k = errorKind(e);
  return k === 'network'
    ? 'err_network'
    : k === 'session'
      ? 'err_session'
      : k === 'denied'
        ? 'err_denied'
        : 'err_server';
};
