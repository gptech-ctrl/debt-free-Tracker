import { allDebts } from './redesign-helpers';
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FakeSupabase } from './fake-supabase';
import { expectFits } from './fits';

/**
 * Add/Edit parity sweep: every Add and Edit sheet of the parity table, opened with sample data.
 * No sheet has a Cancel; an Edit sheet ends with Save changes, then the Delete link; every footer
 * fits on a 320 px phone in Malayalam.
 */
const PW = 'Str0ng!Passw0rd';
type Lang = 'en' | 'ml';
const words = (l: Lang): Record<string, string> =>
  JSON.parse(
    readFileSync(new URL(`../../../packages/i18n/src/${l}.json`, import.meta.url), 'utf8'),
  );
const STR = { en: words('en'), ml: words('ml') };
test.use({ actionTimeout: 10_000 });

let sb: FakeSupabase;
let L: Record<string, string> = STR.en;
/** The current language's words for `key`. */
const T = (key: string) => {
  const s = L[key];
  if (s === undefined) throw new Error(`no string ${key}`);
  return s;
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Starts with the words of `key` (up to its first placeholder). */
const starts = (key: string) => new RegExp(`^${esc(T(key).split('{')[0]!.trim())}`);

const pad = (n: number) => String(n).padStart(2, '0');
const d = new Date();
const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const AT = new Date().toISOString();

/** Signs in with sample data, plus what the sample has none of: spends, an event, a fund, a shop
 *  tab with a payment, and a part-paid business bill. */
async function start(page: Page, lang: Lang) {
  L = STR[lang];
  sb = new FakeSupabase();
  await sb.install(page);
  await page.addInitScript((l) => localStorage.setItem('dft.lang', l), lang);
  // Every screen reads the server afresh: rows seeded after sign-in would otherwise wait out the
  // 30 s the saved copy counts as fresh.
  await page.addInitScript(() => {
    const r = indexedDB.open('keyval-store');
    r.onupgradeneeded = () => r.result.createObjectStore('keyval');
    r.onsuccess = () => {
      r.result.transaction('keyval', 'readwrite').objectStore('keyval').delete('dft.user.cache');
      r.result.close();
    };
  });
  const u = sb.addUser({ email: 'asha@example.com', password: PW, fullName: 'Asha Menon', lang });
  sb.rows('user_settings').push({
    user_id: u.id,
    strategy: 'avalanche',
    extra_monthly: 0,
    budget: {
      income: 60000,
      preset: 'jars',
      salary_day: 1,
      funds: [{ id: 'f1', name: 'Petrol', monthly: 500, jar: 'needs' }],
    },
    retirement: {},
    npv: {},
    habits: {},
    reminders: {},
    last_savings_tab: null,
  });
  seedSpend(u.id);
  await page.goto('/signin');
  await page.getByLabel(T('au_id')).fill('asha@example.com');
  await page.getByLabel(T('au_pw'), { exact: true }).fill(PW);
  await page.getByRole('button', { name: T('au_signin') }).click();
  await page
    .getByRole('button', { name: T('load_sample') })
    .first()
    .click();
  await expect(page.getByText(T('sample_loaded'))).toBeVisible({ timeout: 15_000 });
  seedBill(u.id);
}

function seedSpend(uid: string) {
  const spend = (id: string, note: string, over: Record<string, unknown> = {}) => ({
    id,
    user_id: uid,
    amount: 400,
    jar: 'needs',
    category: 'groceries',
    note,
    spent_on: TODAY,
    paid_with: null,
    tab_id: null,
    event_id: null,
    created_at: AT,
    ...over,
  });
  sb.rows('spend_events').push({
    id: 'ev-1',
    user_id: uid,
    name: 'Onam trip',
    kind: 'travel',
    start_date: TODAY,
    end_date: null,
    budget: 5000,
    notes: null,
    closed_at: null,
    created_at: AT,
  });
  sb.rows('credit_tabs').push({
    id: 'tab-1',
    user_id: uid,
    shop: 'Kumar Hardware',
    purpose: 'Kitchen tap',
    clear_by: null,
    opened_on: TODAY,
    closed_at: null,
    created_at: AT,
    updated_at: AT,
  });
  sb.rows('expenses').push(
    spend('sp-1', 'Weekly shop'),
    spend('sp-2', 'Tap', { amount: 2000, tab_id: 'tab-1', category: 'other' }),
  );
  sb.rows('tab_payments').push({
    id: 'tp-1',
    user_id: uid,
    tab_id: 'tab-1',
    amount: 500,
    paid_on: TODAY,
    mode: 'cash',
    note: null,
    created_at: AT,
    updated_at: AT,
  });
}

/** A business bill paid in part, so it has a Pay sheet with a payment to edit. */
function seedBill(uid: string) {
  const proj = sb.rows('bpt_projects')[0]!;
  const me = sb.rows('bpt_partners').find((x) => x.project_id === proj.id && x.user_id)!;
  sb.rows('bpt_expenses').push({
    id: 'bill-1',
    project_id: proj.id,
    title: 'Butter',
    amount: 1000,
    spent_on: TODAY,
    category: 'materials',
    paid_by: null,
    mode: null,
    is_personal: false,
    receipt_path: null,
    supplier: null,
    due_date: null,
    created_by: uid,
    created_at: AT,
    updated_at: AT,
  });
  sb.rows('bpt_expense_payments').push({
    id: 'bill-pay-1',
    expense_id: 'bill-1',
    project_id: proj.id,
    amount: 300,
    paid_by: me.id,
    mode: 'cash',
    paid_on: TODAY,
    created_by: uid,
    created_at: AT,
    updated_at: AT,
  });
}

const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const button = (scope: Page | Locator, key: string) =>
  scope.getByRole('button', { name: T(key), exact: true });

async function project(page: Page, tabKey: string) {
  await page.goto('/business');
  await page.getByRole('button', { name: /Christmas plum cake/ }).click();
  await page.getByRole('link', { name: T(tabKey), exact: true }).click();
}
async function groupPage(page: Page) {
  await page.goto('/split');
  await page.getByRole('button', { name: /Munnar trip/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Munnar trip' })).toBeVisible();
}
/** A debt's detail sheet, opened from My debts. */
async function debt(page: Page, name: string) {
  await page.goto('/debts');
  await allDebts(page);
  await page
    .getByRole('button', { name: new RegExp(esc(name)) })
    .first()
    .click();
  return dialog(page, name);
}
async function savingsItem(page: Page, path: string, name: string) {
  await page.goto(path);
  await page
    .getByRole('button', { name: new RegExp(esc(name)) })
    .first()
    .click();
  return dialog(page, name);
}
const orderCard = (page: Page) => page.getByRole('article', { name: 'Meera Nair' });
/** Opens the Butter bill's row or its Pay pill by keyboard: on a 320 px phone the sticky header
 *  can sit over a row that was only just scrolled into view. */
async function bill(page: Page, what: 'row' | 'pay') {
  const row = page.locator('[data-bill="Butter"]');
  const b =
    what === 'row'
      ? row.getByRole('button', { name: /^Butter/ })
      : row.getByRole('button', { name: /₹700/ });
  await b.focus();
  await page.keyboard.press('Enter');
}

/** Each sheet: Add (no Delete) or Edit (ends with Save changes, Delete), and how to open it. */
const SHEETS: { name: string; edit: boolean; open: (page: Page) => Promise<Locator> }[] = [
  {
    name: 'spend',
    edit: false,
    open: async (page) => {
      await page.goto('/spend?add=today');
      return dialog(page, T('sp_add'));
    },
  },
  {
    name: 'spend',
    edit: true,
    open: async (page) => {
      await page.goto('/spend');
      await page
        .locator('[data-testid="spend-list"] li', { hasText: 'Weekly shop' })
        .getByText('Weekly shop')
        .click();
      return dialog(page, T('sp_edit'));
    },
  },
  {
    name: 'event',
    edit: false,
    open: async (page) => {
      await page.goto('/spend#events');
      await page
        .getByRole('button', { name: T('evn_new') })
        .first()
        .click();
      return dialog(page, T('evn_new_t'));
    },
  },
  {
    name: 'event',
    edit: true,
    open: async (page) => {
      await page.goto('/spend/events/ev-1');
      await button(page, 'edit').click();
      return dialog(page, T('evn_edit'));
    },
  },
  {
    name: 'fund',
    edit: true,
    open: async (page) => {
      await page.goto('/spend#funds');
      await page.locator('[data-fund="Petrol"]').click();
      return dialog(page, T('fund_edit'));
    },
  },
  {
    name: 'shop tab',
    edit: false,
    open: async (page) => {
      await page.goto('/spend#tabs');
      await page.getByRole('button', { name: T('tab_open_btn') }).click();
      return dialog(page, T('tab_open_t'));
    },
  },
  {
    name: 'shop tab',
    edit: true,
    open: async (page) => {
      await page.goto('/spend/tabs/tab-1');
      await button(page, 'edit').click();
      return dialog(page, T('tab_edit_t'));
    },
  },
  {
    name: 'tab payment',
    edit: false,
    open: async (page) => {
      await page.goto('/spend/tabs/tab-1');
      await page.getByRole('button', { name: T('tab_pay_btn') }).click();
      return dialog(page, starts('tab_pay_t'));
    },
  },
  {
    name: 'tab payment',
    edit: true,
    open: async (page) => {
      await page.goto('/spend/tabs/tab-1');
      await page.getByRole('button', { name: /₹500$/ }).click();
      return dialog(page, starts('edit_payment'));
    },
  },
  {
    name: 'debt',
    edit: false,
    open: async (page) => {
      await page.goto('/debts');
      await allDebts(page);
      await button(page, 'add').first().click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: T('am_debt') })
        .click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: T('t_loan') })
        .click();
      return dialog(page, T('new_debt'));
    },
  },
  {
    name: 'debt',
    edit: true,
    open: async (page) => {
      await button(await debt(page, 'SBI Home Loan'), 'edit').click();
      return dialog(page, T('edit_debt'));
    },
  },
  {
    name: 'card',
    edit: false,
    open: async (page) => {
      await page.goto('/debts');
      await allDebts(page);
      await button(page, 'add').first().click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: T('am_debt') })
        .click();
      await button(page.getByRole('dialog'), 't_card').click();
      return dialog(page, T('cc_add'));
    },
  },
  {
    name: 'card',
    edit: true,
    open: async (page) => {
      await button(await debt(page, 'HDFC Millennia card'), 'edit').click();
      return dialog(page, T('edit_card'));
    },
  },
  {
    name: 'debt payment',
    edit: false,
    open: async (page) => {
      await button(await debt(page, 'SBI Home Loan'), 'record').click();
      return dialog(page, starts('record'));
    },
  },
  {
    name: 'debt payment',
    edit: true,
    open: async (page) => {
      const s = await debt(page, 'SBI Home Loan');
      await s.locator('ul li button').first().click();
      return dialog(page, starts('edit_payment'));
    },
  },
  {
    name: 'investment',
    edit: false,
    open: async (page) => {
      await page.goto('/savings/investments');
      await page
        .getByRole('button', { name: T('add_inv') })
        .first()
        .click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: T('k_rd') })
        .click();
      return dialog(page, T('new_inv'));
    },
  },
  {
    name: 'investment',
    edit: true,
    open: async (page) => {
      const s = await savingsItem(page, '/savings/investments', 'Recurring deposit');
      await button(s, 'edit').click();
      return dialog(page, T('edit_inv'));
    },
  },
  {
    name: 'investment payment',
    edit: true,
    open: async (page) => {
      const s = await savingsItem(page, '/savings/investments', 'Recurring deposit');
      // Mark the next payment paid if none is yet, then open it.
      if (!(await s.locator('ul li button').count())) await button(s, 'mark_next').click();
      await s.locator('ul li button').first().click();
      return dialog(page, T('edit_payment'));
    },
  },
  {
    name: 'goal',
    edit: false,
    open: async (page) => {
      await page.goto('/savings/goals');
      await page
        .getByRole('button', { name: T('add_goal') })
        .first()
        .click();
      return dialog(page, T('goal_new'));
    },
  },
  {
    name: 'goal',
    edit: true,
    open: async (page) => {
      const s = await savingsItem(page, '/savings/goals', 'Goa trip with family');
      await button(s, 'edit').click();
      return dialog(page, T('goal_edit'));
    },
  },
  {
    name: 'split group',
    edit: false,
    open: async (page) => {
      await page.goto('/split');
      await page
        .getByRole('button', { name: T('new_group') })
        .first()
        .click();
      return dialog(page, T('new_group'));
    },
  },
  {
    name: 'split group',
    edit: true,
    open: async (page) => {
      await groupPage(page);
      await button(page, 'edit').click();
      return dialog(page, T('edit_group'));
    },
  },
  {
    name: 'split expense',
    edit: false,
    open: async (page) => {
      await groupPage(page);
      await page
        .getByRole('button', { name: T('add_exp') })
        .first()
        .click();
      return dialog(page, T('add_exp'));
    },
  },
  {
    name: 'split expense',
    edit: true,
    open: async (page) => {
      await groupPage(page);
      await page.getByRole('button', { name: /Resort, 2 nights/ }).click();
      await button(dialog(page, 'Resort, 2 nights'), 'edit').click();
      return dialog(page, T('edit_exp'));
    },
  },
  {
    name: 'settlement',
    edit: false,
    open: async (page) => {
      await groupPage(page);
      await button(page, 'settle_up').click();
      return dialog(page, T('settle_up'));
    },
  },
  {
    name: 'settlement',
    edit: true,
    open: async (page) => {
      await groupPage(page);
      await page.getByRole('button', { name: / → / }).first().click();
      return dialog(page, T('edit_settle'));
    },
  },
  {
    name: 'business project',
    edit: false,
    open: async (page) => {
      await page.goto('/business');
      await page
        .getByRole('button', { name: T('bz_new') })
        .first()
        .click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'business project',
    edit: true,
    open: async (page) => {
      await project(page, 'bz_t_settings');
      await page.getByRole('button', { name: T('bz_proj_edit') }).click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'business bill',
    edit: false,
    open: async (page) => {
      await project(page, 'bz_t_expenses');
      await page
        .getByRole('button', { name: T('bz_add_exp') })
        .first()
        .click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'business bill',
    edit: true,
    open: async (page) => {
      await project(page, 'bz_t_expenses');
      await bill(page, 'row');
      return dialog(page, T('bz_edit_exp'));
    },
  },
  {
    name: 'bill payment',
    edit: false,
    open: async (page) => {
      await project(page, 'bz_t_expenses');
      await bill(page, 'pay');
      return page.getByRole('dialog');
    },
  },
  {
    name: 'bill payment',
    edit: true,
    open: async (page) => {
      await project(page, 'bz_t_expenses');
      await bill(page, 'pay');
      await page.getByRole('dialog').getByRole('button', { name: /₹300$/ }).click();
      return dialog(page, starts('edit_payment'));
    },
  },
  {
    name: 'product',
    edit: false,
    open: async (page) => {
      await project(page, 'bz_products');
      await page
        .getByRole('button', { name: T('bz_add_product') })
        .first()
        .click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'product',
    edit: true,
    open: async (page) => {
      await project(page, 'bz_products');
      await page
        .getByRole('button', { name: /^Plum cake 1 kg/ })
        .first()
        .click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'order',
    edit: false,
    open: async (page) => {
      await project(page, 'bz_t_orders');
      await page
        .getByRole('button', { name: T('bz_add_order') })
        .first()
        .click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'order',
    edit: true,
    open: async (page) => {
      await project(page, 'bz_t_orders');
      await button(orderCard(page), 'edit').click();
      return page.getByRole('dialog');
    },
  },
  {
    name: 'order payment',
    edit: false,
    open: async (page) => {
      await project(page, 'bz_t_orders');
      await button(orderCard(page), 'bz_record_pay').click();
      return dialog(page, T('bz_record_pay'));
    },
  },
  {
    name: 'order payment',
    edit: true,
    open: async (page) => {
      await project(page, 'bz_t_orders');
      await orderCard(page).getByRole('button').filter({ hasText: ' · ' }).first().click();
      return dialog(page, starts('edit_payment'));
    },
  },
  {
    name: 'payout',
    edit: false,
    open: async (page) => {
      await project(page, 'bz_t_settle');
      await page
        .getByRole('button', { name: T('bz_record_payout') })
        .first()
        .click();
      return dialog(page, T('bz_payout_h'));
    },
  },
  {
    name: 'payout',
    edit: true,
    open: async (page) => {
      // The sample has no payout yet: record the suggested one, then open it.
      await project(page, 'bz_t_settle');
      await page
        .getByRole('button', { name: T('bz_record_payout') })
        .first()
        .click();
      const add = dialog(page, T('bz_payout_h'));
      await button(add, 'bz_save_payout').click();
      await expect(add).toBeHidden();
      await page.getByRole('button').filter({ hasText: ' → ' }).first().click();
      return dialog(page, T('bz_edit_payout'));
    },
  },
];

/** Close every open sheet (an open sheet is kept across a reload, as a draft). */
async function closeAll(page: Page) {
  const open = page.getByRole('dialog');
  for (let n = await open.count(); n > 0; n--) {
    await button(open.last(), 'close').first().click();
    await expect(open).toHaveCount(n - 1);
  }
}

/** The footer is the last button's box: the primary and the Delete link sit in it. */
const footer = (s: Locator) => s.getByRole('button').last().locator('..');

test('no Add or Edit sheet has a Cancel button', async ({ page }) => {
  test.setTimeout(300_000);
  await start(page, 'en');
  for (const x of SHEETS) {
    const s = await x.open(page);
    await expect(s, `${x.name} ${x.edit ? 'Edit' : 'Add'}`).toBeVisible();
    await expect(s.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
    const names = (await s.getByRole('button').allInnerTexts()).map((n) => n.trim());
    if (!x.edit) expect(names, `${x.name} Add`).not.toContain('Delete');
    else if (x.name === 'business project')
      // Deleting a project is on its Settings tab, by name: its Edit ends with Save changes.
      expect(names.slice(-1), x.name).toEqual(['Save changes']);
    else expect(names.slice(-2), `${x.name} Edit`).toEqual(['Save changes', 'Delete']);
    await closeAll(page);
  }
});

test('every form fits at 320 px in Malayalam', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'one narrow phone is enough');
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 320, height: 720 });
  await start(page, 'ml');
  for (const x of SHEETS) {
    const s = await x.open(page);
    await expect(s, `${x.name} ${x.edit ? 'Edit' : 'Add'}`).toBeVisible();
    await expectFits(footer(s));
    if (x.edit && x.name !== 'business project') {
      // Armed, the Delete link's longer words fit too.
      await button(s, 'del').click();
      await expectFits(footer(s));
    }
    await closeAll(page);
  }
});
