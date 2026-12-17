import { createContext, useContext } from 'react';

export const doneKey = (uid: string) => `dft.tour.${uid}`;

/** Has this person finished or skipped the tour on this device? */
export function tourDone(uid: string | undefined): boolean {
  if (!uid) return true;
  try {
    return localStorage.getItem(doneKey(uid)) === 'done';
  } catch {
    return false;
  }
}

export interface TourApi {
  /** Start straight away (Help → Take the tour). */
  start: () => void;
  /** Ask first (after sign-up). */
  offer: () => void;
}
export const TourCtx = createContext<TourApi>({ start: () => {}, offer: () => {} });
export const useTour = () => useContext(TourCtx);
