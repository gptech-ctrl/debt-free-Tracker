import { forwardRef, useEffect, useRef, useState, type FocusEvent } from 'react';
import { useEscape } from '../hooks';
import { Icon, type IconName } from '../icons';
import styles from './Fab.module.css';

export interface FabProps {
  label: string;
  onClick: () => void;
  /** Whether the menu this button opens is showing. Only used with `menu`. */
  expanded?: boolean;
  /** This button opens a menu (sets aria-haspopup and aria-expanded). */
  menu?: boolean;
}

/** The floating + (lime circle), with an empty spacer after it so the last row stays visible. */
export const Fab = forwardRef<HTMLButtonElement, FabProps>(function Fab(
  { label, onClick, expanded, menu },
  ref,
) {
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={styles.fab}
        aria-label={label}
        aria-haspopup={menu ? 'menu' : undefined}
        aria-expanded={menu ? !!expanded : undefined}
        onClick={onClick}
      >
        <Icon name="plus" size={26} strokeWidth={2.4} />
      </button>
      <div aria-hidden className={styles.space} />
    </>
  );
});

/** A floating + that opens a small glass menu of actions. */
export function FabMenu({
  label,
  items,
}: {
  label: string;
  items: { id: string; label: string; icon?: IconName; onSelect: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const fab = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const close = (focusFab = true) => {
    setOpen(false);
    if (focusFab) fab.current?.focus();
  };
  const outside = (n: EventTarget | null) =>
    !card.current?.contains(n as Node | null) && !fab.current?.contains(n as Node | null);

  useEscape(open, close);
  useEffect(() => {
    if (!open) return;
    card.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
  }, [open]);

  // Focus moved to something else (Tab away): close without pulling it back.
  const onFocusOut = (e: FocusEvent) => {
    if (e.relatedTarget && outside(e.relatedTarget)) close(false);
  };

  return (
    <div className={styles.root} onBlur={onFocusOut}>
      <Fab
        ref={fab}
        label={label}
        menu
        expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      />
      {open && <div aria-hidden className={styles.dim} onClick={() => close()} />}
      {open && (
        <div ref={card} className={styles.menu} role="menu" aria-label={label}>
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              className={styles.item}
              onClick={() => {
                close();
                it.onSelect();
              }}
            >
              {it.icon && <Icon name={it.icon} size={20} strokeWidth={1.9} />}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
