import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { staticHostHtml } from './vite-static-host';
import { preloadAppChunk } from './vite-preload-app';

// "demo" and "pages" (GitHub Pages) are static folders with relative paths and #/ routes,
// with the admin app under ./admin/. "pages" uses the real backend; "demo" runs in the browser.
const OUT: Record<string, string> = { demo: 'dist-demo', pages: 'dist-pages' };

export default defineConfig(({ mode }) => ({
  base: OUT[mode] ? './' : '/',
  build: OUT[mode] ? { outDir: OUT[mode], emptyOutDir: true } : {},
  plugins: [
    react(),
    mode === 'pages' && staticHostHtml(),
    preloadAppChunk(),
    mode !== 'demo' &&
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src/sw',
        filename: 'sw.ts',
        injectRegister: false,
        registerType: 'prompt',
        manifest: {
          id: mode === 'pages' ? './' : '/',
          name: 'Debt-Free Tracker',
          short_name: 'Debt-Free',
          theme_color: '#1d2bd8',
          background_color: '#ffffff',
          display: 'standalone',
          start_url: mode === 'pages' ? './' : '/',
          scope: mode === 'pages' ? './' : '/',
          // Relative to the manifest, so they work at the site root and under a sub-path.
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        // Fonts are cached when first used (sw.ts), not all 40 up front (most are other alphabets).
        injectManifest: { globPatterns: ['**/*.{js,css,html,png,svg}'] },
        devOptions: { enabled: false },
      }),
  ],
  envDir: '../..',
  server: { port: 5173, strictPort: true },
}));
