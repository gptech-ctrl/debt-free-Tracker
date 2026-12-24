import { useContext, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { HeroContext } from '../hero-context';
import { Icon } from '../icons';
import type { TabLinkProps } from './TabNav';
import styles from './Hero.module.css';

export interface HeroProps {
  /** Left out only where the screen has its own h1 below (Home). */
  title?: ReactNode;
  back?: { href: string; label: string };
  lead?: ReactNode;
  /** The number that matters on this screen. */
  big?: ReactNode;
  sub?: ReactNode;
  /** Replaces the title in the first row (Home's greeting); the title stays for screen readers. */
  start?: ReactNode;
  children?: ReactNode;
  linkComponent?: ComponentType<TabLinkProps>;
}

/** The navy block at the top of a screen. It carries the screen's one h1. */
export function Hero({
  title,
  back,
  lead,
  big,
  sub,
  start,
  children,
  linkComponent: Link = PlainLink,
}: HeroProps) {
  const { actions, banners, register } = useContext(HeroContext);
  useLayoutEffect(() => register?.(), [register]);
  return (
    <>
      <div className={styles.hero} data-testid="hero">
        <div className={styles.top}>
          <div className={styles.start}>
            {back ? (
              <Link href={back.href} className={styles.back}>
                <Icon name="chevronLeft" size={18} />
                {back.label}
              </Link>
            ) : (
              (start ?? <h1 className={styles.title}>{title}</h1>)
            )}
          </div>
          {actions}
        </div>
        {back && <h1 className={styles.child}>{title}</h1>}
        {start != null && !back && title != null && <h1 className="sr-only">{title}</h1>}
        {lead != null && <p className={styles.lead}>{lead}</p>}
        {big != null && <p className={`num ${styles.big}`}>{big}</p>}
        {sub != null && <p className={styles.lead}>{sub}</p>}
        {children}
      </div>
      {banners}
    </>
  );
}

function PlainLink({ href, children, ...rest }: TabLinkProps) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
