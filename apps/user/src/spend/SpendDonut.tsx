import styles from './spend.module.css';

const R = 52;
const C = 2 * Math.PI * R;

/** This cycle by jar: a ring of the spends against income, with a legend. */
export function SpendDonut({
  parts,
  total,
  income,
  format,
  caption,
}: {
  parts: { label: string; value: number; color: string }[];
  total: number;
  income: number | null;
  format: (n: number) => string;
  /** Said under the amount in the middle, e.g. "of ₹60,000". */
  caption?: string;
}) {
  const whole = Math.max(income ?? 0, total, 1);
  let from = 0;
  return (
    <figure className={styles.donut}>
      <div
        className={styles.ring}
        role="img"
        aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(', ')}
      >
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r={R} stroke="var(--hero-btn)" />
          {parts.map((p) => {
            const len = (Math.max(0, p.value) / whole) * C;
            const dash = (
              <circle
                key={p.label}
                cx="60"
                cy="60"
                r={R}
                stroke={p.color}
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-from}
              />
            );
            from += len;
            return dash;
          })}
        </svg>
        <span>
          <b className="num">{format(total)}</b>
          {caption && <small>{caption}</small>}
        </span>
      </div>
      <figcaption>
        {parts.map((p) => (
          <span key={p.label}>
            <i style={{ background: p.color }} aria-hidden="true" />
            {p.label} <b className="num">{format(p.value)}</b>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
