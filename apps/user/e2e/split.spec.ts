import { expect, test, type Locator, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';

const PW = 'Str0ng!Passw0rd';
let sb: FakeSupabase;

async function signIn(page: Page) {
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'No debts yet' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
});

test('create a group, add expenses, settle up, track in Debts', async ({ page }) => {
  await signIn(page);
  await page.goto('/split');
  await expect(page.getByRole('heading', { name: 'No groups yet' })).toBeVisible();
  await page.getByRole('button', { name: 'New group' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Group name *').fill('Goa trip');
  await sheet.getByRole('button', { name: 'Save' }).click();
  // The message sits under the first member box and says how to fix it.
  await expect(sheet.getByLabel('Members 2', { exact: true })).toHaveAccessibleDescription(
    "Add at least one other person's name, for example Ravi.",
  );
  await sheet.getByLabel('Members 2', { exact: true }).fill('Rahul');
  await sheet.getByLabel('Email to invite, or a mobile to note (optional) 2').fill('not-an-email@');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Enter a valid email or Indian mobile number.');
  await sheet.getByLabel('Email to invite, or a mobile to note (optional) 2').fill('98470 11111');
  await sheet.getByLabel('Members 3', { exact: true }).fill('Anu');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Goa trip' })).toBeVisible();
  // Saves show at once and sync in the background.
  await expect
    .poll(() => sb.rows('split_members').find((m) => m.display_name === 'Rahul'))
    .toMatchObject({ invite_phone: '9847011111', user_id: null });
  // A mobile number never finds an account, so nobody is shown as invited.
  await expect(page.getByText('Invited')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add expense' }).click();
  const ex = page.getByRole('dialog');
  await ex.getByLabel('What was it for? *').fill('Dinner');
  await ex.getByLabel('Amount (₹) *').fill('3000');
  await expect(ex.getByText('₹1,000 each for 3 people')).toBeVisible();
  await ex.getByRole('button', { name: 'Percent' }).click();
  await ex.getByLabel('Anu Percent').fill('50');
  await expect(ex.getByText(/% \/ 100%/)).toBeVisible();
  await ex.getByRole('button', { name: 'Save' }).click();
  await expect(ex.getByRole('alert')).toHaveText(
    /^Fix the split so it adds up\. 116\.66% \/ 100%$/,
  );
  await ex.getByRole('button', { name: 'Equally' }).click();
  await ex.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Dinner/ })).toBeVisible();
  await expect(page.getByText(/You are owed/).first()).toBeVisible();
  await expect.poll(() => sb.rows('split_expense_shares').length).toBe(3);

  await expect(page.getByRole('heading', { name: 'Fewest payments to settle' })).toBeVisible();
  await page.getByRole('button', { name: 'Track in Debts' }).first().click();
  await expect(page.getByText('Added to Debts')).toBeVisible();
  await expect.poll(() => sb.rows('debts').length).toBe(1);
  expect(sb.rows('debts')[0]).toMatchObject({ type: 'lent', balance: 1000, notes: 'Goa trip' });

  await page.getByRole('button', { name: 'Record payment' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /→ You/ }).first()).toBeVisible();
  await expect.poll(() => sb.rows('split_settlements').length).toBe(1);
});

test('sample groups and the Add menu', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/split');
  await expect(page.getByRole('button', { name: /Munnar trip/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Flat 4B/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Shared expense/ })
    .click();
  await expect(page.getByRole('dialog').getByText('Which group?')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Munnar trip/ })
    .click();
  await expect(page.getByRole('dialog').getByText('Add expense')).toBeVisible();
});

const at = '2026-12-01T00:00:00.000Z';
/**
 * Asha's "Goa trip" with Ben (who joined) and Meera (a name only, in a ₹900 dinner), and a ₹300
 * payment from Meera to Asha. Returns the two user ids.
 */
