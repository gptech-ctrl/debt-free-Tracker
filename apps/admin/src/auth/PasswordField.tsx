import { useId, useState } from 'react';
import { passwordScore, type PasswordCheck } from '@dft/core';
import { Button } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import styles from './auth.module.css';

const COLORS = ['var(--red)', 'var(--red)', 'var(--amber)', 'var(--ok)', 'var(--ok)'] as const;
const CHECKS: PasswordCheck[] = ['len', 'case', 'num', 'sym', 'common'];

/** Password input with Show/Hide, and for new passwords the prototype's strength meter (§10.1). */
export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  meter,
  required,
  name,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
  meter?: boolean;
  required?: boolean;
  /** Form field name, used to focus it when it's wrong. */
  name?: string;
  /** Message shown under the field. */
  error?: string;
}) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  const id = useId();
  const { score, checks } = passwordScore(value);
  return (
    <div>
      <div className={styles.fcol}>
        <label htmlFor={id}>
          {label}
          {required && ' *'}
        </label>
        <span className={styles.pwwrap}>
          <input
            id={id}
            type={show ? 'text' : 'password'}
            autoComplete={autoComplete}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            name={name}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              [error ? `${id}-e` : '', meter ? `${id}-m` : ''].filter(Boolean).join(' ') ||
              undefined
            }
          />
          <Button
            type="button"
            size="sm"
            className={styles.pwtog}
            onClick={() => setShow((s) => !s)}
            aria-pressed={show}
          >
            {t(show ? 'au_hide' : 'au_show')}
          </Button>
        </span>
      </div>
      {error && (
        <small id={`${id}-e`} role="alert" className={styles.fieldErr}>
          {error}
        </small>
      )}
      {meter && (
        <div className={styles.pwm} id={`${id}-m`}>
          <div className={styles.pwbar}>
            <i style={{ width: value ? `${(score + 1) * 20}%` : 0, background: COLORS[score] }} />
          </div>
          <span className={styles.pwlbl} style={{ color: COLORS[score] }} aria-live="polite">
            {value ? t(`pw_${score}`) : ''}
          </span>
          <ul className={styles.pwck}>
            {CHECKS.map((k) => (
              <li key={k} className={checks[k] ? styles.ok : undefined}>
                {t(`pw_${k}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
