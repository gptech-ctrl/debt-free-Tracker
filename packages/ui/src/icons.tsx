/** Stroke icons (1.8px) ported from the prototype (§5.5). */
import type { SVGProps } from 'react';
import type { DebtType } from '@dft/core';
import styles from './icons.module.css';

const PATHS = {
  // navigation
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  debts: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  savings: '<path d="M4 10h16v10H4z"/><path d="M8 10V7a4 4 0 018 0v3"/><path d="M12 14v2"/>',
  split:
    '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 2 6 5"/>',
  business:
    '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18M11 13v2h2v-2"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  // debt types
  loan: '<path d="M3 9l9-5 9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  gold: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  card: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h4"/>',
  chitty: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  paylater: '<path d="M6 8h12l-1 12H7L6 8zM9 8a3 3 0 016 0"/>',
  lent: '<path d="M5 12h12M13 7l5 5-5 5"/>',
  borrowed: '<path d="M19 12H7M11 7l-5 5 5 5"/>',
  // investment groups, goals
  invest: '<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>',
  savingsAcc: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="12" cy="12" r="3"/>',
  insure: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  goal: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  // drawer
  install: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  password: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  lang: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  currency: '<circle cx="12" cy="12" r="9"/><path d="M9 8h6M9 11h6M11 8c3 0 3 6 0 6l4 4"/>',
  emi: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h2M12 18h4"/>',
  prepay: '<path d="M4 17l6-6 4 4 6-8"/><path d="M14 7h6v6"/>',
  data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  reminders: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
  admin:
    '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M7 12l3-3 2 2 4-4"/>',
  signout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  del: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  // spending categories
  c_rent: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
  c_groceries: '<path d="M4 9h16l-2 11H6z"/><path d="M9 9l3-5 3 5"/>',
  c_petrol:
    '<path d="M5 20V5a1 1 0 011-1h7a1 1 0 011 1v15M4 20h11M5 10h9"/><path d="M14 8l3 3v6a1.5 1.5 0 003 0V9l-3-3"/>',
  c_bills: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  c_health: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
  c_tea:
    '<path d="M5 9h11v5a5 5 0 01-5 5h-1a5 5 0 01-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 010 5H16M9 3v3M12 3v3"/>',
  c_eat_out: '<path d="M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M16 3c-2 0-3 3-3 6s1 3 3 3v9"/>',
  c_shopping: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
  c_fun: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
  c_saved:
    '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M8 7V5h8v2M12 11v4M10 13h4"/>',
  c_other:
    '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  spend: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
  more: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
  // misc
  brand: '<path d="M3 5l6 6 4-4 8 9"/><path d="M15 16h6v-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevronLeft: '<path d="M15 5l-7 7 7 7"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .6-1.5 1.2-1.5 2.2"/><path d="M12 17h.01"/>',
} as const;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  /** Accessible label; omit for decorative icons. */
  label?: string;
}

export function Icon({ name, size = 20, strokeWidth = 1.8, label, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
      {...rest}
    />
  );
}

export type TileKind =
  | DebtType
  | 'invest'
  | 'savings'
  | 'insure'
  | 'goal'
  | 'split'
  | 'business'
  | 'spend'
  | 'rent'
  | 'bills';

const TILE_ICON: Record<TileKind, IconName> = {
  loan: 'loan',
  gold: 'gold',
  card: 'card',
  chitty: 'chitty',
  paylater: 'paylater',
  lent: 'lent',
  borrowed: 'borrowed',
  invest: 'invest',
  savings: 'savingsAcc',
  insure: 'insure',
  goal: 'goal',
  split: 'split',
  business: 'business',
  spend: 'bag',
  rent: 'c_rent',
  bills: 'c_bills',
};

/** The 40px tile at the start of list rows: a calm surface tile with a line icon. The type's
    colour stays in the charts; `color` paints the tile when a screen needs to single one out. */
export function TypeIcon({
  kind,
  size = 40,
  color,
}: {
  kind: TileKind;
  size?: number;
  color?: string;
}) {
  return (
    <span
      className={styles.tile}
      style={{ background: color, width: size, height: size }}
      aria-hidden="true"
    >
      <Icon name={TILE_ICON[kind]} size={Math.round(size * 0.52)} />
    </span>
  );
}
