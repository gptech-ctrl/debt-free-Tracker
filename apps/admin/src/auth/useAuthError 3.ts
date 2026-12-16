import { useState } from 'react';
import type { AuthFailure } from '@dft/api';
import { useI18n } from '../lib/i18n';

/** Holds the current form error as display text. */
export function useFormError() {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  return {
    error,
    clear: () => setError(null),
    set: (msg: string) => setError(msg),
    fromFailure: (f: AuthFailure) => setError(t(f.error, f.vars)),
  };
}
