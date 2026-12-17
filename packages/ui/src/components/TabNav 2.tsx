import { useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../icons';
import styles from './TabNav.module.css';

export interface TabItem {
  key: string;
  label: string;
  icon: IconName;
  href: string;
}

export interface TabLinkProps {
  href: string;
  className?: string;
  'aria-current'?: 'page';
  title?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  children: ReactNode;
}

/**
 * Main navigation (§5.3, §5.4): top tabs on wide screens, fixed bottom bar at ≤760px.
 * A blue indicator slides to the active tab and the active icon pops. Pass the router's
 * link component as `linkComponent` (defaults to a plain anchor).
 */
export function TabNav({
  items,
  active,
  label,
  linkComponent: Link = DefaultLink,
  onNavigate,
}: {
  items: readonly TabItem[];
  active: string | null;
  label: string;
  linkComponent?: ComponentType<TabLinkProps>;
  onNavigate?: (key: string) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const place = () => {
      const cur = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (!cur) return setInd(null);
      const w = Math.min(56, cur.offsetWidth * 0.6);
      setInd({ x: cur.offsetLeft + (cur.offsetWidth - w) / 2, w });
    };
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    ro?.observe(el);
    window.addEventListener('resize', place);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [active, items]);

  return (
    <nav ref={nav} className={styles.tabs} aria-label={label}>
      {items.map((it) => (
        <Link
          key={it.key}
          href={it.href}
          className={cx(styles.tab, it.key === 'home' && styles.home)}
          aria-current={it.key === active ? 'page' : undefined}
          onClick={onNavigate ? () => onNavigate(it.key) : undefined}
        >
          <Icon name={it.icon} size={it.key === 'home' ? 22 : 19} strokeWidth={1.9} />
          <span>{it.label}</span>
        </Link>
      ))}
      <i
        className={styles.ind}
        aria-hidden="true"
        style={
          ind ? { opacity: 1, width: ind.w, transform: `translateX(${ind.x}px)` } : { opacity: 0 }
        }
      />
    </nav>
  );
}

function DefaultLink({ href, children, onClick, ...rest }: TabLinkProps) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (onClick) {
          e.preventDefault();
          onClick(e);
        }
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
