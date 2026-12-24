import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { preloadAppChunk } from '../user/vite-preload-app';
import { staticHostHtml } from '../user/vite-static-host';
import { appConfig } from '../../app.config';

// "demo" and "pages" (GitHub Pages) put the admin app under the user app's ./admin/ folder.
const OUT: Record<string, string> = {
  demo: '../user/dist-demo/admin',
  pages: '../user/dist-pages/admin',
};

export default defineConfig(({ mode }) => ({
  base: OUT[mode] ? './' : '/',
  build: OUT[mode] ? { outDir: OUT[mode], emptyOutDir: true } : {},
  plugins: [
    react(),
    mode === 'pages' && staticHostHtml(),
    preloadAppChunk(),
    mode !== 'demo' &&
      // Its own manifest, dark icon and service worker: installs as a separate app (§8, §14.1).
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'script-defer',
        manifest: {
          id: mode === 'pages' ? './' : '/',
          name: appConfig.admin.name,
          short_name: appConfig.admin.shortName,
          theme_color: appConfig.admin.themeColor,
          background_color: appConfig.backgroundColor,
          display: 'standalone',
          start_url: mode === 'pages' ? './' : '/',
          scope: mode === 'pages' ? './' : '/',
          icons: [
            { src: 'icon-admin-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icon-admin-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: 'icon-admin-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icon-admin-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Fonts are cached when first used, not all 40 up front (most are for other alphabets).
          globPatterns: ['**/*.{js,css,html,png,svg}'],
          navigateFallback: mode === 'pages' ? 'index.html' : '/index.html',
          // Admin data is never cached: always live.
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.endsWith('.woff2'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'fonts',
                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
  ],
  envDir: '../..',
  server: { port: 5174, strictPort: true },
}));
