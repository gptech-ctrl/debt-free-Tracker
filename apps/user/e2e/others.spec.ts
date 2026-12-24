import { allDebts, openAdd } from './redesign-helpers';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/** Others needs a description, everywhere a person picks it. */
const PW = 'Str0ng!Passw0rd';
const ERR = 'Add a short description for Others.';
const at = '2026-12-01T00:00:00.000Z';
const stamps = { created_at: at, updated_at: at };
let sb: FakeSupabase;
let uid: string;

test.beforeEach(async ({ page }) => {
  sb = new FakeSupabase();
  await sb.install(page);
  uid = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon' }).id;
  sb.rows('user_settings').push({
    user_id: uid,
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

async function signIn(page: Page, path: string) {
  await page.goto('/signin');
  await page.locator('input[type=password]').fill(PW);
  await page.locator('input[name=identifier], input[type=text]').first().fill('asha@example.com');
  await page.locator('form button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/signin/);
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.goto(path);
}

const describe = (scope: Page | Locator) => scope.getByLabel('Describe it *');

/** Save is refused with the message and the field focused; then `text` is typed and saved. */
async function refusedThenSaved(sheet: Locator, save: string, text: string) {
  await describe(sheet).fill('   ');
  await sheet.getByRole('button', { name: save, exact: true }).click();
  await expect(sheet.getByText(ERR)).toBeVisible();
  await expect(describe(sheet)).toBeFocused();
  await describe(sheet).fill(text);
  await sheet.getByRole('button', { name: save, exact: true }).click();
  await expect(sheet).toBeHidden();
}

test.describe('Spending', () => {
  const amount = (page: Page) => page.getByLabel('Amount (₹)');
  const others = (page: Page) => page.getByRole('button', { name: 'Others', exact: true });
  const save = (page: Page) => page.getByRole('button', { name: 'Save expense' });

  test('Others asks what it was for before it saves', async ({ page }) => {
    await signIn(page, '/spend');
    await openAdd(page);
    await others(page).click();
    await expect(page.getByText('Enter an amount', { exact: false })).toBeVisible();
    await expect(describe(page)).toHaveCount(0);

    await amount(page).fill('450');
    await others(page).click();
    await expect(describe(page)).toBeFocused();
    await expect(page.getByLabel('Note (optional)')).toHaveCount(0);
    await expect(page.getByText(ERR)).toHaveCount(0);
    for (const blank of ['', '   ']) {
      await describe(page).fill(blank);
      await save(page).click();
      await expect(page.getByText(ERR)).toBeVisible();
      await expect(describe(page)).toBeFocused();
    }
    expect(sb.rows('expenses')).toHaveLength(0);

    await describe(page).fill('Gift for Amma');
    await save(page).click();
    await expect
      .poll(() => sb.rows('expenses')[0])
      .toMatchObject({ category: 'other', note: 'Gift for Amma', amount: 450 });
    await expect(describe(page)).toHaveCount(0);
    await expect(page.locator('[data-testid="spend-list"] li')).toContainText(
      'Others · Gift for Amma',
    );
  });

  test('Others then Groceries saves one groceries spend and the prompt goes', async ({ page }) => {
    await signIn(page, '/spend');
    await openAdd(page);
    await amount(page).fill('450');
    await others(page).click();
    await expect(describe(page)).toBeVisible();
    await page.getByRole('button', { name: 'Groceries' }).click();
    await expect.poll(() => sb.rows('expenses').length).toBe(1);
    expect(sb.rows('expenses')[0]).toMatchObject({ category: 'groceries' });
    await expect(describe(page)).toHaveCount(0);
    await expect(save(page)).toHaveCount(0);
  });

  test('a note already typed saves Others in one tap', async ({ page }) => {
    await signIn(page, '/spend');
    await openAdd(page);
    await amount(page).fill('450');
    await page.getByLabel('Note (optional)').fill('Gift');
    await others(page).click();
    await expect
      .poll(() => sb.rows('expenses')[0])
      .toMatchObject({ category: 'other', note: 'Gift' });
  });

  test('Enter in the amount or the empty note opens the prompt', async ({ page }) => {
    await signIn(page, '/spend');
    await openAdd(page);
    for (const from of [amount(page), page.getByLabel('Note (optional)')]) {
      await page.reload();
      await openAdd(page);
      await amount(page).fill('450');
      await from.press('Enter');
      await expect(describe(page)).toBeFocused();
    }
    expect(sb.rows('expenses')).toHaveLength(0);
  });

  test('Enter with a note typed saves nothing: no category was picked', async ({ page }) => {
    await signIn(page, '/spend');
    await openAdd(page);
    await amount(page).fill('450');
    await page.getByLabel('Note (optional)').fill('Gift');
    for (const from of [amount(page), page.getByLabel('Note (optional)')])
      await from.press('Enter');
    await expect(describe(page)).toHaveCount(0);
    // The next tap is the only spend saved.
    await page.getByRole('button', { name: 'Groceries' }).click();
    await expect.poll(() => sb.rows('expenses').length).toBe(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(sb.rows('expenses')).toMatchObject([{ category: 'groceries', note: 'Gift' }]);
  });

  test('editing an old Others spend without a note asks for one', async ({ page }) => {
    sb.rows('expenses').push({
      id: 'sp-1',
      user_id: uid,
      amount: 400,
      jar: 'needs',
      category: 'other',
      note: null,
      spent_on: new Date().toISOString().slice(0, 10),
      paid_with: null,
      tab_id: null,
      event_id: null,
      ...stamps,
    });
    await signIn(page, '/spend');
    await page.locator('[data-testid="spend-list"] li').click();
    const sheet = page.getByRole('dialog', { name: 'Edit spend' });
    const saveChanges = sheet.getByRole('button', { name: 'Save changes' });
    // The message goes on typing, and on switching away and back.
    await saveChanges.click();
    await expect(sheet.getByText(ERR)).toBeVisible();
    await describe(sheet).fill('G');
    await expect(sheet.getByText(ERR)).toHaveCount(0);
    await describe(sheet).fill('');
    await saveChanges.click();
    await expect(sheet.getByText(ERR)).toBeVisible();
    await sheet.getByRole('button', { name: 'Groceries' }).click();
    await sheet.getByRole('button', { name: 'Others', exact: true }).click();
    await expect(describe(sheet)).toBeVisible();
    await expect(sheet.getByText(ERR)).toHaveCount(0);
    // Opened afresh, it keeps its jar.
    await sheet.getByRole('button', { name: 'Close' }).click();
    await page.locator('[data-testid="spend-list"] li').click();
    await refusedThenSaved(sheet, 'Save changes', 'Gate repair');
    await expect
      .poll(() => sb.rows('expenses')[0])
      .toMatchObject({ category: 'other', jar: 'needs', note: 'Gate repair' });
  });

  test('the prompt saves offline', async ({ page, context }) => {
    await signIn(page, '/spend');
    await openAdd(page);
    await amount(page).fill('450');
    await context.setOffline(true);
    await others(page).click();
    await describe(page).fill('Gift for Amma');
    await save(page).click();
    await expect(page.locator('[data-testid="spend-list"] li')).toContainText('Gift for Amma');
    expect(sb.rows('expenses')).toHaveLength(0);
    await context.setOffline(false);
    await expect.poll(() => sb.rows('expenses')[0]).toMatchObject({ note: 'Gift for Amma' });
  });

  test('the prompt fits at 320px in Malayalam', async ({ page }) => {
    sb.users[0]!.lang = 'ml';
    await page.addInitScript(() => localStorage.setItem('dft.lang', 'ml'));
    await page.setViewportSize({ width: 320, height: 720 });
    await signIn(page, '/spend');
    await openAdd(page, 'ചെലവ് ചേർക്കുക');
    await page.locator('[role=dialog] input[type=number]').first().fill('450');
    await page.getByRole('button', { name: 'മറ്റുള്ളവ', exact: true }).click();
    await page.getByRole('button', { name: 'ചെലവ് സേവ് ചെയ്യുക' }).click();
    await expect(page.getByText("'മറ്റുള്ളവ' എന്തിനാണെന്ന് ചുരുക്കി എഴുതുക.")).toBeVisible();
    await expect(page.getByLabel('എന്തിനെന്ന് എഴുതുക *')).toBeFocused();
    await expectFits(page.getByRole('main'));
  });
});

const debt = (over: Record<string, unknown>) => ({
  id: 'd1',
  user_id: uid,
  type: 'loan',
  sub_type: 'other',
  name: 'Shop loan',
  balance: 50000,
  original_amount: 100000,
  interest_rate: 9,
  emi: 5000,
  due_day: 5,
  closed: false,
  is_sample: false,
  ...stamps,
  ...over,
});
const goal = () => ({
  id: 'goal-1',
  user_id: uid,
  name: 'Gift',
  category: 'other',
  monthly_amount: 2000,
  target_amount: 24000,
  start_month: '2026-12-01',
  already_saved: 0,
  need_by_month: null,
  savings_account: false,
  achieved: false,
  is_sample: false,
  ...stamps,
});

for (const [type, button, fill] of [
  ['loan', 'Loan / EMI', { rate: '9', dueDay: '5' }],
  ['paylater', 'Pay Later', { dueDate: '2027-01-05' }],
] as const)
  test(`${type}: Others needs a description; another type does not`, async ({ page }) => {
    await signIn(page, '/debts');
    await page.getByRole('button', { name: 'Add first debt' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: button }).click();
    await sheet.locator('[name=name]').fill('Shop');
    await sheet.locator('[name=balance]').fill('5000');
    for (const [k, v] of Object.entries(fill)) await sheet.locator(`[name=${k}]`).fill(v);
    await sheet.locator('[name=sub]').selectOption({ label: 'Others' });
    await expect(sheet.locator('[name=notes]')).toHaveCount(0);
    await refusedThenSaved(sheet, 'Save', 'New counter');
    await expect
      .poll(() => sb.rows('debts')[0])
      .toMatchObject({ sub_type: 'other', notes: 'New counter' });

    await allDebts(page);
    await page.getByRole('button', { name: /Shop/ }).first().click();
    await expect(sheet).toContainText('Others · New counter');
    await expect(sheet.getByText('New counter')).toHaveCount(1);
    await sheet.getByRole('button', { name: 'Edit' }).click();
    await describe(sheet).fill('');
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(sheet.getByText(ERR)).toBeVisible();
    await sheet.locator('[name=sub]').selectOption({ index: 1 });
    await expect(describe(sheet)).toHaveCount(0);
    await expect(sheet.getByText(ERR)).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => sb.rows('debts')[0]!.notes).toBeNull();
    expect(sb.rows('debts')[0]!.sub_type).not.toBe('other');
  });

test('goal: Others needs a description; another category clears it', async ({ page }) => {
  await signIn(page, '/savings/goals');
  await page.getByRole('button', { name: 'Add goal' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Goal name *').fill('Gift');
  await sheet.getByLabel('Saving each month (₹) *').fill('1000');
  await sheet.getByLabel('Amount you need (₹) *').fill('10000');
  await sheet.locator('select').selectOption({ label: 'Others' });
  await refusedThenSaved(sheet, 'Save', 'For Amma');
  await expect
    .poll(() => sb.rows('goals')[0])
    .toMatchObject({ category: 'other', note: 'For Amma' });
  const card = page.getByRole('button', { name: /Gift/ });
  await expect(card).toContainText('Others · For Amma');
  await card.click();
  await expect(sheet).toContainText('Others · For Amma');
  await sheet.getByRole('button', { name: 'Edit' }).click();
  await sheet.locator('select').selectOption('travel');
  await expect(describe(sheet)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('goals')[0]).toMatchObject({ category: 'travel', note: null });
});

for (const [what, table, path, seed, key] of [
  ['loan', 'debts', '/debts', () => debt({}), 'notes'],
  [
    'Pay Later',
    'debts',
    '/debts',
    () => debt({ type: 'paylater', due_day: null, due_date: '2027-01-05' }),
    'notes',
  ],
  ['goal', 'goals', '/savings/goals', goal, 'note'],
] as const)
  test(`an old Others ${what} without a description: an edit sends only it`, async ({ page }) => {
    sb.rows(table).push(seed());
    await signIn(page, path);
    if (path === '/debts') await allDebts(page);
    await page
      .getByRole('button', { name: /Shop loan|Gift/ })
      .first()
      .click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Edit' }).click();
    const sent = page.waitForRequest(
      (r) => r.method() === 'PATCH' && r.url().includes(`/rest/v1/${table}`),
    );
    await refusedThenSaved(sheet, 'Save changes', '-');
    expect((await sent).postDataJSON()).toEqual({ [key]: '-' });
    await expect.poll(() => sb.rows(table)[0]![key]).toBe('-');
  });

test('event: no type is picked; Others needs a description', async ({ page }) => {
  await signIn(page, '/spend#events');
  await page.getByRole('button', { name: '+ New event' }).click();
  const sheet = page.getByRole('dialog');
  const kinds = sheet.getByRole('group', { name: 'Type' });
  await expect(kinds.locator('[aria-pressed=true]')).toHaveCount(0);
  await sheet.getByLabel('Name *').fill('Housewarming');
  await sheet.getByRole('button', { name: 'Create event' }).click();
  await expect(sheet.getByText('Pick what kind of event this is.')).toBeVisible();
  await expect(kinds.getByRole('button').first()).toBeFocused();
  expect(sb.rows('spend_events')).toHaveLength(0);

  await kinds.getByRole('button', { name: 'Others' }).click();
  await expect(sheet.getByText('Pick what kind of event this is.')).toHaveCount(0);
  await expect(sheet.getByLabel('Notes', { exact: false })).toHaveCount(0);
  await refusedThenSaved(sheet, 'Create event', 'New house');
  await expect
    .poll(() => sb.rows('spend_events')[0])
    .toMatchObject({ kind: 'other', notes: 'New house' });
  await page.getByRole('link', { name: /Housewarming/ }).click();
  await expect(page.getByRole('main')).toContainText('Others · New house');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await describe(sheet).fill('');
  await kinds.getByRole('button', { name: 'Travel' }).click();
  await expect(describe(sheet)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sb.rows('spend_events')[0]!.kind).toBe('travel');
});

test('Split expense: Others needs a description, kept by Undo, cleared by another category', async ({
  page,
}) => {
  sb.rows('split_groups').push({
    id: 'g1',
    name: 'Goa trip',
    created_by: uid,
    is_sample: false,
    locked_at: null,
    ...stamps,
  });
  sb.rows('split_members').push({
    id: 'm-me',
    group_id: 'g1',
    user_id: uid,
    display_name: 'Asha',
    invite_email: null,
    invite_phone: null,
    role: 'owner',
    joined_at: null,
    ...stamps,
  });
  await signIn(page, '/split/g1');
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('What was it for? *').fill('Lamp');
  await sheet.getByLabel('Amount (₹) *').fill('900');
  await sheet.getByLabel('Category').selectOption({ label: 'Others' });
  await refusedThenSaved(sheet, 'Save', 'Gift for host');
  const row = () => sb.rows('split_expenses')[0];
  await expect.poll(row).toMatchObject({ category: 'other', note: 'Gift for host' });
  const line = page.getByRole('button', { name: /Lamp/ });
  await expect(line).toContainText('Others · Gift for host');

  // Deleted and sent, then undone: made again with its description.
  await line.click();
  await expect(sheet).toContainText('Others · Gift for host');
  await sheet.getByRole('button', { name: 'Edit' }).click();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect.poll(() => sb.rows('split_expenses').length).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(row).toMatchObject({ category: 'other', note: 'Gift for host' });

  await line.click();
  await sheet.getByRole('button', { name: 'Edit' }).click();
  await sheet.getByLabel('Category').selectOption('food');
  await expect(describe(sheet)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(row).toMatchObject({ category: 'food', note: null });
});

test('Business expense: Others needs a description, cleared by another category', async ({
  page,
}) => {
  await signIn(page, '/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('You can be debt-free by')).toBeVisible();
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: 'Expenses', exact: true }).click();
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('What was it for? *').fill('Lamp');
  await sheet.getByLabel('Amount *').fill('900');
  const cats = sheet.getByRole('group', { name: 'Category' });
  await cats.getByRole('button', { name: 'Others' }).click();
  await refusedThenSaved(sheet, 'Save expense', 'Stall light');
  const row = () => sb.rows('bpt_expenses').find((e) => e.title === 'Lamp');
  await expect.poll(row).toMatchObject({ category: 'other', note: 'Stall light' });
  const line = page.locator('[data-bill="Lamp"]');
  await expect(line).toContainText('Others · Stall light');

  await line.getByText('Lamp').click();
  await expect(describe(sheet)).toHaveValue('Stall light');
  await cats.getByRole('button').first().click();
  await expect(describe(sheet)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => row()!.note).toBeNull();
  expect(row()!.category).not.toBe('other');
});
