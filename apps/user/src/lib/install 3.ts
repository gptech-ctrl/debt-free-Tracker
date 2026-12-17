/** Install prompt state (§14.2): the captured beforeinstallprompt event and the platform. */
import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
let installedCb: (() => void) | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
    installedCb?.();
  });
}

export const onInstalled = (cb: (() => void) | null) => {
  installedCb = cb;
};

/** True when the browser offered a one-tap install. */
export function useCanPrompt(): boolean {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => !!deferred,
    () => false,
  );
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  await e.prompt();
  const { outcome } = await e.userChoice;
  deferred = null;
  emit();
  return outcome === 'accepted';
}

export type Platform = 'inapp' | 'ios' | 'android' | 'macsafari' | 'firefox' | 'desktop';

/** Ported from the prototype's plat(). */
export function platform(
  ua = navigator.userAgent || '',
  touch = navigator.maxTouchPoints || 0,
): Platform {
  if (/Instagram|FBAN|FBAV|FB_IAB|Line\/|Snapchat/i.test(ua)) return 'inapp';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua))
    return 'macsafari';
  if (/Firefox/.test(ua)) return 'firefox';
  return 'desktop';
}

export const framed = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};
