import type { Plugin } from 'vite';

/**
 * main.tsx loads App with a dynamic import (the demo must boot first, and a framed page must
 * not start), so the browser would only ask for App's files after main's file arrives: one
 * extra round trip on a slow connection. This adds <link rel="modulepreload"> for App and the
 * files it imports, so all of them download in parallel with main.
 */
export function preloadAppChunk(): Plugin {
  let base = '/';
  return {
    name: 'dft-preload-app',
    apply: 'build',
    configResolved(c) {
      base = c.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return;
        const app = Object.values(bundle).find(
          (c) =>
            c.type === 'chunk' &&
            c.isDynamicEntry &&
            c.moduleIds.some((id) => id.endsWith('/src/App.tsx')),
        );
        if (!app || app.type !== 'chunk') return;
        const files = [app.fileName, ...app.imports].filter(
          (f) => !ctx.chunk || f !== ctx.chunk.fileName,
        );
        return files.map((f) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: '', href: `${base}${f}` },
          injectTo: 'head' as const,
        }));
      },
    },
  };
}
