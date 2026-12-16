import { defineConfig, devices } from '@playwright/test';

// Phone 390×844 and desktop 1280×900 (§4).
export default defineConfig({
  testDir: './e2e',
  // One retry absorbs timing noise when both projects run in parallel on a busy machine.
  retries: process.env.CI ? 2 : 1,
  reporter: process.env.CI ? 'github' : 'list',
  // Service workers are blocked so page.route sees every request.
  use: { baseURL: 'http://localhost:5173', serviceWorkers: 'block' },
  projects: [
    {
      name: 'phone',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  // Builds with .env.e2e (fake Supabase URL that the tests intercept) into its own folder.
  webServer: {
    command:
      'vite build --mode e2e --outDir dist-e2e && vite preview --outDir dist-e2e --port 5173 --strictPort',
    port: 5173,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
