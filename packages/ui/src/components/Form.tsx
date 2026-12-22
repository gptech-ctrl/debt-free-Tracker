import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import { Button } from './Button';
import btnStyles from './Button.module.css';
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
  const id = useId();
  const hintId = hint ? `${id}-h` : undefined;
  const errId = error ? `${id}-e` : undefined;
  // A single control gets aria-invalid and is described by the hint and the error, so screen
  // readers read how to fix it and tests can find the message from the field.
  const only = Children.count(children) === 1 && isValidElement(children) ? children : null;
  const control =
    only && (typeof only.type === 'string' || only.type === PrefixInput)
      ? cloneElement(only as ReactElement<Record<string, unknown>>, {
          'aria-invalid': error ? true : undefined,
          'aria-describedby':
            [errId, hintId, (only.props as { 'aria-describedby'?: string })['aria-describedby']]
              .filter(Boolean)
              .join(' ') || undefined,
        })
      : children;
  return (
    <label className={cx(styles.field, error ? styles.invalid : undefined, className)}>
      <span>{label}</span>
      {control}
      {(hint || error) && (
        <span className={styles.msgs}>
          {hint && <small id={hintId}>{hint}</small>}
          {error && (
            <small id={errId} className={styles.err} role="alert">
              {error}
            </small>
          )}
        </span>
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

/** Red text link that needs two taps: the first changes its words, the second deletes. */
export function DeleteLink({
  children,
  confirmLabel,
  onConfirm,
  disabled,
  timeout = 3500,
}: {
  children: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
  disabled?: boolean;
  timeout?: number;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  // Disabled while armed (e.g. a save started): disarm, so it never comes back one tap from deleting.
  useEffect(() => {
    if (!disabled) return;
    clearTimeout(timer.current);
    setArmed(false);
  }, [disabled]);
  return (
    <button
      type="button"
      className={btnStyles.deleteLink}
      disabled={disabled}
      aria-live="polite"
      onClick={() => {
        if (armed) {
          clearTimeout(timer.current);
          setArmed(false);
          onConfirm();
          return;
        }
        setArmed(true);
        timer.current = setTimeout(() => setArmed(false), timeout);
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}

/** Bottom of every Add/Edit form: one lime primary, then (Edit) an optional note about deleting and a Delete link. */
export function FormActions({
  primary,
  onPrimary,
  busy,
  disabled,
  onDelete,
  deleteLabel,
  confirmLabel,
  deleteDisabled,
  note,
}: {
  primary?: ReactNode;
  onPrimary?: () => void;
  busy?: boolean;
  disabled?: boolean;
  onDelete?: () => void;
  deleteLabel?: ReactNode;
  confirmLabel?: ReactNode;
  deleteDisabled?: boolean;
  /** Said above Delete, so only shown with it. */
  note?: ReactNode;
}) {
  return (
    <div className={styles.actions}>
      {primary !== undefined && (
        <Button
          variant="primary"
          className={styles.primary}
          type={onPrimary ? 'button' : 'submit'}
          onClick={onPrimary}
          disabled={busy || disabled}
          aria-busy={busy || undefined}
        >
          {primary}
        </Button>
      )}
      {onDelete && note && <small className={styles.note}>{note}</small>}
      {onDelete && (
        <DeleteLink confirmLabel={confirmLabel} onConfirm={onDelete} disabled={deleteDisabled}>
          {deleteLabel}
        </DeleteLink>
      )}
    </div>
  );
}
