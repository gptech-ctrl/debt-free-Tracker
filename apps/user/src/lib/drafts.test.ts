import { describe, expect, it } from 'vitest';
import { createDrafts } from './drafts';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('drafts', () => {
  it('keeps what a user typed for that same user', () => {
    const s = memory();
    const d = createDrafts(s);
    d.setOwner('u1');
    d.set('sheet:debt:new', { name: 'Car loan', balance: '50000' });
    d.setOwner(null); // session ended
    expect(d.get('sheet:debt:new')).toBeUndefined();
    d.setOwner('u1');
    expect(d.get('sheet:debt:new')).toEqual({ name: 'Car loan', balance: '50000' });
    // Also after the app restarts in this tab.
    const again = createDrafts(s);
    again.setOwner('u1');
    expect(again.get('sheet:debt:new')).toEqual({ name: 'Car loan', balance: '50000' });
  });

  it('never shows one user’s draft to another, and drops it', () => {
    const s = memory();
    const d = createDrafts(s);
    d.setOwner('u1');
    d.set('sheet:debt:new', { name: 'Secret' });
    d.setOwner('u2');
    expect(d.get('sheet:debt:new')).toBeUndefined();
    d.setOwner('u1');
    expect(d.get('sheet:debt:new')).toBeUndefined();
  });

  it('does not save while nobody is signed in', () => {
    const d = createDrafts(memory());
    d.set('x', 1);
    d.setOwner('u1');
    expect(d.get('x')).toBeUndefined();
  });

  it('clears one, a group, or everything (sign out)', () => {
    const d = createDrafts(memory());
    d.setOwner('u1');
    d.set('sheet:a', 1);
    d.set('sheet:b', 2);
    d.set('page:c', 3);
    d.clear('sheet:a');
    expect(d.get('sheet:a')).toBeUndefined();
    d.clearPrefix('sheet:');
    expect(d.get('sheet:b')).toBeUndefined();
    expect(d.get('page:c')).toBe(3);
    d.returnTo.track('/debts');
    d.returnTo.save('u1');
    d.clearAll();
    expect(d.get('page:c')).toBeUndefined();
    expect(d.returnTo.peek('u1')).toBeNull();
  });

  it('remembers where the user was, only for the same user', () => {
    const d = createDrafts(memory());
    d.returnTo.track('/savings/goals?x=1');
    d.returnTo.save('u1');
    expect(d.returnTo.pending()).toBe(true);
    expect(d.returnTo.peek('u2')).toBeNull();
    expect(d.returnTo.peek('u1')).toBe('/savings/goals?x=1');
    d.returnTo.clear();
    expect(d.returnTo.peek('u1')).toBeNull();
    expect(d.returnTo.pending()).toBe(false);
  });

  it('never returns to a sign-in or outside path', () => {
    const d = createDrafts(memory());
    d.returnTo.track('/signin');
    d.returnTo.save('u1');
    expect(d.returnTo.peek('u1')).toBeNull();
    d.returnTo.track('//evil.example/x');
    d.returnTo.save('u1');
    expect(d.returnTo.peek('u1')).toBeNull();
  });
});

describe('drafts: coming back', () => {
  it('is returning only for the user whose session ended', () => {
    const d = createDrafts(memory());
    d.returnTo.track('/debts');
    d.returnTo.save('u1');
    d.setOwner('u1');
    expect(d.returnTo.returning()).toBe(true);
    d.returnTo.clear();
    expect(d.returnTo.returning()).toBe(false);
  });
});
