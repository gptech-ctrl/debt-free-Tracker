import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { turnstileSiteKey } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import styles from './auth.module.css';

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error('turnstile'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export interface TurnstileHandle {
  /** Tokens are single-use: reset after every submit. */
  reset(): void;
}

/**
 * Cloudflare Turnstile (§10). Renders nothing when VITE_TURNSTILE_SITE_KEY is unset
 * (local development and tests), and the forms then send no captcha token.
 */
export const Turnstile = forwardRef<TurnstileHandle, { onToken: (token: string | null) => void }>(
  function Turnstile({ onToken }, ref) {
    const { lang } = useI18n();
    const box = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const cb = useRef(onToken);
    cb.current = onToken;

    useImperativeHandle(ref, () => ({
      reset() {
        cb.current(null);
        if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
      },
    }));

    useEffect(() => {
      if (!turnstileSiteKey || !box.current) return;
      let cancelled = false;
      const el = box.current;
      void loadScript()
        .then(() => {
          if (cancelled || !window.turnstile) return;
          widget.current = window.turnstile.render(el, {
            sitekey: turnstileSiteKey,
            language: lang,
            size: 'flexible',
            callback: (tok: string) => cb.current(tok),
            'expired-callback': () => cb.current(null),
            'error-callback': () => cb.current(null),
          });
        })
        .catch(() => cb.current(null));
      return () => {
        cancelled = true;
        if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
        widget.current = null;
      };
    }, [lang]);

    if (!turnstileSiteKey) return null;
    return <div ref={box} className={styles.captcha} />;
  },
);

export const captchaRequired = (): boolean => !!turnstileSiteKey;
