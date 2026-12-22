import { expect, test, type Page } from '@playwright/test';
import { FakeSupabase, type FakeUser } from './fake-supabase';

/** More › Your data: erase and the view-only groups and projects it leaves (spec 2026-12-21). */
const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;
let me: FakeUser;
let ben: FakeUser;

async function signInWithSample(page: Page) {
  me = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  ben = sb.addUser({ email: 'ben@example.com', password: PW, fullName: 'Ben' });
  for (const u of [me, ben])
    sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  // The sample sets keep loading after Home shows; wait until all of them are in.
  await expect
    .poll(() =>
      sb.rows('bpt_projects').some((p) => String(p.name).startsWith('Christmas plum cake')),
    )
    .toBe(true);
  await page.waitForLoadState('networkidle');
}

const group = () => sb.rows('split_groups').find((g) => g.name === 'Munnar trip')!;
const project = () =>
  sb.rows('bpt_projects').find((p) => String(p.name).startsWith('Christmas plum cake'))!;
const member = (name: string) =>
  sb.rows('split_members').find((m) => m.group_id === group().id && m.display_name === name)!;
const partner = (name: string) =>
  sb.rows('bpt_partners').find((m) => m.project_id === project().id && m.display_name === name)!;
const myMember = () =>
  sb.rows('split_members').find((m) => m.group_id === group().id && m.role === 'owner')!;
const myPartner = () =>
  sb.rows('bpt_partners').find((m) => m.project_id === project().id && m.role === 'owner')!;

async function erase(page: Page) {
  await page.goto('/data');
  await expect(page.getByText(/Split groups and business projects only you are in/)).toBeVisible();
  await page.getByRole('button', { name: 'Erase all data' }).click();
  await page.getByRole('button', { name: 'Tap again to erase everything' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('erase: what only I am in goes; what others joined stays for them, view-only', async ({
  page,
}) => {
  await signInWithSample(page);
  // Ben has joined the sample group (as Rahul) and the sample project (as Riya).
  member('Rahul').user_id = ben.id;
  partner('Riya').user_id = ben.id;
  const g = group().id;
  const p = project().id;
  const mine = myMember();
  const owner = myPartner();
  const groupsBefore = sb.rows('split_groups').length;
  expect(groupsBefore).toBeGreaterThan(1);

  await erase(page);
  expect(sb.rows('expenses').filter((e) => e.user_id === me.id)).toHaveLength(0);
  expect(sb.rows('split_groups').map((x) => x.id)).toEqual([g]);
  expect(group().locked_at).toBeTruthy();
  expect(mine).toMatchObject({ user_id: null, role: 'owner', invite_email: null });
  expect(member('Rahul').user_id).toBe(ben.id);
  expect(project()).toMatchObject({ id: p, status: 'closed' });
  expect(project().locked_at).toBeTruthy();
  expect(owner).toMatchObject({ user_id: null, role: 'owner' });

  // Nothing of it is on my screens any more.
  await page.goto('/split');
  await expect(page.getByRole('button', { name: /Munnar trip/ })).toHaveCount(0);
});

test('erase in a group someone else owns: I leave, it keeps working for them', async ({ page }) => {
  await signInWithSample(page);
  // Ben owns the group; I am a member.
  myMember().role = 'member';
  Object.assign(member('Rahul'), { user_id: ben.id, role: 'owner' });
  const asha = sb
    .rows('split_members')
    .find((m) => m.group_id === group().id && m.user_id === me.id)!;
  const spends = sb.rows('split_expenses').filter((e) => e.group_id === group().id).length;

  await erase(page);
  expect(group().locked_at ?? null).toBeNull();
  expect(asha).toMatchObject({ user_id: null, display_name: 'Asha Menon' });
  expect(sb.rows('split_expenses').filter((e) => e.group_id === group().id)).toHaveLength(spends);
});

test('a view-only group and project: everything shows, nothing can be changed', async ({
  page,
}) => {
  await signInWithSample(page);
  // The owner (Rahul / Riya) erased: both are locked, and I am an ordinary member.
  myMember().role = 'member';
  Object.assign(member('Rahul'), { role: 'owner', user_id: null });
  group().locked_at = new Date().toISOString();
  myPartner().role = 'partner';
  Object.assign(partner('Riya'), { role: 'owner', user_id: null });
  Object.assign(project(), { status: 'closed', locked_at: new Date().toISOString() });

  // The server changed behind the app: drop the copy saved on the device (as states-dev does).
  await page.evaluate(
    () =>
      new Promise((r) => {
        const q = indexedDB.deleteDatabase('keyval-store');
        q.onsuccess = q.onerror = q.onblocked = () => r(null);
      }),
  );
  await page.goto('/split');
  await page.getByRole('button', { name: /Munnar trip/ }).click();
  await expect(page.getByText('This group is view-only.', { exact: false })).toBeVisible();
  await expect(page.getByText('Balances')).toBeVisible();
  for (const name of ['Add expense', 'Settle up', 'Edit', 'Record payment'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);

  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await expect(page.getByText('This project is view-only.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  for (const name of ['Edit project', 'Reopen project', 'Delete project'])
    await expect(page.getByRole('button', { name })).toHaveCount(0);
});
