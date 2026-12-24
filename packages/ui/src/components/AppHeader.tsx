import type { ComponentType, ReactNode } from 'react';
import { Icon } from '../icons';
import { Avatar } from './Avatar';
import type { TabLinkProps } from './TabNav';
import styles from './AppHeader.module.css';

export interface AppHeaderProps {
  appName: string;
  /** Signed-in user: shows the avatar button that opens the drawer. */
  user?: { name: string; avatarUrl?: string | null } | null;
  onAvatarClick?: () => void;
  menuLabel?: string;
  /** The avatar opens a dialog (the drawer). False when it goes to a page (the More tab). */
  avatarOpensDialog?: boolean;
  /** "+" button (opens the Add menu). */
  onAdd?: () => void;
  addLabel?: string;
  /** "?" button: help for the current screen. */
  onHelp?: () => void;
  helpLabel?: string;
  /** Extra controls on the right, e.g. the language button on sign-in screens. */
  right?: ReactNode;
  /** Tabs rendered under the bar on wide screens (fixed at the bottom on phones). */
  nav?: ReactNode;
  /** When set, the app name is a link to this address (Home). */
  homeHref?: string;
  /** Tooltip for the home link, e.g. "Home". */
  homeLabel?: string;
  /** The router's link component (defaults to a plain anchor), as in TabNav. */
  linkComponent?: ComponentType<TabLinkProps>;
  /** Phones show each screen's hero instead of this bar (the signed-in app). */
  heroOnPhones?: boolean;
}

/** Sticky header: avatar · brand ………… right controls · "+" (§5.3). */
export function AppHeader({
  appName,
  user,
  onAvatarClick,
  menuLabel = 'Menu',
  avatarOpensDialog = true,
  onAdd,
  addLabel = 'Add',
  onHelp,
  helpLabel = 'Help',
  right,
  nav,
  homeHref,
  homeLabel,
  linkComponent: Link = PlainLink,
  heroOnPhones,
}: AppHeaderProps) {
  const brand = (
    <>
      <Icon name="brand" size={26} strokeWidth={2} />
      <span>{appName}</span>
    </>
  );
  return (
    <header className={heroOnPhones ? `${styles.top} ${styles.heroed}` : styles.top}>
      <div className={styles.bar}>
        {user && (
          <button
            type="button"
            className={styles.avbtn}
            onClick={onAvatarClick}
            aria-haspopup={avatarOpensDialog ? 'dialog' : undefined}
          >
            <Avatar name={user.name} src={user.avatarUrl} size={34} />
            <span className="sr-only">{menuLabel}</span>
          </button>
        )}
        {homeHref ? (
          <Link href={homeHref} className={styles.brand} title={homeLabel}>
            {brand}
          </Link>
        ) : (
          <div className={styles.brand}>{brand}</div>
        )}
        {right}
        {onHelp && (
          <button
            type="button"
            className={styles.help}
            onClick={onHelp}
            aria-label={helpLabel}
            title={helpLabel}
            data-tour="help"
          >
            <Icon name="help" size={22} />
          </button>
        )}
        {onAdd && (
          <button
            type="button"
            className={styles.add}
            onClick={onAdd}
            aria-label={addLabel}
            aria-haspopup="dialog"
            data-tour="add"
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

function PlainLink({ href, children, ...rest }: TabLinkProps) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
