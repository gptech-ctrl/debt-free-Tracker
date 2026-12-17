import { useEffect } from 'react';
import { useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { registerServiceWorker } from '../lib/sw';

/** Registers the service worker and offers "Update available · Reload" when a new one waits (§14.3). */
export function SwUpdates() {
  const { t } = useI18n();
  const toast = useToast();
  useEffect(() => {
    let reloading = false;
    const offer = (w: ServiceWorker) =>
      toast.show(t('upd_toast'), {
        duration: Infinity,
        action: {
          label: t('upd_reload'),
          onClick: () => {
            navigator.serviceWorker.addEventListener('controllerchange', () => {
              if (!reloading) {
                reloading = true;
                location.reload();
              }
            });
            w.postMessage({ type: 'SKIP_WAITING' });
          },
        },
      });
    void registerServiceWorker().then((reg) => {
      if (!reg) return;
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) offer(nw);
        });
      });
    });
    // Run once per app start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
