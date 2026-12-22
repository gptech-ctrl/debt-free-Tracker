import { SyncConflict } from '@dft/api';
import { describe, expect, it, vi } from 'vitest';
// The screens' data modules reach for the browser client and sign-in; not needed here.
vi.mock('../lib/supabase', () => ({ supabase: null }));
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({}) }));

import { bizErrorKey } from '../business/data';
import { errorKey } from './errors';

describe('error messages for clashes and used rows', () => {
  it('a clash is not called trouble on the server', () => {
    expect(errorKey(new SyncConflict('changed'))).toBe('err_generic');
    expect(errorKey(new SyncConflict('deleted'))).toBe('err_generic');
    expect(errorKey(new SyncConflict('refused'))).toBe('err_denied');
  });
  it('business says the project ones in its own words, a used member is not trouble', () => {
    expect(errorKey({ code: '23503', hint: 'member_used' })).toBe('err_generic');
    expect(bizErrorKey(new SyncConflict('deleted'))).toBe('bz_not_found_p');
    expect(bizErrorKey(new SyncConflict('removed'))).toBe('bz_not_found_p');
    expect(bizErrorKey(new SyncConflict('closed'))).toBe('bz_closed_banner');
    expect(bizErrorKey({ code: '23503', hint: 'partner_used' })).toBe('err_generic');
  });
});

describe('a phone that is full', () => {
  it('says there is no space, not that the server failed', () => {
    const full = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    expect(errorKey(full)).toBe('sync_no_space');
    expect(bizErrorKey(full)).toBe('sync_no_space');
  });
});
