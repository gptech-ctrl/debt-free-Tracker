import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadLang } from '@dft/i18n';
import '@dft/ui/styles.css';
import './lib/install';
import { applyTheme, readTheme } from './lib/theme';

// No inline script: the site's CSP forbids one.
applyTheme(readTheme());

// The demo build serves Supabase from an in-browser fake; it must be in place before the app
// (and its Supabase client) loads, hence the dynamic import of App.
const demo =
  import.meta.env.MODE === 'demo'
    ? import('./demo/boot').then((m) => void m.bootDemo())
    : Promise.resolve();

// GitHub Pages can't send X-Frame-Options or frame-ancestors, so the Pages build refuses to
// run inside another site's frame (clickjacking).
const savedLang = () => {
  try {
    return localStorage.getItem('dft.lang');
  } catch {
    return null;
  }
};
const framed = import.meta.env.MODE === 'pages' && window.top !== window.self;

// Framed: show nothing (the loading screen in index.html would otherwise stay).
if (framed) document.getElementById('root')?.replaceChildren();
if (!framed)
  void demo
    .then(() =>
      Promise.all([
        import('./App'),
        // Malayalam users: fetch their strings alongside the app, not after it.
        savedLang() === 'ml' ? loadLang('ml') : undefined,
      ]),
    )
    .then(([{ App }]) => {
      const root = document.getElementById('root');
      if (!root) throw new Error('#root missing');
      createRoot(root).render(
        <StrictMode>
          <App />
        </StrictMode>,
      );
    });
