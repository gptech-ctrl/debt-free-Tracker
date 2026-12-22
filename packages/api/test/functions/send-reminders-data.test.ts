import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** send-reminders as deployed (index.ts), against a fake database: who gets which bill. */
const push = vi.hoisted(() => vi.fn(async () => ({ statusCode: 201 })));
vi.mock('npm:web-push@3', () => ({
  default: { setVapidDetails: () => {}, sendNotification: push },
}));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let run: (req: Request) => Promise<Response>;

/** PostgREST, as far as send-reminders uses it: eq, in, range and the 1000-row limit. */
async function rest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const name = url.pathname.split('/').pop()!;
  const rows = (tables[name] ??= []);
  if (init?.method === 'POST') rows.push(JSON.parse(String(init.body)));
  if (init?.method && init.method !== 'GET') return new Response(null, { status: 201 });
  const found = rows.filter((r) =>
    [...url.searchParams].every(([k, v]) => {
      if (v.startsWith('eq.')) return String(r[k]) === v.slice(3);
      if (v.startsWith('in.(')) return v.slice(4, -1).split(',').includes(String(r[k]));
      return true;
    }),
  );
  const from = Number(url.searchParams.get('offset') ?? 0);
  const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000));
  return Response.json(found.slice(from, from + limit));
}

const bill = (id: string, more: Row): Row => ({
  id,
  user_id: null,
  project_id: null,
  name: id,
  amount: 9000,
  every_months: 1,
  start_date: '2026-12-26',
  paid_count: 0,
  ...more,
});

beforeEach(async () => {
  tables = {
    profiles: ['anu', 'riya', 'off'].map((id) => ({
      id,
      lang: 'en',
      currency: 'INR',
      disabled: id === 'off',
    })),
    user_settings: ['anu', 'riya', 'off'].map((user_id) => ({
      user_id,
      reminders: { push: user_id === 'anu', days_before: 0, time: '08:00', tz: 'Asia/Kolkata' },
    })),
    push_subscriptions: [{ user_id: 'anu', endpoint: 'https://push/a', p256dh: 'k', auth: 'a' }],
    bpt_projects: [
      { id: 'open', name: 'Plum cake', status: 'active' },
      { id: 'closed', name: 'Old shop', status: 'closed' },
      { id: 'other', name: 'Not theirs', status: 'active' },
    ],
    bpt_partners: ['anu', 'riya', 'off', null].flatMap((user_id) => [
      { project_id: 'open', user_id },
      { project_id: 'closed', user_id },
    ]),
    recurring_bills: [],
  };
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('fetch', rest);
  const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', CRON_SECRET: 's' };
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => env[k] ?? 'key' },
    serve: (h: typeof run) => (run = h),
  });
  vi.resetModules();
  await import('../../../../supabase/functions/send-reminders/index');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  push.mockClear();
});

/** One run at `time` (India) on a December day. */
async function cron(day: number, time = '08:10') {
  vi.setSystemTime(new Date(`2026-12-${day}T${time}:00+05:30`));
  const r = await run(
    new Request('https://db.test/functions/v1/send-reminders', {
      method: 'POST',
      headers: { 'x-cron-secret': 's' },
    }),
  );
  return (await r.json()) as Row;
}
/** What the bell got since last asked, as "person: bill". */
const bell = () =>
  (tables.app_notifications ?? [])
    .splice(0)
    .filter((n) => n.url !== '/money-date')
    .map((n) => `${n.user_id}: ${(n.vars as Row).name}`)
    .sort();

it('a personal bill reminds its owner; a project bill every linked partner of an open project', async () => {
  tables.recurring_bills = [
    bill('Flat rent', { user_id: 'anu' }),
    bill('Hidden', { user_id: 'off' }),
    bill('Shop rent', { project_id: 'open' }),
    bill('Old rent', { project_id: 'closed' }),
    bill('Their rent', { project_id: 'other' }),
  ];
  expect(await cron(24)).toMatchObject({ users: 2, sent: 3, failed: 0 });
  expect(bell()).toEqual([
    'anu: Flat rent',
    'anu: Shop rent · Plum cake',
    'riya: Shop rent · Plum cake',
  ]);
  // By push too, where it is on.
  expect(push.mock.calls.map((c) => JSON.parse(String((c as unknown[])[1])).body)).toEqual([
    'Flat rent · ₹9,000 due in 2 days',
    'Shop rent · Plum cake · ₹9,000 due in 2 days',
  ]);
});

it('once a day, at the reminder time, until it is paid', async () => {
  tables.recurring_bills = [bill('Flat rent', { user_id: 'anu' })];
  const got: number[] = [];
  for (const day of [23, 24, 25, 26, 27, 28]) {
    await cron(day, '07:50');
    expect(bell()).toEqual([]);
    await cron(day);
    await cron(day, '08:25');
    if (bell().length) got.push(day);
    expect((tables.notifications_log ?? []).filter((x) => x.ref_type === 'bill')).toHaveLength(
      got.length,
    );
  }
  expect(got).toEqual([24, 26, 27, 28]);
  tables.recurring_bills[0]!.paid_count = 1;
  await cron(29);
  expect(bell()).toEqual([]);
});

it('reads past the first 1000 bills, and past 1000 old reminders', async () => {
  tables.recurring_bills = Array.from({ length: 1001 }, (_, i) =>
    bill(`b${i}`, { user_id: 'anu', paid_count: i < 1000 ? 5 : 0 }),
  );
  tables.notifications_log = Array.from({ length: 1000 }, (_, i) => ({
    user_id: 'anu',
    kind: 'due',
    ref_type: 'bill',
    ref_id: 'b1000',
    due_date: `old ${i}`,
  }));
  await cron(27);
  expect(bell()).toEqual(['anu: b1000']);
  await cron(27, '08:25');
  expect(bell()).toEqual([]);
});
