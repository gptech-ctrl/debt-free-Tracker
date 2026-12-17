import { cx } from '../cx';
import styles from './Meter.module.css';

/**
 * Thin progress bar (§5.3). `value` is 0–1; `level` colours it (caution amber, high red).
 * `marker` draws a tick (0–1), e.g. the 30% card-utilisation line.
 */
export function Meter({
  value,
  level = 'good',
  marker,
  label,
  color,
}: {
  value: number;
  level?: 'good' | 'caution' | 'high';
  marker?: number;
  label?: string;
  color?: string;
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  return (
    <div
      className={styles.meter}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label}
    >
      <i
        className={cx('ui-grow', styles[level])}
        style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }}
      />
      {marker != null && <b style={{ left: `${marker * 100}%` }} />}
    </div>
  );
}
