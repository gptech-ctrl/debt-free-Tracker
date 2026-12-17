import styles from './Skeleton.module.css';

/**
 * Grey placeholder blocks shown while a screen's data loads, so the layout appears at once
 * instead of an empty page. `variant` roughly matches the screen being loaded.
 */
export function Skeleton({
  variant = 'list',
  label = 'Loading',
}: {
  variant?: 'list' | 'hero' | 'form';
  label?: string;
}) {
  const rows = variant === 'form' ? 4 : 5;
  return (
    <div className={styles.wrap} aria-busy="true" role="status" aria-label={label}>
      <div className={`${styles.b} ${variant === 'hero' ? styles.hero : styles.title}`} />
      {variant === 'hero' && <div className={`${styles.b} ${styles.chart}`} />}
      {variant !== 'form' && (
        <div className={styles.tiles}>
          <div className={`${styles.b} ${styles.tile}`} />
          <div className={`${styles.b} ${styles.tile}`} />
          <div className={`${styles.b} ${styles.tile}`} />
        </div>
      )}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`${styles.b} ${variant === 'form' ? styles.field : styles.row}`} />
      ))}
    </div>
  );
}
