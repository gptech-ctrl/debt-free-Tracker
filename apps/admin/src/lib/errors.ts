import { isNetworkError } from '@dft/api';

/** The message for a failed save: "can't reach the server" for network trouble and timeouts. */
export const errorKey = (e: unknown): 'err_network' | 'err_generic' =>
  isNetworkError(e) ? 'err_network' : 'err_generic';
