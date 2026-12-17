import type { ReactNode } from 'react';
import { cx } from '../cx';
import { useCountUp } from '../hooks';
import styles from './Stats.module.css';

/** Grid of stat tiles divided by hairlines (§5.3). */
export function StatTiles({
  children,
  compact,
  className,
}: {
  children: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cx(styles.stats, compact && styles.compact, 'ui-stagger', className)}>
      {children}
    </div>
  );
}

/**
 * One stat. Give `value` + `format` to count up from zero on first show (§5.4),
 * or `children` for a fixed display value.
 */
export function StatTile({
  label,
  value,
  format,
  children,
  tone,
  sub,
  index = 0,
}: {
  label: ReactNode;
  /** Small line under the label, e.g. "Admins: 2". */
  sub?: ReactNode;
  value?: number;
  format?: (n: number) => string;
  children?: ReactNode;
  tone?: 'ok' | 'red';
  index?: number;
}) {
  return (
    <div className={styles.stat} style={{ ['--i' as string]: index }}>
      {value == null && children != null && typeof children === 'object' ? (
        // Already laid out (its own big number and a line under it): not wrapped again.
        children
      ) : (
        <b className={cx('num', tone && styles[tone])}>
          {value != null ? <CountUp value={value} format={format ?? String} /> : children}
        </b>
      )}
      <span>{label}</span>
      {sub != null && <span className={styles.sub}>{sub}</span>}
    </div>
  );
}

export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const shown = useCountUp(value);
  return <>{format(shown === value ? value : Math.round(shown))}</>;
}
