import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import styles from './Button.module.css';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger';
  size?: 'md' | 'sm';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'md', className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        styles.btn,
        variant === 'primary' && styles.primary,
        variant === 'danger' && styles.danger,
        size === 'sm' && styles.sm,
        className,
      )}
      {...rest}
    />
  );
});

export interface ConfirmButtonProps extends Omit<ButtonProps, 'onClick' | 'children'> {
  /** Label at rest, e.g. "Delete". */
  children: ReactNode;
  /** Label after the first tap, e.g. "Tap again to delete". */
  confirmLabel: ReactNode;
  onConfirm: () => void;
  /** How long the armed state lasts (ms). */
  timeout?: number;
}

/** Destructive actions need two taps: the button turns red and asks again (§5.3). */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  timeout = 3500,
  className,
  variant = 'danger',
  ...rest
}: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Button
      {...rest}
      variant={variant}
      className={cx(armed && styles.armed, className)}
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
    </Button>
  );
}

export function LinkButton({
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx(styles.link, className)} {...rest} />;
}

/** Round × button for sheets and the drawer. */
export function CloseButton({
  label,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      className={cx(styles.close, className)}
      aria-label={label}
      data-close=""
      {...rest}
    >
      <Icon name="close" size={18} strokeWidth={2} />
    </button>
  );
}

/** Group of buttons with wrapping and spacing. */
export function ButtonRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx(styles.row, className)}>{children}</div>;
}
