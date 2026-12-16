import { defineConfig, devices } from '@playwright/test';

// The GitHub Pages build, served under /debt-free/ the way GitHub serves a project site.
// Built with an https *.supabase.co URL so the real Content-Security-Policy applies.
export const SUPABASE = 'https://dft-e2e.supabase.co';
const PORT = 4173;

export default defineConfig({
  testDir: './e2e-pages',
  // The click-everything crawl is slow: run it with CRAWL=1.
  testIgnore: process.env.CRAWL ? [] : ['**/crawl.spec.ts'],
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: `cd ../.. && pnpm pages:build && node scripts/serve-static.mjs apps/user/dist-pages /debt-free/ ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: SUPABASE,
      VITE_SUPABASE_ANON_KEY: 'e2e-anon-key',
      VITE_ADMIN_APP_URL: './admin/',
      VITE_USER_APP_URL: '../',
    },
  },
});
