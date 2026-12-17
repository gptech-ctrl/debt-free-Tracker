import { useState } from 'react';
import type { AuthFailure } from '@dft/api';
import type { Key } from '@dft/i18n';
import { useI18n } from '../lib/i18n';

/** Which field a message belongs under (its input's name); the rest show above the button. */
const FIELD_OF: Partial<Record<string, string>> = {
  err_name: 'name',
  err_email: 'email',
  err_taken_email: 'email',
  err_mobile: 'phone',
  err_taken_mobile: 'phone',
  err_dob: 'dob',
  err_pw_weak: 'pw',
  err_pw_match: 'pw2',
  fp_bad_code: 'code',
  err_consent: 'consent',
  err_cur: 'cur',
};

/**
 * Holds the current form error. Errors about one field (bad email, weak password …) are shown
 * under that field and move focus to it; the rest (wrong password, no connection) above the
 * button.
 */
export function useFormError() {
  const { t } = useI18n();
  const [e, setE] = useState<{ msg: string; field?: string } | null>(null);
  const show = (msg: string, field?: string) => {
    setE({ msg, field });
    if (field)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`form [name="${field}"]`)?.focus(),
      );
  };
  return {
    /** The message not tied to a field. */
    error: e && !e.field ? e.msg : null,
    /** The message for one field, if it's the wrong one. */
    at: (field: string) => (e?.field === field ? e.msg : undefined),
    clear: () => setE(null),
    set: (msg: string, field?: string) => show(msg, field),
    /** Show a message by its key, under its field when it has one. */
    key: (k: Key, field?: string) => show(t(k), field ?? FIELD_OF[k]),
    fromFailure: (f: AuthFailure) => show(t(f.error, f.vars), FIELD_OF[f.error]),
  };
}
