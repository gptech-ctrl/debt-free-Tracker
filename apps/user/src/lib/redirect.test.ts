import { describe, expect, it } from 'vitest';
import { redirectFor } from './redirect';

describe('redirectFor', () => {
  it('sends signed-out visitors to sign in, except on public screens', () => {
    expect(redirectFor('/', 'signedOut', false, null)).toBe('/signin');
    expect(redirectFor('/debts', 'signedOut', false, null)).toBe('/signin');
    expect(redirectFor('/set-password', 'signedOut', false, null)).toBe('/signin');
    for (const p of ['/signin', '/signup', '/verify', '/forgot'])
      expect(redirectFor(p, 'signedOut', false, null)).toBeNull();
  });
  it('keeps signed-in users out of the sign-in screens', () => {
    expect(redirectFor('/signin', 'signedIn', false, null)).toBe('/');
    expect(redirectFor('/recovery-code', 'signedIn', false, null)).toBe('/');
    expect(redirectFor('/debts', 'signedIn', false, null)).toBeNull();
  });
  it('forces a new password when the admin set a temporary one', () => {
    expect(redirectFor('/', 'signedIn', true, null)).toBe('/set-password');
    expect(redirectFor('/signin', 'signedIn', true, null)).toBe('/set-password');
    expect(redirectFor('/set-password', 'signedIn', true, null)).toBeNull();
    expect(redirectFor('/set-password', 'signedIn', false, null)).toBe('/');
  });
  it('lets multi-step flows finish while the session changes', () => {
    expect(redirectFor('/verify', 'signedIn', false, 'onboarding')).toBeNull();
    expect(redirectFor('/recovery-code', 'signedIn', false, 'onboarding')).toBeNull();
    expect(redirectFor('/forgot', 'signedIn', false, 'resetting')).toBeNull();
    expect(redirectFor('/forgot', 'signedIn', false, null)).toBe('/');
  });
});
