import { openMore } from './redesign-helpers';
import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
const NEW_PW = 'N3w!Passw0rd#2';

let sb: FakeSupabase;
test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

const signInForm = async (page: Page, id: string, pw: string) => {
  await page.getByLabel('Email or mobile number').fill(id);
  await page.getByLabel('Password', { exact: true }).fill(pw);
  await page.getByRole('button', { name: 'Sign in' }).click();
};
const expectHome = (page: Page) =>
  expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();

test('sign up: email code, then Home (no recovery code step)', async ({ page }) => {
  // An older database may still say recovery is on; it must not matter.
  sb.features = { registration: true, otp: true, recovery: true };
  await page.goto('/');
  await expect(page).toHaveURL(/\/signin$/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

  await page.getByLabel('Full name *').fill('Sunil Kumar');
  await page.getByLabel('Email *').fill('sunil@example.com');
  await page.getByLabel('Mobile number *').fill('098470 12345');
  await page.getByLabel('Annual income (₹)').fill('600000');
  await expect(page.getByText('≈ ₹50,000 a month')).toBeVisible();
  await page.getByLabel('Date of birth *').fill('1990-04-01');
  await expect(page.getByText('36 years')).toBeVisible();
  await page.getByLabel('Password *', { exact: true }).fill('weak');
  await expect(page.getByText('Too weak')).toBeVisible();
  await page.getByLabel('Password *', { exact: true }).fill(PW);
  await expect(page.getByText('Strong')).toBeVisible();
  await page.getByLabel('Confirm password *').fill(PW);

  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Tick the box to agree to the Privacy Policy and Terms.',
  );
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create an account' }).click();

  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText('sunil@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: /Resend code in \d+s/ })).toBeDisabled();
  await page.getByLabel('Code').fill('000000');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toHaveText(/That code is wrong or has expired\./);
  await page.getByLabel('Code').fill('123456');
  await page.getByRole('button', { name: 'Verify' }).click();

  await expectHome(page);
  await expect(page.getByText(/recovery code/i)).toHaveCount(0);
  expect(sb.calls.some((c) => c.path.includes('verify-recovery-code'))).toBe(false);
  // After sign-up: the tour is offered first, then the install welcome (§14.2).
  const offer = page.getByRole('dialog', { name: 'Take a 1-minute tour?' });
  await expect(offer).toBeVisible();
  await offer.getByRole('button', { name: 'Skip' }).click();
  await expect(offer).toHaveCount(0);
  const welcome = page.getByRole('dialog', { name: "You're all set. Add the app to your phone" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole('button', { name: 'Maybe later' }).click();
  await expect(welcome).toHaveCount(0);
  // Not offered again: kept as seen on the profile.
  await expect
    .poll(() => sb.users.find((u) => u.email === 'sunil@example.com')?.installSeen)
    .toBe(true);

  const signup = sb.calls.find((c) => c.path.startsWith('POST /auth/v1/signup'))!;
  expect(signup.body).toMatchObject({
    email: 'sunil@example.com',
    data: {
      full_name: 'Sunil Kumar',
      phone: '9847012345',
      dob: '1990-04-01',
      annual_income: 600000,
      lang: 'en',
    },
  });
  expect(sb.calls.some((c) => c.path === 'POST /rest/v1/rpc/log_login')).toBe(true);
});

test('sign up rejects a mobile number that is already used', async ({ page }) => {
  sb.addUser({ email: 'old@example.com', password: PW, phone: '9847012345' });
  await page.goto('/signup');
  await page.getByLabel('Full name *').fill('Sunil');
  await page.getByLabel('Email *').fill('new@example.com');
  await page.getByLabel('Mobile number *').fill('9847012345');
  await page.getByLabel('Date of birth *').fill('1990-04-01');
  await page.getByLabel('Password *', { exact: true }).fill(PW);
  await page.getByLabel('Confirm password *').fill(PW);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'An account with this mobile number already exists.',
  );
});

test('sign in with a mobile number, then sign out', async ({ page }) => {
  sb.addUser({
    email: 'sunil@example.com',
    password: PW,
    phone: '9847012345',
    fullName: 'Sunil Kumar',
  });
  await page.goto('/signin');
  await signInForm(page, '+91 98470 12345', PW);
  await expectHome(page);
  await openMore(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.goto('/debts');
  await expect(page).toHaveURL(/\/signin$/);
});

test('repeated wrong passwords show the rate-limit message', async ({ page }) => {
  sb.addUser({ email: 'sunil@example.com', password: PW });
  await page.goto('/signin');
  for (let i = 0; i < 3; i++) {
    await signInForm(page, 'sunil@example.com', 'Wrong!pass1');
    await expect(page.getByRole('alert')).toHaveText(
      /That email or mobile number and password don't match\./,
    );
  }
  await signInForm(page, 'sunil@example.com', 'Wrong!pass1');
  await expect(page.getByRole('alert')).toHaveText('Too many attempts. Try again in 4 minutes.');
});

test('"Keep me signed in" off keeps the session out of localStorage', async ({ page }) => {
  sb.addUser({ email: 'sunil@example.com', password: PW });
  await page.goto('/signin');
  await page.getByLabel('Keep me signed in on this device').uncheck();
  await signInForm(page, 'sunil@example.com', PW);
  await expectHome(page);
  const where = await page.evaluate(() => ({
    local: !!localStorage.getItem('dft.user.auth'),
    session: !!sessionStorage.getItem('dft.user.auth'),
  }));
  expect(where).toEqual({ local: false, session: true });
});

test('a disabled account cannot sign in', async ({ page }) => {
  sb.addUser({ email: 'sunil@example.com', password: PW, banned: true });
  await page.goto('/signin');
  await signInForm(page, 'sunil@example.com', PW);
  await expect(page.getByRole('alert')).toHaveText(
    'This account has been disabled. Contact your admin.',
  );
});

test('forgot password by email code', async ({ page }) => {
  sb.addUser({ email: 'sunil@example.com', password: PW, phone: '9847012345' });
  await page.goto('/signin');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  // Sign-in has a field with the same label; wait for the new page before filling it.
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(
    page.getByText("Enter the email on your account. We'll email you a 6-digit code."),
  ).toBeVisible();
  // A mobile number would give the account's email away: by email only.
  await page.getByLabel('Email', { exact: true }).fill('9847012345');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Enter the email on your account. Password reset is by email only.',
  );
  await page.getByLabel('Email', { exact: true }).fill('sunil@example.com');
  await page.getByRole('button', { name: 'Continue' }).click();
  // No choice step: the code is emailed right away and the reset form opens.
  await expect(page.getByText('Code sent to your registered email.')).toBeVisible();
  await expect(page.getByText('We sent a 6-digit code to s•••@example.com.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email me a code' })).toHaveCount(0);
  await expect(page.getByText(/recovery code/i)).toHaveCount(0);
  expect(sb.calls.filter((c) => c.path.startsWith('POST /auth/v1/recover'))).toHaveLength(1);
  await page.getByLabel('Code').fill('222333');
  await page.getByLabel('New password').fill(NEW_PW);
  await page.getByLabel('Confirm password').fill(NEW_PW);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole('status').filter({ hasText: 'Password changed' })).toHaveText(
    'Password changed. Sign in with your new password.',
  );
  await signInForm(page, 'sunil@example.com', NEW_PW);
  await expectHome(page);
});

