# Hosting on GitHub Pages (free)

GitHub Pages hosts the two apps for free at:

- User app: `https://<your-username>.github.io/<repo-name>/`
- Admin app: `https://<your-username>.github.io/<repo-name>/admin/`

For the repo `gptech-ctrl/debt-free` that is `https://gptech-ctrl.github.io/debt-free/`.

Supabase still runs the database, sign-in and server functions; GitHub Pages only serves
the web pages. No domain is needed.

## How it works

- `.github/workflows/pages.yml` runs on every push to `main`: it runs `pnpm pages:build`
  and publishes `apps/user/dist-pages` (with the admin app in its `admin/` folder).
- The Pages build uses `#/` links (`.../debt-free/#/debts`). GitHub Pages can't send every
  path to `index.html` the way Vercel does, and `#/` routes need no server setup.
- It works under any repo name: every path in it is relative.
- GitHub Pages can't send security headers, so the build puts the Content-Security-Policy
  and Referrer-Policy from each app's `vercel.json` into `<meta>` tags, and the apps refuse
  to run inside another site's frame. github.io is HTTPS-only.
- `pnpm --filter user e2e:pages` builds it and tests it served under `/debt-free/`.

## One-time setup

### 1. Repository

GitHub Pages is free for **public** repositories. A private repository needs a paid
GitHub plan. The code has no secrets in it, but check before making it public: search
for keys you may have committed (`.env.e2e`, `.env.local`), and note that the admin
allowlist email is in `app.config.ts` and `supabase/migrations/20261207000600_seed_config.sql`.

### 2. Turn on Pages

GitHub → your repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### 3. Add the Supabase settings

GitHub → **Settings → Secrets and variables → Actions → Variables tab → New repository
variable**:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` (Supabase → Project Settings → API) |
| `VITE_SUPABASE_ANON_KEY` | the **anon / publishable** key (never the service-role or secret key) |
| `VITE_TURNSTILE_SITE_KEY` | optional, if you use Cloudflare Turnstile |
| `VITE_VAPID_PUBLIC_KEY` | optional, for push reminders |

These are public values: they end up in the browser anyway, which is why they are
Variables, not Secrets.

### 4. Deploy

Push to `main`, or GitHub → **Actions → Deploy to GitHub Pages → Run workflow**. When it
finishes (about 2 minutes) the address is shown on the run and under Settings → Pages.

### 5. Point Supabase at the new address

- Supabase → **Authentication → URL Configuration**:
  - Site URL: `https://<your-username>.github.io/<repo-name>/`
  - Redirect URLs: add the same address and `https://<your-username>.github.io/<repo-name>/admin/`
- Function secret for password-reset emails sent by an admin:
  `supabase secrets set USER_APP_URL=https://<your-username>.github.io/<repo-name>/`
- If you use Turnstile: add `<your-username>.github.io` to the widget's hostnames in Cloudflare.
- If you haven't yet, apply the database changes and deploy the functions:
  `supabase db push`, then
  `node scripts/copy-core-to-functions.mjs && supabase functions deploy`.

### 6. First admin

Your admin email is kept out of the repo. In Supabase → SQL editor, run once:
`insert into public.admin_allowlist (email) values ('you@example.com') on conflict do nothing;`
(with your email, in lower case). Signing up with that email, and confirming it, makes you admin. If you
already have an account, promote it instead:
`update profiles set role = 'admin' where email = 'you@example.com';`

## Things to know

- **Same origin as your other Pages sites.** Every Pages site under your account shares
  `https://<your-username>.github.io`, and with it browser storage. Any other Pages site
  you publish from this account could read this app's sign-in session. Don't publish
  untrusted pages from the same account, or move to a custom domain later.
- **Clickjacking protection** is done in the app (it won't run inside a frame), because
  Pages can't send `X-Frame-Options`.
- **Installing as an app (PWA)** works: the address is HTTPS. The user app and the admin app
  install separately.
- To move to Vercel or a custom domain later, nothing changes in the code: the normal
  build (`pnpm build`) and `vercel.json` are untouched.
