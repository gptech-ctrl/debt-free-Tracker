import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { staticHostHtml } from '../user/vite-static-host';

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
    mode !== 'demo' &&
      // Its own manifest, dark icon and service worker: installs as a separate app (§8, §14.1).
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'script-defer',
        manifest: {
          id: mode === 'pages' ? './' : '/',
          name: 'Debt-Free Tracker Admin',
          short_name: 'DFT Admin',
          theme_color: '#14110f',
          background_color: '#ffffff',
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
          globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
          navigateFallback: mode === 'pages' ? 'index.html' : '/index.html',
          // Admin data is never cached: always live.
          runtimeCaching: [],
        },
        devOptions: { enabled: false },
      }),
  ],
  envDir: '../..',
  server: { port: 5174, strictPort: true },
}));