test('the old recovery-code page address goes nowhere', async ({ page }) => {
  await page.goto('/recovery-code');
  await expect(page).toHaveURL(/\/signin$/);
  sb.addUser({ email: 'sunil@example.com', password: PW });
  await signInForm(page, 'sunil@example.com', PW);
  await expectHome(page);
  await page.goto('/recovery-code');
  await expect(page).toHaveURL(/\/$/);
  await expectHome(page);
});

test('a temporary password must be changed before entering the app', async ({ page }) => {
  sb.addUser({ email: 'sunil@example.com', password: PW, mustChange: true });
  await page.goto('/signin');
  await signInForm(page, 'sunil@example.com', PW);
  await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await page.goto('/debts');
  await expect(page).toHaveURL(/\/set-password$/);
  await page.getByLabel('New password').fill(NEW_PW);
  await page.getByLabel('Confirm password').fill('different');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText(/The passwords don't match\./);
  await page.getByLabel('Confirm password').fill(NEW_PW);
  await page.getByRole('button', { name: 'Save' }).click();
  await expectHome(page);
});

test('feature flags hide sign-up and password reset', async ({ page }) => {
  sb.features = { registration: false, otp: false };
  await page.goto('/signin');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create an account' })).toHaveCount(0);
  await page.goto('/signup');
  await expect(page).toHaveURL(/\/signin$/);
  await page.goto('/forgot');
  await expect(page.getByText('Password reset is turned off. Contact your admin.')).toBeVisible();
});

test('the language switch works on sign-in screens and is remembered', async ({ page }) => {
  await page.goto('/signin');
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('വീണ്ടും സ്വാഗതം');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('വീണ്ടും സ്വാഗതം');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ml');
});

test('sign-in screens have no horizontal scroll', async ({ page }) => {
  for (const p of ['/signin', '/signup', '/forgot']) {
    await page.goto(p);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      p,
    ).toBe(true);
  }
});

test('sign-up links to Privacy Policy and Terms pages inside the app', async ({
  page,
  context,
}) => {
  await page.goto('/signup');
  const [privacy] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Privacy Policy' }).click(),
  ]);
  await expect(privacy).toHaveURL(/\/privacy$/);
  await expect(privacy.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  await expect(privacy.getByText(/We do not sell your data/)).toBeVisible();
  await privacy.getByRole('link', { name: 'Terms' }).click();
  await expect(privacy.getByRole('heading', { level: 1, name: 'Terms' })).toBeVisible();
  await expect(privacy.getByText(/not financial, legal or tax advice/)).toBeVisible();
  await privacy.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(privacy).toHaveURL(/\/signin$/);
});
