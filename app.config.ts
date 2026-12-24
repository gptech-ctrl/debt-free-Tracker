/**
 * Branding and deployment config (§3, §14.1, §23). Nothing else may hard-code
 * the app name, domains, theme colours or support email.
 */
export const appConfig = {
  name: 'Debt-Free Tracker',
  shortName: 'Debt-Free',
  admin: {
    name: 'Debt-Free Tracker Admin',
    shortName: 'DFT Admin',
    themeColor: '#0a1233',
  },
  themeColor: '#0a1233',
  backgroundColor: '#0a1233',
  /** Final domain is an open item (§23). Use *.vercel.app until then. */
  domain: null as string | null,
  userAppUrl: 'https://app.example.com',
  adminAppUrl: 'https://admin.example.com',
  /** Linked from the sign-up consent box (§18). The policy text is an open item before launch. */
  privacyUrl: '/privacy',
  termsUrl: '/terms',
  // Set your own before launch. The first admin is added in Supabase, not here
  // (see supabase/migrations/20261207000600_seed_config.sql).
  supportEmail: 'support@example.com',
  firstAdminEmail: 'you@example.com',
  supabaseRegion: 'ap-south-1',
} as const;

export type AppConfig = typeof appConfig;
