import { describe, expect, it } from 'vitest';
import { maskEmail } from '../src/index.ts';

describe('maskEmail', () => {
  it('hides all but the first letter of the name', () => {
    expect(maskEmail('sunil@example.com')).toBe('s•••@example.com');
    expect(maskEmail('bad')).toBe('•••');
  });
});
