import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

/** The fake server's event rules (also the demo): limit, closed events, delete unlinks. */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

/** A REST call from the page, signed in as the user. */
async function rest(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(
    async ([m, p, b, base]) => {
      const raw = localStorage.getItem('dft.user.auth') ?? sessionStorage.getItem('dft.user.auth');
      const token = (JSON.parse(raw!) as { access_token: string }).access_token;
      const r = await fetch(`${base}/rest/v1/${p}`, {
        method: m,
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          prefer: 'return=representation',
        },
        body: b ? b : undefined,
      });
      return { status: r.status, json: (await r.json()) as unknown };
    },
    [method, path, body === undefined ? '' : JSON.stringify(body), sb.base] as const,
  );
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: { income: 60000, preset: 'jars', salary_day: 1 },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
});

test('events: defaults, 50-open limit, closed events take no new links, delete unlinks', async ({
  page,
}) => {
  await signIn(page);
  const made = await rest(page, 'POST', 'spend_events', { name: 'Trip' });
  const ev = (made.json as Record<string, unknown>[])[0]!;
  expect(ev).toMatchObject({ kind: 'other', budget: null, closed_at: null });
  expect(ev.start_date).toBeTruthy();

  const spend = await rest(page, 'POST', 'expenses', {
    name: 'Bus',
    amount: 100,
    category: 'transport',
    spent_on: '2026-12-01',
    event_id: ev.id,
  });
  const sp = (spend.json as Record<string, unknown>[])[0]!;
  expect(sp.event_id).toBe(ev.id);

  // Close it: an edit of the spend inside keeps the event; a new link is refused.
  await rest(page, 'PATCH', `spend_events?id=eq.${ev.id as string}`, { closed_at: 'now' });
  const edit = await rest(page, 'PATCH', `expenses?id=eq.${sp.id as string}`, { amount: 120 });
  expect(edit.status).toBe(200);
  expect(sb.rows('expenses')[0]).toMatchObject({ amount: 120, event_id: ev.id });
  const other = await rest(page, 'POST', 'expenses', {
    name: 'Tea',
    amount: 10,
    category: 'food',
    spent_on: '2026-12-01',
  });
  const relink = await rest(
    page,
    'PATCH',
    `expenses?id=eq.${(other.json as { id: string }[])[0]!.id}`,
    {
      event_id: ev.id,
    },
  );
  expect(relink.status).toBe(400);
  expect(relink.json).toMatchObject({ hint: 'event_closed' });
  // Someone else's open event can't be linked (the update policy refuses it).
  sb.rows('spend_events').push({
    id: 'ev-other',
    user_id: 'someone-else',
    name: 'Theirs',
    closed_at: null,
  });
  const theirs = await rest(
    page,
    'PATCH',
    `expenses?id=eq.${(other.json as { id: string }[])[0]!.id}`,
    { event_id: 'ev-other' },
  );
  expect(theirs.status).toBe(403);
  expect(theirs.json).toMatchObject({ code: '42501' });
  // A new spend naming a closed or missing event saves without it.
  const saved = await rest(page, 'POST', 'expenses', {
    name: 'Late',
    amount: 5,
    category: 'food',
    spent_on: '2026-12-01',
    event_id: ev.id,
  });
  expect(saved.status).toBe(200);
  expect((saved.json as { event_id: unknown }[])[0]!.event_id).toBeNull();

  // Limit: 49 more open (the closed one doesn't count), then the 51st is refused.
  for (let i = 0; i < 50; i++) {
    const r = await rest(page, 'POST', 'spend_events', { name: `E${i}` });
    expect(r.status).toBe(200);
  }
  const over = await rest(page, 'POST', 'spend_events', { name: 'Too many' });
  expect(over.status).toBe(400);
  expect(over.json).toMatchObject({ hint: 'event_limit' });
  const reopen = await rest(page, 'PATCH', `spend_events?id=eq.${ev.id as string}`, {
    closed_at: null,
  });
  expect(reopen.json).toMatchObject({ hint: 'event_limit' });

  // Deleting the event unlinks its spends.
  await rest(page, 'DELETE', `spend_events?id=eq.${ev.id as string}`);
  expect(sb.rows('expenses').every((e) => e.event_id == null)).toBe(true);
});
