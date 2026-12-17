// Small per-tab markers that keep multi-step flows on screen while the session changes
// underneath them (verifying a code signs the user in).
const KEY = 'dft.flow';
export type Flow = 'onboarding' | 'resetting';

export const flow = {
  get(): Flow | null {
    const v = window.sessionStorage.getItem(KEY);
    return v === 'onboarding' || v === 'resetting' ? v : null;
  },
  set(f: Flow): void {
    window.sessionStorage.setItem(KEY, f);
  },
  clear(): void {
    window.sessionStorage.removeItem(KEY);
  },
};

/** Sign-up details kept until the email code is verified. */
const PENDING = 'dft.pendingSignup';
export interface PendingSignup {
  email: string;
  avatar?: string | null;
}
export const pendingSignup = {
  get(): PendingSignup | null {
    try {
      return JSON.parse(window.sessionStorage.getItem(PENDING) ?? 'null') as PendingSignup | null;
    } catch {
      return null;
    }
  },
  set(p: PendingSignup): void {
    try {
      window.sessionStorage.setItem(PENDING, JSON.stringify(p));
    } catch {
      // The photo may not fit; keep the email at least.
      window.sessionStorage.setItem(PENDING, JSON.stringify({ email: p.email }));
    }
  },
  clear(): void {
    window.sessionStorage.removeItem(PENDING);
  },
};
