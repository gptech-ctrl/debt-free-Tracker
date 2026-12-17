/** Service worker registration and web push helpers (§13.1, §14.3). */
export const swSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
export const pushSupported = () =>
  swSupported() &&
  typeof window !== 'undefined' &&
  'PushManager' in window &&
  'Notification' in window;

/** Installed to the home screen (or running as an app window). */
export function isStandalone(): boolean {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!swSupported() || !import.meta.env.PROD || import.meta.env.MODE === 'demo')
    return Promise.resolve(null);
  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => null);
}

function keyBytes(base64: string): Uint8Array {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export type PushResult =
  | { ok: true; sub: { endpoint: string; keys: { p256dh: string; auth: string } } }
  | { ok: false; reason: 'unsupported' | 'denied' | 'failed' };

/** The browser's notification permission for this site, or null where there are none. */
export function pushPermission(): NotificationPermission | null {
  return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : null;
}

/** Ask permission (only ever from a tap) and subscribe this browser. */
export async function subscribePush(vapidKey: string | undefined): Promise<PushResult> {
  if (!pushSupported() || !vapidKey) return { ok: false, reason: 'unsupported' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: 'denied' };
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(vapidKey),
      }));
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    return { ok: true, sub: j };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function unsubscribePush(): Promise<string | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  await sub.unsubscribe().catch(() => false);
  return sub.endpoint;
}
