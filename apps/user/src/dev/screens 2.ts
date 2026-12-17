import type { Key } from '@dft/i18n';
import type { DebtSheet } from '../debts/sheets';

/**
 * For the `validation` and `success` previews: the main form of each screen (a sheet to open,
 * or the form already on the page) and its success message. Screens not listed have no form.
 */
export interface ScreenForm {
  sheet?: DebtSheet;
  success: Key;
}

const SCREENS: [RegExp, ScreenForm][] = [
  [
    /^\/(debts(\/.*)?|calendar|prepay)?$/,
    { sheet: { kind: 'add', type: 'loan' }, success: 'ok_debt_added' },
  ],
  [/^\/savings\/investments$/, { sheet: { kind: 'invAdd', type: 'sip' }, success: 'ok_inv_added' }],
  [/^\/savings(\/goals)?$/, { sheet: { kind: 'goalAdd' }, success: 'ok_goal_added' }],
  [/^\/split$/, { sheet: { kind: 'groupNew' }, success: 'ok_group_added' }],
  [/^\/spend$/, { success: 'ok_spend_next' }],
  [/^\/profile$/, { success: 'ok_profile' }],
  [/^\/password$/, { success: 'ok_pw' }],
];

export const screenForm = (path: string): ScreenForm | null =>
  SCREENS.find(([re]) => re.test(path))?.[1] ?? null;
