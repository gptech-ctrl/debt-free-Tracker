import { cx } from '../cx';
import styles from './Avatar.module.css';

const initials = (name: string): string =>
  (name || '?')
    .trim()
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';

/** Profile photo, or initials on a soft blue disc. */
export function Avatar({
  name,
  src,
  size = 40,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  // Off-screen photos (long admin lists) load only when scrolled to; width/height stop jumps.
  if (src)
    return (
      <img
        className={cx(styles.av, className)}
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        style={style}
      />
    );
  return (
    <span className={cx(styles.av, className)} style={style} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
