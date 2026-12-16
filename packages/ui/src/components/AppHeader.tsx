import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { Avatar } from './Avatar';
import styles from './AppHeader.module.css';

export interface AppHeaderProps {
  appName: string;
  /** Signed-in user: shows the avatar button that opens the drawer. */
  user?: { name: string; avatarUrl?: string | null } | null;
  onAvatarClick?: () => void;
  menuLabel?: string;
  /** "+" button (opens the Add menu). */
  onAdd?: () => void;
  addLabel?: string;
  /** Extra controls on the right, e.g. the language button on sign-in screens. */
  right?: ReactNode;
  /** Tabs rendered under the bar on wide screens (fixed at the bottom on phones). */
  nav?: ReactNode;
}

/** Sticky header: avatar · brand ………… right controls · "+" (§5.3). */
export function AppHeader({
  appName,
  user,
  onAvatarClick,
  menuLabel = 'Menu',
  onAdd,
  addLabel = 'Add',
  right,
  nav,
}: AppHeaderProps) {
  return (
    <header className={styles.top}>
      <div className={styles.bar}>
        {user && (
          <button
            type="button"
            className={styles.avbtn}
            onClick={onAvatarClick}
            aria-haspopup="dialog"
          >
            <Avatar name={user.name} src={user.avatarUrl} size={34} />
            <span className="sr-only">{menuLabel}</span>
          </button>
        )}
        <div className={styles.brand}>
          <Icon name="brand" size={26} strokeWidth={2} />
          <span>{appName}</span>
        </div>
        {right}
        {onAdd && (
          <button
            type="button"
            className={styles.add}
            onClick={onAdd}
            aria-label={addLabel}
            aria-haspopup="dialog"
          >
            <Icon name="plus" size={18} strokeWidth={2.2} />
            <span className={styles.addLabel}>{addLabel}</span>
          </button>
        )}
      </div>
      {nav}
    </header>
  );
}
