import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * For static hosts that can't send response headers (GitHub Pages): puts the app's
 * Content-Security-Policy and Referrer-Policy into <meta> tags, read from the same
 * vercel.json the Vercel deploy uses, so there is one policy to maintain.
 *
 * Browsers ignore frame-ancestors in a <meta> CSP, so it is dropped here; the apps refuse
 * to render inside a frame instead (see main.tsx). HSTS isn't needed: github.io is
 * HTTPS-only and on the browsers' preload list.
 */
export function staticHostHtml(): Plugin {
  let root = '';
  return {
    name: 'dft-static-host-html',
    apply: 'build',
    configResolved(c) {
      root = c.root;
    },
    transformIndexHtml(html) {
      const cfg = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8')) as {
        headers: { source: string; headers: { key: string; value: string }[] }[];
      };
      const all = cfg.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
      const get = (k: string) => all.find((h) => h.key === k)?.value;
      const csp = get('Content-Security-Policy');
      if (!csp) throw new Error('vercel.json has no Content-Security-Policy');
      const metaCsp = csp
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && !d.startsWith('frame-ancestors'))
        .join('; ');
      const referrer = get('Referrer-Policy') ?? 'strict-origin-when-cross-origin';
      const tags =
        `<meta http-equiv="Content-Security-Policy" content="${metaCsp}" />\n` +
        `    <meta name="referrer" content="${referrer}" />`;
      // Straight after <meta charset>, so the policy covers every script and style below it.
      const charset = /<meta charset="UTF-8" \/>/;
      if (!charset.test(html)) throw new Error('index.html has no <meta charset="UTF-8" />');
      return html.replace(charset, (m) => `${m}\n    ${tags}`);
    },
  };
}
