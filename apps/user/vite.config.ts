import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { staticHostHtml } from './vite-static-host';
import { preloadAppChunk } from './vite-preload-app';
import { ocrFiles } from './vite-ocr';
import { appConfig } from '../../app.config';

// "demo" and "pages" (GitHub Pages) are static folders with relative paths and #/ routes,
// with the admin app under ./admin/. "pages" uses the real backend; "demo" runs in the browser.
const OUT: Record<string, string> = { demo: 'dist-demo', pages: 'dist-pages' };

export default defineConfig(({ mode }) => ({
  base: OUT[mode] ? './' : '/',
  build: OUT[mode] ? { outDir: OUT[mode], emptyOutDir: true } : {},
  plugins: [
    react(),
    ocrFiles(),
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
          name: appConfig.name,
          short_name: appConfig.shortName,
          theme_color: appConfig.themeColor,
          background_color: appConfig.backgroundColor,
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
        // The text reader is big and only needed for scanning: cached on first use (sw.ts).
        injectManifest: { globPatterns: ['**/*.{js,css,html,png,svg}'], globIgnores: ['ocr/**'] },
        devOptions: { enabled: false },
      }),
  ],
  envDir: '../..',
  server: { port: 5173, strictPort: true },
}));
