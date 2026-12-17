import { describe, expect, it } from 'vitest';
import { searchHints } from './searchHints';

describe('searchHints', () => {
  it('fixes common email domain typos', () => {
    expect(searchHints('asha@gmial.com').fixed).toBe('asha@gmail.com');
    expect(searchHints('asha@gmal.com').fixed).toBe('asha@gmail.com');
    expect(searchHints('Asha@GNAIL.com').fixed).toBe('asha@gmail.com');
    expect(searchHints('ravi@yaho.com').fixed).toBe('ravi@yahoo.com');
    expect(searchHints('ravi@hotmial.com').fixed).toBe('ravi@hotmail.com');
    expect(searchHints('ravi@outlok.com').fixed).toBe('ravi@outlook.com');
    expect(searchHints('ravi@gmail.con').fixed).toBe('ravi@gmail.com');
  });

  it('cleans mobile numbers: spaces, dashes and +91', () => {
    expect(searchHints('+91 98470-11111').fixed).toBe('9847011111');
    expect(searchHints('098470 11111').fixed).toBe('9847011111');
    expect(searchHints('98470 11111').fixed).toBe('9847011111');
  });

  it('offers nothing to fix when the search is already clean', () => {
    expect(searchHints('asha@gmail.com').fixed).toBeUndefined();
    expect(searchHints('9847011111').fixed).toBeUndefined();
    expect(searchHints('Asha Menon').fixed).toBeUndefined();
  });

  it('trims and tidies spaces in names', () => {
    expect(searchHints('  asha   menon ').fixed).toBe('asha menon');
  });

  it('suggests other ways to search', () => {
    expect(searchHints('asha@gmial.com').tips).toEqual(['name', 'mobile', 'clear']);
    expect(searchHints('98470').tips).toEqual(['name', 'email', 'clear']);
    expect(searchHints('asha').tips).toEqual(['email', 'mobile', 'clear']);
  });
});
