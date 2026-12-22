/**
 * What an edit's Undo writes: only the fields the edit changed, as they were. The rest (the
 * balance above all) may have changed since, e.g. a payment from another phone.
 */
export const undoPatch = <R extends object>(row: R, patch: Partial<R>): Partial<R> =>
  Object.fromEntries(Object.keys(patch).map((k) => [k, row[k as keyof R]])) as Partial<R>;

/**
 * What an edit sends: the fields whose value differs from the form as it opened. The rest stay
 * as the server has them (a balance a payment from another phone moved, say), and Undo puts back
 * only these.
 */
export const changedFields = <R extends object>(start: R, next: R): Partial<R> =>
  Object.fromEntries(
    Object.entries(next).filter(([k, v]) => !Object.is(start[k as keyof R], v)),
  ) as Partial<R>;