function seedGoa() {
  const asha = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' });
  const ben = sb.addUser({ email: 'ben@example.com', password: PW, fullName: 'Ben Thomas' });
  for (const u of [asha, ben])
    sb.rows('user_settings').push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
  const stamps = { created_at: at, updated_at: at };
  sb.rows('split_groups').push({
    id: 'g1',
    name: 'Goa trip',
    created_by: asha.id,
    is_sample: false,
    locked_at: null,
    ...stamps,
  });
  const member = (id: string, name: string, over: Record<string, unknown>) => ({
    id,
    group_id: 'g1',
    user_id: null,
    display_name: name,
    invite_email: null,
    invite_phone: null,
    role: 'member',
    joined_at: null,
    ...stamps,
    ...over,
  });
  sb.rows('split_members').push(
    member('m-asha', 'Asha', { user_id: asha.id, role: 'owner' }),
    member('m-ben', 'Ben', { user_id: ben.id }),
    member('m-meera', 'Meera', {}),
  );
  sb.rows('split_expenses').push({
    id: 'e1',
    group_id: 'g1',
    title: 'Dinner',
    amount: 900,
    paid_by: 'm-asha',
    spent_on: '2026-12-02',
    category: 'food',
    mode: 'equal',
    created_by: null,
    ...stamps,
  });
  for (const m of ['m-asha', 'm-ben', 'm-meera'])
    sb.rows('split_expense_shares').push({
      expense_id: 'e1',
      member_id: m,
      value: 1,
      share_amount: 300,
      ...stamps,
    });
  sb.rows('split_settlements').push({
    id: 's1',
    group_id: 'g1',
    from_member: 'm-meera',
    to_member: 'm-asha',
    amount: 300,
    paid_on: '2026-12-03',
    created_by: null,
    ...stamps,
  });
}

async function signInAs(page: Page, email: string) {
  await page.goto('/signin');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
}

/** The × on the member row whose name box is `label`. */
const removeButton = (sheet: Locator, label: string) =>
  sheet.getByLabel(label, { exact: true }).locator('..').getByRole('button', { name: 'Delete' });

test('a member of someone else’s group sees the name and Remove disabled with Only the owner can change this.', async ({
  page,
}) => {
  seedGoa();
  await signInAs(page, 'ben@example.com');
  await page.goto('/split/g1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit group' });
  await expect(sheet.getByLabel('Group name *')).toBeDisabled();
  await expect(sheet.getByLabel('Group name *')).toHaveAccessibleDescription(
    'Only the owner can change this.',
  );
  await expect(sheet.getByText('Only the owner can change this.')).toHaveCount(1);
  // Asha (the owner) has no ×; Meera's is there but disabled.
  await expect(sheet.getByLabel('Members 2', { exact: true })).toHaveValue('Asha');
  await expect(removeButton(sheet, 'Members 2')).toHaveCount(0);
  await expect(sheet.getByLabel('Members 3', { exact: true })).toHaveValue('Meera');
  await expect(removeButton(sheet, 'Members 3')).toBeDisabled();
  await expect(removeButton(sheet, 'Members 3')).toHaveAccessibleDescription(
    'Only the owner can change this.',
  );
  // Rows Ben adds here stay his to change and remove.
  await sheet.getByRole('button', { name: '+ Add member' }).click();
  await sheet.getByLabel('Members 4', { exact: true }).fill('Ravi');
  await sheet.getByRole('button', { name: '+ Add member' }).click();
  await sheet.getByLabel('Members 5', { exact: true }).fill('Oops');
  await removeButton(sheet, 'Members 5').click();
  await expect(sheet.getByLabel('Members 5', { exact: true })).toHaveCount(0);
  // Each × is named for its row; the footer has no Delete for Ben.
  await expect(sheet.getByRole('button', { name: /^Delete Members \d$/ })).toHaveCount(2);
  await expect(sheet.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Save changes' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(() => sb.rows('split_members').find((m) => m.display_name === 'Ravi'))
    .toMatchObject({ group_id: 'g1', role: 'member' });
  expect(sb.rows('split_members').some((m) => m.display_name === 'Oops')).toBe(false);
  expect(sb.rows('split_groups')[0]).toMatchObject({ name: 'Goa trip' });
  expect(sb.rows('split_members').some((m) => m.id === 'm-meera')).toBe(true);
});

test('removing a member who has expenses shows an inline error on that row', async ({ page }) => {
  seedGoa();
  await signInAs(page, 'asha@example.com');
  await page.goto('/split/g1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit group' });
  await expect(sheet.getByLabel('Group name *')).toBeEnabled();
  await expect(sheet.getByText('Only the owner can change this.')).toHaveCount(0);
  await expect(sheet.getByLabel('Members 3', { exact: true })).toHaveValue('Meera');
  const x = removeButton(sheet, 'Members 3');
  await expect(x).toBeEnabled();
  await x.click();
  const msg = "Meera is in an expense or settlement, so they can't be removed.";
  await expect(sheet.getByRole('alert')).toHaveText(msg);
  await expect(x).toHaveAccessibleDescription(msg);
  await expect(sheet.getByLabel('Members 3', { exact: true })).toHaveValue('Meera');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('split_groups')[0]!.updated_at).not.toBe(at);
  expect(sb.rows('split_members').some((m) => m.id === 'm-meera')).toBe(true);
});

