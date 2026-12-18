import { describe, expect, it } from 'vitest';
import { shouldMoveFocus } from './fieldErrors';

describe('shouldMoveFocus', () => {
  const save = { id: 'save' };
  const name = { id: 'name' };
  const invite = { id: 'invite' };

  it('moves to the field with the problem when focus is still where it was on Save', () => {
    expect(shouldMoveFocus(save, save)).toBe(true);
  });

  it('does not pull focus back once the person has moved into another box', () => {
    // Tapped Save (error under Name), then went straight to the invite box and started typing.
    expect(shouldMoveFocus(save, invite)).toBe(false);
    expect(shouldMoveFocus(name, invite)).toBe(false);
  });

  it('moves when nothing has focus (the page body)', () => {
    expect(shouldMoveFocus(null, null)).toBe(true);
  });
});
