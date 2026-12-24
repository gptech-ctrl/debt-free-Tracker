import { createContext, type ReactNode } from 'react';

/** What the app frame adds to every screen's hero: its actions, and the banners under it. */
export const HeroContext = createContext<{
  actions?: ReactNode;
  banners?: ReactNode;
  /** A hero is on the screen; returns what to call when it leaves. */
  register?: () => () => void;
}>({});