test('expense view has Edit and no Delete; Delete is in Edit expense (two taps) with Undo', async ({
  page,
}) => {
  seedGoa();
  await signInAs(page, 'asha@example.com');
  await page.goto('/split/g1');
  await page.getByRole('button', { name: /Dinner/ }).click();
  const view = page.getByRole('dialog', { name: 'Dinner' });
  await expect(view.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(view.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await view.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit expense' });
  await expect(edit.getByRole('button', { name: 'Save changes' })).toBeVisible();
  const del = edit.getByRole('button', { name: 'Delete', exact: true });
  await del.click();
  await expect(edit.getByRole('button', { name: 'Tap again to delete' })).toBeVisible();
  expect(sb.rows('split_expenses')).toHaveLength(1);
  await edit.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole('button', { name: /Dinner/ })).toHaveCount(0);
  await expect.poll(() => sb.rows('split_expenses').length).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /Dinner/ })).toBeVisible();
  await expect.poll(() => sb.rows('split_expenses').map((e) => e.id)).toEqual(['e1']);
  await expect.poll(() => sb.rows('split_expense_shares').length).toBe(3);
});

test('Edit settlement title and footer', async ({ page }) => {
  seedGoa();
  await signInAs(page, 'asha@example.com');
  await page.goto('/split/g1');
  await page.getByRole('button', { name: /Meera → You/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit settlement' });
  await expect(sheet.getByLabel('Amount (₹) *')).toHaveValue('300');
  const buttons = sheet.locator('form').getByRole('button');
  await expect(buttons).toHaveText(['Save changes', 'Delete']);
  await sheet.getByLabel('Amount (₹) *').fill('350');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('split_settlements')[0]!.amount).toBe(350);
  await page.getByRole('button', { name: /Meera → You/ }).click();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sb.rows('split_settlements').length).toBe(0);
});

test('group, expense and settle forms have no Cancel', async ({ page }) => {
  seedGoa();
  await signInAs(page, 'asha@example.com');
  await page.goto('/split/g1');
  const footer = async (open: () => Promise<void>, name: string, buttons: string[]) => {
    await open();
    const sheet = page.getByRole('dialog', { name });
    await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
    for (const b of buttons)
      await expect(sheet.getByRole('button', { name: b, exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
  };
  await footer(
    () => page.getByRole('button', { name: 'Edit', exact: true }).click(),
    'Edit group',
    ['Save changes', 'Delete'],
  );
  await footer(() => page.getByRole('button', { name: 'Add expense' }).click(), 'Add expense', [
    'Save',
  ]);
  await footer(
    () => page.getByRole('button', { name: 'Settle up', exact: true }).click(),
    'Settle up',
    ['Save'],
  );
  await page.goto('/split');
  await footer(() => page.getByRole('button', { name: 'New group' }).first().click(), 'New group', [
    'Save',
  ]);
  // The owner deletes the group from Edit, with two taps.
  await page.goto('/split/g1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit group' });
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page).toHaveURL(/\/split$/);
  await expect.poll(() => sb.rows('split_groups').length).toBe(0);
});

test('paying for a group from an account moves its balance', async ({ page }) => {
  await signIn(page);
  sb.rows('accounts').push({
    id: 'a0000000-0000-4000-8000-000000000001',
    user_id: sb.users[0]!.id,
    name: 'HDFC',
    kind: 'savings',
    project_id: null,
    opening: 1000,
    opened_on: '2026-01-01',
    is_default: true,
    closed: false,
  });
  await page.goto('/split');
  await page.getByRole('button', { name: 'New group' }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Group name *').fill('Goa');
  await form.getByLabel('Members 2', { exact: true }).fill('Ravi');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/split\/.+/);
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('combobox', { name: 'Paid from' })).toHaveValue(
    'a0000000-0000-4000-8000-000000000001',
  );
  await sheet.getByLabel('What was it for? *').fill('Dinner');
  await sheet.getByRole('spinbutton', { name: /Amount/ }).fill('900');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sb.rows('account_links')[0]?.source).toBe('split_expenses');
});
