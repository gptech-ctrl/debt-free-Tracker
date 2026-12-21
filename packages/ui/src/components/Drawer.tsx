import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../cx';
import { useDialogFocus, useEscape } from '../hooks';
import { Icon, type IconName } from '../icons';
import { CloseButton } from './Button';
import styles from './Drawer.module.css';

/** Slide-in menu from the left (§7.11). Closes on backdrop tap, × or Esc. */
export function Drawer({
  open,
  onClose,
  label,
  closeLabel,
  header,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  closeLabel: string;
  header?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useEscape(open, onClose);
  useDialogFocus(open, panel, 'button:not([data-close]),a');
  if (!open) return null;
  return createPortal(
    <div className={styles.back} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        ref={panel}
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <div className={styles.head}>
          <div className={styles.headMain}>{header}</div>
          <CloseButton label={closeLabel} onClick={onClose} />
        </div>
        {children}
        {footer && <div className={styles.footer}>{footer}</div>}
      </aside>
    </div>,
    document.body,
  );
}

/**
 * One menu row: an icon tile, the label, and on the right a value, ↗ for an outside link, or a
 * chevron. `sub` is a short line under the label; it describes the row but is not part of its
 * name, so "Savings" stays "Savings" for screen readers and tests.
 */
export function DrawerItem({
  icon,
  label,
  sub,
  right,
  onClick,
  href,
  external,
  danger,
  chevron,
}: {
  icon: IconName;
  label: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  href?: string;
  external?: boolean;
  danger?: boolean;
  chevron?: boolean;
}) {
  const subId = useId();
  const inner = (
    <>
      <span className={styles.ic}>
        <Icon name={icon} size={20} />
      </span>
      <span className={styles.lb}>
        <span>{label}</span>
        {sub != null && (
          <small id={subId} aria-hidden="true">
            {sub}
          </small>
        )}
      </span>
      {(right != null || external) && <span className={styles.rv}>{right ?? '↗'}</span>}
      {chevron && right == null && !external && (
        <span className={styles.chev}>
          <Icon name="chevronRight" size={18} />
        </span>
      )}
    </>
  );
  const cls = cx(styles.item, danger && styles.danger);
  const described = sub != null ? subId : undefined;
  if (href)
    return (
      <a
        className={cls}
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener' : undefined}
        aria-describedby={described}
      >
        {inner}
      </a>
    );
  return (
    <button type="button" className={cls} onClick={onClick} aria-describedby={described}>
      {inner}
    </button>
  );
}

/** A non-clickable drawer row holding its own control (e.g. the language switch). */
export function DrawerRow({
  icon,
  label,
  children,
}: {
  icon: IconName;
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={cx(styles.item, styles.static)}>
      <span className={styles.ic}>
        <Icon name={icon} size={20} />
      </span>
      <span className={styles.lb}>{label}</span>
      <span className={styles.rv}>{children}</span>
    </div>
  );
}

export function DrawerSeparator() {
  return <div className={styles.sep} role="separator" />;
}
