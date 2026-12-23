import { describe, expect, it } from 'vitest';
import { isPhoto } from './photo';

describe('isPhoto', () => {
  it.each([
    ['image/jpeg', 'a.jpg', true],
    ['IMAGE/PNG', 'a.PNG', true],
    ['image/webp', 'a.webp', true],
    ['', 'IMG_1.JPG', true],
    ['application/octet-stream', 'x.jpeg', true],
    ['', 'x.png', true],
    ['', 'x.heic', false],
    ['application/octet-stream', 'x.pdf', false],
    ['image/gif', 'x.gif', false],
    ['text/plain', 'x.jpg', false],
  ])('%s %s → %s', (type, name, ok) => expect(isPhoto({ type, name })).toBe(ok));
});
