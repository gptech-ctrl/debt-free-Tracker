import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../cx';
import styles from './Chips.module.css';

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  pressed?: boolean;
}

/** Pill toggle. Use aria-pressed for selection. */
export function Chip({ pressed, className, type = 'button', ...rest }: ChipProps) {
  return (
    <button type={type} aria-pressed={pressed} className={cx(styles.chip, className)} {...rest} />
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: ReactNode;
}

/** Single-choice chips (filters, sub-navigation, withdrawal rate…). */
export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  disabled,
  describedBy,
  variant = 'pills',
}: {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  /** Every chip disabled (a read-only form). */
  disabled?: boolean;
  /** Id of a note that explains the chips, e.g. why they are locked. */
  describedBy?: string;
  /** `segmented`: two choices in one track. */
  variant?: 'pills' | 'segmented';
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx(styles.chips, variant === 'segmented' && styles.segmented, className)}
    >
      {options.map((o) => (
        <Chip
          key={o.value}
          pressed={o.value === value}
          disabled={disabled}
          aria-describedby={describedBy}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Chip>
      ))}
    </div>
  );
}

/** Large selectable card with a title and description (strategy, budget preset…). */
export function OptionCard({
  icon,
  title,
  description,
  pressed,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  pressed: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cx(styles.opt, icon != null && styles.withIcon, className)}
      {...rest}
    >
      {icon}
      <b>{title}</b>
      {description != null && <span>{description}</span>}
    </button>
  );
}

export function OptionGrid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 4 }) {
  return <div className={cx(styles.seg, columns === 4 && styles.seg4)}>{children}</div>;
}
