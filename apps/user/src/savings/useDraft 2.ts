import { useEffect, useRef, useState } from 'react';

/** Local copy of a stored value that saves itself 500ms after the last change. */
export function useDraft<T>(
  stored: T | undefined,
  save: (v: T) => void,
): [T | undefined, (fn: (v: T) => T) => void] {
  const [draft, setDraft] = useState<T | undefined>(stored);
  const dirty = useRef(false);
  // Callers build `stored` on each render, so compare by value.
  const key = JSON.stringify(stored);
  useEffect(() => {
    if (!dirty.current && stored !== undefined) setDraft(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!dirty.current || draft === undefined) return;
    const h = setTimeout(() => {
      dirty.current = false;
      save(draft);
    }, 500);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  return [
    draft,
    (fn) =>
      setDraft((v) => {
        if (v === undefined) return v;
        dirty.current = true;
        return fn(v);
      }),
  ];
}
