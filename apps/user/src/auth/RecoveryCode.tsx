import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createRecoveryCode } from '@dft/api';
import { Button, ButtonRow, useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { flow } from '../lib/flow';
import { AuthLayout, FormError } from './AuthLayout';
import { useFormError } from './useAuthError';
import styles from './auth.module.css';

/** Shown once after sign-up (§10.1 step 3). */
export function RecoveryCode() {
  const { t } = useI18n();
  const nav = useNavigate();
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  const started = useRef(false);
  const err = useFormError();

  useEffect(() => {
    if (started.current || !supabase) return;
    started.current = true;
    void createRecoveryCode(supabase).then((r) => (r.ok ? setCode(r.code) : err.fromFailure(r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function done() {
    flow.clear();
    nav('/', { replace: true, state: { welcome: true } });
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast.show(t('copied'));
    } catch {
      /* the code is selectable as a fallback */
    }
  }

  return (
    <AuthLayout>
      <h1>{t('rc_h')}</h1>
      <p className={styles.lead}>{t('rc_p')}</p>
      <FormError>{err.error}</FormError>
      {code && (
        <div className={styles.rcode} data-testid="recovery-code">
          {code}
        </div>
      )}
      <ButtonRow>
        <Button type="button" onClick={() => void copy()} disabled={!code}>
          {t('copy')}
        </Button>
        <Button type="button" variant="primary" onClick={done}>
          {t('rc_done')}
        </Button>
      </ButtonRow>
    </AuthLayout>
  );
}
