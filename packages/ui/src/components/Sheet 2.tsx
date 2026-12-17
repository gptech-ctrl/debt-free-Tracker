import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus, useEscape } from '../hooks';
import { CloseButton } from './Button';
import styles from './Sheet.module.css';

/**
 * Bottom sheet on phones, centred dialog at ≥700px (§5.3). Closes on backdrop tap,
 * the × button or Esc. Focus moves to the first field and stays inside while open.
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  closeLabel: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEscape(open, onClose);
  useDialogFocus(open, panel);
  if (!open) return null;
  return createPortal(
    <div className={styles.back} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        className={styles.sheet}
        style={wide ? { width: 'min(720px, 100%)' } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className={styles.head}>
          <h2 id={titleId}>{title}</h2>
          <CloseButton label={closeLabel} onClick={onClose} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
