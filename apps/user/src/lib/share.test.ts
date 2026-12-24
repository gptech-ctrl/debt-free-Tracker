import { describe, expect, it } from 'vitest';
import { appShareUrl, whatsappUrl } from './share';

describe('share', () => {
  it("is the app's own address unless one is set", () => {
    expect(appShareUrl('https://x.in', '/app/')).toBe('https://x.in/app/');
    expect(appShareUrl('https://x.in', '/app/', '')).toBe('https://x.in/app/');
    expect(appShareUrl('https://x.in', '/app/', 'https://y.in')).toBe('https://y.in');
  });

  it('encodes the message for WhatsApp', () => {
    expect(whatsappUrl('a b&c')).toBe('https://wa.me/?text=a%20b%26c');
  });
});
