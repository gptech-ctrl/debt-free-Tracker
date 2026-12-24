/// <reference lib="webworker" />
// Service worker (§13.1, §14.3): precached app shell, SPA fallback, fonts cached on first use,
// web push reminders and tap-to-open.
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { notificationFromPush, notificationTarget } from './push';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (string | { url: string; revision: string | null })[];
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// Paths are relative to this worker, so it works at the site root and under a sub-path
// (GitHub Pages). The admin app lives in ./admin/ there and has its own worker: leave it alone.
const adminPath = new URL('admin/', self.registration.scope).pathname.replace(
  /[.*+?^${}()|[\]\\]/g,
  '\\$&',
);
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//, new RegExp(`^${adminPath}`)],
  }),
);
// Fonts: cached the first time a screen uses them (file names change when they do).
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.endsWith('.woff2'),
  new CacheFirst({
    cacheName: 'fonts',
    plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
);

// The text reader for scanning: downloaded on the first scan, then works offline.
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.includes('/ocr/'),
  new CacheFirst({ cacheName: 'ocr' }),
);

// The page asks to activate a waiting update ("Update available · Reload").
self.addEventListener('message', (e) => {
  if ((e.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('push', (e) => {
  const n = notificationFromPush(e.data?.text() ?? '');
  e.waitUntil(
    self.registration.showNotification(n.title, {
      body: n.body,
      tag: n.tag,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: { url: n.url },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = notificationTarget(
    (e.notification.data as { url?: string } | null)?.url ?? '/',
    self.registration.scope,
    import.meta.env.MODE === 'pages',
  );
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          void (c as WindowClient).navigate(url);
          return (c as WindowClient).focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
