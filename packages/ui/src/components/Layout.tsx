import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import { Hero, type HeroProps } from './Hero';
import styles from './Layout.module.css';

/**
 * Page wrapper: content fades up 12px when `pageKey` changes (§5.4), and lists marked
 * `.ui-stagger` stagger in. Data-only re-renders don't replay the animation.
 */
export function Page({
  pageKey,
  children,
  className,
}: {
  pageKey: string;
  children: ReactNode;
  className?: string;
}) {
  const [enter, setEnter] = useState(true);
  const last = useRef(pageKey);
  useEffect(() => {
    if (last.current !== pageKey) {
      last.current = pageKey;
      setEnter(true);
    }
    const t = setTimeout(() => setEnter(false), 1200);
    return () => clearTimeout(t);
  }, [pageKey]);
  return (
    <div key={pageKey} className={cx(styles.page, enter && 'ui-enter', className)}>
      {children}
    </div>
  );
}

/** A screen's title: the hero, with its lead line. */
export function PageTitle({
  children,
  ...rest
}: { children: ReactNode } & Omit<HeroProps, 'title' | 'children'>) {
  return <Hero title={children} {...rest} />;
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx(styles.toolbar, className)}>{children}</div>;
}

export function Section({
  title,
  children,
  className,
  action,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <section className={cx(styles.section, className)}>
      {(title != null || action) && (
        <div className={styles.sectionHead}>
          {title != null && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Panel({
  title,
  children,
  className,
  tone,
  style,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  tone?: 'danger';
  style?: CSSProperties;
}) {
  return (
    <div
      className={cx(styles.panel, tone === 'danger' && styles.panelDanger, className)}
      style={style}
    >
      {title != null && <h2>{title}</h2>}
      {children}
    </div>
  );
}

/** Two columns on desktop (5:7 or 1:1), one below 860px. */
export function Columns({
  children,
  ratio = '5-7',
}: {
  children: ReactNode;
  ratio?: '5-7' | '1-1' | '7-4';
}) {
  return (
    <div
      className={cx(
        styles.cols,
        ratio === '1-1' && styles.cols11,
        ratio === '7-4' && styles.cols74,
      )}
    >
      {children}
    </div>
  );
}

/** Inline banner: info (blue), warn (red), announcement (amber). */
export function Note({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'warn' | 'announcement';
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={cx(
        styles.note,
        tone === 'warn' && styles.warn,
        tone === 'announcement' && styles.ann,
      )}
    >
      <p>{children}</p>
      {action}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  actions,
  level = 2,
}: {
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** Heading level: 1 when the empty state is the whole page, else 2. */
  level?: 1 | 2;
}) {
  const H = level === 1 ? 'h1' : 'h2';
  return (
    <div className={styles.empty}>
      <H>{title}</H>
      {children != null && <p>{children}</p>}
      {actions && <div className={styles.emptyActions}>{actions}</div>}
    </div>
  );
}

export function Tag({
  children,
  tone = 'blue',
}: {
  children: ReactNode;
  tone?: 'blue' | 'red' | 'ok' | 'mute';
}) {
  return <span className={cx(styles.tag, styles[`tag_${tone}`])}>{children}</span>;
}

/** Fine print at the bottom of calculator and data screens (§18). */
export function Disclaimer({ children }: { children: ReactNode }) {
  return <p className={styles.disc}>{children}</p>;
}

export function List({ children, className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx(styles.list, 'ui-stagger', className)} {...rest}>
      {children}
    </div>
  );
}

export interface RowProps {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  /** Index for the staggered entry animation. */
  index?: number;
  className?: string;
  /** A button of its own on the row; pressing it never opens the row. */
  action?: ReactNode;
}

/** List row: icon tile, name and status, amount and actions on the right. */
export function Row({
  icon,
  title,
  subtitle,
  right,
  onClick,
  index = 0,
  className,
  action,
}: RowProps) {
  const main = (
    <>
      <span className={styles.rname}>{title}</span>
      {subtitle != null && <span className={styles.rsub}>{subtitle}</span>}
    </>
  );
  const style = { '--i': index } as CSSProperties;
  // A clickable row is a real button over the title (stretched to cover the row) so that the
  // row's own action buttons are not nested inside another interactive element.
  return (
    <div
      className={cx(styles.row, onClick && styles.rowClickable, className)}
      style={style}
      onClick={
        onClick &&
        ((e) => {
          if ((e.target as HTMLElement).closest('button,a,input')) return;
          onClick();
        })
      }
    >
      {icon ?? <span />}
      {onClick ? (
        <button type="button" className={cx(styles.rowMain, styles.rowBtn)} onClick={onClick}>
          {main}
        </button>
      ) : (
        <div className={styles.rowMain}>{main}</div>
      )}
      <div className={styles.rright}>
        {right}
        {action}
      </div>
    </div>
  );
}

/** Label / value pairs (debt detail, expense detail). */
export function KeyValues({ items }: { items: readonly (readonly [ReactNode, ReactNode])[] }) {
  return (
    <dl className={styles.kv}>
      {items.map(([k, v], i) => (
        <div key={i} className={styles.kvRow}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The main content column; leaves room for the bottom tab bar on phones. */
export function AppMain({ children, id = 'main' }: { children: ReactNode; id?: string }) {
  return (
    <main id={id} className={styles.main}>
      {children}
    </main>
  );
}
