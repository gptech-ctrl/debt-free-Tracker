import type { ReactNode } from 'react';
import { cx } from '../cx';
import styles from './DataTable.module.css';

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Plain-text label shown beside the value when the table stacks on phones. */
  stackLabel?: string;
  cell: (row: T) => ReactNode;
  align?: 'right';
}

/** Table that turns into labelled rows at ≤600px when `stack` is set (§5.3). */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  stack = true,
  highlight,
  caption,
  empty,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T, i: number) => string;
  stack?: boolean;
  highlight?: (row: T) => boolean;
  caption?: ReactNode;
  /** Shown in the table when there are no rows, e.g. "No users match". */
  empty?: ReactNode;
}) {
  return (
    <div className={styles.scroll}>
      <table className={cx(styles.table, stack && styles.stack)}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.align === 'right' ? styles.r : undefined}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!rows.length && empty != null && (
            <tr>
              <td colSpan={columns.length} className={styles.empty}>
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={rowKey(r, i)} className={highlight?.(r) ? styles.win : undefined}>
              {columns.map((c) => (
                <td
                  key={c.key}
                  data-l={c.stackLabel ?? (typeof c.header === 'string' ? c.header : '')}
                  className={c.align === 'right' ? styles.r : undefined}
                >
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
