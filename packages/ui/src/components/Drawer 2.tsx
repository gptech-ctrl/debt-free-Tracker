import { useRef, type ReactNode } from 'react';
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

export function DrawerItem({
  icon,
  label,
  right,
  onClick,
  href,
  external,
  danger,
}: {
  icon: IconName;
  label: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  href?: string;
  external?: boolean;
  danger?: boolean;
}) {
  const inner = (
    <>
      <Icon name={icon} size={20} />
      <span>{label}</span>
      {(right != null || external) && <span className={styles.rv}>{right ?? '↗'}</span>}
    </>
  );
  const cls = cx(styles.item, danger && styles.danger);
  if (href)
    return (
      <a
        className={cls}
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener' : undefined}
      >
        {inner}
      </a>
    );
  return (
    <button type="button" className={cls} onClick={onClick}>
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
      <Icon name={icon} size={20} />
      <span>{label}</span>
      <span className={styles.rv}>{children}</span>
    </div>
  );
}

export function DrawerSeparator() {
  return <div className={styles.sep} role="separator" />;
}
