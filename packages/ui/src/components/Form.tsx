import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';
import styles from './Form.module.css';

/** Label above a control, with optional hint and error (§5.3). */
export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx(styles.field, className)}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
      {error && (
        <small className={styles.err} role="alert">
          {error}
        </small>
      )}
    </label>
  );
}

/** Grid of fields that wraps on narrow screens. */
export function FieldGrid({ children, min = 150 }: { children: ReactNode; min?: number }) {
  return (
    <div
      className={styles.grid}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))` }}
    >
      {children}
    </div>
  );
}

export const Checkbox = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode }
>(function Checkbox({ label, className, ...rest }, ref) {
  return (
    <label className={cx(styles.chk, className)}>
      <input ref={ref} type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
});

/** On/off switch (role=switch). */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={styles.sw}
      onClick={() => onChange(!checked)}
    />
  );
}

/** Text input with a fixed prefix such as a currency symbol or "+91". */
export const PrefixInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { prefix: string }
>(function PrefixInput({ prefix, className, ...rest }, ref) {
  const id = useId();
  return (
    <span className={cx(styles.prefix, className)}>
      <b id={id} aria-hidden="true">
        {prefix}
      </b>
      <input ref={ref} {...rest} />
    </span>
  );
});
