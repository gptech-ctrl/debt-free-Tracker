import { onlineManager } from '@tanstack/react-query';
import { devFetch, stateFromUrl, type DevState } from '@dft/api/devstates';

/** The `?state=` preview exists in `pnpm dev` and the test build only, never in production. */
export const devEnabled = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

/** The state being previewed, read once when the app starts. */
export const devState: DevState | null =
  devEnabled && typeof location !== 'undefined' ? stateFromUrl(location) : null;

/** Bends the network to make `devState`; null when there is no preview. */
export const devWrap = devState ? devFetch(devState) : null;

if (devState === 'offline') {
  // Like losing the connection: the browser says offline, and every data call fails.
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
  onlineManager.setOnline(false);
  setTimeout(() => window.dispatchEvent(new Event('offline')), 0);
}
if (devState === 'denied') {
  // Permissions the browser refuses: notifications and the clipboard.
  if ('Notification' in window)
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'denied' });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => Promise.reject(new DOMException('Preview', 'NotAllowedError')) },
  });
}
