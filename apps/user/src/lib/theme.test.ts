// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, readTheme } from './theme';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('theme', () => {
  it('follows the phone when nothing, or nonsense, is stored, or storage cannot be read', () => {
    expect(readTheme()).toBe('system');
    localStorage.setItem('dft.theme', 'purple');
    expect(readTheme()).toBe('system');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readTheme()).toBe('system');
  });

  it('keeps a choice and marks the page with it', () => {
    applyTheme('dark');
    expect(readTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    applyTheme('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
});
