import { describe, expect, it } from 'vitest';
import { platform } from './install';

describe('platform', () => {
  it('spots in-app browsers first', () => {
    expect(platform('Mozilla/5.0 (iPhone) Instagram 300.0')).toBe('inapp');
    expect(platform('Mozilla/5.0 (Linux; Android 14) [FBAN/FB4A]')).toBe('inapp');
  });
  it('detects iPadOS posing as a Mac', () => {
    expect(platform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari/605', 5)).toBe('ios');
    expect(platform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/17 Safari/605', 0)).toBe(
      'macsafari',
    );
  });
  it('knows Android, Firefox and other desktops', () => {
    expect(platform('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile')).toBe('android');
    expect(platform('Mozilla/5.0 (Windows NT 10.0; rv:120.0) Gecko Firefox/120.0')).toBe('firefox');
    expect(platform('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537')).toBe('desktop');
  });
});
